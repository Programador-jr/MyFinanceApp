const { isValidObjectId } = require("../utils/dates");

function validateObjectId(paramName = "id") {
  return (req, res, next) => {
    const value = req.params?.[paramName];
    if (!isValidObjectId(value)) {
      return res.status(400).json({ error: "Item não encontrado. Atualize a página e tente de novo." });
    }
    return next();
  };
}

module.exports = validateObjectId;
