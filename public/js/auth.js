document.addEventListener("DOMContentLoaded", () => {
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (isStandalone) {
    const existingToken = localStorage.getItem("token");
    const redirectKey = "mf_login_redirect_once";

    try {
      if (existingToken && sessionStorage.getItem(redirectKey) !== "1") {
        sessionStorage.setItem(redirectKey, "1");
        window.location.href = "dashboard.html";
        return;
      }
    } catch {
      // fallback: if sessionStorage fails, avoid looping
    }
  }

  const form = document.getElementById("loginForm");
  if (!form) return;

  // Convite pendente (aberto por link): avisa e leva para a família após o login.
  const pendingInvite = window.MFInvite?.get?.() || "";
  const inviteNotice = document.getElementById("inviteNotice");
  if (pendingInvite && inviteNotice) {
    document.getElementById("inviteNoticeCode").textContent = pendingInvite;
    inviteNotice.classList.remove("d-none");
  }
  const afterLoginUrl = () => (window.MFInvite?.get?.() ? "family.html" : "dashboard.html");

  const submitBtn = form.querySelector(".btn-auth");

  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");

  /* =========================
   * Toggle de senha (UI)
   * ========================= */
  const togglePassword = document.getElementById("togglePassword");
  if (togglePassword && passwordInput) {
    const eyeIcon = togglePassword.querySelector("i");

    togglePassword.addEventListener("click", () => {
      const type = passwordInput.getAttribute("type") === "password" ? "text" : "password";
      passwordInput.setAttribute("type", type);

      if (eyeIcon) {
        eyeIcon.classList.toggle("fa-eye");
        eyeIcon.classList.toggle("fa-eye-slash");
      }
    });
  }

  /* =========================
   * Lembrar usuário (email)
   * ========================= */
  const rememberCheckbox = document.getElementById("rememberCheckbox");
  const rememberMe = document.getElementById("rememberMe");

  // Restaura email salvo
  const savedEmail = localStorage.getItem("rememberedEmail");
  if (savedEmail && emailInput) {
    emailInput.value = savedEmail;
    rememberCheckbox?.classList.add("checked");
    rememberMe?.setAttribute("aria-checked", "true");
  }

  if (rememberMe && rememberCheckbox) {
    const toggleRemember = () => {
      const checked = rememberCheckbox.classList.toggle("checked");
      rememberMe.setAttribute("aria-checked", checked ? "true" : "false");
    };
    rememberMe.addEventListener("click", toggleRemember);
    rememberMe.addEventListener("keydown", (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        toggleRemember();
      }
    });
  }

  /* =========================
   * Submit real (API)
   * ========================= */
  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = (emailInput?.value || "").trim();
    const password = passwordInput?.value || "";

    if (!email || !password) {
      showAlert("Informe email e senha.", "warning", "triangle-exclamation");
      return;
    }

    setLoading(submitBtn, true);

    try {
      const data = await apiFetch("/auth/login", "POST", { email, password });

      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user || null));

      // =========================
      // SYNC PROFILE PREFS (nome/avatar) para o navbar
      // - O profileMenu.js lê de profilePrefs:<userId>
      // =========================
      if (data.user?.id) {
        const key = `profilePrefs:${data.user.id}`;
        let prefs = {};
        try {
          prefs = JSON.parse(localStorage.getItem(key) || "{}");
        } catch {
          prefs = {};
        }

        // mantém cor anterior se existir
        if (!prefs.color) prefs.color = "blue";

        // sincroniza do backend
        if (data.user.name) prefs.name = data.user.name;
        prefs.avatarUrl = data.user.avatarUrl || null;

        // se existir base64 antigo, remove para priorizar backend
        if (prefs.avatarUrl) delete prefs.avatarDataUrl;

        localStorage.setItem(key, JSON.stringify(prefs));
      }

      const isRemembered = rememberCheckbox?.classList.contains("checked");
      if (isRemembered) localStorage.setItem("rememberedEmail", email);
      else localStorage.removeItem("rememberedEmail");

      showAlert("Login realizado com sucesso!", "success", "check-circle");

      setTimeout(() => {
        window.location.href = afterLoginUrl();
      }, 800);
    } catch (err) {
      showAlert(err.message || "Email ou senha inválidos", "danger", "triangle-exclamation");
    } finally {
      setLoading(submitBtn, false);
    }
  });

  /* =========================
   * Perfil de teste (somente development / DEV_DEMO_MODE=1)
   * ========================= */
  const devDemoBtn = document.getElementById("devDemoLoginBtn");
  if (devDemoBtn && window.__MF_DEV_DEMO__ === true) {
    devDemoBtn.classList.remove("d-none");
    devDemoBtn.addEventListener("click", async () => {
      setLoading(devDemoBtn, true);
      try {
        const data = await apiFetch("/auth/dev-demo-login", "POST", { profile: "owner" });
        localStorage.setItem("token", data.token);
        localStorage.setItem("user", JSON.stringify(data.user || null));
        if (data.user?.id) {
          const key = `profilePrefs:${data.user.id}`;
          localStorage.setItem(
            key,
            JSON.stringify({
              name: data.user.name || "Lucas Silva",
              avatarUrl: data.user.avatarUrl || null,
            })
          );
        }
        showAlert("Entrando no perfil de teste...", "success", "check-circle");
        setTimeout(() => {
          window.location.href = afterLoginUrl();
        }, 400);
      } catch (err) {
        showAlert(err.message || "Não foi possível entrar no perfil de teste", "danger", "triangle-exclamation");
      } finally {
        setLoading(devDemoBtn, false);
      }
    });
  }

  // Foco inicial
  emailInput?.focus();
});
