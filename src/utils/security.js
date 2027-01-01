const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { secret, expiresIn } = require("../config/jwt");

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken || "")).digest("hex");
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function validatePasswordPolicy(password) {
  const value = String(password || "");
  const hasMinLength = value.length >= 8;
  const hasMaxLength = value.length <= 128;
  const hasUpperCase = /[A-Z]/.test(value);
  const hasNumber = /\d/.test(value);

  return {
    hasMinLength,
    hasMaxLength,
    hasUpperCase,
    hasNumber,
    isValid: hasMinLength && hasMaxLength && hasUpperCase && hasNumber,
  };
}

function signAuthToken(user, familyRole = null) {
  if (!secret) {
    throw new Error("JWT_SECRET não configurado");
  }

  const payload = {
    id: String(user._id || user.id),
    familyId: user.familyId ? String(user.familyId) : null,
    familyRole: familyRole || user.familyRole || "member",
    tokenVersion: Number(user.tokenVersion || 0),
  };

  return jwt.sign(payload, secret, { expiresIn });
}

module.exports = {
  hashToken,
  normalizeEmail,
  escapeRegex,
  validatePasswordPolicy,
  signAuthToken,
};
