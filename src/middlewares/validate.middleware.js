const LIST_LABELS = { transactions: "Lançamento" };

// Em listas (ex.: importação em lote), diz qual item tem o problema.
function describeIssue(issue, fallback) {
  const message = issue?.message || fallback;
  const path = Array.isArray(issue?.path) ? issue.path : [];
  const indexPos = path.findIndex((part) => typeof part === "number");
  if (indexPos < 0) return message;
  const label = LIST_LABELS[path[indexPos - 1]] || "Item";
  return `${label} ${path[indexPos] + 1}: ${message}`;
}

function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const issues = result.error?.issues || [];
      return res.status(400).json({ error: describeIssue(issues[0], "Dados inválidos") });
    }
    req.body = result.data;
    return next();
  };
}

function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const issues = result.error?.issues || [];
      const firstMsg = issues[0]?.message || "Parâmetros inválidos";
      return res.status(400).json({ error: firstMsg });
    }
    req.validatedQuery = result.data;
    return next();
  };
}

module.exports = {
  validateBody,
  validateQuery,
};
