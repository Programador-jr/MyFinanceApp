const Transaction = require("../models/Transaction");
const Account = require("../models/Account");
const Budget = require("../models/Budget");
const Category = require("../models/Category");
const { findExistingCategory, cleanCategoryName, NAME_COLLATION } = require("../utils/categories");

exports.list = async (req, res, next) => {
  try {
    const categories = await Category.find({
      $or: [{ isFixed: true }, { familyId: req.familyId }],
    }).sort({ name: 1 });

    return res.json(categories);
  } catch (err) {
    return next(err);
  }
};

exports.create = async (req, res, next) => {
  try {
    const { type, icon, color } = req.body;
    const name = cleanCategoryName(req.body.name);

    const exists = await findExistingCategory(req.familyId, name);
    if (exists) {
      return res.status(400).json({ error: `Categoria já existe: ${exists.name}` });
    }

    const category = await Category.create({
      name,
      type,
      icon: icon || "fa-tag",
      color: color || "#3b82f6",
      familyId: req.familyId,
      isFixed: false,
    });

    return res.status(201).json(category);
  } catch (err) {
    return next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, type, icon, color } = req.body;

    const category = await Category.findOne({
      _id: id,
      familyId: req.familyId,
      isFixed: false,
    });

    if (!category) {
      return res.status(404).json({ error: "Categoria não encontrada" });
    }

    const previousName = category.name;
    const previousType = category.type;
    const nextType = type || previousType;

    if (name.toLowerCase() !== previousName.toLowerCase()) {
      const duplicate = await Category.findOne({
        _id: { $ne: category._id },
        name: cleanCategoryName(name),
        $or: [{ isFixed: true }, { familyId: req.familyId }],
      })
        .collation(NAME_COLLATION)
        .lean();

      if (duplicate) {
        return res.status(400).json({ error: "Já existe uma categoria com esse nome" });
      }
    }

    if (nextType !== previousType) {
      const [hasTransactions, hasAccounts] = await Promise.all([
        Transaction.exists({ familyId: req.familyId, category: previousName }),
        Account.exists({ familyId: req.familyId, category: previousName }),
      ]);

      if (hasTransactions || hasAccounts) {
        return res.status(400).json({
          error: "Não é possível alterar o tipo de uma categoria já vinculada a lançamentos ou contas",
        });
      }
    }

    category.name = name;
    category.type = nextType;
    if (icon) category.icon = icon;
    if (color) category.color = color;
    await category.save();

    if (name !== previousName) {
      await Promise.all([
        Transaction.updateMany(
          { familyId: req.familyId, category: previousName },
          { $set: { category: name } }
        ),
        Account.updateMany(
          { familyId: req.familyId, category: previousName },
          { $set: { category: name } }
        ),
        Budget.updateMany(
          { familyId: req.familyId, category: previousName },
          { $set: { category: name, updatedAt: new Date() } }
        ),
      ]);
    }

    return res.json(category);
  } catch (err) {
    return next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const { id } = req.params;

    const category = await Category.findOne({
      _id: id,
      familyId: req.familyId,
      isFixed: false,
    });

    if (!category) {
      return res.status(404).json({ error: "Categoria não encontrada" });
    }

    const [inTransactions, inAccounts, inBudgets] = await Promise.all([
      Transaction.exists({ familyId: req.familyId, category: category.name }),
      Account.exists({ familyId: req.familyId, category: category.name }),
      Budget.exists({ familyId: req.familyId, category: category.name }),
    ]);

    if (inTransactions || inAccounts || inBudgets) {
      return res.status(400).json({
        error: "Categoria em uso por lançamentos, contas ou orçamentos",
      });
    }

    await category.deleteOne();
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
};
