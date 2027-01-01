const CreditCard = require("../models/CreditCard");
const { resolveCategoryName } = require("../utils/categories");
const CardPurchase = require("../models/CardPurchase");
const CardInvoicePayment = require("../models/CardInvoicePayment");
const Transaction = require("../models/Transaction");
const pluggyService = require("../services/pluggy.service");
const { parseDateSafe } = require("../utils/dates");
const { round2 } = require("../utils/money");
const { findImportedBillPaymentTx } = require("../utils/invoicePaymentMatch");

function cleanCardDisplayName(name) {
  return String(name || "")
    .replace(/^institui[çc][ãa]o\s+financeira\s*[—–-]\s*/i, "")
    .replace(/^meu\s*-?\s*pluggy\s*[—–-]\s*/i, "")
    .trim();
}

function resolveCardInstitution(card) {
  const stored = String(card?.institutionName || "").trim();
  // Older syncs saved the card's own name ("Gold") as its bank: ignore that
  const storedIsCardName =
    stored && stored.toLowerCase() === cleanCardDisplayName(card?.name || "").toLowerCase();
  if (stored && !storedIsCardName && !/^institui[çc][ãa]o\s+financeira$/i.test(stored)) {
    return { name: stored, color: card?.institutionColor || "" };
  }
  const inferred = pluggyService.inferInstitutionMeta(cleanCardDisplayName(card?.name || ""));
  return {
    name:
      inferred.name && !/^institui[çc][ãa]o\s+financeira$/i.test(inferred.name)
        ? inferred.name
        : "",
    color: card?.institutionColor || inferred.color || "",
  };
}

function resolveCardLimits(card, purchases, paymentsByKey) {
  const limit = round2(card.limit);
  const computedUsed = computeUsedLimit(purchases, paymentsByKey);
  if (
    card.pluggyAccountId &&
    card.syncedAvailableLimit !== null &&
    card.syncedAvailableLimit !== undefined &&
    Number.isFinite(Number(card.syncedAvailableLimit)) &&
    limit >= Number(card.syncedAvailableLimit)
  ) {
    const availableLimit = round2(Math.max(Number(card.syncedAvailableLimit), 0));
    const usedLimit = round2(Math.max(limit - availableLimit, 0));
    return {
      limit,
      usedLimit,
      availableLimit,
      utilizationPercent: limit > 0 ? round2((usedLimit / limit) * 100) : 0,
    };
  }
  const availableLimit = round2(Math.max(limit - computedUsed, 0));
  return {
    limit,
    usedLimit: computedUsed,
    availableLimit,
    utilizationPercent: limit > 0 ? round2((computedUsed / limit) * 100) : 0,
  };
}

function addCalendarMonths(year, month, delta) {
  const total = year * 12 + (month - 1) + Math.trunc(delta);
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

function monthIndex(year, month) {
  return year * 12 + (month - 1);
}

function invoiceKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function resolveFirstBillingMonth(purchaseDate, closingDay, dueDay) {
  const pYear = purchaseDate.getUTCFullYear();
  const pMonth = purchaseDate.getUTCMonth() + 1;
  const pDay = purchaseDate.getUTCDate();

  let offset = pDay >= closingDay ? 1 : 0;
  if (closingDay >= dueDay) {
    // Invoice closes in month M and is due in month M+1
    offset += 1;
  }
  return addCalendarMonths(pYear, pMonth, offset);
}

function getInvoiceDates(year, month, closingDay, dueDay) {
  const dueDate = new Date(Date.UTC(year, month - 1, dueDay, 12, 0, 0, 0));
  const closingYM = closingDay >= dueDay ? addCalendarMonths(year, month, -1) : { year, month };
  const closingDate = new Date(Date.UTC(closingYM.year, closingYM.month - 1, closingDay, 12, 0, 0, 0));
  return { closingDate, dueDate };
}

function getInstallmentAmount(totalAmount, installments, installmentNumber) {
  const total = round2(totalAmount);
  const count = Math.max(1, Math.trunc(installments));
  if (count === 1) return total;
  const base = round2(total / count);
  if (installmentNumber === count) {
    return round2(total - base * (count - 1));
  }
  return base;
}

function buildInvoiceForMonth(card, purchases, paymentsByKey, year, month, now = new Date()) {
  const targetIdx = monthIndex(year, month);
  const items = [];
  let total = 0;

  for (const purchase of purchases) {
    const startIdx = monthIndex(purchase.firstBillingYear, purchase.firstBillingMonth);
    const installmentNumber = targetIdx - startIdx + 1;
    if (installmentNumber < 1 || installmentNumber > purchase.installments) {
      continue;
    }

    const amount = getInstallmentAmount(purchase.totalAmount, purchase.installments, installmentNumber);
    total = round2(total + amount);

    items.push({
      purchaseId: purchase._id,
      description: purchase.description,
      category: purchase.category || card.defaultCategory || "Cartão de Crédito",
      purchaseDate: purchase.purchaseDate,
      installmentNumber,
      installments: purchase.installments,
      totalAmount: round2(purchase.totalAmount),
      amount,
      notes: purchase.notes || "",
    });
  }

  items.sort((a, b) => new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime());

  const payment = paymentsByKey.get(invoiceKey(year, month)) || null;
  const { closingDate, dueDate } = getInvoiceDates(year, month, card.closingDay, card.dueDay);

  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
  const closingUtc = new Date(
    Date.UTC(closingDate.getUTCFullYear(), closingDate.getUTCMonth(), closingDate.getUTCDate(), 0, 0, 0, 0)
  );
  const dueUtc = new Date(
    Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate(), 0, 0, 0, 0)
  );

  let status = "open";
  if (payment) {
    status = "paid";
  } else if (total <= 0) {
    status = "empty";
  } else if (todayUtc > dueUtc) {
    status = "overdue";
  } else if (todayUtc >= closingUtc) {
    status = "closed";
  }

  const paidAmount = payment ? round2(payment.amount) : 0;
  const remaining = payment ? 0 : total;
  const daysUntilDue = Math.round((dueUtc.getTime() - todayUtc.getTime()) / (24 * 60 * 60 * 1000));

  return {
    year,
    month,
    total,
    paidAmount,
    remaining,
    status,
    closingDate: closingDate.toISOString(),
    dueDate: dueDate.toISOString(),
    daysUntilDue,
    itemsCount: items.length,
    payment: payment
      ? {
          id: payment._id,
          amount: round2(payment.amount),
          paidAt: payment.paidAt,
          transactionId: payment.transactionId || null,
          source: payment.source || "manual",
        }
      : null,
    items,
  };
}

function computeUsedLimit(purchases, paymentsByKey) {
  let used = 0;
  for (const purchase of purchases) {
    for (let i = 1; i <= purchase.installments; i += 1) {
      const ym = addCalendarMonths(purchase.firstBillingYear, purchase.firstBillingMonth, i - 1);
      if (paymentsByKey.has(invoiceKey(ym.year, ym.month))) {
        continue;
      }
      used = round2(used + getInstallmentAmount(purchase.totalAmount, purchase.installments, i));
    }
  }
  return round2(used);
}

async function ensureExpenseCategory(familyId, name) {
  return resolveCategoryName(familyId, name, "expense", { fallback: "Cartão de Crédito" });
}

exports.list = async (req, res, next) => {
  try {
    const now = new Date();
    const year = req.query.year ? Number(req.query.year) : now.getUTCFullYear();
    const month = req.query.month ? Number(req.query.month) : now.getUTCMonth() + 1;

    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ error: "Ano ou mês inválido" });
    }

    const [cards, purchases, payments] = await Promise.all([
      CreditCard.find({ familyId: req.familyId }).sort({ createdAt: -1 }).lean(),
      CardPurchase.find({ familyId: req.familyId }).lean(),
      CardInvoicePayment.find({ familyId: req.familyId }).lean(),
    ]);

    const purchasesByCard = new Map();
    for (const p of purchases) {
      const key = String(p.cardId);
      if (!purchasesByCard.has(key)) purchasesByCard.set(key, []);
      purchasesByCard.get(key).push(p);
    }

    const paymentsByCard = new Map();
    for (const pay of payments) {
      const key = String(pay.cardId);
      if (!paymentsByCard.has(key)) paymentsByCard.set(key, new Map());
      paymentsByCard.get(key).set(invoiceKey(pay.year, pay.month), pay);
    }

    let totalLimit = 0;
    let totalUsedLimit = 0;
    let totalMonthInvoices = 0;
    let totalMonthRemaining = 0;

    const serialized = cards.map((card) => {
      const key = String(card._id);
      const cardPurchases = purchasesByCard.get(key) || [];
      const cardPayments = paymentsByCard.get(key) || new Map();

      const { limit, usedLimit, availableLimit, utilizationPercent } = resolveCardLimits(
        card,
        cardPurchases,
        cardPayments
      );
      const inst = resolveCardInstitution(card);
      const displayName = cleanCardDisplayName(card.name);

      const invoice = buildInvoiceForMonth(card, cardPurchases, cardPayments, year, month, now);

      totalLimit = round2(totalLimit + limit);
      totalUsedLimit = round2(totalUsedLimit + usedLimit);
      totalMonthInvoices = round2(totalMonthInvoices + invoice.total);
      totalMonthRemaining = round2(totalMonthRemaining + invoice.remaining);

      return {
        ...card,
        name: displayName || card.name,
        institutionName: inst.name,
        institutionColor: inst.color,
        limit,
        usedLimit,
        availableLimit,
        utilizationPercent,
        invoice: {
          year: invoice.year,
          month: invoice.month,
          total: invoice.total,
          paidAmount: invoice.paidAmount,
          remaining: invoice.remaining,
          status: invoice.status,
          closingDate: invoice.closingDate,
          dueDate: invoice.dueDate,
          daysUntilDue: invoice.daysUntilDue,
          itemsCount: invoice.itemsCount,
          payment: invoice.payment,
        },
      };
    });

    return res.json({
      year,
      month,
      cards: serialized,
      summary: {
        cardsCount: serialized.length,
        totalLimit,
        totalUsedLimit,
        totalAvailableLimit: round2(Math.max(totalLimit - totalUsedLimit, 0)),
        totalMonthInvoices,
        totalMonthRemaining,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.create = async (req, res, next) => {
  try {
    const payload = req.body;
    const card = await CreditCard.create({
      familyId: req.familyId,
      userId: req.userId,
      name: payload.name,
      brand: payload.brand || "mastercard",
      last4: payload.last4 || "",
      color: payload.color || "graphite",
      limit: round2(payload.limit),
      closingDay: payload.closingDay,
      dueDay: payload.dueDay,
      defaultCategory: payload.defaultCategory || "Cartão de Crédito",
    });

    return res.status(201).json(card);
  } catch (err) {
    return next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const updates = { updatedAt: new Date() };
    const allowed = ["name", "brand", "last4", "color", "closingDay", "dueDay", "defaultCategory"];
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (req.body.limit !== undefined) updates.limit = round2(req.body.limit);

    const card = await CreditCard.findOneAndUpdate(
      { _id: req.params.id, familyId: req.familyId },
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );

    if (!card) {
      return res.status(404).json({ error: "Cartão não encontrado" });
    }

    return res.json(card);
  } catch (err) {
    return next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const card = await CreditCard.findOneAndDelete({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!card) {
      return res.status(404).json({ error: "Cartão não encontrado" });
    }

    await Promise.all([
      CardPurchase.deleteMany({ cardId: card._id, familyId: req.familyId }),
      CardInvoicePayment.deleteMany({ cardId: card._id, familyId: req.familyId }),
    ]);

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
};

exports.getInvoice = async (req, res, next) => {
  try {
    const now = new Date();
    const year = req.query.year ? Number(req.query.year) : now.getUTCFullYear();
    const month = req.query.month ? Number(req.query.month) : now.getUTCMonth() + 1;

    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ error: "Ano ou mês inválido" });
    }

    const card = await CreditCard.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!card) {
      return res.status(404).json({ error: "Cartão não encontrado" });
    }

    const [purchases, payments] = await Promise.all([
      CardPurchase.find({ cardId: card._id, familyId: req.familyId }).lean(),
      CardInvoicePayment.find({ cardId: card._id, familyId: req.familyId }).lean(),
    ]);

    const paymentsByKey = new Map();
    for (const pay of payments) {
      paymentsByKey.set(invoiceKey(pay.year, pay.month), pay);
    }

    const { limit, usedLimit, availableLimit, utilizationPercent } = resolveCardLimits(
      card,
      purchases,
      paymentsByKey
    );
    const inst = resolveCardInstitution(card);
    const displayName = cleanCardDisplayName(card.name);
    const invoice = buildInvoiceForMonth(card, purchases, paymentsByKey, year, month, now);

    // Category breakdown for the selected invoice
    const catMap = new Map();
    for (const item of invoice.items) {
      const cat = item.category || card.defaultCategory || "Cartão de Crédito";
      catMap.set(cat, round2((catMap.get(cat) || 0) + item.amount));
    }
    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, total]) => ({
        category,
        total,
        sharePercent: invoice.total > 0 ? round2((total / invoice.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Recent 6-month timeline (4 past + current + 1 next) for fast navigation
    const recentMonths = [];
    for (let delta = -4; delta <= 1; delta += 1) {
      const ym = addCalendarMonths(year, month, delta);
      const invSummary = buildInvoiceForMonth(card, purchases, paymentsByKey, ym.year, ym.month, now);
      recentMonths.push({
        year: ym.year,
        month: ym.month,
        total: invSummary.total,
        status: invSummary.status,
        itemsCount: invSummary.itemsCount,
      });
    }

    return res.json({
      card: {
        ...card,
        name: displayName || card.name,
        institutionName: inst.name,
        institutionColor: inst.color,
        limit,
        usedLimit,
        availableLimit,
        utilizationPercent,
      },
      invoice,
      categoryBreakdown,
      recentMonths,
    });
  } catch (err) {
    return next(err);
  }
};

exports.addPurchase = async (req, res, next) => {
  try {
    const card = await CreditCard.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!card) {
      return res.status(404).json({ error: "Cartão não encontrado" });
    }

    const purchaseDate = parseDateSafe(req.body.purchaseDate);
    if (!purchaseDate) {
      return res.status(400).json({ error: "Data da compra inválida" });
    }

    const totalAmount = round2(req.body.totalAmount);
    const installments = Math.max(1, Math.min(48, Math.trunc(Number(req.body.installments || 1))));
    const installmentAmount = round2(totalAmount / installments);

    let firstBillingYear = req.body.firstBillingYear;
    let firstBillingMonth = req.body.firstBillingMonth;

    if (!firstBillingYear || !firstBillingMonth) {
      const resolved = resolveFirstBillingMonth(purchaseDate, card.closingDay, card.dueDay);
      firstBillingYear = resolved.year;
      firstBillingMonth = resolved.month;
    }

    const purchase = await CardPurchase.create({
      familyId: req.familyId,
      userId: req.userId,
      cardId: card._id,
      description: req.body.description,
      category: req.body.category || card.defaultCategory || "Cartão de Crédito",
      totalAmount,
      installments,
      installmentAmount,
      purchaseDate,
      firstBillingYear,
      firstBillingMonth,
      notes: req.body.notes || "",
    });

    return res.status(201).json(purchase);
  } catch (err) {
    return next(err);
  }
};

exports.removePurchase = async (req, res, next) => {
  try {
    const purchase = await CardPurchase.findOneAndDelete({
      _id: req.params.purchaseId,
      cardId: req.params.id,
      familyId: req.familyId,
    });

    if (!purchase) {
      return res.status(404).json({ error: "Compra não encontrada neste cartão" });
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
};

exports.payInvoice = async (req, res, next) => {
  try {
    const { year, month, syncWallet = true } = req.body;
    const paidAt = req.body.paidAt ? parseDateSafe(req.body.paidAt) : new Date();

    if (!paidAt) {
      return res.status(400).json({ error: "Data de pagamento inválida" });
    }

    const card = await CreditCard.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!card) {
      return res.status(404).json({ error: "Cartão não encontrado" });
    }

    const existing = await CardInvoicePayment.findOne({
      familyId: req.familyId,
      cardId: card._id,
      year,
      month,
    }).lean();

    if (existing) {
      return res.status(400).json({ error: "Esta fatura já foi paga" });
    }

    const purchases = await CardPurchase.find({ cardId: card._id, familyId: req.familyId }).lean();
    const invoice = buildInvoiceForMonth(card, purchases, new Map(), year, month, new Date());

    const amount = req.body.amount ? round2(req.body.amount) : round2(invoice.total);
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: "Não há valor em aberto nesta fatura para pagar" });
    }

    let createdTx = null;
    let reusedTx = null;
    if (syncWallet) {
      // Open Finance may already have imported the bank debit for this payment: reuse it
      reusedTx = await findImportedBillPaymentTx({
        familyId: req.familyId,
        amount,
        date: paidAt,
      });
      if (reusedTx) {
        reusedTx.cardId = reusedTx.cardId || card._id;
        // An imported debit waiting for a category is now known: it pays this card's invoice
        if (reusedTx.approvalStatus === "pending") {
          reusedTx.approvalStatus = "approved";
          reusedTx.category = await ensureExpenseCategory(
            req.familyId,
            card.defaultCategory || "Cartão de Crédito"
          );
          reusedTx.suggestedCategory = "";
        }
        await reusedTx.save();
      }
    }

    if (syncWallet && !reusedTx) {
      const categoryName = await ensureExpenseCategory(
        req.familyId,
        card.defaultCategory || "Cartão de Crédito"
      );
      const monthLabel = `${String(month).padStart(2, "0")}/${year}`;
      createdTx = await Transaction.create({
        familyId: req.familyId,
        userId: req.userId,
        type: "expense",
        value: amount,
        category: categoryName,
        group: "fixed",
        date: paidAt,
        cardId: card._id,
        description: `Fatura ${card.name} (${monthLabel})`,
      });
    }

    try {
      const payment = await CardInvoicePayment.create({
        familyId: req.familyId,
        userId: req.userId,
        cardId: card._id,
        year,
        month,
        amount,
        paidAt,
        transactionId: createdTx?._id || reusedTx?._id || null,
      });

      return res.status(200).json({
        payment,
        transaction: createdTx || reusedTx,
        linkedExistingTransaction: Boolean(reusedTx),
      });
    } catch (err) {
      if (createdTx?._id) {
        await Transaction.deleteOne({ _id: createdTx._id }).catch(() => {});
      }
      if (err?.code === 11000) {
        return res.status(400).json({ error: "Esta fatura já foi paga" });
      }
      throw err;
    }
  } catch (err) {
    return next(err);
  }
};

exports._helpers = {
  buildInvoiceForMonth,
  resolveCardLimits,
  computeUsedLimit,
  resolveFirstBillingMonth,
  addCalendarMonths,
  getInvoiceDates,
  invoiceKey,
};
