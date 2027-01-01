(function () {
  const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
  let gisLoadPromise = null;
  let inFlight = false;

  function loadGisScript() {
    if (window.google?.accounts?.oauth2) {
      return Promise.resolve(window.google.accounts.oauth2);
    }
    if (gisLoadPromise) return gisLoadPromise;

    gisLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
      if (existing) {
        existing.addEventListener("load", () => {
          if (window.google?.accounts?.oauth2) resolve(window.google.accounts.oauth2);
          else reject(new Error("GIS indisponível"));
        });
        existing.addEventListener("error", () => reject(new Error("Falha ao carregar Google")));
        return;
      }

      const script = document.createElement("script");
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.accounts?.oauth2) resolve(window.google.accounts.oauth2);
        else reject(new Error("GIS indisponível"));
      };
      script.onerror = () => reject(new Error("Falha ao carregar Google"));
      document.head.appendChild(script);
    });

    return gisLoadPromise;
  }

  function syncAuthSession(data) {
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user || null));

    if (data.user?.id) {
      const key = `profilePrefs:${data.user.id}`;
      let prefs = {};
      try {
        prefs = JSON.parse(localStorage.getItem(key) || "{}");
      } catch {
        prefs = {};
      }

      if (!prefs.color) prefs.color = "blue";
      if (data.user.name) prefs.name = data.user.name;
      prefs.avatarUrl = data.user.avatarUrl || null;
      if (prefs.avatarUrl) delete prefs.avatarDataUrl;

      localStorage.setItem(key, JSON.stringify(prefs));
    }
  }

  function resolveInviteCode() {
    const input = document.getElementById("inviteCode");
    const fromInput = String(input?.value || "").trim().toUpperCase();
    if (fromInput) return fromInput;
    return String(window.MFInvite?.get?.() || "").trim().toUpperCase();
  }

  function initGoogleAuthSlot(slot) {
    const button = slot.querySelector("[data-google-auth-btn]");
    if (!button) return;

    const clientId = String(window.__MF_GOOGLE_CLIENT_ID__ || "").trim();
    const labelEl = button.querySelector("span");
    const defaultLabel = labelEl ? labelEl.textContent : "Continuar com o Google";

    let tokenClient = null;
    let loadFailed = false;

    function setBusy(busy, labelText) {
      slot.classList.toggle("is-busy", busy);
      button.disabled = busy;
      button.setAttribute("aria-busy", busy ? "true" : "false");
      if (labelEl) {
        labelEl.textContent = busy ? labelText || "Conectando com o Google..." : defaultLabel;
      }
    }

    async function handleTokenResponse(response) {
      if (response?.error) {
        inFlight = false;
        setBusy(false);
        if (response.error === "access_denied") return;
        if (typeof showAlert === "function") {
          showAlert("Não foi possível concluir o acesso com o Google.", "warning", "triangle-exclamation");
        }
        return;
      }

      const accessToken = String(response?.access_token || "").trim();
      if (!accessToken) {
        inFlight = false;
        setBusy(false);
        return;
      }

      setBusy(true, "Validando conta...");
      const inviteCode = resolveInviteCode();

      try {
        const data = await apiFetch("/auth/google", "POST", {
          accessToken,
          ...(inviteCode ? { inviteCode } : {}),
        });

        syncAuthSession(data);

        if (data.isNewUser && inviteCode) {
          window.MFInvite?.clear?.();
        }

        const successMessage = data.isNewUser
          ? "Conta criada com o Google!"
          : "Login com Google realizado com sucesso!";

        if (typeof showAlert === "function") {
          showAlert(successMessage, "success", "check-circle");
        }

        const targetUrl = window.MFInvite?.get?.() ? "family.html" : "dashboard.html";
        setTimeout(() => {
          window.location.href = targetUrl;
        }, 650);
      } catch (err) {
        if (typeof showAlert === "function") {
          showAlert(
            err?.message || "Não foi possível entrar com o Google. Tente novamente.",
            "danger",
            "triangle-exclamation"
          );
        }
      } finally {
        inFlight = false;
        setBusy(false);
      }
    }

    function handleOAuthError(err) {
      inFlight = false;
      setBusy(false);
      if (!err || err.type === "popup_closed") return;
      if (err.type === "popup_failed_to_open") {
        if (typeof showAlert === "function") {
          showAlert("Permita a abertura da janela do Google para continuar.", "warning", "triangle-exclamation");
        }
        return;
      }
      if (typeof showAlert === "function") {
        showAlert("Não foi possível abrir o login com Google. Tente novamente.", "warning", "triangle-exclamation");
      }
    }

    function ensureTokenClient(oauth2) {
      if (tokenClient) return tokenClient;
      tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: "openid email profile",
        callback: handleTokenResponse,
        error_callback: handleOAuthError,
      });
      return tokenClient;
    }

    if (clientId) {
      // Preload quietly so clicking opens the Google popup synchronously without popup-blocker issues
      loadGisScript()
        .then((oauth2) => {
          ensureTokenClient(oauth2);
        })
        .catch(() => {
          loadFailed = true;
        });
    }

    button.addEventListener("click", async () => {
      if (inFlight) return;

      if (!clientId) {
        if (typeof showAlert === "function") {
          showAlert(
            "O acesso com Google ainda não está disponível. Entre usando seu e-mail e senha.",
            "info",
            "circle-info"
          );
        }
        return;
      }

      if (tokenClient) {
        inFlight = true;
        setBusy(true, "Abrindo Google...");
        try {
          tokenClient.requestAccessToken({ prompt: "select_account" });
        } catch {
          inFlight = false;
          setBusy(false);
          if (typeof showAlert === "function") {
            showAlert("Não foi possível abrir a janela do Google. Tente novamente.", "warning", "triangle-exclamation");
          }
        }
        return;
      }

      if (loadFailed) {
        gisLoadPromise = null;
        loadFailed = false;
      }

      inFlight = true;
      setBusy(true, "Conectando com o Google...");
      try {
        const oauth2 = await loadGisScript();
        const client = ensureTokenClient(oauth2);
        client.requestAccessToken({ prompt: "select_account" });
      } catch {
        loadFailed = true;
        inFlight = false;
        setBusy(false);
        if (typeof showAlert === "function") {
          showAlert(
            "Não foi possível conectar ao Google agora. Tente novamente ou use seu e-mail e senha.",
            "warning",
            "triangle-exclamation"
          );
        }
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const slots = document.querySelectorAll("[data-google-auth-slot]");
    slots.forEach(initGoogleAuthSlot);
  });
})();
