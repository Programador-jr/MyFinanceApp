const RecurringIncome = require("../models/RecurringIncome");
const { resolveCategoryName } = require("../utils/categories");
const Transaction = require("../models/Transaction");
const { parseDateSafe, addMonthsClamped, addYearsClamped } = require("../utils/dates");
const { round2 } = require("../utils/money");

function advanceReceiptDate(currentDate, frequency) {
  const base = parseDateSafe(currentDate) || new Date();
  switch (frequency) {
    case "weekly":
      return new Date(base.getTime() + 7 * 24 * 60 * 60 * 1000);
    case "biweekly":
      return new Date(base.getTime() + 14 * 24 * 60 * 60 * 1000);
    case "annual":
      return addYearsClamped(base, 1);
    case "monthly":
    default:
      return addMonthsClamped(base, 1);
  }
}

function monthlyEquivalent(amount, frequency) {
  const val = round2(amount);
  switch (frequency) {
    case "weekly":
      return round2((val * 52) / 12);
    case "biweekly":
      return round2((val * 26) / 12);
    case "annual":
      return round2(val / 12);
    case "monthly":
    default:
      return val;
  }
}

async function ensureIncomeCategory(familyId, name) {
  return resolveCategoryName(familyId, name, "income", { fallback: "Salário" });
}

function serializeRecurringIncome(item, now = new Date()) {
  const startToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
  const nextDate = parseDateSafe(item.nextReceiptDate) || startToday;
  const nextDayUtc = new Date(
    Date.UTC(nextDate.getUTCFullYear(), nextDate.getUTCMonth(), nextDate.getUTCDate(), 0, 0, 0, 0)
  );
  const daysUntilNext = Math.round((nextDayUtc.getTime() - startToday.getTime()) / (24 * 60 * 60 * 1000));

  const isDueOrToday = Boolean(item.active) && daysUntilNext <= 0;
  const receivedThisMonth =
    Array.isArray(item.receiptHistory) &&
    item.receiptHistory.some((h) => {
      const d = parseDateSafe(h.receivedAt);
      return d && d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth();
    });

  return {
    ...item,
    amount: round2(item.amount),
    monthlyEquivalent: monthlyEquivalent(item.amount, item.frequency),
    daysUntilNext,
    isDueOrToday,
    receivedThisMonth,
  };
}

exports.list = async (req, res, next) => {
  try {
    const now = new Date();
    const rawItems = await RecurringIncome.find({ familyId: req.familyId })
      .sort({ active: -1, nextReceiptDate: 1 })
      .lean();

    const items = rawItems.map((it) => serializeRecurringIncome(it, now));

    let monthlyProjectedTotal = 0;
    let activeCount = 0;
    let dueCount = 0;
    let receivedThisMonthTotal = 0;

    for (const item of items) {
      if (item.active) {
        activeCount += 1;
        monthlyProjectedTotal = round2(monthlyProjectedTotal + item.monthlyEquivalent);
        if (item.isDueOrToday) dueCount += 1;
      }
      for (const h of item.receiptHistory || []) {
        const d = parseDateSafe(h.receivedAt);
        if (d && d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth()) {
          receivedThisMonthTotal = round2(receivedThisMonthTotal + round2(h.amount));
        }
      }
    }

    return res.json({
      items,
      summary: {
        totalCount: items.length,
        activeCount,
        dueCount,
        monthlyProjectedTotal,
        receivedThisMonthTotal,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.create = async (req, res, next) => {
  try {
    const nextReceiptDate = parseDateSafe(req.body.nextReceiptDate);
    if (!nextReceiptDate) {
      return res.status(400).json({ error: "Data do próximo recebimento inválida" });
    }

    const dayOfMonth = req.body.dayOfMonth || nextReceiptDate.getUTCDate();

    const created = await RecurringIncome.create({
      familyId: req.familyId,
      userId: req.userId,
      name: req.body.name,
      amount: round2(req.body.amount),
      category: req.body.category || "Salário",
      frequency: req.body.frequency || "monthly",
      dayOfMonth,
      nextReceiptDate,
      active: req.body.active !== undefined ? Boolean(req.body.active) : true,
      notes: req.body.notes || "",
    });

    return res.status(201).json(serializeRecurringIncome(created.toObject()));
  } catch (err) {
    return next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const updates = { updatedAt: new Date() };
    const fields = ["name", "category", "frequency", "dayOfMonth", "active", "notes"];
    for (const f of fields) {
      if (req.body[f] !== undefined) updates[f] = req.body[f];
    }
    if (req.body.amount !== undefined) updates.amount = round2(req.body.amount);
    if (req.body.nextReceiptDate !== undefined) {
      const parsed = parseDateSafe(req.body.nextReceiptDate);
      if (!parsed) {
        return res.status(400).json({ error: "Data do próximo recebimento inválida" });
      }
      updates.nextReceiptDate = parsed;
      if (req.body.dayOfMonth === undefined) {
        updates.dayOfMonth = parsed.getUTCDate();
      }
    }

    const updated = await RecurringIncome.findOneAndUpdate(
      { _id: req.params.id, familyId: req.familyId },
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ error: "Receita recorrente não encontrada" });
    }

    return res.json(serializeRecurringIncome(updated));
  } catch (err) {
    return next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const deleted = await RecurringIncome.findOneAndDelete({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!deleted) {
      return res.status(404).json({ error: "Receita recorrente não encontrada" });
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
};

exports.receive = async (req, res, next) => {
  try {
    const item = await RecurringIncome.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!item) {
      return res.status(404).json({ error: "Receita recorrente não encontrada" });
    }

    const receivedAt = req.body.date ? parseDateSafe(req.body.date) : new Date();
    if (!receivedAt) {
      return res.status(400).json({ error: "Data de recebimento inválida" });
    }

    const amount = req.body.amount ? round2(req.body.amount) : round2(item.amount);
    const categoryName = await ensureIncomeCategory(req.familyId, item.category || "Salário");
    const noteSuffix = req.body.note ? ` — ${req.body.note}` : "";

    const tx = await Transaction.create({
      familyId: req.familyId,
      userId: req.userId,
      type: "income",
      value: amount,
      category: categoryName,
      group: "fixed",
      date: receivedAt,
      recurringIncomeId: item._id,
      description: `${item.name} (Receita recorrente)${noteSuffix}`,
    });

    const nextDate = advanceReceiptDate(item.nextReceiptDate || receivedAt, item.frequency);
    item.nextReceiptDate = nextDate;
    item.lastReceivedAt = receivedAt;
    item.receivedCount = Number(item.receivedCount || 0) + 1;
    item.receiptHistory.push({
      receivedAt,
      amount,
      transactionId: tx._id,
      note: req.body.note || "",
    });
    item.updatedAt = new Date();
    await item.save();

    return res.status(200).json({
      recurringIncome: serializeRecurringIncome(item.toObject()),
      transaction: tx,
    });
  } catch (err) {
    return next(err);
  }
};
