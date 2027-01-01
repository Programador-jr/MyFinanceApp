/* Convite de família por link.
 * O link compartilhado é /family.html?invite=CODIGO. Quem abre sem estar logado
 * passa pelo login ou pelo cadastro; o código fica guardado aqui até ser usado. */
(function () {
  const STORAGE_KEY = "mf_pending_invite";
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
  const CODE_PATTERN = /^[A-Z0-9]{4,16}$/;

  function normalize(raw) {
    const code = String(raw || "").trim().toUpperCase().replace(/\s+/g, "");
    return CODE_PATTERN.test(code) ? code : "";
  }

  function save(code) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, savedAt: Date.now() }));
    } catch (_) {}
  }

  function get() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      const code = normalize(parsed?.code);
      if (!code || Date.now() - Number(parsed.savedAt || 0) > MAX_AGE_MS) {
        localStorage.removeItem(STORAGE_KEY);
        return "";
      }
      return code;
    } catch (_) {
      return "";
    }
  }

  function clear() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }

  function buildLink(code) {
    const clean = normalize(code);
    if (!clean) return "";
    return `${window.location.origin}/family.html?invite=${encodeURIComponent(clean)}`;
  }

  // Captura o código da URL assim que o script carrega, antes de qualquer
  // redirecionamento para o login.
  function captureFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = normalize(params.get("invite"));
      if (code) save(code);
      return code;
    } catch (_) {
      return "";
    }
  }

  captureFromUrl();

  window.MFInvite = { get, clear, buildLink, normalize };
})();
