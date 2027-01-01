const mongoose = require("mongoose");
const Budget = require("../models/Budget");
const Transaction = require("../models/Transaction");
const { getMonthRange } = require("../utils/dates");
const { round2 } = require("../utils/money");

exports.list = async (req, res, next) => {
  try {
    const budgets = await Budget.find({ familyId: req.familyId })
      .sort({ category: 1 })
      .lean();

    return res.json(budgets);
  } catch (err) {
    return next(err);
  }
};

exports.status = async (req, res, next) => {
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

    const [budgets, spentAgg] = await Promise.all([
      Budget.find({ familyId: familyObjectId }).sort({ category: 1 }).lean(),
      Transaction.aggregate([
        {
          $match: {
            familyId: familyObjectId,
            type: "expense",
            date: { $gte: range.start, $lt: range.endExclusive },
          },
        },
        {
          $group: {
            _id: "$category",
            spent: { $sum: "$value" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const spentByCategory = new Map();
    for (const item of spentAgg) {
      const key = String(item._id || "").trim().toLowerCase();
      spentByCategory.set(key, {
        spent: round2(item.spent),
        count: item.count || 0,
      });
    }

    let totalLimit = 0;
    let totalSpent = 0;
    let warningCount = 0;
    let exceededCount = 0;

    const items = budgets.map((budget) => {
      const key = String(budget.category || "").trim().toLowerCase();
      const stats = spentByCategory.get(key) || { spent: 0, count: 0 };
      const monthlyLimit = round2(budget.monthlyLimit);
      const spent = round2(stats.spent);
      const remaining = round2(Math.max(monthlyLimit - spent, 0));
      const exceededBy = round2(Math.max(spent - monthlyLimit, 0));
      const percentUsed = monthlyLimit > 0 ? round2((spent / monthlyLimit) * 100) : 0;
      const alertThreshold = Number(budget.alertThreshold || 80);

      let status = "ok";
      if (percentUsed >= 100) {
        status = "exceeded";
        exceededCount += 1;
      } else if (percentUsed >= alertThreshold) {
        status = "warning";
        warningCount += 1;
      }

      totalLimit = round2(totalLimit + monthlyLimit);
      totalSpent = round2(totalSpent + spent);

      return {
        ...budget,
        monthlyLimit,
        alertThreshold,
        spent,
        transactionsCount: stats.count,
        remaining,
        exceededBy,
        percentUsed,
        status,
      };
    });

    return res.json({
      year,
      month,
      items,
      summary: {
        totalLimit,
        totalSpent,
        totalRemaining: round2(Math.max(totalLimit - totalSpent, 0)),
        warningCount,
        exceededCount,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.create = async (req, res, next) => {
  try {
    const { category, monthlyLimit, alertThreshold } = req.body;

    const budget = await Budget.findOneAndUpdate(
      { familyId: req.familyId, category },
      {
        $set: {
          monthlyLimit: round2(monthlyLimit),
          alertThreshold: alertThreshold ?? 80,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          familyId: req.familyId,
          category,
          createdAt: new Date(),
        },
      },
      { returnDocument: "after", upsert: true, runValidators: true }
    );

    return res.status(201).json(budget);
  } catch (err) {
    return next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updates = { updatedAt: new Date() };

    if (req.body.category !== undefined) updates.category = req.body.category;
    if (req.body.monthlyLimit !== undefined) updates.monthlyLimit = round2(req.body.monthlyLimit);
    if (req.body.alertThreshold !== undefined) updates.alertThreshold = req.body.alertThreshold;

    const budget = await Budget.findOneAndUpdate(
      { _id: id, familyId: req.familyId },
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );

    if (!budget) {
      return res.status(404).json({ error: "Orçamento não encontrado" });
    }

    return res.json(budget);
  } catch (err) {
    return next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const { id } = req.params;
    const budget = await Budget.findOneAndDelete({
      _id: id,
      familyId: req.familyId,
    });

    if (!budget) {
      return res.status(404).json({ error: "Orçamento não encontrado" });
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
};
