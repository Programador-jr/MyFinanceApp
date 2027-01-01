(function () {
  const IDLE_LIMIT_MS = 30 * 60 * 1000;
  const ACTIVITY_THROTTLE_MS = 5000;
  const TOKEN_KEY = "token";
  const LAST_ACTIVITY_KEY = "last_activity_at";

  let idleTimer = null;
  let lastRecordedAt = 0;

  function doLogout(reason = "idle") {
    if (typeof window.appLogout === "function") {
      window.appLogout(reason);
      return;
    }

    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(LAST_ACTIVITY_KEY);
    } catch (_) {}

    const p = window.location.pathname || "";
    if (!p.endsWith("login.html") && !p.endsWith("index.html") && p !== "/") {
      window.location.href = "login.html?reason=" + encodeURIComponent(reason);
    }
  }

  function setLastActivityNow(now) {
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    } catch (_) {}
  }

  function getLastActivity() {
    const v = localStorage.getItem(LAST_ACTIVITY_KEY);
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function scheduleIdleTimer() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => doLogout("idle"), IDLE_LIMIT_MS);
  }

  function resetIdleTimer(force = false) {
    if (!localStorage.getItem(TOKEN_KEY)) return;

    const now = Date.now();
    if (!force && now - lastRecordedAt < ACTIVITY_THROTTLE_MS) {
      return;
    }

    lastRecordedAt = now;
    setLastActivityNow(now);
    scheduleIdleTimer();
  }

  function checkIdleOnReturn() {
    if (!localStorage.getItem(TOKEN_KEY)) return;

    const last = getLastActivity();
    if (!last) {
      resetIdleTimer(true);
      return;
    }

    const diff = Date.now() - last;
    if (diff >= IDLE_LIMIT_MS) {
      doLogout("idle");
    } else {
      resetIdleTimer(true);
    }
  }

  ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"].forEach((evt) => {
    window.addEventListener(evt, () => resetIdleTimer(false), { passive: true });
  });

  window.addEventListener("focus", checkIdleOnReturn);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkIdleOnReturn();
  });

  resetIdleTimer(true);
})();
