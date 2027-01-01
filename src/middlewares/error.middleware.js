const multer = require("multer");

function errorMiddleware(err, req, res, next) {
  if (!err) return next();

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "Arquivo grande demais (máximo 5 MB)." });
    }
    return res.status(400).json({ error: "Não foi possível enviar o arquivo. Tente de novo." });
  }

  if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
    return res.status(err.statusCode).json({ error: err.message || "Requisição inválida" });
  }

  // Upstream/service errors (e.g. Pluggy) already carry a message safe to show to the person
  if ([502, 503, 504].includes(err.statusCode)) {
    console.warn(
      `UPSTREAM ERROR ${err.statusCode} on ${req.method} ${req.originalUrl}: ${err.message}`,
      err.details ? JSON.stringify(err.details) : ""
    );
    return res.status(err.statusCode).json({ error: err.message || "Serviço indisponível no momento" });
  }

  if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({ error: "Não foi possível ler os dados enviados. Tente de novo." });
  }

  if (err.name === "CastError") {
    return res.status(400).json({ error: "Item não encontrado. Atualize a página e tente de novo." });
  }

  if (err.name === "ValidationError") {
    const first = Object.values(err.errors || {})[0];
    return res.status(400).json({ error: first?.message || "Dados inválidos" });
  }

  if (err.code === 11000) {
    return res.status(409).json({ error: "Esse item já existe." });
  }

  console.error("UNHANDLED API ERROR:", err);
  return res.status(500).json({ error: "Algo deu errado do nosso lado. Tente de novo em instantes." });
}

module.exports = errorMiddleware;
