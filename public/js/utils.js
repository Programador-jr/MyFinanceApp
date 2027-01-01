/* ===============================
   AUTH
================================ */

function checkAuth() {
  const token = localStorage.getItem("token");
  if (!token) window.location.href = "login.html";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function parseJwtSafe(token) {
  try {
    const payload = String(token || "").split(".")[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

window.escapeHtml = escapeHtml;
window.parseJwtSafe = parseJwtSafe;

/* ===============================
   LOADER & BUTTON
================================ */

function setLoading(button, isLoading) {
  if (!button) return;

  if (isLoading) {
    button.disabled = true;
    button.dataset.originalHtml = button.innerHTML;
    button.innerHTML = `
      <span class="spinner-border spinner-border-sm me-2"></span>
      Enviando...
    `;
  } else {
    button.disabled = false;
    button.innerHTML = button.dataset.originalHtml || button.innerHTML;
  }
}

/* ===============================
   GLOBAL API LOADER (Quiet Ledger Logo)
================================ */

function getCurrentPageFilename() {
  return (window.location.pathname.split("/").pop() || "index.html")
    .trim()
    .toLowerCase();
}

function isApiBootLoaderEnabledForCurrentPage() {
  const page = getCurrentPageFilename();

  const publicPages = new Set([
    "",
    "index.html",
    "login.html",
    "register.html",
    "forgot-password.html",
    "reset-password.html",
    "verify-email.html",
    "privacidade.html",
    "termos.html",
    "offline.html",
  ]);

  return !publicPages.has(page);
}

function getApiBootCopyForPage() {
  const page = getCurrentPageFilename();
  const map = {
    "dashboard.html": {
      title: "Carregando painel...",
      subtitle: "Sincronizando saldo e indicadores",
    },
    "transactions.html": {
      title: "Carregando lançamentos...",
      subtitle: "Sincronizando movimentações",
    },
    "boxes.html": {
      title: "Carregando caixinhas...",
      subtitle: "Calculando metas e rendimento CDI",
    },
    "contas.html": {
      title: "Carregando contas...",
      subtitle: "Verificando parcelas e vencimentos",
    },
    "cards.html": {
      title: "Carregando cartões...",
      subtitle: "Sincronizando limites e faturas",
    },
    "budgets.html": {
      title: "Carregando orçamentos...",
      subtitle: "Calculando limites do mês",
    },
    "categories.html": {
      title: "Carregando categorias...",
      subtitle: "Organizando estrutura financeira",
    },
    "family.html": {
      title: "Carregando família...",
      subtitle: "Sincronizando membros e permissões",
    },
    "history.html": {
      title: "Carregando histórico...",
      subtitle: "Preparando extrato completo",
    },
    "open-finance.html": {
      title: "Carregando Open Finance...",
      subtitle: "Sincronizando conexões bancárias",
    },
    "settings.html": {
      title: "Carregando configurações...",
      subtitle: "Buscando preferências da conta",
    },
  };

  return (
    map[page] || {
      title: "Carregando...",
      subtitle: "Sincronizando seus dados",
    }
  );
}

let __mfLoaderGradSeq = 0;

function buildQuietLedgerLoaderMarkup(options = {}) {
  const size = Number(options.size) > 0 ? Number(options.size) : 56;
  const gradId = options.gradId || `mf-ll-core-${++__mfLoaderGradSeq}`;
  const label = options.label ? escapeHtml(options.label) : "";

  const markHtml = `
    <div class="mf-logo-loader" style="--mf-loader-size: ${size}px;" aria-hidden="true">
      <span class="mf-logo-loader-aura"></span>
      <svg class="mf-logo-loader-svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none">
        <defs>
          <linearGradient id="${gradId}" x1="24" y1="40" x2="40" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#3b82f6" class="mf-brand-stop-start" />
            <stop offset="100%" stop-color="#34d399" class="mf-brand-stop-end" />
          </linearGradient>
        </defs>
        <path class="mf-ll-bracket mf-ll-bl" d="M11 26Q11 24 13 24H17Q19 24 19 26V43Q19 45 21 45H38Q40 45 40 47V51Q40 53 38 53H18Q11 53 11 46Z" />
        <path class="mf-ll-bracket mf-ll-tr" d="M53 38Q53 40 51 40H47Q45 40 45 38V21Q45 19 43 19H26Q24 19 24 17V13Q24 11 26 11H46Q53 11 53 18Z" />
        <rect class="mf-ll-core" x="24" y="24" width="16" height="16" rx="4" fill="url(#${gradId})" />
      </svg>
    </div>
  `;

  if (!label) return markHtml;
  return `
    <div class="mf-inline-loader" role="status" aria-live="polite">
      ${markHtml}
      <span class="mf-inline-loader-label">${label}</span>
    </div>
  `;
}

const __mfApiBootLoader = {
  pending: 0,
  visible: false,
  bootActive: isApiBootLoaderEnabledForCurrentPage(),
  hadRequests: false,
  shownAt: 0,
  hideTimer: null,
};

function ensureApiBootLoaderStyles() {
  // Primary styles live in assets/css/design-system.css.
  // Inject a minimal fallback only if design-system.css is absent on the page.
  if (document.getElementById("mf-api-boot-loader-style")) return;
  const hasDesignSystem = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(
    (link) => String(link.getAttribute("href") || "").includes("design-system.css")
  );
  if (hasDesignSystem) return;

  const style = document.createElement("style");
  style.id = "mf-api-boot-loader-style";
  style.textContent = `
    html.mf-no-scroll, body.mf-no-scroll { overflow: hidden !important; }
    .mf-api-boot-overlay {
      position: fixed; inset: 0; z-index: 2147483600;
      background: rgba(11, 12, 14, 0.8); backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center;
      opacity: 0; visibility: hidden; pointer-events: none;
      transition: opacity 0.22s ease, visibility 0.22s ease;
    }
    .mf-api-boot-overlay.show { opacity: 1; visibility: visible; pointer-events: auto; }
    .mf-api-boot-card {
      width: min(88vw, 312px); border-radius: 16px; border: 1px solid #22262e;
      background: #121417; padding: 28px 26px 24px; color: #f2f3f5;
      text-align: center; display: flex; flex-direction: column; align-items: center;
    }
    .mf-logo-loader { position: relative; width: var(--mf-loader-size, 56px); height: var(--mf-loader-size, 56px); display: inline-flex; align-items: center; justify-content: center; }
    .mf-logo-loader-svg .mf-ll-bracket { fill: #f2f3f5; }
    .mf-api-boot-brand { margin-top: 12px; font-weight: 700; font-size: 1.08rem; letter-spacing: -0.03em; }
    .mf-api-boot-title { margin-top: 14px; font-weight: 600; font-size: 0.88rem; }
    .mf-api-boot-subtitle { margin-top: 3px; font-size: 0.78rem; color: #6f7785; }
  `;
  document.head.appendChild(style);
}

function setGlobalScrollLocked(locked) {
  const action = locked ? "add" : "remove";
  document.documentElement?.classList[action]("mf-no-scroll");
  document.body?.classList[action]("mf-no-scroll");
}

function ensureApiBootLoaderElement() {
  let el = document.getElementById("mfApiBootLoader");
  if (el) return el;
  if (!document.body) return null;

  const copy = getApiBootCopyForPage();

  el = document.createElement("div");
  el.id = "mfApiBootLoader";
  el.className = "mf-api-boot-overlay";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  el.setAttribute("aria-busy", "true");
  el.innerHTML = `
    <div class="mf-api-boot-card">
      ${buildQuietLedgerLoaderMarkup({ size: 56, gradId: "mf-boot-core-grad" })}
      <div class="mf-api-boot-brand">MyFinance</div>
      <div class="mf-api-boot-rail" aria-hidden="true">
        <span class="mf-api-boot-rail-bar"></span>
      </div>
      <div class="mf-api-boot-title">${escapeHtml(copy.title)}</div>
      <div class="mf-api-boot-subtitle">${escapeHtml(copy.subtitle)}</div>
    </div>
  `;
  document.body.appendChild(el);
  return el;
}

function setApiBootLoaderCopy(title, subtitle) {
  const el = ensureApiBootLoaderElement();
  if (!el) return;
  const titleEl = el.querySelector(".mf-api-boot-title");
  const subtitleEl = el.querySelector(".mf-api-boot-subtitle");
  if (titleEl && typeof title === "string") titleEl.textContent = title;
  if (subtitleEl && typeof subtitle === "string") subtitleEl.textContent = subtitle;
}

function setApiBootLoaderVisible(visible, options = null) {
  ensureApiBootLoaderStyles();
  const el = ensureApiBootLoaderElement();
  if (!el) return;

  if (options && (options.title || options.subtitle)) {
    setApiBootLoaderCopy(options.title, options.subtitle);
  }

  __mfApiBootLoader.visible = !!visible;
  el.classList.toggle("show", !!visible);
  el.setAttribute("aria-busy", visible ? "true" : "false");
  setGlobalScrollLocked(!!visible);
}

function markApiBootStart() {
  __mfApiBootLoader.pending += 1;
  __mfApiBootLoader.hadRequests = true;

  if (!__mfApiBootLoader.bootActive) return;

  if (__mfApiBootLoader.hideTimer) {
    clearTimeout(__mfApiBootLoader.hideTimer);
    __mfApiBootLoader.hideTimer = null;
  }

  if (!__mfApiBootLoader.visible) {
    __mfApiBootLoader.shownAt = Date.now();
    setApiBootLoaderVisible(true);
  }
}

function markApiBootEnd() {
  __mfApiBootLoader.pending = Math.max(__mfApiBootLoader.pending - 1, 0);

  if (!__mfApiBootLoader.bootActive) return;
  if (!__mfApiBootLoader.hadRequests) return;
  if (__mfApiBootLoader.pending > 0) return;

  const minVisibleMs = 480;
  const elapsed = Date.now() - __mfApiBootLoader.shownAt;
  const wait = Math.max(minVisibleMs - elapsed, 0);

  if (__mfApiBootLoader.hideTimer) clearTimeout(__mfApiBootLoader.hideTimer);
  __mfApiBootLoader.hideTimer = setTimeout(() => {
    setApiBootLoaderVisible(false);
    __mfApiBootLoader.bootActive = false;
    __mfApiBootLoader.hideTimer = null;
  }, wait);
}

window.__mfApiLoadingStart = markApiBootStart;
window.__mfApiLoadingEnd = markApiBootEnd;
window.__mfShowApiLoader = (options) => setApiBootLoaderVisible(true, options);
window.__mfHideApiLoader = () => setApiBootLoaderVisible(false);
window.MFLoader = {
  show(options = {}) {
    setApiBootLoaderVisible(true, options);
  },
  hide() {
    setApiBootLoaderVisible(false);
  },
  markup(options = {}) {
    return buildQuietLedgerLoaderMarkup(options);
  },
  renderInline(container, options = {}) {
    if (!container) return;
    container.innerHTML = buildQuietLedgerLoaderMarkup({ size: 42, ...options });
  },
};

function shouldTrackApiRequest(input) {
  const requestUrl = typeof input === "string" ? input : String(input?.url || "");
  if (!requestUrl) return false;

  let resolvedUrl;
  try {
    resolvedUrl = new URL(requestUrl, window.location.origin);
  } catch {
    return false;
  }

  const apiPrefixes = [
    "/dashboard",
    "/transactions",
    "/categories",
    "/boxes",
    "/accounts",
    "/cards",
    "/budgets",
    "/recurring-incomes",
    "/open-finance",
    "/family",
    "/settings",
    "/auth",
    "/users",
    "/profile",
    "/verify",
    "/register",
    "/reset-password",
    "/forgot-password",
    "/resend",
    "/email",
  ];

  const apiBaseRaw = String(window.__API_URL__ || "").trim();
  if (apiBaseRaw) {
    try {
      const apiBase = new URL(apiBaseRaw, window.location.origin);
      const basePath = apiBase.pathname.replace(/\/+$/, "");
      if (resolvedUrl.origin !== apiBase.origin) return false;
      if (!basePath || basePath === "/") {
        return apiPrefixes.some((prefix) => resolvedUrl.pathname.startsWith(prefix));
      }
      return resolvedUrl.pathname === basePath || resolvedUrl.pathname.startsWith(`${basePath}/`);
    } catch {
      return false;
    }
  }

  // Fallback quando API_URL não estiver definido explicitamente.

  return apiPrefixes.some((prefix) => resolvedUrl.pathname.startsWith(prefix));
}

function installApiFetchTracker() {
  if (window.__mfApiFetchTrackerInstalled) return;
  if (typeof window.fetch !== "function") return;

  const nativeFetch = window.fetch.bind(window);

  window.fetch = function trackedFetch(input, init) {
    const trackThis = shouldTrackApiRequest(input);

    if (trackThis && typeof window.__mfApiLoadingStart === "function") {
      window.__mfApiLoadingStart();
    }

    const finalize = () => {
      if (trackThis && typeof window.__mfApiLoadingEnd === "function") {
        window.__mfApiLoadingEnd();
      }
    };

    try {
      const result = nativeFetch(input, init);
      if (!result || typeof result.finally !== "function") {
        finalize();
        return result;
      }
      return result.finally(finalize);
    } catch (err) {
      finalize();
      throw err;
    }
  };

  window.__mfApiFetchTrackerInstalled = true;
}

installApiFetchTracker();

/* ===============================
   ALERTS
================================ */

let __mfAlertHideTimer = null;

function ensureGlobalAlertStyles() {
  if (document.getElementById("mf-global-alert-styles")) return;

  const style = document.createElement("style");
  style.id = "mf-global-alert-styles";
  style.textContent = `
    #alert-container {
      pointer-events: none;
    }

    #alert-container .mf-global-alert {
      pointer-events: auto;
      margin: 0;
      border-radius: 12px;
      border: 1px solid rgba(var(--mf-primary-rgb, 59, 130, 246), 0.2);
      border-left-width: 4px;
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      background: linear-gradient(135deg, rgba(30, 41, 59, 0.9), rgba(15, 23, 42, 0.9));
      color: #f1f5f9;
      box-shadow: 0 10px 24px rgba(2, 6, 23, 0.36);
      animation: mfAlertSlideDown 0.22s ease-out;
    }

    #alert-container .mf-global-alert .mf-alert-icon {
      width: 1.25rem;
      text-align: center;
      color: #e2e8f0;
      flex-shrink: 0;
    }

    #alert-container .mf-global-alert .mf-alert-message {
      color: #f1f5f9;
      line-height: 1.35;
      font-weight: 500;
      word-break: break-word;
      overflow-wrap: anywhere;
    }

    #alert-container .mf-global-alert.alert-success {
      border-left-color: #00be19;
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.15), rgba(30, 41, 59, 0.9));
    }

    #alert-container .mf-global-alert.alert-danger {
      border-left-color: #ef4444;
      background: linear-gradient(135deg, rgba(239, 68, 68, 0.15), rgba(30, 41, 59, 0.9));
    }

    #alert-container .mf-global-alert.alert-warning {
      border-left-color: #f59e0b;
      background: linear-gradient(135deg, rgba(245, 158, 11, 0.18), rgba(30, 41, 59, 0.9));
    }

    #alert-container .mf-global-alert.alert-info {
      border-left-color: #0ea5e9;
      background: linear-gradient(135deg, rgba(14, 165, 233, 0.2), rgba(30, 41, 59, 0.9));
    }

    #alert-container .mf-global-alert.alert-secondary {
      border-left-color: #64748b;
      background: linear-gradient(135deg, rgba(100, 116, 139, 0.2), rgba(30, 41, 59, 0.9));
    }

    #alert-container .mf-global-alert.alert-primary {
      border-left-color: var(--mf-primary, #3b82f6);
      background: linear-gradient(
        135deg,
        rgba(var(--mf-primary-rgb, 59, 130, 246), 0.24),
        rgba(30, 41, 59, 0.9)
      );
    }

    #alert-container .mf-global-alert .mf-alert-close {
      margin-left: auto;
      flex-shrink: 0;
      width: 1.75rem;
      height: 1.75rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: #cbd5e1;
      cursor: pointer;
    }

    #alert-container .mf-global-alert .mf-alert-close:hover,
    #alert-container .mf-global-alert .mf-alert-close:focus-visible {
      background: rgba(148, 163, 184, 0.2);
      color: #f8fafc;
      outline: none;
    }

    @keyframes mfAlertSlideDown {
      from {
        opacity: 0;
        transform: translateY(-12px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `;

  document.head.appendChild(style);
}

function showAlert(message, type = "success", icon = "check-circle") {
  const container = document.getElementById("alert-container");
  if (!container) return;

  ensureGlobalAlertStyles();

  const validTypes = new Set([
    "primary",
    "secondary",
    "success",
    "danger",
    "warning",
    "info",
    "light",
    "dark",
  ]);
  const safeType = validTypes.has(String(type || "").trim()) ? String(type).trim() : "secondary";

  container.style.zIndex = "2147483647";

  if (__mfAlertHideTimer) {
    clearTimeout(__mfAlertHideTimer);
    __mfAlertHideTimer = null;
  }

  const safeIcon = /^[a-z0-9-]+$/i.test(String(icon || "").trim())
    ? String(icon).trim()
    : "circle-info";

  const alertEl = document.createElement("div");
  alertEl.className = `alert alert-${safeType} mf-global-alert d-flex align-items-center gap-2`;
  alertEl.setAttribute("role", "alert");

  const iconEl = document.createElement("i");
  iconEl.className = `fa-solid fa-${safeIcon} mf-alert-icon`;

  const msgEl = document.createElement("div");
  msgEl.className = "mf-alert-message";
  msgEl.style.whiteSpace = "pre-line";
  msgEl.textContent = String(message ?? "").replace(/<br\s*\/?>/gi, "\n");

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "mf-alert-close";
  closeBtn.setAttribute("aria-label", "Fechar aviso");
  closeBtn.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';

  alertEl.appendChild(iconEl);
  alertEl.appendChild(msgEl);
  alertEl.appendChild(closeBtn);

  container.replaceChildren(alertEl);

  // Erros e alertas ficam mais tempo na tela, proporcional ao tamanho do texto.
  const text = msgEl.textContent || "";
  const needsAttention = safeType === "danger" || safeType === "warning";
  const duration = needsAttention
    ? Math.min(12000, Math.max(6000, 2500 + text.length * 60))
    : Math.min(6000, Math.max(2600, 1500 + text.length * 40));

  const hide = () => {
    if (__mfAlertHideTimer) clearTimeout(__mfAlertHideTimer);
    __mfAlertHideTimer = null;
    if (alertEl.isConnected) container.replaceChildren();
  };
  const schedule = (ms) => {
    if (__mfAlertHideTimer) clearTimeout(__mfAlertHideTimer);
    __mfAlertHideTimer = setTimeout(hide, ms);
  };

  closeBtn.addEventListener("click", hide);
  // Passar o mouse ou focar o aviso pausa o fechamento automático.
  alertEl.addEventListener("mouseenter", () => {
    if (__mfAlertHideTimer) clearTimeout(__mfAlertHideTimer);
    __mfAlertHideTimer = null;
  });
  alertEl.addEventListener("mouseleave", () => schedule(2500));
  alertEl.addEventListener("focusin", () => {
    if (__mfAlertHideTimer) clearTimeout(__mfAlertHideTimer);
    __mfAlertHideTimer = null;
  });
  alertEl.addEventListener("focusout", () => schedule(2500));

  schedule(duration);
}

/* ===============================
   HELPERS (bind safe)
================================ */

function bindOnce(el, key, handler, eventName = "click") {
  if (!el) return false;
  const attr = `data-bound-${key}`;
  if (el.getAttribute(attr) === "1") return false;
  el.addEventListener(eventName, handler);
  el.setAttribute(attr, "1");
  return true;
}

/* ===============================
   FORMATTERS
================================ */

function toNumericValue(value, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;

  if (typeof value === "string") {
    let raw = value.trim();
    if (!raw) return fallback;

    raw = raw
      .replace(/\s+/g, "")
      .replace(/[R$\u00A0]/g, "")
      .replace(/%/g, "");

    const hasComma = raw.includes(",");
    const hasDot = raw.includes(".");

    if (hasComma && hasDot) {
      if (raw.lastIndexOf(",") > raw.lastIndexOf(".")) {
        raw = raw.replace(/\./g, "").replace(",", ".");
      } else {
        raw = raw.replace(/,/g, "");
      }
    } else if (hasComma) {
      raw = raw.replace(/\./g, "").replace(",", ".");
    } else if (hasDot) {
      // Caso comum de moeda BR sem casas decimais: 1.234 / 12.345.678
      if (/^-?\d{1,3}(\.\d{3})+$/.test(raw)) {
        raw = raw.replace(/\./g, "");
      } else {
        // Se houver múltiplos pontos e não for padrão de milhar,
        // mantém apenas o último como separador decimal.
        const parts = raw.split(".");
        if (parts.length > 2) {
          const decimal = parts.pop();
          raw = `${parts.join("")}.${decimal}`;
        }
      }
    } else {
      raw = raw.replace(/,/g, "");
    }

    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatNumberBR(value, options = {}) {
  const number = toNumericValue(value, 0);
  const {
    minimumFractionDigits = 2,
    maximumFractionDigits = 2,
  } = options;

  return number.toLocaleString("pt-BR", {
    minimumFractionDigits,
    maximumFractionDigits,
  });
}

function formatCurrency(value, options = {}) {
  const number = toNumericValue(value, 0);

  return number.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options,
  });
}

function formatPercentBR(value, options = {}) {
  const {
    minimumFractionDigits = 2,
    maximumFractionDigits = 2,
    suffix = "%",
  } = options;

  return `${formatNumberBR(value, { minimumFractionDigits, maximumFractionDigits })}${suffix}`;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function toLocalISODate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

function parseDateLikeLocal(value, options = {}) {
  const { middayHour = 12 } = options;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getTime());
  }

  const raw = String(value || "").trim();
  if (!raw) return null;

  const onlyDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (onlyDate) {
    const year = Number(onlyDate[1]);
    const month = Number(onlyDate[2]) - 1;
    const day = Number(onlyDate[3]);
    const date = new Date(year, month, day, middayHour, 0, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function toApiIsoFromLocalDateInput(value, options = {}) {
  const { hour = 12 } = options;
  const date = parseDateLikeLocal(value, { middayHour: hour });
  if (!date) return "";
  return date.toISOString();
}

function toLocalInputDate(value) {
  const date = parseDateLikeLocal(value, { middayHour: 12 });
  if (!date) return "";
  return toLocalISODate(date);
}

function formatDateUserLocal(value, options = {}) {
  const {
    locale = "pt-BR",
    includeTime = false,
    dateStyle = "short",
    timeStyle = "short",
    fallback = "-",
  } = options;

  const date = parseDateLikeLocal(value, { middayHour: 12 });
  if (!date) return fallback;

  const formatterOptions = includeTime
    ? { dateStyle, timeStyle }
    : { dateStyle };

  try {
    return new Intl.DateTimeFormat(locale, formatterOptions).format(date);
  } catch (_) {
    return includeTime
      ? date.toLocaleString(locale)
      : date.toLocaleDateString(locale);
  }
}

function addThousandsSeparatorBRInt(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "0";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function normalizeMoneyTyping(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";

  const padded = digits.padStart(3, "0");
  const intPartRaw = padded.slice(0, -2).replace(/^0+(?=\d)/, "");
  const decimalPart = padded.slice(-2);
  const intPartFormatted = addThousandsSeparatorBRInt(intPartRaw);

  return `${intPartFormatted},${decimalPart}`;
}

function setMoneyInputValue(input, value, options = {}) {
  if (!input) return;
  const { allowEmpty = true } = options;
  const raw = String(value ?? "").trim();

  if (!raw) {
    input.value = allowEmpty ? "" : "0,00";
    return;
  }

  const numeric = toNumericValue(value, NaN);
  if (!Number.isFinite(numeric)) {
    input.value = allowEmpty ? "" : "0,00";
    return;
  }

  input.value = formatNumberBR(numeric, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getMoneyInputValue(input, fallback = 0) {
  if (!input) return fallback;
  return toNumericValue(input.value, fallback);
}

function bindMoneyInputMask(input) {
  if (!input) return false;
  if (input.getAttribute("data-money-mask-bound") === "1") return false;

  const onInput = () => {
    input.value = normalizeMoneyTyping(input.value);
  };

  const onBlur = () => {
    const raw = String(input.value || "").trim();
    if (!raw) {
      input.value = "";
      return;
    }
    input.value = normalizeMoneyTyping(raw);
  };

  input.addEventListener("input", onInput);
  input.addEventListener("blur", onBlur);
  input.setAttribute("data-money-mask-bound", "1");

  if (String(input.value || "").trim()) {
    onInput();
    onBlur();
  }

  return true;
}

function bindMoneyInputMasks(root = document) {
  const scope = root && typeof root.querySelectorAll === "function" ? root : document;
  scope
    .querySelectorAll('input[data-money-mask="brl"]')
    .forEach((input) => bindMoneyInputMask(input));
}

function initMoneyInputMasks() {
  bindMoneyInputMasks(document);
}

window.toNumericValue = toNumericValue;
window.formatNumberBR = formatNumberBR;
window.formatCurrency = formatCurrency;
window.formatPercentBR = formatPercentBR;
window.toLocalISODate = toLocalISODate;
window.parseDateLikeLocal = parseDateLikeLocal;
window.toApiIsoFromLocalDateInput = toApiIsoFromLocalDateInput;
window.toLocalInputDate = toLocalInputDate;
window.formatDateUserLocal = formatDateUserLocal;
window.setMoneyInputValue = setMoneyInputValue;
window.getMoneyInputValue = getMoneyInputValue;
window.bindMoneyInputMask = bindMoneyInputMask;
window.bindMoneyInputMasks = bindMoneyInputMasks;

/* ===============================
   UI BINDINGS (Dashboard)
================================ */

function bindUI() {
  const filterBtn = document.getElementById("filterBtn");
  if (filterBtn && typeof applyFilter === "function") {
    bindOnce(filterBtn, "filterBtn", () => applyFilter());
  }

  const compareBtn = document.getElementById("compareBtn");
  if (compareBtn) {
    bindOnce(compareBtn, "compareBtn", () => {
      if (typeof loadAdvancedComparison === "function") {
        loadAdvancedComparison();
      } else {
        showAlert(
          "Funcionalidade de comparação não disponível",
          "danger",
          "triangle-exclamation"
        );
      }
    });
  }
}

/* ===============================
   INVITE / COPIAR / REGEN
================================ */

function bindInviteModal() {
  const inviteInput = document.getElementById("inviteCodeInput");
  const copyBtn = document.getElementById("copyInviteBtn");
  const regenBtn = document.getElementById("regenInviteBtn");
  const inviteModal = document.getElementById("inviteModal");
  const openBtns = [
    ...document.querySelectorAll("#openInviteBtn, #openInviteBtnMobile, #openInviteFromSheet"),
  ];

  if (!inviteInput || !copyBtn || !regenBtn || !inviteModal) return;

  async function copyTextSafe(value) {
    const text = String(value || "").trim();
    if (!text) throw new Error("EMPTY_COPY_TEXT");

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch {
        // fallback below
      }
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";

    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    } finally {
      document.body.removeChild(textarea);
    }

    if (!copied) {
      throw new Error("COPY_FAILED");
    }
  }

  async function loadInvite() {
    try {
      const data = await apiFetch("/family/invite-code");
      inviteInput.value = data.inviteCode || "";
    } catch (err) {
      inviteInput.value = "";
      showAlert("Não foi possível carregar o código", "danger", "triangle-exclamation");
    }
  }

  bindOnce(inviteModal, "invite-show", loadInvite, "shown.bs.modal");
  openBtns.forEach((btn, i) => {
    bindOnce(btn, `invite-open-${i}`, loadInvite);
  });

  bindOnce(copyBtn, "invite-copy", async () => {
    try {
      await copyTextSafe(inviteInput.value);
      showAlert("Código copiado", "success", "copy");
    } catch {
      showAlert("Não foi possível copiar", "danger", "triangle-exclamation");
    }
  });

  bindOnce(regenBtn, "invite-regen", async () => {
    setLoading(regenBtn, true);
    try {
      const data = await apiFetch("/family/invite-code", "PATCH");
      inviteInput.value = data.inviteCode || "";
      showAlert("Novo código gerado", "success", "rotate");
    } catch (err) {
      showAlert(err.message || "Erro ao gerar código", "danger", "triangle-exclamation");
    } finally {
      setLoading(regenBtn, false);
    }
  });
}

/* ===============================
   LOGOUT MODAL (navbar)
================================ */

function bindLogoutModal() {
  const btn = document.getElementById("confirmLogout");
  const modalEl = document.getElementById("logoutConfirmModal");
  if (!btn || !modalEl) return;

  bindOnce(btn, "logout-confirm", () => {
    if (typeof bootstrap !== "undefined") {
      const modal = bootstrap.Modal.getInstance(modalEl);
      if (modal) modal.hide();
    }
    logout();
  });
}

/* ===============================
   THEME
================================ */

function getStoredThemeMode() {
  const mode = localStorage.getItem("theme") || "system";
 return ["system", "dark", "light"].includes(mode) ? mode : "system";
}

function getResolvedTheme(mode) {
 const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
 if (mode === "system") return prefersDark ? "dark" : "light";
 return mode === "dark" ? "dark" : "light";
}

function syncThemeControls(mode) {
  const resolved = getResolvedTheme(mode);

  const desktopToggleBtn = document.getElementById("themeToggleBtn");
  if (desktopToggleBtn) {
 const nextLabel = resolved === "dark" ? "Ativar tema claro" : "Ativar tema escuro";
    desktopToggleBtn.setAttribute("aria-label", nextLabel);
    desktopToggleBtn.setAttribute("title", nextLabel);
    desktopToggleBtn.setAttribute("data-theme", resolved);
  }

  const mobileToggle = document.getElementById("mobileThemeToggle");
  if (mobileToggle) mobileToggle.checked = resolved === "dark";

  document.querySelectorAll(".theme-option").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === mode);
  });
}

let __mfThemeSwitchTimer = null;

function ensureThemeSwitchStyles() {
  if (document.getElementById("mf-theme-switch-style")) return;

  const style = document.createElement("style");
  style.id = "mf-theme-switch-style";
  style.textContent = `
    html.mf-theme-switching *,
    html.mf-theme-switching *::before,
    html.mf-theme-switching *::after {
      transition: none !important;
      animation: none !important;
    }
  `;

  document.head.appendChild(style);
}

function setThemeSwitchingState(enabled) {
  const root = document.documentElement;
  if (!root) return;

  root.classList.toggle("mf-theme-switching", !!enabled);
  if (document.body) {
    document.body.classList.toggle("mf-theme-switching", !!enabled);
  }
}

function initTheme() {
  if (window.__themeInitialized) return;
  window.__themeInitialized = true;

  applyTheme(getStoredThemeMode());
  setupThemeListeners();
}

function setupThemeListeners() {
  document.querySelectorAll(".theme-option").forEach((btn, i) => {
    bindOnce(btn, `theme-option-${i}`, (e) => {
      e.preventDefault();
      applyTheme(btn.dataset.theme || "system");
    });
  });

  const desktopToggleBtn = document.getElementById("themeToggleBtn");
  bindOnce(desktopToggleBtn, "theme-desktop-toggle", (e) => {
    e.preventDefault();

    const currentResolved =
      document.documentElement.getAttribute("data-bs-theme") === "dark"
        ? "dark"
        : "light";
 const nextTheme = currentResolved === "dark" ? "light" : "dark";

    desktopToggleBtn.classList.remove("is-animating");
    void desktopToggleBtn.offsetWidth;
    desktopToggleBtn.classList.add("is-animating");
    setTimeout(() => desktopToggleBtn.classList.remove("is-animating"), 320);

    applyTheme(nextTheme);
  });

  const mobileToggle = document.getElementById("mobileThemeToggle");
  bindOnce(
    mobileToggle,
    "theme-mobile-toggle",
    () => {
      applyTheme(mobileToggle.checked ? "dark" : "light");
    },
    "change"
  );

  syncThemeControls(getStoredThemeMode());
}

function applyTheme(mode) {
 const normalized = ["system", "light", "dark"].includes(mode) ? mode : "system";
  ensureThemeSwitchStyles();
  setThemeSwitchingState(true);

  if (__mfThemeSwitchTimer) {
    clearTimeout(__mfThemeSwitchTimer);
    __mfThemeSwitchTimer = null;
  }

  localStorage.setItem("theme", normalized);

  const resolved = getResolvedTheme(normalized);
  document.documentElement.setAttribute("data-bs-theme", resolved);

  updateThemeIcon(normalized);

  window.dispatchEvent(
    new CustomEvent("themeChanged", {
      detail: { theme: normalized, resolvedTheme: resolved },
    })
  );

  requestAnimationFrame(() => {
    __mfThemeSwitchTimer = setTimeout(() => {
      setThemeSwitchingState(false);
      __mfThemeSwitchTimer = null;
    }, 120);
  });
}

function updateThemeIcon(mode) {
 const normalized = ["system", "light", "dark"].includes(mode) ? mode : "system";
  syncThemeControls(normalized);
}

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  const currentTheme = getStoredThemeMode();
  if (currentTheme === "system") applyTheme("system");
});

document.addEventListener("DOMContentLoaded", () => {
  initTheme();
  initMoneyInputMasks();
});

if (document.readyState === "complete" || document.readyState === "interactive") {
  setTimeout(() => {
    initTheme();
    initMoneyInputMasks();
  }, 50);
}

/* ===============================
   COR DO APP (novo)
   - aplicada a partir do perfil
================================ */

function normalizeHexColor(value, fallback = "#3b82f6") {
  const raw = String(value || "").trim();
  const match = raw.match(/^#([0-9a-fA-F]{6})$/);
  return match ? `#${match[1].toLowerCase()}` : fallback;
}

function hexToRgbTuple(hex) {
  const normalized = normalizeHexColor(hex, "#3b82f6");
  return [
    Number.parseInt(normalized.slice(1, 3), 16),
    Number.parseInt(normalized.slice(3, 5), 16),
    Number.parseInt(normalized.slice(5, 7), 16),
  ];
}

function rgbTupleToHex(rgb) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function mixHexColor(baseHex, mixHex, mixWeight) {
  const base = hexToRgbTuple(baseHex);
  const mix = hexToRgbTuple(mixHex);
  const w = Math.max(0, Math.min(1, Number(mixWeight) || 0));
  return rgbTupleToHex([
    base[0] * (1 - w) + mix[0] * w,
    base[1] * (1 - w) + mix[1] * w,
    base[2] * (1 - w) + mix[2] * w,
  ]);
}

function getDefaultProfileColorConfig() {
  return {
    default: "blue",
    colors: [
      { key: "blue", label: "Azul", hex: "#3b82f6" },
      { key: "purple", label: "Roxo", hex: "#4a24a3" },
      { key: "yellow", label: "Amarelo", hex: "#f59e0b" },
      { key: "red", label: "Vermelho", hex: "#ef4444" },
      { key: "mint", label: "#00FA9A", hex: "#00FA9A" },
      { key: "spring", label: "#00FF7F", hex: "#00FF7F" },
      { key: "magenta", label: "#D02090", hex: "#D02090" },
    ],
  };
}

function sanitizeProfileColorEntry(entry, index = 0) {
  const fallbackKey = `color_${index + 1}`;
  const key = String(entry?.key || fallbackKey)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  const hex = normalizeHexColor(entry?.hex, "#3b82f6");
  const label = String(entry?.label || hex).trim() || hex;
  const rgb = hexToRgbTuple(hex).join(",");
  const dark = normalizeHexColor(entry?.dark, mixHexColor(hex, "#000000", 0.22));
  const light = normalizeHexColor(entry?.light, mixHexColor(hex, "#ffffff", 0.22));
  return { key, label, hex, rgb, dark, light };
}

function getProfileColorConfig() {
  if (window.__mfProfileColorConfigCache) return window.__mfProfileColorConfigCache;

  const fallback = getDefaultProfileColorConfig();
  const source = window.__MF_PROFILE_COLORS && typeof window.__MF_PROFILE_COLORS === "object"
    ? window.__MF_PROFILE_COLORS
    : fallback;

  const sourceColors = Array.isArray(source.colors) ? source.colors : fallback.colors;
  const seen = new Set();
  const colors = sourceColors
    .map((item, index) => sanitizeProfileColorEntry(item, index))
    .filter((item) => {
      if (!item.key || seen.has(item.key)) return false;
      seen.add(item.key);
      return true;
    });

  const safeColors = colors.length
    ? colors
    : fallback.colors.map((item, index) => sanitizeProfileColorEntry(item, index));

  const requestedDefault = String(source.default || "").trim().toLowerCase();
  const defaultKey = safeColors.some((item) => item.key === requestedDefault)
    ? requestedDefault
    : safeColors[0].key;

  const resolved = { default: defaultKey, colors: safeColors };
  window.__mfProfileColorConfigCache = resolved;
  return resolved;
}

function getAppColorPalette(color) {
  const config = getProfileColorConfig();
  const requested = String(color || "").trim().toLowerCase();
  const selected =
    config.colors.find((item) => item.key === requested) ||
    config.colors.find((item) => item.key === config.default) ||
    config.colors[0];

  return {
    key: selected.key,
    label: selected.label,
    hex: selected.hex,
    rgb: selected.rgb,
    dark: selected.dark,
    light: selected.light,
  };
}

// Aplica no Bootstrap (primary) e também expõe variáveis mf
function applyAppColor(color) {
  const p = getAppColorPalette(color);

  const root = document.documentElement;
  root.style.setProperty("--bs-primary", p.hex);
  root.style.setProperty("--bs-primary-rgb", p.rgb);

  root.style.setProperty("--mf-primary", p.hex);
  root.style.setProperty("--mf-primary-rgb", p.rgb);
  root.style.setProperty("--mf-primary-dark", p.dark);
  root.style.setProperty("--mf-primary-light", p.light);
}

window.getProfileColorConfig = getProfileColorConfig;
window.getProfileColorPalette = getAppColorPalette;

/* ===============================
   MODO PRIVACIDADE (ocultar valores)
================================ */

const MF_PRIVACY_STORAGE_KEY = "mf_privacy_mode";

function isPrivacyModeEnabled() {
  try {
    return localStorage.getItem(MF_PRIVACY_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function applyPrivacyMode(enabled) {
  const active = Boolean(enabled);
  document.documentElement.classList.toggle("mf-privacy-mode", active);

  try {
    localStorage.setItem(MF_PRIVACY_STORAGE_KEY, active ? "1" : "0");
  } catch {}

  const desktopBtn = document.getElementById("privacyToggleBtn");
  const desktopIcon = document.getElementById("privacyToggleIcon");
  if (desktopBtn) {
    desktopBtn.classList.toggle("is-active", active);
    desktopBtn.setAttribute("aria-pressed", active ? "true" : "false");
    const label = active ? "Mostrar valores" : "Ocultar valores";
    desktopBtn.setAttribute("aria-label", label);
    desktopBtn.setAttribute("title", label);
  }
  if (desktopIcon) {
    desktopIcon.className = active ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
  }

  const mobileBtn = document.getElementById("mobilePrivacyToggleBtn");
  const mobileIcon = document.getElementById("mobilePrivacyToggleIcon");
  const mobileLabel = document.getElementById("mobilePrivacyToggleLabel");
  if (mobileBtn) {
    mobileBtn.setAttribute("aria-pressed", active ? "true" : "false");
  }
  if (mobileIcon) {
    mobileIcon.className = active ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
  }
  if (mobileLabel) {
    mobileLabel.textContent = active ? "Mostrar valores" : "Ocultar valores";
  }
}

function initPrivacyMode() {
  applyPrivacyMode(isPrivacyModeEnabled());

  const desktopBtn = document.getElementById("privacyToggleBtn");
  bindOnce(desktopBtn, "privacy-desktop-toggle", (e) => {
    e.preventDefault();
    applyPrivacyMode(!isPrivacyModeEnabled());
  });

  const mobileBtn = document.getElementById("mobilePrivacyToggleBtn");
  bindOnce(mobileBtn, "privacy-mobile-toggle", (e) => {
    e.preventDefault();
    applyPrivacyMode(!isPrivacyModeEnabled());
  });
}

window.initPrivacyMode = initPrivacyMode;
window.applyPrivacyMode = applyPrivacyMode;

if (isPrivacyModeEnabled()) {
  document.documentElement.classList.add("mf-privacy-mode");
}


/* ===============================
   SKELETON LOADING ENGINE
================================ */
(function initMFSkeleton() {
  const WIDTH_PATTERN = ["62%", "48%", "78%", "54%", "68%", "42%"];
  const BAR_HEIGHTS = ["42%", "74%", "58%", "88%", "64%", "50%"];

  function resolveEl(target) {
    if (!target) return null;
    return typeof target === "string" ? document.getElementById(target) : target;
  }

  function setTextLoading(targets, isLoading) {
    const list = Array.isArray(targets) ? targets : [targets];
    list.forEach((t) => {
      const el = resolveEl(t);
      if (!el) return;
      el.classList.toggle("mf-is-loading-text", Boolean(isLoading));
      if (isLoading) {
        el.setAttribute("aria-busy", "true");
      } else {
        el.removeAttribute("aria-busy");
      }
    });
  }

  function setChartLoading(target, isLoading) {
    const el = resolveEl(target);
    if (!el) return;
    const card = el.classList.contains("chart-canvas-card")
      ? el
      : el.closest(".chart-canvas-card") || el.parentElement;
    if (!card) return;

    card.classList.toggle("mf-chart-loading", Boolean(isLoading));
    if (isLoading) {
      card.setAttribute("aria-busy", "true");
      if (!card.querySelector(".mf-chart-skel-overlay")) {
        const overlay = document.createElement("div");
        overlay.className = "mf-chart-skel-overlay";
        overlay.setAttribute("aria-hidden", "true");
        overlay.innerHTML = `
          <div class="mf-chart-skel-bars">
            ${BAR_HEIGHTS.map((h) => `<span class="mf-skel" style="height:${h}"></span>`).join("")}
          </div>
          <div class="mf-chart-skel-axis">
            ${BAR_HEIGHTS.map(() => `<span class="mf-skel mf-skel-block" style="height:10px"></span>`).join("")}
          </div>
        `;
        card.appendChild(overlay);
      }
    } else {
      card.removeAttribute("aria-busy");
      card.querySelectorAll(".mf-chart-skel-overlay").forEach((n) => n.remove());
    }
  }

  function tableRowsMarkup(rows = 5, cols = 6) {
    const html = [];
    for (let r = 0; r < rows; r += 1) {
      const cells = [];
      for (let c = 0; c < cols; c += 1) {
        const w = c === cols - 1 ? "64px" : WIDTH_PATTERN[(r + c) % WIDTH_PATTERN.length];
        const align = c === cols - 1 ? ' style="text-align:right"' : "";
        cells.push(
          `<td${align}><span class="mf-skel" style="width:${w};height:14px"></span></td>`
        );
      }
      html.push(`<tr class="mf-skel-tr" aria-hidden="true">${cells.join("")}</tr>`);
    }
    return html.join("");
  }

  function tableRows(target, { rows = 5, cols = 6 } = {}) {
    const el = resolveEl(target);
    if (!el) return;
    el.setAttribute("aria-busy", "true");
    el.innerHTML = tableRowsMarkup(rows, cols);
  }

  function cardsMarkup({ count = 3, colClass = "col-12 col-md-6 col-xl-4", lines = 3 } = {}) {
    const items = [];
    for (let i = 0; i < count; i += 1) {
      const bodyLines = [];
      for (let l = 0; l < lines; l += 1) {
        const w = WIDTH_PATTERN[(i + l) % WIDTH_PATTERN.length];
        bodyLines.push(`<span class="mf-skel mf-skel-block" style="width:${w};height:12px"></span>`);
      }
      const inner = `
        <div class="mf-skel-card" aria-hidden="true">
          <div class="d-flex justify-content-between align-items-center gap-2">
            <span class="mf-skel" style="width:52%;height:16px"></span>
            <span class="mf-skel mf-skel-pill" style="width:60px;height:20px"></span>
          </div>
          <span class="mf-skel" style="width:42%;height:24px"></span>
          <div class="d-flex flex-column gap-2 mt-1">${bodyLines.join("")}</div>
          <span class="mf-skel mf-skel-block mf-skel-pill mt-1" style="height:6px"></span>
        </div>
      `;
      items.push(colClass ? `<div class="${colClass}">${inner}</div>` : inner);
    }
    return items.join("");
  }

  function cards(target, options = {}) {
    const el = resolveEl(target);
    if (!el) return;
    el.setAttribute("aria-busy", "true");
    el.innerHTML = cardsMarkup(options);
  }

  function listRowsMarkup({ count = 4, showIcon = true, showRight = true } = {}) {
    const rows = [];
    for (let i = 0; i < count; i += 1) {
      const w1 = WIDTH_PATTERN[i % WIDTH_PATTERN.length];
      const w2 = WIDTH_PATTERN[(i + 2) % WIDTH_PATTERN.length];
      rows.push(`
        <div class="mf-skel-row" aria-hidden="true">
          <div class="mf-skel-row-left">
            ${showIcon ? '<span class="mf-skel mf-skel-circle" style="width:34px;height:34px"></span>' : ""}
            <div class="mf-skel-row-stack">
              <span class="mf-skel" style="width:${w1};height:13px"></span>
              <span class="mf-skel" style="width:${w2};height:10px"></span>
            </div>
          </div>
          ${showRight ? '<span class="mf-skel" style="width:76px;height:15px"></span>' : ""}
        </div>
      `);
    }
    return rows.join("");
  }

  function listRows(target, options = {}) {
    const el = resolveEl(target);
    if (!el) return;
    el.setAttribute("aria-busy", "true");
    el.innerHTML = listRowsMarkup(options);
  }

  function clearBusy(targets) {
    const list = Array.isArray(targets) ? targets : [targets];
    list.forEach((t) => {
      const el = resolveEl(t);
      if (el) el.removeAttribute("aria-busy");
    });
  }

  window.MFSkeleton = {
    setTextLoading,
    setChartLoading,
    tableRows,
    tableRowsMarkup,
    cards,
    cardsMarkup,
    listRows,
    listRowsMarkup,
    clearBusy,
  };
})();
