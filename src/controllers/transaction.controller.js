const Transaction = require("../models/Transaction");
const {
  getMonthRange,
  getYearRange,
  parseDateSafe,
  toUtcDateKey,
} = require("../utils/dates");
const { round2 } = require("../utils/money");
const { escapeRegex } = require("../utils/security");
const { resolveCategoryName } = require("../utils/categories");
const notificationService = require("../services/notification.service");
const { can, canTouchTransaction, deniedMessage } = require("../utils/familyPermissions");

// Members change only what they recorded; owner and admins change anything in the family.
// Returns an error response object, or null when the user may go ahead.
async function guardTransactionOwnership(req, id) {
  if (can(req.familyRole, "transactions.editAny")) return null;
  const tx = await Transaction.findOne({ _id: id, familyId: req.familyId }).select("userId").lean();
  if (!tx) return { status: 404, body: { error: "Transação não encontrada" } };
  if (!canTouchTransaction(req, tx)) {
    return { status: 403, body: { error: deniedMessage("transactions.editAny"), code: "ROLE_FORBIDDEN" } };
  }
  return null;
}

// Reaproveita a categoria existente (sem diferenciar maiúsculas/acentos) e só
// cria uma nova quando ela ainda não existe. O cache evita consultas repetidas
// numa importação em lote.
async function canonicalizeCategory(familyId, name, type, cache = null) {
  const key = `${type}|${String(name || "").trim().toLowerCase()}`;
  if (cache?.has(key)) return cache.get(key);
  const resolved = (await resolveCategoryName(familyId, name, type)) || String(name || "").trim();
  cache?.set(key, resolved);
  return resolved;
}

function buildTransactionPayload(body) {
  const parsedDate = parseDateSafe(body.date);
  if (!parsedDate) {
    return { error: "Data inválida" };
  }

  return {
    data: {
      type: body.type,
      value: round2(body.value),
      category: String(body.category || "").trim(),
      group: body.group || "variable",
      date: parsedDate,
      description: String(body.description || "").trim(),
    },
  };
}

exports.create = async (req, res, next) => {
  try {
    const built = buildTransactionPayload(req.body);
    if (built.error) {
      return res.status(400).json({ error: built.error });
    }

    built.data.category = await canonicalizeCategory(req.familyId, built.data.category, built.data.type);

    const transaction = await Transaction.create({
      ...built.data,
      familyId: req.familyId,
      userId: req.userId,
    });

    notificationService.scheduleFamilyCheck(req.familyId, { only: ["budgets"] });
    return res.status(201).json(transaction);
  } catch (err) {
    return next(err);
  }
};

exports.bulkCreate = async (req, res, next) => {
  try {
    const { transactions: rawList, skipDuplicates } = req.body;

    const prepared = [];
    const errors = [];

    rawList.forEach((item, index) => {
      const built = buildTransactionPayload(item);
      if (built.error) {
        errors.push({ index, error: built.error });
        return;
      }
      prepared.push({
        ...built.data,
        familyId: req.familyId,
        userId: req.userId,
      });
    });

    if (!prepared.length) {
      return res.status(400).json({
        error: errors[0]?.error || "Nenhuma transação válida para importar",
        errors,
      });
    }

    const categoryCache = new Map();
    for (const item of prepared) {
      item.category = await canonicalizeCategory(req.familyId, item.category, item.type, categoryCache);
    }

    let toInsert = prepared;
    let skippedCount = 0;

    if (skipDuplicates) {
      const dates = prepared.map((t) => t.date.getTime());
      const minDate = new Date(Math.min(...dates) - 24 * 60 * 60 * 1000);
      const maxDate = new Date(Math.max(...dates) + 24 * 60 * 60 * 1000);

      const existing = await Transaction.find({
        familyId: req.familyId,
        date: { $gte: minDate, $lte: maxDate },
      })
        .select("type value category date description")
        .lean();

      const signature = (tx) =>
        [
          tx.type,
          round2(tx.value).toFixed(2),
          String(tx.category || "").trim().toLowerCase(),
          toUtcDateKey(tx.date),
          String(tx.description || "").trim().toLowerCase(),
        ].join("|");

      const seen = new Set(existing.map(signature));
      toInsert = [];

      for (const candidate of prepared) {
        const key = signature(candidate);
        if (seen.has(key)) {
          skippedCount += 1;
          continue;
        }
        seen.add(key);
        toInsert.push(candidate);
      }
    }

    const inserted = toInsert.length ? await Transaction.insertMany(toInsert) : [];
    if (inserted.length) notificationService.scheduleFamilyCheck(req.familyId, { only: ["budgets"] });

    return res.status(201).json({
      importedCount: inserted.length,
      skippedCount,
      invalidCount: errors.length,
      transactions: inserted,
    });
  } catch (err) {
    return next(err);
  }
};

exports.list = async (req, res, next) => {
  try {
    const query = { familyId: req.familyId };

    if (req.query.approvalStatus === "pending") {
      query.approvalStatus = "pending";
    } else if (req.query.includePending !== "1") {
      query.approvalStatus = { $ne: "pending" };
    }

    if (req.query.type === "income" || req.query.type === "expense") {
      query.type = req.query.type;
    }

    if (req.query.group && ["fixed", "variable", "planned", "unexpected"].includes(req.query.group)) {
      query.group = req.query.group;
    }

    if (req.query.category && String(req.query.category).trim()) {
      query.category = String(req.query.category).trim();
    }

    if (req.query.start || req.query.end) {
      const dateFilter = {};
      if (req.query.start) {
        const s = parseDateSafe(req.query.start);
        if (!s) return res.status(400).json({ error: "Data inicial inválida" });
        dateFilter.$gte = s;
      }
      if (req.query.end) {
        const e = parseDateSafe(req.query.end);
        if (!e) return res.status(400).json({ error: "Data final inválida" });
        e.setUTCHours(23, 59, 59, 999);
        dateFilter.$lte = e;
      }
      query.date = dateFilter;
    }

    if (req.query.search && String(req.query.search).trim()) {
      const regex = new RegExp(escapeRegex(String(req.query.search).trim()), "i");
      query.$or = [{ description: regex }, { category: regex }];
    }

    const sortMap = {
      date_desc: { date: -1, createdAt: -1 },
      date_asc: { date: 1, createdAt: 1 },
      value_desc: { value: -1, date: -1 },
      value_asc: { value: 1, date: -1 },
    };
    const sortSpec = sortMap[String(req.query.sort || "date_desc")] || sortMap.date_desc;

    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    if (hasPagination) {
      const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
      const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit || "20"), 10) || 20));
      const skip = (page - 1) * limit;

      const [transactions, total] = await Promise.all([
        Transaction.find(query).sort(sortSpec).skip(skip).limit(limit).lean(),
        Transaction.countDocuments(query),
      ]);

      return res.json({
        transactions,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }

    const transactions = await Transaction.find(query).sort(sortSpec).lean();
    return res.json(transactions);
  } catch (err) {
    return next(err);
  }
};

exports.byMonth = async (req, res, next) => {
  try {
    const { year, month, tzOffset } = req.query;

    if (!year || !month) {
      return res.status(400).json({
        error: "Ano e mês são obrigatórios",
      });
    }

    const range = getMonthRange(year, month, tzOffset ?? 0);
    if (!range) {
      return res.status(400).json({ error: "Ano ou mês inválido" });
    }

    const transactions = await Transaction.find({
      familyId: req.familyId,
      approvalStatus: { $ne: "pending" },
      date: { $gte: range.start, $lt: range.endExclusive },
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.json({ transactions });
  } catch (err) {
    return next(err);
  }
};

exports.byYear = async (req, res, next) => {
  try {
    const { year, tzOffset } = req.query;

    if (!year) {
      return res.status(400).json({
        error: "Ano é obrigatório",
      });
    }

    const range = getYearRange(year, tzOffset ?? 0);
    if (!range) {
      return res.status(400).json({ error: "Ano inválido" });
    }

    const transactions = await Transaction.find({
      familyId: req.familyId,
      approvalStatus: { $ne: "pending" },
      date: { $gte: range.start, $lt: range.endExclusive },
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.json({ transactions });
  } catch (err) {
    return next(err);
  }
};

exports.byRange = async (req, res, next) => {
  try {
    const { start, end } = req.query;

    if (!start || !end) {
      return res.status(400).json({
        error: "Datas inicial e final são obrigatórias",
      });
    }

    const startDate = parseDateSafe(start);
    const endDate = parseDateSafe(end);
    if (!startDate || !endDate) {
      return res.status(400).json({ error: "Datas inválidas" });
    }

    // If bare YYYY-MM-DD was provided, normalize to full UTC day boundaries.
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(start).trim())) {
      startDate.setUTCHours(0, 0, 0, 0);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(end).trim())) {
      endDate.setUTCHours(23, 59, 59, 999);
    }

    const transactions = await Transaction.find({
      familyId: req.familyId,
      approvalStatus: { $ne: "pending" },
      date: { $gte: startDate, $lte: endDate },
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.json({ transactions });
  } catch (err) {
    return next(err);
  }
};

exports.listPending = async (req, res, next) => {
  try {
    const transactions = await Transaction.find({
      familyId: req.familyId,
      approvalStatus: "pending",
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.json({
      count: transactions.length,
      transactions,
    });
  } catch (err) {
    return next(err);
  }
};

exports.approve = async (req, res, next) => {
  try {
    const { id } = req.params;
    const denied = await guardTransactionOwnership(req, id);
    if (denied) return res.status(denied.status).json(denied.body);
    const categoryName = String(req.body.category || "").trim();
    if (!categoryName) {
      return res.status(400).json({ error: "Escolha uma categoria para aprovar" });
    }

    const existing = await Transaction.findOne({
      _id: id,
      familyId: req.familyId,
    });

    if (!existing) {
      return res.status(404).json({ error: "Transação não encontrada" });
    }

    const finalCategory =
      (await resolveCategoryName(req.familyId, categoryName, existing.type, {
        create: req.body.createCategoryIfMissing !== false,
      })) || categoryName;

    existing.category = finalCategory;
    existing.approvalStatus = "approved";
    if (req.body.description !== undefined) {
      existing.description = String(req.body.description || "").trim();
    }
    if (req.body.group !== undefined) {
      existing.group = req.body.group;
    }

    await existing.save();
    notificationService.scheduleFamilyCheck(req.familyId, { only: ["budgets"] });
    return res.json(existing);
  } catch (err) {
    return next(err);
  }
};

exports.getById = async (req, res, next) => {
  try {
    const transaction = await Transaction.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!transaction) {
      return res.status(404).json({ error: "Transação não encontrada" });
    }

    return res.json(transaction);
  } catch (err) {
    return next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const { id } = req.params;
    const denied = await guardTransactionOwnership(req, id);
    if (denied) return res.status(denied.status).json(denied.body);
    const allowedUpdates = {};

    if (req.body.type !== undefined) allowedUpdates.type = req.body.type;
    if (req.body.value !== undefined) allowedUpdates.value = round2(req.body.value);
    if (req.body.category !== undefined) allowedUpdates.category = String(req.body.category).trim();
    if (req.body.group !== undefined) allowedUpdates.group = req.body.group;
    if (req.body.description !== undefined) {
      allowedUpdates.description = req.body.description === null ? "" : String(req.body.description).trim();
    }
    if (req.body.date !== undefined) {
      const parsedDate = parseDateSafe(req.body.date);
      if (!parsedDate) {
        return res.status(400).json({ error: "Data inválida" });
      }
      allowedUpdates.date = parsedDate;
    }

    if (allowedUpdates.category) {
      let txType = allowedUpdates.type;
      if (!txType) {
        const current = await Transaction.findOne({ _id: id, familyId: req.familyId }).select("type").lean();
        txType = current?.type;
      }
      if (txType) {
        allowedUpdates.category = await canonicalizeCategory(req.familyId, allowedUpdates.category, txType);
      }
    }

    const transaction = await Transaction.findOneAndUpdate(
      { _id: id, familyId: req.familyId },
      { $set: allowedUpdates },
      { returnDocument: "after", runValidators: true }
    );

    if (!transaction) {
      return res.status(404).json({
        error: "Transação não encontrada",
      });
    }

    notificationService.scheduleFamilyCheck(req.familyId, { only: ["budgets"] });
    return res.json(transaction);
  } catch (err) {
    return next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const { id } = req.params;
    const denied = await guardTransactionOwnership(req, id);
    if (denied) return res.status(denied.status).json(denied.body);

    const transaction = await Transaction.findOneAndDelete({
      _id: id,
      familyId: req.familyId,
    });

    if (!transaction) {
      return res.status(404).json({
        error: "Transação não encontrada",
      });
    }

    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
};
