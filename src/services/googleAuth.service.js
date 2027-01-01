const crypto = require("crypto");

const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const ALLOWED_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const CLOCK_SKEW_SECONDS = 30;
const MIN_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;

let cachedJwks = null;
let cachedJwksExpiresAt = 0;
let customVerifierForTests = null;
let customAccessTokenVerifierForTests = null;

function getGoogleClientId() {
  return String(process.env.GOOGLE_CLIENT_ID || "").trim();
}

function isGoogleAuthConfigured() {
  return Boolean(getGoogleClientId());
}

function decodeBase64UrlJson(segment) {
  const normalized = String(segment || "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const raw = Buffer.from(padded, "base64").toString("utf8");
  return JSON.parse(raw);
}

function decodeBase64UrlBuffer(segment) {
  const normalized = String(segment || "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  return Buffer.from(padded, "base64");
}

function parseMaxAgeMs(cacheControlHeader) {
  const match = String(cacheControlHeader || "").match(/max-age=(\d+)/i);
  if (!match) return DEFAULT_CACHE_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_CACHE_TTL_MS;
  return Math.max(MIN_CACHE_TTL_MS, seconds * 1000);
}

async function fetchGoogleJwks(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && now < cachedJwksExpiresAt) {
    return cachedJwks;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(GOOGLE_JWKS_URL, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Falha ao consultar chaves públicas do Google (${response.status})`);
    }

    const body = await response.json();
    const keys = Array.isArray(body?.keys) ? body.keys : [];
    if (!keys.length) {
      throw new Error("Resposta de chaves públicas do Google inválida");
    }

    cachedJwks = keys;
    cachedJwksExpiresAt = now + parseMaxAgeMs(response.headers.get("cache-control"));
    return keys;
  } finally {
    clearTimeout(timer);
  }
}

async function findKeyByKid(kid, jwksProvider) {
  const provider = typeof jwksProvider === "function" ? jwksProvider : fetchGoogleJwks;
  let keys = await provider(false);
  let match = keys.find((item) => item && item.kid === kid && item.kty === "RSA");
  if (!match) {
    keys = await provider(true);
    match = keys.find((item) => item && item.kid === kid && item.kty === "RSA");
  }
  return match || null;
}

function makeAuthError(message, statusCode = 401) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

async function verifyGoogleIdToken(idToken, options = {}) {
  const expectedClientId = String(options.clientId || getGoogleClientId()).trim();
  if (!expectedClientId) {
    throw makeAuthError("Login com Google não está configurado no momento.", 503);
  }

  if (typeof customVerifierForTests === "function") {
    return customVerifierForTests(idToken, expectedClientId);
  }

  const rawToken = String(idToken || "").trim();
  const parts = rawToken.split(".");
  if (parts.length !== 3) {
    throw makeAuthError("Token do Google inválido.", 401);
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  let header;
  let payload;
  try {
    header = decodeBase64UrlJson(headerPart);
    payload = decodeBase64UrlJson(payloadPart);
  } catch {
    throw makeAuthError("Token do Google malformado.", 401);
  }

  if (header?.alg !== "RS256" || !header?.kid) {
    throw makeAuthError("Assinatura do token do Google não suportada.", 401);
  }

  const jwk = await findKeyByKid(header.kid, options.jwksProvider);
  if (!jwk) {
    throw makeAuthError("Chave de verificação do Google não encontrada.", 401);
  }

  let signatureValid = false;
  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${headerPart}.${payloadPart}`);
    verifier.end();
    signatureValid = verifier.verify(publicKey, decodeBase64UrlBuffer(signaturePart));
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    throw makeAuthError("Assinatura do token do Google inválida.", 401);
  }

  if (!ALLOWED_ISSUERS.has(String(payload?.iss || ""))) {
    throw makeAuthError("Emissor do token do Google inválido.", 401);
  }

  const audience = payload?.aud;
  const audMatches = Array.isArray(audience)
    ? audience.includes(expectedClientId)
    : String(audience || "") === expectedClientId;
  if (!audMatches) {
    throw makeAuthError("Token do Google não pertence a este aplicativo.", 401);
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload?.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < nowSeconds) {
    throw makeAuthError("Sessão do Google expirada. Tente novamente.", 401);
  }

  if (typeof payload?.nbf === "number" && payload.nbf - CLOCK_SKEW_SECONDS > nowSeconds) {
    throw makeAuthError("Token do Google ainda não está válido.", 401);
  }

  const sub = String(payload?.sub || "").trim();
  const email = String(payload?.email || "").trim().toLowerCase();
  const emailVerified = payload?.email_verified === true || payload?.email_verified === "true";

  if (!sub || !email) {
    throw makeAuthError("Conta do Google sem identificação ou e-mail.", 401);
  }

  if (!emailVerified) {
    throw makeAuthError("Seu e-mail do Google precisa estar verificado para continuar.", 401);
  }

  const rawPicture = String(payload?.picture || "").trim();
  const safePicture = /^https:\/\/[^\s]+$/i.test(rawPicture) ? rawPicture : null;

  return {
    sub,
    email,
    emailVerified: true,
    name: String(payload?.name || "").trim(),
    givenName: String(payload?.given_name || "").trim(),
    picture: safePicture,
  };
}

function __setTokenVerifierForTests(fn) {
  customVerifierForTests = typeof fn === "function" ? fn : null;
}

function __setAccessTokenVerifierForTests(fn) {
  customAccessTokenVerifierForTests = typeof fn === "function" ? fn : null;
}

function __clearJwksCacheForTests() {
  cachedJwks = null;
  cachedJwksExpiresAt = 0;
}

async function verifyGoogleAccessToken(accessToken, options = {}) {
  const expectedClientId = String(options.clientId || getGoogleClientId()).trim();
  if (!expectedClientId) {
    throw makeAuthError("Login com Google não está configurado no momento.", 503);
  }

  if (typeof customAccessTokenVerifierForTests === "function") {
    return customAccessTokenVerifierForTests(accessToken, expectedClientId);
  }

  const rawToken = String(accessToken || "").trim();
  if (rawToken.length < 20) {
    throw makeAuthError("Token de acesso do Google inválido.", 401);
  }

  const fetchImpl = typeof options.fetchFn === "function" ? options.fetchFn : fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const tokenInfoRes = await fetchImpl(GOOGLE_TOKENINFO_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({ access_token: rawToken }).toString(),
      signal: controller.signal,
    });

    if (!tokenInfoRes.ok) {
      throw makeAuthError("Sessão do Google inválida ou expirada. Tente novamente.", 401);
    }

    const tokenInfo = await tokenInfoRes.json();
    const aud = String(tokenInfo?.aud || "").trim();
    const azp = String(tokenInfo?.azp || "").trim();
    if (aud !== expectedClientId && azp !== expectedClientId) {
      throw makeAuthError("Token do Google não pertence a este aplicativo.", 401);
    }

    const expiresIn = Number(tokenInfo?.expires_in);
    if (Number.isFinite(expiresIn) && expiresIn <= 0) {
      throw makeAuthError("Sessão do Google expirada. Tente novamente.", 401);
    }

    const userInfoRes = await fetchImpl(GOOGLE_USERINFO_URL, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${rawToken}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!userInfoRes.ok) {
      throw makeAuthError("Não foi possível ler seu perfil do Google. Tente novamente.", 401);
    }

    const userInfo = await userInfoRes.json();
    const sub = String(userInfo?.sub || tokenInfo?.sub || "").trim();
    if (tokenInfo?.sub && userInfo?.sub && String(tokenInfo.sub) !== String(userInfo.sub)) {
      throw makeAuthError("Identidade do Google inconsistente.", 401);
    }

    const email = String(userInfo?.email || tokenInfo?.email || "").trim().toLowerCase();
    const emailVerified =
      userInfo?.email_verified === true ||
      userInfo?.email_verified === "true" ||
      tokenInfo?.email_verified === true ||
      tokenInfo?.email_verified === "true";

    if (!sub || !email) {
      throw makeAuthError("Conta do Google sem identificação ou e-mail.", 401);
    }

    if (!emailVerified) {
      throw makeAuthError("Seu e-mail do Google precisa estar verificado para continuar.", 401);
    }

    const rawPicture = String(userInfo?.picture || "").trim();
    const safePicture = /^https:\/\/[^\s]+$/i.test(rawPicture) ? rawPicture : null;

    return {
      sub,
      email,
      emailVerified: true,
      name: String(userInfo?.name || "").trim(),
      givenName: String(userInfo?.given_name || "").trim(),
      picture: safePicture,
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  getGoogleClientId,
  isGoogleAuthConfigured,
  verifyGoogleIdToken,
  verifyGoogleAccessToken,
  __setTokenVerifierForTests,
  __setAccessTokenVerifierForTests,
  __clearJwksCacheForTests,
};
