module.exports = (req, res, next) => {
  if (!req.familyId) {
    return res.status(403).json({
      error: "Você precisa pertencer a uma família para acessar este recurso",
    });
  }
  return next();
};
