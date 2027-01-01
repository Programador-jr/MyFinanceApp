const {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} = require("@aws-sdk/client-s3");
const crypto = require("crypto");

function getR2Config() {
  const accountId = String(process.env.R2_ACCOUNT_ID || "").trim();
  const accessKeyId = String(process.env.R2_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = String(process.env.R2_SECRET_ACCESS_KEY || "").trim();
  const bucket = String(process.env.R2_BUCKET_NAME || "").trim();
  const publicUrl = String(process.env.R2_PUBLIC_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const endpoint = String(
    process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "")
  ).trim();

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    publicUrl,
    endpoint,
  };
}

const AVATAR_PROXY_PREFIX = "/api/users/avatars/";

function isR2Configured() {
  const cfg = getR2Config();
  return Boolean(cfg.endpoint && cfg.accessKeyId && cfg.secretAccessKey && cfg.bucket);
}

// The S3 API endpoint (*.r2.cloudflarestorage.com) is private: browsers cannot load
// objects from it. Only a public bucket URL (r2.dev or custom domain) can be used directly.
function isPrivateStorageUrl(url) {
  try {
    return new URL(url).hostname.toLowerCase().endsWith(".r2.cloudflarestorage.com");
  } catch {
    return true;
  }
}

function hasUsablePublicUrl() {
  const { publicUrl } = getR2Config();
  return Boolean(publicUrl) && !isPrivateStorageUrl(publicUrl);
}

function buildAvatarUrl(key) {
  if (hasUsablePublicUrl()) return `${getR2Config().publicUrl}/${key}`;
  return `${AVATAR_PROXY_PREFIX}${key.replace(/^avatars\//, "")}`;
}

function getPublicUrlOrigin() {
  const { publicUrl } = getR2Config();
  if (!publicUrl || !hasUsablePublicUrl()) return null;
  try {
    const parsed = new URL(publicUrl);
    return parsed.protocol === "https:" ? parsed.origin : null;
  } catch {
    return null;
  }
}

function createR2Client() {
  const cfg = getR2Config();
  return new S3Client({
    region: "auto",
    endpoint: cfg.endpoint,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
}

async function uploadAvatarBuffer({ buffer, contentType, userId, ext }) {
  if (!isR2Configured()) {
    const err = new Error("O envio de fotos está indisponível no momento. Tente novamente mais tarde.");
    err.statusCode = 503;
    throw err;
  }

  const cfg = getR2Config();
  const client = createR2Client();
  const safeExt = String(ext || "webp").replace(/[^a-z0-9]/gi, "").toLowerCase() || "webp";
  const nonce = crypto.randomBytes(8).toString("hex");
  const key = `avatars/${String(userId)}/${Date.now()}-${nonce}.${safeExt}`;

  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType || "image/webp",
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return {
    key,
    url: buildAvatarUrl(key),
  };
}

function extractKeyFromPublicUrl(url) {
  if (!url) return null;
  const raw = String(url).trim().split("?")[0];

  if (raw.startsWith(AVATAR_PROXY_PREFIX)) {
    const rest = raw.slice(AVATAR_PROXY_PREFIX.length);
    return rest ? `avatars/${rest}` : null;
  }

  const { publicUrl, bucket } = getR2Config();
  if (publicUrl && raw.startsWith(`${publicUrl}/`)) {
    let key = raw.slice(publicUrl.length + 1);
    // Older uploads were saved with the private API endpoint, sometimes followed by the bucket name
    if (bucket && key.startsWith(`${bucket}/`)) key = key.slice(bucket.length + 1);
    return key || null;
  }

  const idx = raw.indexOf("/avatars/");
  if (idx !== -1 && isPrivateStorageUrl(raw)) return raw.slice(idx + 1);

  return null;
}

// Turns any stored avatar URL into one the browser can actually load
function toServableAvatarUrl(url) {
  if (!url || typeof url !== "string") return url || null;
  if (url.startsWith(AVATAR_PROXY_PREFIX)) {
    return hasUsablePublicUrl() ? buildAvatarUrl(extractKeyFromPublicUrl(url)) : url;
  }
  if (!isPrivateStorageUrl(url)) return url;
  const key = extractKeyFromPublicUrl(url);
  return key && key.startsWith("avatars/") ? buildAvatarUrl(key) : url;
}

async function getAvatarObject(key) {
  if (!isR2Configured()) return null;
  if (!/^avatars\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(key)) return null;
  const cfg = getR2Config();
  const client = createR2Client();
  try {
    return await client.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: key }));
  } catch (err) {
    if (err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404) return null;
    throw err;
  }
}

async function deleteObjectByUrl(url) {
  try {
    if (!isR2Configured()) return false;
    const key = extractKeyFromPublicUrl(url);
    if (!key) return false;

    const cfg = getR2Config();
    const client = createR2Client();
    await client.send(
      new DeleteObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
      })
    );
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  isR2Configured,
  getPublicUrlOrigin,
  uploadAvatarBuffer,
  deleteObjectByUrl,
  toServableAvatarUrl,
  getAvatarObject,
};
