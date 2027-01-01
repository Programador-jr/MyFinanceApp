const express = require("express");
const path = require("path");
const fs = require("fs");
const cors = require("cors");
const helmet = require("helmet");

const apiRouter = require("./routes");
const errorMiddleware = require("./middlewares/error.middleware");
const { isDevDemoEnabled } = require("./utils/devDemoSeed");

const app = express();
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const PROFILE_COLORS_FILE = path.join(ROOT_DIR, "profile-colors.json");

const DEFAULT_PROFILE_COLORS = {
  default: "blue",
  colors: [
    { key: "blue", label: "Azul", hex: "#3b82f6" },
    { key: "purple", label: "Roxo", hex: "#4a24a3" },
    { key: "yellow", label: "Amarelo", hex: "#f59e0b" },
    { key: "red", label: "Vermelho", hex: "#ef4444" },
  ],
};

app.set("trust proxy", 1);
app.disable("x-powered-by");

function resolveClientApiUrl() {
  const raw = String(process.env.API_URL || "").trim();
  if (!raw) return "/api";
  return raw.replace(/\/+$/, "");
}

function getConnectSrcList() {
  const sources = [
    "'self'",
    "https://cdn.jsdelivr.net",
    "https://*.pluggy.ai",
    "https://accounts.google.com",
  ];
  const rawApiUrl = resolveClientApiUrl();
  if (/^https?:\/\//i.test(rawApiUrl)) {
    try {
      sources.push(new URL(rawApiUrl).origin);
    } catch {
      // ignore invalid URL
    }
  }
  return sources;
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://cdn.jsdelivr.net",
          "https://cdn.pluggy.ai",
          "https://accounts.google.com",
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://cdn.jsdelivr.net",
          "https://cdnjs.cloudflare.com",
          "https://fonts.googleapis.com",
          "https://accounts.google.com",
        ],
        fontSrc: [
          "'self'",
          "https://cdnjs.cloudflare.com",
          "https://cdn.jsdelivr.net",
          "https://fonts.gstatic.com",
          "data:",
        ],
        imgSrc: [
          "'self'",
          "data:",
          "blob:",
          "https://*.r2.dev",
          "https://*.r2.cloudflarestorage.com",
          ...(process.env.R2_PUBLIC_URL
            ? (() => {
                try {
                  const u = new URL(process.env.R2_PUBLIC_URL);
                  return u.protocol === "https:" ? [u.origin] : [];
                } catch {
                  return [];
                }
              })()
            : []),
          "https://cdn.pluggy.ai",
          "https://*.pluggy.ai",
          "https://lh3.googleusercontent.com",
          "https://*.googleusercontent.com",
        ],
        frameSrc: [
          "'self'",
          "https://connect.pluggy.ai",
          "https://*.pluggy.ai",
          "https://accounts.google.com",
        ],
        connectSrc: getConnectSrcList(),
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
      },
    },
  })
);

function buildAllowedOrigins() {
  const configured = [
    ...(process.env.CORS_ORIGINS || "").split(","),
    process.env.FRONT_URL || "",
  ]
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return new Set(configured);
}

const allowedOrigins = buildAllowedOrigins();

app.use("/api", (req, res, next) => {
  const requestHost = String(req.get("host") || "").trim().toLowerCase();

  return cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");

      // Always allow same-host requests (localhost:PORT or dynamic LAN IP:PORT)
      try {
        const originHost = new URL(normalized).host.toLowerCase();
        if (requestHost && originHost === requestHost) {
          return callback(null, true);
        }
      } catch {
        // fall through to allowlist check
      }

      if (allowedOrigins.size === 0) {
        return callback(null, true);
      }

      if (allowedOrigins.has("*") || allowedOrigins.has(normalized)) {
        return callback(null, true);
      }

      const err = new Error("Origem não permitida pelo CORS");
      err.statusCode = 403;
      return callback(err);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })(req, res, next);
});

app.use(
  express.json({
    limit: "256kb",
    verify: (req, res, buf) => {
      if (buf && buf.length) {
        req.rawBody = buf.toString("utf8");
      }
    },
  })
);

function sanitizeProfileColorsConfig(raw) {
  if (!raw || typeof raw !== "object") return DEFAULT_PROFILE_COLORS;

  const inputColors = Array.isArray(raw.colors) ? raw.colors : [];
  const normalizedColors = inputColors
    .map((item) => {
      const key = String(item?.key || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
      const hex = String(item?.hex || "").trim();
      const label = String(item?.label || "").trim();
      if (!key || !/^#([0-9a-fA-F]{6})$/.test(hex)) return null;
      return { key, hex, label: label || hex };
    })
    .filter(Boolean);

  if (!normalizedColors.length) return DEFAULT_PROFILE_COLORS;

  const defaultKeyRaw = String(raw.default || "").trim().toLowerCase();
  const defaultKey = normalizedColors.some((color) => color.key === defaultKeyRaw)
    ? defaultKeyRaw
    : normalizedColors[0].key;

  return { default: defaultKey, colors: normalizedColors };
}

function loadProfileColorsConfig() {
  try {
    const raw = fs.readFileSync(PROFILE_COLORS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return sanitizeProfileColorsConfig(parsed);
  } catch {
    return DEFAULT_PROFILE_COLORS;
  }
}

// Runtime frontend config (defaults to same-origin /api)
app.get("/config.js", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.type("application/javascript");
  const profileColors = loadProfileColorsConfig();
  const apiUrl = resolveClientApiUrl();
  const devDemo = isDevDemoEnabled();
  const googleClientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  res.send(
    `window.__API_URL__ = ${JSON.stringify(apiUrl)};\n` +
      `window.__MF_PROFILE_COLORS = ${JSON.stringify(profileColors)};\n` +
      `window.__MF_DEV_DEMO__ = ${JSON.stringify(devDemo)};\n` +
      `window.__MF_GOOGLE_CLIENT_ID__ = ${JSON.stringify(googleClientId)};`
  );
});

app.get("/config.json", (req, res) => {
  res.set("Cache-Control", "no-store");
  const googleClientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  res.json({
    apiUrl: resolveClientApiUrl(),
    devDemo: isDevDemoEnabled(),
    googleAuthEnabled: Boolean(googleClientId),
  });
});

// Unified REST API mounted at /api
app.use("/api", apiRouter);

// Legacy uploads directory (if present)
app.use("/uploads", express.static(path.join(ROOT_DIR, "uploads")));

// Frontend static assets & HTML pages
app.use(
  express.static(PUBLIC_DIR, {
    setHeaders(res, filePath) {
      // The app shell and service worker must always be revalidated (avoid stale copies at the CDN)
      if (/(\.html|[\\/]sw\.js)$/i.test(filePath)) {
        res.setHeader("Cache-Control", "no-cache");
      } else if (/\.(css|js)$/i.test(filePath)) {
        // Always check for a newer version (cheap when nothing changed)
        res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
      }
    },
  })
);

app.get("/", (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

// Error middleware (handles API JSON errors cleanly)
app.use(errorMiddleware);

module.exports = app;
