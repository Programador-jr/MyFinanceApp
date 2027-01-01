const Family = require("../models/Family");

module.exports = async (req, res, next) => {
  try {
    if (!req.familyId) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    const family = await Family.findById(req.familyId);
    if (!family) {
      return res.status(404).json({ error: "Família não encontrada" });
    }

    if (String(family.ownerId) !== String(req.userId)) {
      return res.status(403).json({ error: "Acesso restrito ao owner" });
    }

    req.family = family;
    return next();
  } catch (err) {
    return next(err);
  }
};
