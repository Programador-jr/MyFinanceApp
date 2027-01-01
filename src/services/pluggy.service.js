const crypto = require("crypto");

const DEFAULT_PLUGGY_API_URL = "https://api.pluggy.ai";
const PLUGGY_WIDGET_CDN_URL = "https://cdn.pluggy.ai/pluggy-connect/v2.10.0/pluggy-connect.js";
// Free personal plan ("Meu Pluggy"): banks are linked inside Meu Pluggy and reach the app through this connector
const MEU_PLUGGY_CONNECTOR_ID = 200;
const API_KEY_TTL_MS = 105 * 60 * 1000; // Pluggy API key lasts 2h; refresh after 105m
const DEFAULT_TIMEOUT_MS = 15000;

let cachedAuth = {
  apiKey: "",
  expiresAt: 0,
  clientId: "",
  baseUrl: "",
};
let inflightAuth = null;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Env values pasted into hosting panels often keep quotes, spaces or a "KEY=" prefix
function cleanEnvValue(raw, key) {
  let v = String(raw || "").trim();
  if (key && v.toUpperCase().startsWith(`${key}=`)) v = v.slice(key.length + 1).trim();
  if (v.length >= 2 && /^(["'`]).*\1$/.test(v)) v = v.slice(1, -1).trim();
  return v;
}

let warnedInvalidClientId = false;

function getConfig() {
  const clientId = cleanEnvValue(process.env.PLUGGY_CLIENT_ID, "PLUGGY_CLIENT_ID");
  const clientSecret = cleanEnvValue(process.env.PLUGGY_CLIENT_SECRET, "PLUGGY_CLIENT_SECRET");
  const clientIdValid = !clientId || UUID_RE.test(clientId);
  if (clientId && !clientIdValid && !warnedInvalidClientId) {
    warnedInvalidClientId = true;
    console.error(
      `[pluggy] PLUGGY_CLIENT_ID inválido: a Pluggy exige um UUID (36 caracteres, ex. xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx). ` +
        `Valor recebido tem ${clientId.length} caracteres. Copie o Client ID em dashboard.pluggy.ai → Applications.`
    );
  }
  const staticConnectToken = String(
    process.env.PLUGGY_CONNECT_TOKEN || process.env.CONNECT_TOKEN || ""
  ).trim();
  const webhookSecret = String(process.env.PLUGGY_WEBHOOK_SECRET || "").trim();
  const webhookUrl = String(process.env.PLUGGY_WEBHOOK_URL || "").trim();
  const baseUrl = String(process.env.PLUGGY_API_URL || DEFAULT_PLUGGY_API_URL)
    .trim()
    .replace(/\/+$/, "");
  // "personal" = free Meu Pluggy plan (only the account holder's own banks); "business" = paid plan
  const plan = String(process.env.PLUGGY_PLAN || "personal").trim().toLowerCase() === "business" ? "business" : "personal";
  const personalPlan = plan === "personal";
  const includeSandbox =
    !personalPlan &&
    String(process.env.PLUGGY_INCLUDE_SANDBOX || "false")
      .trim()
      .toLowerCase() === "true";
  const connectorIds = personalPlan ? [MEU_PLUGGY_CONNECTOR_ID] : null;
  // Free plan: let every family member link their own Meu Pluggy account (household use).
  // Set PLUGGY_FAMILY_LINKING=false to go back to owner-only linking.
  const familyLinking =
    String(process.env.PLUGGY_FAMILY_LINKING || "true").trim().toLowerCase() !== "false";

  return {
    clientId,
    clientSecret,
    staticConnectToken,
    webhookSecret,
    webhookUrl,
    baseUrl,
    includeSandbox,
    plan,
    personalPlan,
    familyLinking,
    connectorIds,
    widgetUrl: PLUGGY_WIDGET_CDN_URL,
    configured: Boolean(clientId && clientSecret && clientIdValid),
    clientIdValid,
    canOpenConnectWidget: Boolean((clientId && clientSecret && clientIdValid) || staticConnectToken),
  };
}

function isJwtExpired(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return false;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (!payload || typeof payload.exp !== "number") return false;
    return Date.now() >= payload.exp * 1000 - 15000;
  } catch {
    return false;
  }
}

function isConfigured() {
  return getConfig().configured;
}

function resetAuthCache() {
  cachedAuth = { apiKey: "", expiresAt: 0, clientId: "", baseUrl: "" };
  inflightAuth = null;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function createPluggyError(message, statusCode = 502, details = null) {
  const err = new Error(message);
  // A 401/403 from Pluggy is about our credentials, not the person's login: the app treats
  // any 401 as an expired session and logs out, so report these as an upstream failure
  err.statusCode = statusCode === 401 || statusCode === 403 ? 502 : statusCode;
  err.isPluggyError = true;
  if (details) err.details = details;
  return err;
}

async function getApiKey(forceRefresh = false) {
  const cfg = getConfig();
  if (!cfg.configured) {
    throw createPluggyError(
      "A conexão automática com bancos ainda não está disponível. Tente novamente mais tarde.",
      503
    );
  }

  const now = Date.now();
  if (
    !forceRefresh &&
    cachedAuth.apiKey &&
    cachedAuth.expiresAt > now &&
    cachedAuth.clientId === cfg.clientId &&
    cachedAuth.baseUrl === cfg.baseUrl
  ) {
    return cachedAuth.apiKey;
  }

  if (inflightAuth && !forceRefresh) {
    return inflightAuth;
  }

  inflightAuth = (async () => {
    try {
      const res = await fetchWithTimeout(`${cfg.baseUrl}/auth`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          clientId: cfg.clientId,
          clientSecret: cfg.clientSecret,
        }),
      });

      const body = await parseJsonSafe(res);
      if (!res.ok || !body?.apiKey) {
        console.error(
          `[pluggy] Falha ao autenticar (HTTP ${res.status}): ${body?.message || "sem mensagem"}. ` +
            "Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no servidor."
        );
        const msg = "Não foi possível conectar ao serviço do banco. Tente novamente mais tarde.";
        throw createPluggyError(msg, 502, body);
      }

      cachedAuth = {
        apiKey: String(body.apiKey),
        expiresAt: Date.now() + API_KEY_TTL_MS,
        clientId: cfg.clientId,
        baseUrl: cfg.baseUrl,
      };
      return cachedAuth.apiKey;
    } finally {
      inflightAuth = null;
    }
  })();

  return inflightAuth;
}

async function pluggyRequest(path, { method = "GET", body = null, query = null, retryAuth = true } = {}) {
  const cfg = getConfig();
  const apiKey = await getApiKey(false);

  const url = new URL(`${cfg.baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
  if (query && typeof query === "object") {
    for (const [key, val] of Object.entries(query)) {
      if (val !== undefined && val !== null && val !== "") {
        url.searchParams.set(key, String(val));
      }
    }
  }

  const headers = {
    Accept: "application/json",
    "X-API-KEY": apiKey,
  };
  const fetchOptions = { method, headers };
  if (body !== null && body !== undefined) {
    headers["Content-Type"] = "application/json";
    fetchOptions.body = JSON.stringify(body);
  }

  const res = await fetchWithTimeout(url.toString(), fetchOptions);

  if (res.status === 401 && retryAuth) {
    resetAuthCache();
    return pluggyRequest(path, { method, body, query, retryAuth: false });
  }

  const data = await parseJsonSafe(res);
  if (!res.ok) {
    // Detalhes técnicos ficam em `details`; a pessoa vê só uma mensagem simples
    const message = "Não foi possível falar com o banco agora. Tente novamente mais tarde.";
    throw createPluggyError(message, res.status >= 400 && res.status < 500 ? res.status : 502, data);
  }

  return data;
}

async function createConnectToken({ clientUserId, itemId = null, webhookUrl = null, oauthRedirectUri = null } = {}) {
  const cfg = getConfig();

  // Preferred flow: always mint a fresh 30-min Connect Token via Pluggy API using Client ID + Secret
  if (cfg.configured) {
    const options = {};
    if (clientUserId) options.clientUserId = String(clientUserId);
    // Com segredo configurado o webhook global (POST /webhooks, ver ensureWebhook)
    // entrega os eventos com o cabeçalho secreto. O webhookUrl do Connect Token
    // não envia cabeçalhos próprios e seria recusado, então só é usado sem segredo.
    const resolvedWebhook = webhookUrl || (cfg.webhookSecret ? "" : cfg.webhookUrl);
    if (resolvedWebhook) options.webhookUrl = resolvedWebhook;
    if (oauthRedirectUri) options.oauthRedirectUri = oauthRedirectUri;

    const payload = { options };
    if (itemId) payload.itemId = String(itemId);

    const data = await pluggyRequest("/connect_token", {
      method: "POST",
      body: payload,
    });

    if (!data?.accessToken) {
      throw createPluggyError("Não foi possível abrir a conexão com o banco. Tente novamente mais tarde.", 502);
    }

    return {
      accessToken: data.accessToken,
      connectToken: data.accessToken,
      source: "dynamic",
    };
  }

  // Fallback flow: allow static CONNECT_TOKEN / PLUGGY_CONNECT_TOKEN from .env when valid
  if (cfg.staticConnectToken) {
    if (isJwtExpired(cfg.staticConnectToken)) {
      throw createPluggyError(
        "A conexão com bancos expirou. Tente novamente mais tarde.",
        503
      );
    }
    return {
      accessToken: cfg.staticConnectToken,
      connectToken: cfg.staticConnectToken,
      source: "env",
    };
  }

  throw createPluggyError(
    "A conexão automática com bancos ainda não está disponível. Tente novamente mais tarde.",
    503
  );
}

async function getItem(itemId) {
  return pluggyRequest(`/items/${encodeURIComponent(itemId)}`);
}

async function triggerItemUpdate(itemId) {
  return pluggyRequest(`/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    body: {},
  });
}

async function deleteItem(itemId) {
  return pluggyRequest(`/items/${encodeURIComponent(itemId)}`, {
    method: "DELETE",
  });
}

async function listAccounts(itemId) {
  const data = await pluggyRequest("/accounts", {
    query: { itemId },
  });
  return Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : [];
}

function resolveNextTransactionsPath(nextValue, baseParams) {
  if (!nextValue) return null;
  const raw = String(nextValue).trim();
  if (!raw) return null;

  if (raw.startsWith("?")) {
    const params = new URLSearchParams(raw.slice(1));
    if (baseParams.accountId && !params.has("accountId")) params.set("accountId", String(baseParams.accountId));
    if (baseParams.dateFrom && !params.has("dateFrom")) params.set("dateFrom", String(baseParams.dateFrom));
    if (baseParams.dateTo && !params.has("dateTo")) params.set("dateTo", String(baseParams.dateTo));
    return `/v2/transactions?${params.toString()}`;
  }
  if (raw.startsWith("/")) {
    return raw;
  }
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      return null;
    }
  }

  // Fallback if an opaque cursor token is ever returned without query prefix
  const params = new URLSearchParams();
  if (baseParams.accountId) params.set("accountId", String(baseParams.accountId));
  if (baseParams.dateFrom) params.set("dateFrom", String(baseParams.dateFrom));
  if (baseParams.dateTo) params.set("dateTo", String(baseParams.dateTo));
  params.set("after", raw);
  return `/v2/transactions?${params.toString()}`;
}

async function listTransactions(
  accountId,
  { dateFrom, dateTo, from, to, maxPages = 20 } = {}
) {
  const resolvedFrom = dateFrom || from;
  const resolvedTo = dateTo || to;
  const baseParams = {
    accountId,
    dateFrom: resolvedFrom,
    dateTo: resolvedTo,
  };

  const all = [];
  const seenNext = new Set();
  let pageCount = 0;
  let nextPath = null;

  while (pageCount < maxPages) {
    const data = nextPath
      ? await pluggyRequest(nextPath)
      : await pluggyRequest("/v2/transactions", { query: baseParams });

    const results = Array.isArray(data?.results) ? data.results : [];
    all.push(...results);
    pageCount += 1;

    const candidate = resolveNextTransactionsPath(
      data?.next ?? data?.nextCursor ?? null,
      baseParams
    );
    if (!candidate || seenNext.has(candidate)) {
      break;
    }
    seenNext.add(candidate);
    nextPath = candidate;
  }

  return all;
}

async function listInvestments(itemId, { maxPages = 10 } = {}) {
  if (!itemId) return [];
  const all = [];
  let page = 1;
  try {
    while (page <= maxPages) {
      const data = await pluggyRequest("/investments", {
        query: { itemId, page },
      });
      const results = Array.isArray(data?.results)
        ? data.results
        : Array.isArray(data)
          ? data
          : [];
      all.push(...results);
      const totalPages = Number(data?.totalPages || 1);
      if (!Number.isFinite(totalPages) || page >= totalPages || results.length === 0) {
        break;
      }
      page += 1;
    }
  } catch (err) {
    const code = Number(err?.statusCode || 0);
    if ([400, 403, 404, 501].includes(code)) {
      return [];
    }
    throw err;
  }
  return all;
}

const KNOWN_INSTITUTIONS = [
  { match: /(banco\s*do\s*brasil|ourocard|\bbb\b)/i, name: "Banco do Brasil", codes: [1], color: "#F8D117" },
  { match: /(pic\s*pay|picpay)/i, name: "PicPay", codes: [380], color: "#21C25E" },
  { match: /(nubank|nu\s*pagamentos|\bnu\s+conta|\bultravioleta\b)/i, name: "Nubank", codes: [260], color: "#820AD1" },
  { match: /(banco\s*inter|\binter\b)/i, name: "Inter", codes: [77], color: "#FF7A00" },
  { match: /(ita[uú]|uniclass|personnalit)/i, name: "Itaú", codes: [341], color: "#EC7000" },
  { match: /(bradesco|next\b)/i, name: "Bradesco", codes: [237], color: "#CC092F" },
  { match: /(santander)/i, name: "Santander", codes: [33], color: "#EC0000" },
  { match: /(caixa\s*econ|\bcaixa\b)/i, name: "Caixa", codes: [104], color: "#005CA9" },
  { match: /(c6\s*bank|\bc6\b)/i, name: "C6 Bank", codes: [336], color: "#242424" },
  { match: /(mercado\s*pago)/i, name: "Mercado Pago", codes: [323], color: "#009EE3" },
  { match: /(btg\s*pactual|\bbtg\b)/i, name: "BTG Pactual", codes: [208], color: "#195AB4" },
  { match: /(xp\s*invest|\bxp\b)/i, name: "XP", codes: [102, 348], color: "#1F2937" },
  { match: /(sicoob)/i, name: "Sicoob", codes: [756], color: "#003641" },
  { match: /(sicredi)/i, name: "Sicredi", codes: [748], color: "#3FA110" },
  { match: /(pagbank|pagseguro)/i, name: "PagBank", codes: [290], color: "#00A859" },
  { match: /(neon)/i, name: "Neon", codes: [536, 655], color: "#00A4D3" },
  { match: /(stone)/i, name: "Stone", codes: [197], color: "#00A868" },
];

// Brazilian bank code (COMPE) from a Pluggy BANK account: transferNumber looks like "0260/0001/12345-6"
function bankCodeOf(account) {
  const raw = String(account?.bankData?.transferNumber || "").trim();
  const m = raw.match(/^(\d{1,4})\s*[\/\-.]/);
  return m ? Number(m[1]) : null;
}

function matchKnownInstitution(account) {
  const haystack = typeof account === "string"
    ? account
    : `${account?.marketingName || ""} ${account?.name || ""} ${account?.institution?.name || ""} ${account?.issuer || ""}`.trim();

  for (const entry of KNOWN_INSTITUTIONS) {
    if (entry.match.test(haystack)) return { name: entry.name, color: entry.color };
  }

  const code = typeof account === "string" ? null : bankCodeOf(account);
  if (code !== null) {
    const byCode = KNOWN_INSTITUTIONS.find((e) => (e.codes || []).includes(code));
    if (byCode) return { name: byCode.name, color: byCode.color };
  }
  return null;
}

/**
 * The institution all accounts of one Pluggy item belong to, when the recognizable ones agree.
 * Lets a card named only "Gold" or "Platinum" inherit the bank of its sibling checking account.
 */
function inferItemInstitution(accounts) {
  const found = new Map();
  for (const acc of Array.isArray(accounts) ? accounts : []) {
    const meta = matchKnownInstitution(acc);
    if (meta) found.set(meta.name, meta);
  }
  return found.size === 1 ? [...found.values()][0] : null;
}

function inferInstitutionMeta(accountOrText, fallbackName = "", fallbackColor = "", itemInstitution = null) {
  const known = matchKnownInstitution(accountOrText);
  if (known) return { ...known, matched: true };

  if (itemInstitution && itemInstitution.name) {
    return { name: itemInstitution.name, color: itemInstitution.color, matched: true };
  }

  const cleanFallback = String(fallbackName || "").trim();
  if (cleanFallback && !/meu\s*-?\s*pluggy/i.test(cleanFallback)) {
    return {
      name: cleanFallback,
      color: fallbackColor ? (fallbackColor.startsWith("#") ? fallbackColor : `#${fallbackColor}`) : "#3b82f6",
      matched: false,
    };
  }

  // A card's own name ("Gold", "Platinum") says nothing about its bank: never use it as one
  const isCard = typeof accountOrText === "object" && String(accountOrText?.type || "").toUpperCase() === "CREDIT";
  const haystack = typeof accountOrText === "string"
    ? accountOrText
    : `${accountOrText?.marketingName || ""} ${accountOrText?.name || ""}`.trim();

  return {
    name: isCard ? "" : haystack ? haystack.split(" - ")[0].slice(0, 48) : "Instituição Financeira",
    color: "#3b82f6",
    matched: false,
  };
}

/**
 * Verifies Pluggy's official X-Pluggy-Signature header:
 *   X-Pluggy-Signature: t=<unix_seconds>,v1=<hmac_sha256_hex>
 * Signature is HMAC-SHA256(secret, `${t}.${rawBody}`)
 */
function verifyWebhookSignature(rawBody, signatureHeader, secret, toleranceSeconds = 300) {
  if (!secret) {
    return { valid: true, reason: "no_secret_configured" };
  }
  if (!signatureHeader || typeof rawBody !== "string") {
    return { valid: false, reason: "missing_signature" };
  }

  const parts = String(signatureHeader)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  let timestamp = "";
  const signatures = [];
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === "t") timestamp = val;
    if (key === "v1" && val) signatures.push(val);
  }

  const tsNum = Number(timestamp);
  if (!timestamp || !Number.isFinite(tsNum) || !signatures.length) {
    return { valid: false, reason: "malformed_signature" };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - tsNum) > toleranceSeconds) {
    return { valid: false, reason: "timestamp_expired" };
  }

  const expectedHex = crypto
    .createHmac("sha256", String(secret))
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  for (const sig of signatures) {
    const candidateBuf = Buffer.from(sig, "utf8");
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, reason: "verified" };
    }
  }

  return { valid: false, reason: "signature_mismatch" };
}

const WEBHOOK_SECRET_HEADER = "X-Webhook-Secret";

/**
 * Confere o segredo enviado no cabeçalho configurado no webhook da Pluggy
 * (campo `headers` de POST /webhooks), como recomenda a documentação.
 */
function verifyWebhookSecretHeader(headerValue, secret) {
  if (!secret) return { valid: true, reason: "no_secret_configured" };
  const received = String(headerValue || "");
  if (!received) return { valid: false, reason: "missing_secret_header" };
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(String(secret), "utf8");
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { valid: true, reason: "secret_header" };
  }
  return { valid: false, reason: "secret_mismatch" };
}

function listResults(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

async function listWebhooks() {
  return listResults(await pluggyRequest("/webhooks"));
}

/**
 * Garante que existe um webhook da aplicação apontando para PLUGGY_WEBHOOK_URL,
 * com o segredo no cabeçalho. Cria ou corrige quando preciso.
 */
async function ensureWebhook() {
  const cfg = getConfig();
  if (!cfg.configured) return { status: "skipped", reason: "pluggy_not_configured" };
  if (!/^https:\/\//i.test(cfg.webhookUrl)) return { status: "skipped", reason: "webhook_url_not_https" };

  const headers = cfg.webhookSecret ? { [WEBHOOK_SECRET_HEADER]: cfg.webhookSecret } : {};
  const existing = (await listWebhooks()).find(
    (hook) => String(hook?.url || "").replace(/\/+$/, "") === cfg.webhookUrl.replace(/\/+$/, "")
  );

  if (!existing) {
    const created = await pluggyRequest("/webhooks", {
      method: "POST",
      body: { url: cfg.webhookUrl, event: "all", headers },
    });
    return { status: "created", id: created?.id || null };
  }

  const currentSecret = existing.headers?.[WEBHOOK_SECRET_HEADER] ?? existing.headers?.[WEBHOOK_SECRET_HEADER.toLowerCase()];
  const needsUpdate =
    existing.event !== "all" || Boolean(existing.disabledAt) || (cfg.webhookSecret && currentSecret !== cfg.webhookSecret);
  if (!needsUpdate) return { status: "ok", id: existing.id };

  await pluggyRequest(`/webhooks/${encodeURIComponent(existing.id)}`, {
    method: "PATCH",
    body: { id: existing.id, url: cfg.webhookUrl, event: "all", headers },
  });
  return { status: "updated", id: existing.id };
}

const CATEGORY_MAP = [
  { match: /(salary|sal[aá]rio|payroll|remunera)/i, pt: "Salário" },
  { match: /(investment|rendimento|dividend|juros|cdb|tesouro)/i, pt: "Rendimentos" },
  { match: /(grocer|supermarket|supermercado|mercado|padaria|hortifruti|food|eating|restaurant|restaurante|ifood|rappi|alimento|alimenta)/i, pt: "Alimentação" },
  { match: /(transport|uber|99pop|combust|gas|fuel|estacion|parking|ped[aá]gio|metro|onibus|passagem)/i, pt: "Transporte" },
  { match: /(housing|moradia|rent|aluguel|condom|energia|luz|agua|[aá]gua|internet|telecom|utilities)/i, pt: "Moradia" },
  { match: /(health|sa[uú]de|farm[aá]cia|pharmacy|medic|hospital|clinic|dentist|academia|gym)/i, pt: "Saúde" },
  { match: /(education|educa|curso|escola|faculdade|universidade|livro)/i, pt: "Educação" },
  { match: /(entertainment|leisure|lazer|cinema|streaming|netflix|spotify|gaming|viagem|travel|hotel|airline)/i, pt: "Lazer" },
  { match: /(shopping|compras|clothing|vestu[aá]rio|eletr[oô]nic|amazon|mercado livre|magalu)/i, pt: "Compras" },
  { match: /(tax|imposto|iof|tarifa|bank fee|juros banc)/i, pt: "Impostos e Tarifas" },
  { match: /(credit card payment|pagamento de fatura|fatura)/i, pt: "Cartão de Crédito" },
  { match: /(transfer|pix|ted|doc|same person)/i, pt: "Transferências" },
  { match: /(service|servi[cç]o|assinatura|subscription)/i, pt: "Serviços" },
];

function mapPluggyCategory(rawCategory, description = "", txType = "expense") {
  const haystack = `${rawCategory || ""} ${description || ""}`.trim();
  for (const entry of CATEGORY_MAP) {
    if (entry.match.test(haystack)) {
      return entry.pt;
    }
  }
  if (txType === "income") return "Outras Entradas";
  return "Outros";
}

function mapPluggyBrand(rawBrand) {
  const s = String(rawBrand || "").trim().toLowerCase();
  if (s.includes("visa")) return "visa";
  if (s.includes("master")) return "mastercard";
  if (s.includes("elo")) return "elo";
  if (s.includes("amex") || s.includes("american")) return "amex";
  if (s.includes("hiper")) return "hipercard";
  return "outro";
}

function inferCardColorFromConnector(connectorName = "") {
  const s = String(connectorName).toLowerCase();
  if (s.includes("nubank") || s.startsWith("nu ") || s === "nu") return "purple";
  if (s.includes("inter")) return "orange";
  if (s.includes("itaú") || s.includes("itau")) return "orange-blue";
  if (s.includes("c6")) return "carbon";
  if (s.includes("santander") || s.includes("bradesco")) return "red";
  if (s.includes("banco do brasil")) return "yellow";
  if (s.includes("caixa")) return "blue";
  if (s.includes("mercado pago")) return "sky";
  if (s.includes("picpay") || s.includes("sicoob") || s.includes("sicredi") || s.includes("stone")) return "green";
  if (s.includes("xp") || s.includes("btg")) return "black";
  return "graphite";
}

module.exports = {
  MEU_PLUGGY_CONNECTOR_ID,
  getConfig,
  isConfigured,
  resetAuthCache,
  getApiKey,
  createConnectToken,
  getItem,
  triggerItemUpdate,
  deleteItem,
  listAccounts,
  listTransactions,
  listInvestments,
  inferInstitutionMeta,
  inferItemInstitution,
  verifyWebhookSignature,
  verifyWebhookSecretHeader,
  WEBHOOK_SECRET_HEADER,
  listWebhooks,
  ensureWebhook,
  mapPluggyCategory,
  mapPluggyBrand,
  inferCardColorFromConnector,
};
