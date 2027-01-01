const multer = require("multer");

const ALLOWED_MIME_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

function fileFilter(req, file, cb) {
  const mime = String(file?.mimetype || "").toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    const err = new Error("Formato inválido. Envie apenas JPG, PNG ou WEBP.");
    err.statusCode = 400;
    return cb(err);
  }
  return cb(null, true);
}

const uploadAvatar = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
});

uploadAvatar.ALLOWED_MIME_TYPES = ALLOWED_MIME_TYPES;

module.exports = uploadAvatar;
