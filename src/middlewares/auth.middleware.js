const jwt = require("jsonwebtoken");
const { secret } = require("../config/jwt");
const User = require("../models/User");

module.exports = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Sua sessão terminou. Entre novamente." });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: "Sua sessão terminou. Entre novamente." });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, secret);
  } catch {
    return res.status(401).json({ error: "Sua sessão terminou. Entre novamente." });
  }

  try {
    const user = await User.findById(decoded.id)
      .select("_id familyId familyRole tokenVersion")
      .lean();

    if (!user) {
      return res.status(401).json({ error: "Sessão inválida" });
    }

    const tokenVersionInJwt = Number(decoded.tokenVersion ?? 0);
    const currentTokenVersion = Number(user.tokenVersion ?? 0);
    if (tokenVersionInJwt !== currentTokenVersion) {
      return res.status(401).json({ error: "Sessão revogada. Faça login novamente." });
    }

    req.userId = String(user._id);
    req.familyId = user.familyId ? String(user.familyId) : null;
    req.familyRole = user.familyRole || "member";
    return next();
  } catch (err) {
    console.error("AUTH MIDDLEWARE DB ERROR:", err);
    return res.status(500).json({ error: "Erro ao validar sessão" });
  }
};
