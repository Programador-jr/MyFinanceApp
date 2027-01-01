const mongoose = require("mongoose");
const Transaction = require("../models/Transaction");
const Box = require("../models/Box");
const Account = require("../models/Account");
const Budget = require("../models/Budget");
const CreditCard = require("../models/CreditCard");
const CardPurchase = require("../models/CardPurchase");
const CardInvoicePayment = require("../models/CardInvoicePayment");
const RecurringIncome = require("../models/RecurringIncome");
const Family = require("../models/Family");
const Category = require("../models/Category");
const BankConnection = require("../models/BankConnection");
const pluggyService = require("../services/pluggy.service");
const boxController = require("./box.controller");
const cardController = require("./card.controller");
const { getMonthRange } = require("../utils/dates");
const { round2, toNumber } = require("../utils/money");
const { buildDueAlerts } = require("../utils/dueAlerts");

function normalizeFinancialSettings(familyDoc) {
  const raw = familyDoc?.financialSettings || {};
  const bc = raw.balanceConfig || {};
  const excludedIds = Array.isArray(bc.excludedOpenFinanceAccountIds)
    ? Array.from(
        new Set(
          bc.excludedOpenFinanceAccountIds
            .map((id) => String(id || "").trim())
            .filter(Boolean)
        )
      )
    : [];
  return {
    savingsGoalPercent: Math.min(100, Math.max(0, round2(toNumber(raw.savingsGoalPercent, 20)))),
    monthlySpendingLimit: Math.max(0, round2(toNumber(raw.monthlySpendingLimit, 0))),
    balanceConfig: {
      includeWalletTransactions: bc.includeWalletTransactions !== false,
      includeCash: bc.includeCash !== false,
      includeAssets: Boolean(bc.includeAssets),
      includeBoxes: Boolean(bc.includeBoxes),
      includeOpenFinance: Boolean(bc.includeOpenFinance),
      excludedOpenFinanceAccountIds: excludedIds,
      initialAdjustment: round2(toNumber(bc.initialAdjustment, 0)),
    },
  };
}

function computeBalanceBreakdown({
  walletBalance,
  boxes,
  bankConnections,
  patrimonyItems,
  balanceConfig,
}) {
  const items = Array.isArray(patrimonyItems) ? patrimonyItems : [];

  const cashTotal = round2(
    items
      .filter((i) => i.kind === "cash" && i.includeInBalance !== false)
      .reduce((acc, i) => acc + toNumber(i.amount, 0), 0)
  );
  const assetsTotal = round2(
    items
      .filter((i) => i.kind === "asset" && i.includeInBalance !== false)
      .reduce((acc, i) => acc + toNumber(i.amount, 0), 0)
  );
  const adjustmentsItemsTotal = round2(
    items
      .filter((i) => i.kind === "adjustment" && i.includeInBalance !== false)
      .reduce((acc, i) => acc + toNumber(i.amount, 0), 0)
  );
  const initialAdjustment = round2(toNumber(balanceConfig?.initialAdjustment, 0));

  const boxesTotal = round2(
    (Array.isArray(boxes) ? boxes : []).reduce((acc, b) => acc + Math.max(toNumber(b.currentValue, 0), 0), 0)
  );

  const excludedSet = new Set(
    Array.isArray(balanceConfig?.excludedOpenFinanceAccountIds)
      ? balanceConfig.excludedOpenFinanceAccountIds.map((id) => String(id))
      : []
  );

  const openFinanceTotal = round2(
    (Array.isArray(bankConnections) ? bankConnections : []).reduce((connAcc, conn) => {
      const bankAccs = Array.isArray(conn.accounts) ? conn.accounts : [];
      const sum = bankAccs
        .filter(
          (a) =>
            a.type === "BANK" &&
            a.syncEnabled !== false &&
            !excludedSet.has(String(a.pluggyAccountId || ""))
        )
        .reduce((aAcc, a) => aAcc + toNumber(a.balance, 0), 0);
      return connAcc + sum;
    }, 0)
  );

  let composedBalance = round2(initialAdjustment + adjustmentsItemsTotal);
  if (balanceConfig.includeWalletTransactions) composedBalance = round2(composedBalance + walletBalance);
  if (balanceConfig.includeCash) composedBalance = round2(composedBalance + cashTotal);
  if (balanceConfig.includeAssets) composedBalance = round2(composedBalance + assetsTotal);
  if (balanceConfig.includeBoxes) composedBalance = round2(composedBalance + boxesTotal);
  if (balanceConfig.includeOpenFinance) composedBalance = round2(composedBalance + openFinanceTotal);

  return {
    walletBalance: round2(walletBalance),
    cashTotal,
    assetsTotal,
    boxesTotal,
    openFinanceTotal,
    initialAdjustment,
    adjustmentsTotal: adjustmentsItemsTotal,
    composedBalance,
  };
}


exports.summary = async (req, res, next) => {
  try {
    const now = new Date();
    const year = req.query.year ? Number(req.query.year) : now.getUTCFullYear();
    const month = req.query.month ? Number(req.query.month) : now.getUTCMonth() + 1;
    const tzOffset = req.query.tzOffset ?? 0;

    const range = getMonthRange(year, month, tzOffset);
    if (!range) {
      return res.status(400).json({ error: "Ano ou mês inválido" });
    }

    const familyObjectId = new mongoose.Types.ObjectId(req.familyId);
    const familyDoc = await Family.findById(familyObjectId).lean();
    const financialSettings = normalizeFinancialSettings(familyDoc);
    const excludedAccountIds = financialSettings.balanceConfig.excludedOpenFinanceAccountIds || [];
    const excludedSet = new Set(excludedAccountIds);

    const txBaseMatch = {
      familyId: familyObjectId,
      approvalStatus: { $ne: "pending" },
    };
    if (excludedAccountIds.length > 0) {
      txBaseMatch.pluggyAccountId = { $nin: excludedAccountIds };
    }

    const [
      txAggResult,
      pendingApprovalCount,
      rawBoxes,
      accounts,
      budgets,
      cards,
      cardPurchases,
      cardPayments,
      recurringIncomes,
      categories,
      bankConnections,
    ] = await Promise.all([
      Transaction.aggregate([
        { $match: txBaseMatch },
        {
          $facet: {
            monthTotals: [
              { $match: { date: { $gte: range.start, $lt: range.endExclusive } } },
              {
                $group: {
                  _id: "$type",
                  total: { $sum: "$value" },
                  count: { $sum: 1 },
                },
              },
            ],
            allPeriodTotals: [
              {
                $group: {
                  _id: "$type",
                  total: { $sum: "$value" },
                },
              },
            ],
            expensesByCategory: [
              {
                $match: {
                  type: "expense",
                  date: { $gte: range.start, $lt: range.endExclusive },
                },
              },
              {
                $group: {
                  _id: "$category",
                  total: { $sum: "$value" },
                  count: { $sum: 1 },
                },
              },
              { $sort: { total: -1 } },
            ],
            spendingProfile: [
              {
                $match: {
                  type: "expense",
                  date: { $gte: range.start, $lt: range.endExclusive },
                },
              },
              {
                $group: {
                  _id: { $ifNull: ["$group", "variable"] },
                  total: { $sum: "$value" },
                  count: { $sum: 1 },
                },
              },
            ],
            monthlyFlow: [
              {
                $group: {
                  _id: {
                    year: { $year: "$date" },
                    month: { $month: "$date" },
                    type: "$type",
                  },
                  total: { $sum: "$value" },
                },
              },
              { $sort: { "_id.year": 1, "_id.month": 1 } },
            ],
            latestTransactions: [
              { $sort: { date: -1, createdAt: -1 } },
              { $limit: 10 },
            ],
            monthTransactions: [
              { $match: { date: { $gte: range.start, $lt: range.endExclusive } } },
              { $sort: { date: -1, createdAt: -1 } },
            ],
          },
        },
      ]),
      Transaction.countDocuments({
        familyId: familyObjectId,
        approvalStatus: "pending",
      }),
      Box.find({ familyId: familyObjectId }).sort({ createdAt: 1 }),
      Account.find({ familyId: familyObjectId }).sort({ createdAt: -1 }).lean(),
      Budget.find({ familyId: familyObjectId }).sort({ category: 1 }).lean(),
      CreditCard.find({ familyId: familyObjectId }).sort({ createdAt: -1 }).lean(),
      CardPurchase.find({ familyId: familyObjectId }).lean(),
      CardInvoicePayment.find({ familyId: familyObjectId }).lean(),
      RecurringIncome.find({ familyId: familyObjectId, active: true }).lean(),
      Category.find({ $or: [{ isFixed: true }, { familyId: familyObjectId }] })
        .select("name type icon color isFixed")
        .lean(),
      BankConnection.find({ familyId: familyObjectId })
        .select("connectorName connectorColor connectorImageUrl accounts")
        .lean(),
    ]);

    const facet = txAggResult[0] || {};

    let income = 0;
    let expense = 0;
    for (const row of facet.monthTotals || []) {
      if (row._id === "income") income = round2(row.total);
      if (row._id === "expense") expense = round2(row.total);
    }

    let allIncome = 0;
    let allExpense = 0;
    for (const row of facet.allPeriodTotals || []) {
      if (row._id === "income") allIncome = round2(row.total);
      if (row._id === "expense") allExpense = round2(row.total);
    }

    const { serializeBox, applyAutomaticYield, resolveMarketCdiAnnualRate, normalizeInvestment } =
      boxController._helpers;

    const hasAutoCdiBoxes = rawBoxes.some((b) => {
      const inv = normalizeInvestment(b, b);
      return ["cdb_cdi", "lci_lca", "tesouro_selic", "poupanca"].includes(inv.investmentType) && inv.autoCdi;
    });

    let marketCdiAnnualRate = 0;
    let disableMarketFetch = false;
    if (hasAutoCdiBoxes) {
      const market = await resolveMarketCdiAnnualRate({ allowStale: true });
      marketCdiAnnualRate = market.annualRate > 0 ? market.annualRate : 0;
      disableMarketFetch = marketCdiAnnualRate <= 0;
    }

    const boxes = [];
    for (const box of rawBoxes) {
      const refreshed = await applyAutomaticYield(box, req, {
        marketCdiAnnualRate,
        disableMarketFetch,
      });
      boxes.push(serializeBox(refreshed || box));
    }

    const spentByCategory = new Map();
    for (const row of facet.expensesByCategory || []) {
      spentByCategory.set(String(row._id || "").trim().toLowerCase(), round2(row.total));
    }

    const budgetAlerts = [];
    const budgetStatuses = budgets.map((budget) => {
      const spent = spentByCategory.get(String(budget.category || "").trim().toLowerCase()) || 0;
      const limit = round2(budget.monthlyLimit);
      const percentUsed = limit > 0 ? round2((spent / limit) * 100) : 0;
      const threshold = Number(budget.alertThreshold || 80);
      const status =
        percentUsed >= 100 ? "exceeded" : percentUsed >= threshold ? "warning" : "ok";

      const item = {
        id: budget._id,
        category: budget.category,
        monthlyLimit: limit,
        alertThreshold: threshold,
        spent,
        remaining: round2(Math.max(limit - spent, 0)),
        percentUsed,
        status,
      };

      if (status !== "ok") {
        budgetAlerts.push(item);
      }
      return item;
    });

    const dueAlerts = buildDueAlerts(accounts, now);

    // Compute credit cards summary & include open/closed invoices due within 5 days or overdue
    const { buildInvoiceForMonth, computeUsedLimit, invoiceKey } = cardController._helpers;
    const purchasesByCard = new Map();
    for (const p of cardPurchases) {
      const key = String(p.cardId);
      if (!purchasesByCard.has(key)) purchasesByCard.set(key, []);
      purchasesByCard.get(key).push(p);
    }
    const paymentsByCard = new Map();
    for (const pay of cardPayments) {
      const key = String(pay.cardId);
      if (!paymentsByCard.has(key)) paymentsByCard.set(key, new Map());
      paymentsByCard.get(key).set(invoiceKey(pay.year, pay.month), pay);
    }

    let cardsTotalLimit = 0;
    let cardsTotalUsed = 0;
    let cardsMonthTotal = 0;
    for (const card of cards) {
      const key = String(card._id);
      const cPurchases = purchasesByCard.get(key) || [];
      const cPayments = paymentsByCard.get(key) || new Map();
      const used = computeUsedLimit(cPurchases, cPayments);
      const inv = buildInvoiceForMonth(card, cPurchases, cPayments, year, month, now);

      cardsTotalLimit = round2(cardsTotalLimit + round2(card.limit));
      cardsTotalUsed = round2(cardsTotalUsed + used);
      cardsMonthTotal = round2(cardsMonthTotal + inv.total);

      if (inv.remaining > 0 && (inv.status === "overdue" || (inv.daysUntilDue >= 0 && inv.daysUntilDue <= 5))) {
        const dueEntry = {
          id: card._id,
          name: `Fatura ${card.name}`,
          accountType: "credit_card",
          dueDate: inv.dueDate,
          daysUntilDue: inv.daysUntilDue,
          amount: inv.remaining,
          category: card.defaultCategory || "Cartão de Crédito",
        };
        if (inv.daysUntilDue < 0) dueAlerts.overdue.push(dueEntry);
        else dueAlerts.upcoming.push(dueEntry);
      }
    }
    dueAlerts.overdue.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
    dueAlerts.upcoming.sort((a, b) => a.daysUntilDue - b.daysUntilDue);

    const recurringMonthlyProjected = recurringIncomes.reduce((acc, item) => {
      const val = round2(item.amount);
      if (item.frequency === "weekly") return round2(acc + (val * 52) / 12);
      if (item.frequency === "biweekly") return round2(acc + (val * 26) / 12);
      if (item.frequency === "annual") return round2(acc + val / 12);
      return round2(acc + val);
    }, 0);

    const bankAccounts = [];
    for (const conn of bankConnections) {
      for (const acc of conn.accounts || []) {
        if (acc.type !== "BANK") continue;
        const inferred = pluggyService.inferInstitutionMeta(
          acc,
          conn.connectorName,
          conn.connectorColor
        );
        const pluggyId = String(acc.pluggyAccountId || "");
        bankAccounts.push({
          pluggyAccountId: pluggyId,
          connectionId: String(conn._id),
          name: acc.marketingName || acc.name || "Conta bancária",
          number: acc.number || "",
          subtype: acc.subtype || "",
          balance: round2(toNumber(acc.balance, 0)),
          syncEnabled: acc.syncEnabled !== false,
          includedInSummary: acc.syncEnabled !== false && !excludedSet.has(pluggyId),
          institutionName: acc.institutionName || inferred.name,
          institutionColor: acc.institutionColor || inferred.color,
          institutionImageUrl: acc.institutionImageUrl || "",
        });
      }
    }
    bankAccounts.sort((a, b) => b.balance - a.balance || a.institutionName.localeCompare(b.institutionName));

    const patrimonyItems = Array.isArray(familyDoc?.patrimonyItems) ? familyDoc.patrimonyItems : [];
    const walletBalance = round2(allIncome - allExpense);
    const balanceBreakdown = computeBalanceBreakdown({
      walletBalance,
      boxes,
      bankConnections,
      patrimonyItems,
      balanceConfig: financialSettings.balanceConfig,
    });

    return res.json({
      year,
      month,
      income,
      expense,
      balance: round2(income - expense),
      walletBalance,
      totalBalance: balanceBreakdown.composedBalance,
      balanceBreakdown,
      financialSettings,
      patrimonyItems,
      bankAccounts,
      pendingApprovalCount,
      categories,
      boxes,
      accounts,
      dueAlerts,
      budgets: budgetStatuses,
      budgetAlerts,
      cardsSummary: {
        cardsCount: cards.length,
        totalLimit: cardsTotalLimit,
        totalUsed: cardsTotalUsed,
        totalAvailable: round2(Math.max(cardsTotalLimit - cardsTotalUsed, 0)),
        monthInvoiceTotal: cardsMonthTotal,
      },
      recurringIncomesSummary: {
        activeCount: recurringIncomes.length,
        monthlyProjectedTotal: recurringMonthlyProjected,
      },
      latestTransactions: facet.latestTransactions || [],
      monthTransactions: facet.monthTransactions || [],
      expensesByCategory: (facet.expensesByCategory || []).map((row) => ({
        category: row._id || "Sem categoria",
        total: round2(row.total),
        count: row.count || 0,
      })),
      spendingProfile: (facet.spendingProfile || []).map((row) => ({
        group: row._id || "variable",
        total: round2(row.total),
        count: row.count || 0,
      })),
      monthlyFlow: (facet.monthlyFlow || []).map((row) => ({
        year: row._id.year,
        month: row._id.month,
        type: row._id.type,
        total: round2(row.total),
      })),
    });
  } catch (err) {
    return next(err);
  }
};

exports.updatePreferences = async (req, res, next) => {
  try {
    const family = await Family.findById(req.familyId);
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    const current = normalizeFinancialSettings(family);
    const nextSavings =
      req.body?.savingsGoalPercent !== undefined
        ? Math.min(100, Math.max(0, round2(toNumber(req.body.savingsGoalPercent, current.savingsGoalPercent))))
        : current.savingsGoalPercent;
    const nextLimit =
      req.body?.monthlySpendingLimit !== undefined
        ? Math.max(0, round2(toNumber(req.body.monthlySpendingLimit, current.monthlySpendingLimit)))
        : current.monthlySpendingLimit;

    const bcIn = req.body?.balanceConfig || {};
    const nextBalanceConfig = {
      includeWalletTransactions:
        bcIn.includeWalletTransactions !== undefined
          ? Boolean(bcIn.includeWalletTransactions)
          : current.balanceConfig.includeWalletTransactions,
      includeCash:
        bcIn.includeCash !== undefined ? Boolean(bcIn.includeCash) : current.balanceConfig.includeCash,
      includeAssets:
        bcIn.includeAssets !== undefined ? Boolean(bcIn.includeAssets) : current.balanceConfig.includeAssets,
      includeBoxes:
        bcIn.includeBoxes !== undefined ? Boolean(bcIn.includeBoxes) : current.balanceConfig.includeBoxes,
      includeOpenFinance:
        bcIn.includeOpenFinance !== undefined
          ? Boolean(bcIn.includeOpenFinance)
          : current.balanceConfig.includeOpenFinance,
      excludedOpenFinanceAccountIds:
        bcIn.excludedOpenFinanceAccountIds !== undefined
          ? Array.from(
              new Set(
                (Array.isArray(bcIn.excludedOpenFinanceAccountIds)
                  ? bcIn.excludedOpenFinanceAccountIds
                  : []
                )
                  .map((id) => String(id || "").trim())
                  .filter(Boolean)
              )
            )
          : current.balanceConfig.excludedOpenFinanceAccountIds,
      initialAdjustment:
        bcIn.initialAdjustment !== undefined
          ? round2(toNumber(bcIn.initialAdjustment, current.balanceConfig.initialAdjustment))
          : current.balanceConfig.initialAdjustment,
    };

    family.financialSettings = {
      savingsGoalPercent: nextSavings,
      monthlySpendingLimit: nextLimit,
      balanceConfig: nextBalanceConfig,
    };

    await family.save();
    return res.json({
      financialSettings: normalizeFinancialSettings(family),
    });
  } catch (err) {
    return next(err);
  }
};

exports.createPatrimonyItem = async (req, res, next) => {
  try {
    const family = await Family.findById(req.familyId);
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    family.patrimonyItems.push({
      name: req.body.name,
      kind: req.body.kind,
      amount: round2(toNumber(req.body.amount, 0)),
      includeInBalance: req.body.includeInBalance !== false,
      notes: req.body.notes || "",
      updatedAt: new Date(),
    });

    await family.save();
    const created = family.patrimonyItems[family.patrimonyItems.length - 1];
    return res.status(201).json({
      item: created,
      patrimonyItems: family.patrimonyItems,
    });
  } catch (err) {
    return next(err);
  }
};

exports.updatePatrimonyItem = async (req, res, next) => {
  try {
    const family = await Family.findById(req.familyId);
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    const item = family.patrimonyItems.id(req.params.itemId);
    if (!item) {
      return res.status(404).json({ error: "Item de patrimônio não encontrado" });
    }

    if (req.body.name !== undefined) item.name = req.body.name;
    if (req.body.kind !== undefined) item.kind = req.body.kind;
    if (req.body.amount !== undefined) item.amount = round2(toNumber(req.body.amount, item.amount));
    if (req.body.includeInBalance !== undefined) item.includeInBalance = Boolean(req.body.includeInBalance);
    if (req.body.notes !== undefined) item.notes = req.body.notes;
    item.updatedAt = new Date();

    await family.save();
    return res.json({
      item,
      patrimonyItems: family.patrimonyItems,
    });
  } catch (err) {
    return next(err);
  }
};

exports.deletePatrimonyItem = async (req, res, next) => {
  try {
    const family = await Family.findById(req.familyId);
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    const item = family.patrimonyItems.id(req.params.itemId);
    if (!item) {
      return res.status(404).json({ error: "Item de patrimônio não encontrado" });
    }

    item.deleteOne();
    await family.save();
    return res.json({
      ok: true,
      patrimonyItems: family.patrimonyItems,
    });
  } catch (err) {
    return next(err);
  }
};
