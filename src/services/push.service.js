const webpush = require("web-push");
const PushSubscription = require("../models/PushSubscription");

// Só aceitamos endpoints dos serviços de push dos navegadores: o servidor faz
// POST nesse endereço, então qualquer outro host abriria brecha para SSRF.
const ALLOWED_PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/i,
  /^android\.googleapis\.com$/i,
  /^updates\.push\.services\.mozilla\.com$/i,
  /^push\.services\.mozilla\.com$/i,
  /(^|\.)notify\.windows\.com$/i,
  /^web\.push\.apple\.com$/i,
  /(^|\.)push\.apple\.com$/i,
];

// Ponto de envio isolado para os testes poderem simulá-lo.
const transport = {
  send: (subscription, payload, options) => webpush.sendNotification(subscription, payload, options),
};

let vapid = null;
let warnedEphemeral = false;

function getVapid() {
  if (vapid) return vapid;

  const publicKey = String(process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = String(process.env.VAPID_SUBJECT || process.env.FRONT_URL || "").trim() || "mailto:suporte@myfinance.app";

  if (publicKey && privateKey) {
    vapid = { publicKey, privateKey, subject, ephemeral: false };
  } else if (process.env.NODE_ENV !== "production") {
    // Desenvolvimento sem chaves: gera um par temporário (assinaturas valem até
    // o servidor reiniciar). Em produção o push fica desligado sem as chaves.
    const keys = webpush.generateVAPIDKeys();
    vapid = { ...keys, subject, ephemeral: true };
    if (!warnedEphemeral && process.env.NODE_ENV !== "test") {
      warnedEphemeral = true;
      console.warn("[push] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY ausentes: usando chaves temporárias de desenvolvimento.");
    }
  } else {
    return null;
  }

  const subjectForLib = /^(mailto:|https:\/\/)/i.test(vapid.subject) ? vapid.subject : "mailto:suporte@myfinance.app";
  webpush.setVapidDetails(subjectForLib, vapid.publicKey, vapid.privateKey);
  return vapid;
}

function isEnabled() {
  return Boolean(getVapid());
}

function getPublicKey() {
  return getVapid()?.publicKey || null;
}

function isAllowedEndpoint(endpoint) {
  try {
    const url = new URL(String(endpoint || ""));
    if (url.protocol !== "https:") return false;
    return ALLOWED_PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

function validateSubscription(raw) {
  const endpoint = String(raw?.endpoint || "").trim();
  const p256dh = String(raw?.keys?.p256dh || "").trim();
  const auth = String(raw?.keys?.auth || "").trim();
  if (!endpoint || endpoint.length > 1000 || !isAllowedEndpoint(endpoint)) {
    return { error: "Endereço de notificação inválido" };
  }
  if (!/^[A-Za-z0-9_-]{20,200}={0,2}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,100}={0,2}$/.test(auth)) {
    return { error: "Chaves de notificação inválidas" };
  }
  return { data: { endpoint, keys: { p256dh, auth } } };
}

async function saveSubscription(userId, raw, userAgent = "") {
  const checked = validateSubscription(raw);
  if (checked.error) return checked;
  // O mesmo aparelho pode trocar de conta: a assinatura passa para quem está logado.
  const doc = await PushSubscription.findOneAndUpdate(
    { endpoint: checked.data.endpoint },
    { $set: { userId, keys: checked.data.keys, userAgent: String(userAgent || "").slice(0, 300) } },
    { upsert: true, returnDocument: "after", runValidators: true }
  );
  return { data: doc };
}

async function removeSubscription(userId, endpoint) {
  const result = await PushSubscription.deleteOne({ userId, endpoint: String(endpoint || "").trim() });
  return result.deletedCount || 0;
}

function buildPayload({ title, message, link, tag, type }) {
  return JSON.stringify({
    title: String(title || "MyFinance").slice(0, 120),
    body: String(message || "").slice(0, 300),
    url: typeof link === "string" && /^[a-z0-9/_.\-?=&#%]+$/i.test(link) && !/^(javascript|data):/i.test(link) ? link : "dashboard.html",
    tag: String(tag || type || "myfinance").slice(0, 120),
    type: type || "system",
  });
}

/**
 * Envia o push para todos os aparelhos das pessoas indicadas. Falhas não
 * interrompem nada; assinaturas expiradas (404/410) são removidas.
 */
async function sendToUsers(userIds, notification) {
  if (!userIds?.length || !isEnabled()) return { sent: 0, removed: 0 };

  const subs = await PushSubscription.find({ userId: { $in: userIds } }).lean();
  if (!subs.length) return { sent: 0, removed: 0 };

  const payload = buildPayload(notification);
  const expired = [];
  const delivered = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await transport.send({ endpoint: sub.endpoint, keys: sub.keys }, payload, { TTL: 24 * 60 * 60, timeout: 8000 });
        delivered.push(sub._id);
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expired.push(sub._id);
        } else if (process.env.NODE_ENV !== "test") {
          console.warn("[push] falha ao enviar:", err?.statusCode || "", err?.message || err);
        }
      }
    })
  );

  if (expired.length) await PushSubscription.deleteMany({ _id: { $in: expired } });
  if (delivered.length) {
    await PushSubscription.updateMany({ _id: { $in: delivered } }, { $set: { lastSuccessAt: new Date() } });
  }
  return { sent: delivered.length, removed: expired.length };
}

/** Dispara sem bloquear quem chamou. */
function sendToUsersInBackground(userIds, notification) {
  sendToUsers(userIds, notification).catch((err) => {
    console.warn("[push] erro inesperado:", err?.message || err);
  });
}

function _resetForTests() {
  vapid = null;
}

module.exports = {
  isEnabled,
  getPublicKey,
  isAllowedEndpoint,
  saveSubscription,
  removeSubscription,
  sendToUsers,
  sendToUsersInBackground,
  _resetForTests,
  _transport: transport,
};
