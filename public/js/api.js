const API_URL = String(window.__API_URL__ || "/api").trim().replace(/\/+$/, "");

const TOKEN_KEY = "token";
const USER_KEY = "user";
const LOGOUT_SYNC_KEY = "logout_at";
const LAST_ACTIVITY_KEY = "last_activity_at";

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function setAuthToken(token) {
  if (!token || typeof token !== "string") return;
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch (_) {}
}

function isFormDataBody(value) {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

// Ao sair de propósito, este aparelho deixa de receber os avisos da conta.
function detachPushOnLogout(token) {
  try {
    if (!token || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.getRegistration().then(async (reg) => {
      const sub = await reg?.pushManager?.getSubscription();
      if (!sub) return;
      fetch(API_URL + "/notifications/push/subscribe", {
        method: "DELETE",
        keepalive: true,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
      sub.unsubscribe().catch(() => {});
    }).catch(() => {});
  } catch (_) {}
}

function logout(reason = "logout") {
  if (reason === "logout") detachPushOnLogout(getToken());
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    localStorage.setItem(LOGOUT_SYNC_KEY, Date.now().toString());
  } catch (_) {}

  const path = window.location.pathname || "";
  const onPublicAuthPage =
    path.endsWith("login.html") ||
    path.endsWith("index.html") ||
    path.endsWith("privacidade.html") ||
    path.endsWith("termos.html") ||
    path === "/";

  if (reason !== "logout" && typeof showAlert === "function" && !onPublicAuthPage) {
    const message =
      reason === "idle"
        ? "Sessão encerrada por inatividade. Faça login novamente."
        : "Sessão expirada. Faça login novamente.";

    showAlert(message, "warning", "triangle-exclamation");

    setTimeout(() => {
      if (!window.location.pathname.endsWith("login.html")) {
        window.location.href = "login.html?reason=" + encodeURIComponent(reason);
      }
    }, 1800);

    return;
  }

  if (!onPublicAuthPage) {
    window.location.href = "login.html?reason=" + encodeURIComponent(reason);
  }
}

window.getToken = getToken;
window.setAuthToken = setAuthToken;
window.appLogout = logout;
window.logout = logout;

window.addEventListener("storage", (e) => {
  if (e.key === LOGOUT_SYNC_KEY) logout("sync");
});

// Mensagens simples para quando o servidor não manda uma, ou manda uma técnica.
const TECHNICAL_API_MESSAGES = new Set([
  "Erro interno do servidor",
  "Erro na requisição",
  "Requisição inválida",
  "Internal Server Error",
]);

function friendlyApiError(status, serverMessage) {
  const msg = typeof serverMessage === "string" ? serverMessage.trim() : "";
  if (status >= 500) {
    return msg && !TECHNICAL_API_MESSAGES.has(msg) && status !== 500
      ? msg
      : "Algo deu errado do nosso lado. Tente de novo em instantes.";
  }
  if (msg && !TECHNICAL_API_MESSAGES.has(msg)) return msg;
  switch (status) {
    case 400: return "Confira os dados informados e tente de novo.";
    case 403: return "Você não tem permissão para fazer isso.";
    case 404: return "Não encontramos o que você procurou. Atualize a página.";
    case 409: return "Isso já existe.";
    case 413: return "O conteúdo enviado é grande demais.";
    case 429: return "Muitas tentativas seguidas. Aguarde um pouco e tente de novo.";
    default: return "Não foi possível concluir. Tente de novo.";
  }
}

async function apiFetch(url, methodOrOptions = "GET", body = null, extraOptions = {}) {
  const token = getToken();

  const isOptionsObj = typeof methodOrOptions === "object" && methodOrOptions !== null;
  const silent = Boolean(isOptionsObj ? methodOrOptions.silent : extraOptions?.silent);

  const formDataRequest =
    isFormDataBody(body) ||
    (isOptionsObj && isFormDataBody(methodOrOptions.body));

  const baseHeaders = {
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(formDataRequest ? {} : { "Content-Type": "application/json" }),
  };

  let options = { headers: baseHeaders };

  if (isOptionsObj) {
    const { silent: _ignoredSilent, ...restOptions } = methodOrOptions;
    options = {
      ...restOptions,
      headers: {
        ...baseHeaders,
        ...(restOptions.headers || {}),
      },
    };
  } else {
    options.method = methodOrOptions;

    if (body !== null && body !== undefined) {
      options.body = formDataRequest ? body : JSON.stringify(body);
    }
  }

  let res;
  try {
    res = await fetch(API_URL + url, options);
  } catch (networkErr) {
    if (networkErr?.name === "AbortError") throw networkErr;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    const msg = offline
      ? "Você está sem internet. Confira a conexão e tente de novo."
      : "Não foi possível falar com o servidor. Tente de novo em instantes.";
    if (!silent && typeof showAlert === "function") showAlert(msg, "danger", "wifi");
    const err = new Error(msg);
    err.status = 0;
    err.cause = networkErr;
    throw err;
  }

  if (res.status === 401) {
    logout("401");
    throw new Error("Sessão expirada. Faça login novamente.");
  }

  if (res.status === 204) return null;

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errMsg = friendlyApiError(res.status, data?.error);
    if (!silent && typeof showAlert === "function") {
      showAlert(errMsg, "danger", "triangle-exclamation");
    }
    const err = new Error(errMsg);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}
