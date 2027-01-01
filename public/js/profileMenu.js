function getProfileToken() {
  return typeof window.getToken === "function"
    ? window.getToken()
    : localStorage.getItem("token");
}

function getUserKey() {
  const token = getProfileToken();
  const data = token && typeof window.parseJwtSafe === "function" ? window.parseJwtSafe(token) : null;
  return data?.id || "anonymous";
}

function storageKey() {
  return `profilePrefs:${getUserKey()}`;
}

function getProfile() {
  try {
    return JSON.parse(localStorage.getItem(storageKey()) || "{}");
  } catch {
    return {};
  }
}

function setProfile(prefs) {
  localStorage.setItem(storageKey(), JSON.stringify(prefs));
}

function getLoggedUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
}

// Family role on <html data-family-role>, so pages hide what the role cannot do
// (the server enforces it either way). Refreshed from /family in case the role changed.
function applyFamilyRoleAttr(role) {
  const value = ["owner", "admin", "member"].includes(role) ? role : "member";
  document.documentElement.dataset.familyRole = value;
}

(function initFamilyRoleAttr() {
  const user = getLoggedUser();
  if (!user) return;
  applyFamilyRoleAttr(user.familyRole);
  if (typeof apiFetch !== "function" || !user.familyId) return;
  setTimeout(async () => {
    try {
      const data = await apiFetch("/family", "GET", null, { silent: true });
      const role = data?.currentUserRole;
      if (!role) return;
      applyFamilyRoleAttr(role);
      if (role !== user.familyRole) {
        localStorage.setItem("user", JSON.stringify({ ...user, familyRole: role }));
      }
    } catch {
      // keep the stored role
    }
  }, 0);
})();

function pickInitial(name) {
  const s = String(name || "").trim();
  return s ? s[0].toUpperCase() : "U";
}

function getProfileColorConfigSafe() {
  const fallback = {
    default: "blue",
    colors: [
      { key: "blue", label: "Azul", hex: "#3b82f6" },
      { key: "purple", label: "Roxo", hex: "#4a24a3" },
      { key: "yellow", label: "Amarelo", hex: "#f59e0b" },
      { key: "red", label: "Vermelho", hex: "#ef4444" },
    ],
  };

  if (typeof window.getProfileColorConfig === "function") {
    try {
      const config = window.getProfileColorConfig();
      if (config && Array.isArray(config.colors) && config.colors.length) return config;
    } catch {
      // use fallback
    }
  }

  return fallback;
}

function getProfileColorItems() {
  const config = getProfileColorConfigSafe();
  return Array.isArray(config.colors) ? config.colors : [];
}

function getDefaultProfileColorKey() {
  const config = getProfileColorConfigSafe();
  const items = getProfileColorItems();
  if (!items.length) return "blue";
  const defaultKey = String(config.default || "").trim().toLowerCase();
  if (items.some((item) => item.key === defaultKey)) return defaultKey;
  return items[0].key;
}

function isValidProfileColorKey(colorKey) {
  const key = String(colorKey || "").trim().toLowerCase();
  return getProfileColorItems().some((item) => item.key === key);
}

function escapeHtmlAttr(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function colorHex(color) {
  const key = String(color || "").trim().toLowerCase();
  const items = getProfileColorItems();
  const defaultKey = getDefaultProfileColorKey();
  const selected =
    items.find((item) => item.key === key) ||
    items.find((item) => item.key === defaultKey) ||
    items[0];
  return selected?.hex || "#3b82f6";
}

function renderProfileColorPickers() {
  const items = getProfileColorItems();
  if (!items.length) return;

  const markup = items
    .map((item) => {
      const key = escapeHtmlAttr(item.key);
      const title = escapeHtmlAttr(item.label || item.hex || item.key);
      const hex = escapeHtmlAttr(item.hex || "#3b82f6");
      return `<button class="profile-color" type="button" data-color="${key}" title="${title}" style="background:${hex}"></button>`;
    })
    .join("");

  document.querySelectorAll(".profile-color-picker").forEach((picker) => {
    picker.innerHTML = markup;
  });
}

function bindProfileColorButtons() {
  const defaultColor = getDefaultProfileColorKey();
  document
    .querySelectorAll(".profile-color-picker .profile-color")
    .forEach((btn) => {
      if (btn.dataset.profileColorBound === "1") return;
      btn.dataset.profileColorBound = "1";
      btn.addEventListener("click", () => {
        const prefs = getProfile();
        const selected = String(btn.dataset.color || "").trim().toLowerCase();
        prefs.color = isValidProfileColorKey(selected) ? selected : defaultColor;
        setProfile(prefs);
        applyProfileToNavbar({ source: "color" });
      });
    });
}

function getApiOrigin() {
  const raw = (window.__API_URL__ || "/api").trim();

  try {
    return new URL(raw, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

function resolveAvatarUrl(avatarUrl) {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl)) return avatarUrl;

  const origin = getApiOrigin();

  try {
    return new URL(avatarUrl, origin).toString();
  } catch {
    return `${origin}${avatarUrl}`;
  }
}

function setTextById(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function setValueById(id, value) {
  const el = document.getElementById(id);
  if (el) el.value = value;
}

function setBadgeColorById(id, colorHexValue) {
  const el = document.getElementById(id);
  if (el) el.style.background = colorHexValue;
}

function applyAvatar({ imgId, fallbackId, name, color, avatarUrl }) {
  const img = document.getElementById(imgId);
  const fallback = document.getElementById(fallbackId);
  if (!img || !fallback) return;

  const initial = pickInitial(name);

  fallback.textContent = initial;

  if (avatarUrl) {
    img.src = avatarUrl;
    img.classList.remove("d-none");
    fallback.classList.add("d-none");

    img.onerror = () => {
      img.classList.add("d-none");
      fallback.classList.remove("d-none");
      fallback.textContent = initial;
    };

    return;
  }

  img.classList.add("d-none");
  fallback.classList.remove("d-none");
}

function ensureDefaultProfileName() {
  const prefs = getProfile();
  if (prefs.name && prefs.name.trim()) return;

  const user = getLoggedUser();
  const fallbackName =
    (user && (user.name || user.nome)) ||
    (user && user.email) ||
    "Usuario";

  prefs.name = String(fallbackName).trim() || "Usuario";
  if (!isValidProfileColorKey(prefs.color)) prefs.color = getDefaultProfileColorKey();

  setProfile(prefs);
}

function emitProfileUpdated(name, color, source = "profile") {
  document.dispatchEvent(
    new CustomEvent("profileUpdated", {
      detail: {
        name,
        color,
        source,
        prefs: getProfile(),
        user: getLoggedUser(),
      },
    })
  );
}

function applyProfileToNavbar(options = {}) {
  const prefs = getProfile();
  const user = getLoggedUser();

  const name =
    String(
      prefs.name ||
        user?.name ||
        user?.nome ||
        user?.email ||
        "Usuario"
    ).trim() || "Usuario";

  const colorKey = isValidProfileColorKey(prefs.color)
    ? String(prefs.color).trim().toLowerCase()
    : getDefaultProfileColorKey();
  const color = colorHex(colorKey);
  const avatarUrl = resolveAvatarUrl(prefs.avatarUrl) || prefs.avatarDataUrl || null;

  setTextById("userDisplayName", name);
  setTextById("mobileUserDisplayName", name);
  setTextById("settingsProfileName", name);

  if (user?.email) setTextById("settingsProfileEmail", user.email);

  setValueById("profileNameInput", prefs.name || "");

  setBadgeColorById("userAvatarBadge", color);
  setBadgeColorById("mobileUserAvatarBadge", color);
  setBadgeColorById("settingsAvatarBadge", color);

  applyAvatar({
    imgId: "userAvatarImg",
    fallbackId: "userAvatarFallback",
    name,
    color,
    avatarUrl,
  });

  applyAvatar({
    imgId: "mobileAvatarImg",
    fallbackId: "mobileAvatarFallback",
    name,
    color,
    avatarUrl,
  });

  applyAvatar({
    imgId: "mobileSidebarAvatarImg",
    fallbackId: "mobileSidebarAvatarFallback",
    name,
    color,
    avatarUrl,
  });

  applyAvatar({
    imgId: "settingsAvatarImg",
    fallbackId: "settingsAvatarFallback",
    name,
    color,
    avatarUrl,
  });

  document
    .querySelectorAll(".profile-color-picker .profile-color")
    .forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.color === colorKey);
    });

  if (typeof applyAppColor === "function") applyAppColor(colorKey);

  emitProfileUpdated(name, colorKey, options?.source || "profile");
}

function closeUserDropdown() {
  const btn = document.getElementById("userMenuBtn");
  if (!btn || typeof bootstrap === "undefined") return;

  const inst = bootstrap.Dropdown.getInstance(btn) || new bootstrap.Dropdown(btn);
  inst.hide();
}

function openModalSafely(modalEl) {
  if (!modalEl || typeof bootstrap === "undefined") return;

  closeUserDropdown();
  setTimeout(() => {
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }, 80);
}

function bindDropdownModalFix() {
  const userMenu = document.getElementById("userMenu");
  if (!userMenu || userMenu.__modalFixBound) return;

  userMenu.__modalFixBound = true;

  userMenu.addEventListener("click", (e) => {
    const trigger = e.target.closest('[data-bs-toggle="modal"]');
    if (!trigger) return;

    const selector = trigger.getAttribute("data-bs-target");
    if (!selector || !selector.startsWith("#")) return;

    const modalEl = document.querySelector(selector);
    if (!modalEl) return;

    e.preventDefault();
    e.stopPropagation();

    openModalSafely(modalEl);
  });
}

function bindProfileMenu() {
  if (window.__profileMenuBound) return;

  bindDropdownModalFix();
  renderProfileColorPickers();
  bindProfileColorButtons();

  const saveNameBtn = document.getElementById("saveProfileNameBtn");
  const nameInput = document.getElementById("profileNameInput");
  const avatarInput = document.getElementById("profileAvatarInput");

  window.__profileMenuBound = true;

  if (!saveNameBtn || !nameInput || !avatarInput) return;

  document.querySelectorAll('[data-profile-open="name"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const prefs = getProfile();
      nameInput.value = prefs.name || "";
      openModalSafely(document.getElementById("editNameModal"));
    });
  });

  document.querySelectorAll('[data-profile-open="avatar"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      openModalSafely(document.getElementById("editAvatarModal"));
    });
  });

  saveNameBtn.addEventListener("click", async () => {
    const newName = (nameInput.value || "").trim() || "Usuario";

    try {
      const data = await apiFetch("/users/me", "PATCH", { name: newName });

      const prefs = getProfile();
      prefs.name = data.user?.name || newName;
      if (!isValidProfileColorKey(prefs.color)) prefs.color = getDefaultProfileColorKey();
      setProfile(prefs);

      const user = getLoggedUser() || {};
      user.name = data.user?.name || newName;
      localStorage.setItem("user", JSON.stringify(user));

      const modalEl = document.getElementById("editNameModal");
      const modal = modalEl ? bootstrap.Modal.getInstance(modalEl) : null;
      if (modal) modal.hide();

      applyProfileToNavbar();
      if (typeof showAlert === "function") {
        showAlert("Nome atualizado", "success", "check-circle");
      }
    } catch {
      // apiFetch j? exibe erro
    }
  });

  const setAvatarModalError = (message) => {
    const banner = document.getElementById("avatarErrorBanner");
    if (!banner) return;
    if (!message) {
      banner.textContent = "";
      banner.classList.add("d-none");
      return;
    }
    banner.textContent = message;
    banner.classList.remove("d-none");
  };

  const resetAvatarEditor = () => {
    setAvatarModalError("");
    const dropZone = document.getElementById("avatarDropZone");
    const stage = document.getElementById("avatarEditorStage");
    const saveBtn = document.getElementById("saveProfileAvatarBtn");
    const progressWrap = document.getElementById("avatarUploadProgressWrap");
    const progressBar = document.getElementById("avatarUploadProgressBar");
    const progressPct = document.getElementById("avatarUploadProgressPct");
    const zoomRange = document.getElementById("avatarZoomRange");

    avatarInput.value = "";
    if (dropZone) dropZone.classList.remove("d-none");
    if (stage) stage.classList.add("d-none");
    if (saveBtn) saveBtn.disabled = true;
    if (progressWrap) progressWrap.classList.add("d-none");
    if (progressBar) progressBar.style.width = "0%";
    if (progressPct) progressPct.textContent = "0%";
    if (zoomRange) zoomRange.value = "1";
  };

  const avatarModalEl = document.getElementById("editAvatarModal");
  const avatarDropZone = document.getElementById("avatarDropZone");
  const avatarStage = document.getElementById("avatarEditorStage");
  const avatarCanvas = document.getElementById("avatarCropCanvas");
  const avatarZoomRange = document.getElementById("avatarZoomRange");
  const avatarRotateBtn = document.getElementById("avatarRotateBtn");
  const avatarChangeFileBtn = document.getElementById("avatarChangeFileBtn");
  const saveAvatarBtn = document.getElementById("saveProfileAvatarBtn");
  const progressWrap = document.getElementById("avatarUploadProgressWrap");
  const progressBar = document.getElementById("avatarUploadProgressBar");
  const progressPct = document.getElementById("avatarUploadProgressPct");
  const progressLabel = document.getElementById("avatarUploadProgressLabel");

  const avatarState = {
    img: null,
    zoom: 1,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    objectUrl: null,
  };

  const renderAvatarCanvas = () => {
    if (!avatarCanvas || !avatarState.img) return;
    const ctx = avatarCanvas.getContext("2d");
    if (!ctx) return;

    const size = avatarCanvas.width;
    ctx.clearRect(0, 0, size, size);

    const img = avatarState.img;
    const isSwapped = avatarState.rotation % 180 !== 0;
    const naturalW = isSwapped ? img.height : img.width;
    const naturalH = isSwapped ? img.width : img.height;
    const baseScale = Math.max(size / naturalW, size / naturalH);
    const scale = baseScale * avatarState.zoom;

    ctx.save();
    ctx.translate(size / 2 + avatarState.offsetX, size / 2 + avatarState.offsetY);
    ctx.rotate((avatarState.rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();
  };

  const loadSelectedAvatarFile = (file) => {
    if (!file) return;
    setAvatarModalError("");

    const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowed.has(String(file.type || "").toLowerCase())) {
      setAvatarModalError("Formato não suportado. Escolha uma imagem JPG, PNG ou WEBP.");
      avatarInput.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setAvatarModalError("A imagem ultrapassa 5MB. Escolha um arquivo menor.");
      avatarInput.value = "";
      return;
    }

    if (avatarState.objectUrl) {
      URL.revokeObjectURL(avatarState.objectUrl);
      avatarState.objectUrl = null;
    }

    const url = URL.createObjectURL(file);
    avatarState.objectUrl = url;
    const img = new Image();
    img.onload = () => {
      avatarState.img = img;
      avatarState.zoom = 1;
      avatarState.rotation = 0;
      avatarState.offsetX = 0;
      avatarState.offsetY = 0;
      if (avatarZoomRange) avatarZoomRange.value = "1";
      if (avatarDropZone) avatarDropZone.classList.add("d-none");
      if (avatarStage) avatarStage.classList.remove("d-none");
      if (saveAvatarBtn) saveAvatarBtn.disabled = false;
      renderAvatarCanvas();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      avatarState.objectUrl = null;
      setAvatarModalError("Não foi possível ler esta imagem. O arquivo pode estar corrompido.");
      avatarInput.value = "";
    };
    img.src = url;
  };

  avatarModalEl?.addEventListener("hidden.bs.modal", () => {
    if (avatarState.objectUrl) {
      URL.revokeObjectURL(avatarState.objectUrl);
      avatarState.objectUrl = null;
    }
    avatarState.img = null;
    resetAvatarEditor();
  });

  avatarInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) loadSelectedAvatarFile(file);
  });

  if (avatarDropZone) {
    avatarDropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      avatarDropZone.classList.add("is-dragover");
    });
    avatarDropZone.addEventListener("dragleave", () => {
      avatarDropZone.classList.remove("is-dragover");
    });
    avatarDropZone.addEventListener("drop", (e) => {
      e.preventDefault();
      avatarDropZone.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      if (file) loadSelectedAvatarFile(file);
    });
  }

  avatarChangeFileBtn?.addEventListener("click", () => {
    resetAvatarEditor();
    avatarInput.click();
  });

  avatarZoomRange?.addEventListener("input", () => {
    avatarState.zoom = Math.max(1, Math.min(3, Number(avatarZoomRange.value) || 1));
    renderAvatarCanvas();
  });

  avatarRotateBtn?.addEventListener("click", () => {
    avatarState.rotation = (avatarState.rotation + 90) % 360;
    avatarState.offsetX = 0;
    avatarState.offsetY = 0;
    renderAvatarCanvas();
  });

  if (avatarCanvas) {
    avatarCanvas.addEventListener("pointerdown", (e) => {
      if (!avatarState.img) return;
      avatarState.dragging = true;
      avatarState.lastX = e.clientX;
      avatarState.lastY = e.clientY;
      avatarCanvas.setPointerCapture?.(e.pointerId);
    });
    avatarCanvas.addEventListener("pointermove", (e) => {
      if (!avatarState.dragging) return;
      avatarState.offsetX += e.clientX - avatarState.lastX;
      avatarState.offsetY += e.clientY - avatarState.lastY;
      avatarState.lastX = e.clientX;
      avatarState.lastY = e.clientY;
      renderAvatarCanvas();
    });
    const stopDrag = () => {
      avatarState.dragging = false;
    };
    avatarCanvas.addEventListener("pointerup", stopDrag);
    avatarCanvas.addEventListener("pointercancel", stopDrag);
  }

  saveAvatarBtn?.addEventListener("click", async () => {
    if (!avatarState.img || !avatarCanvas) return;
    setAvatarModalError("");

    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 512;
    exportCanvas.height = 512;
    const ctx = exportCanvas.getContext("2d");
    const scaleFactor = 512 / avatarCanvas.width;

    const img = avatarState.img;
    const isSwapped = avatarState.rotation % 180 !== 0;
    const naturalW = isSwapped ? img.height : img.width;
    const naturalH = isSwapped ? img.width : img.height;
    const baseScale = Math.max(512 / naturalW, 512 / naturalH);
    const scale = baseScale * avatarState.zoom;

    ctx.save();
    ctx.translate(
      256 + avatarState.offsetX * scaleFactor,
      256 + avatarState.offsetY * scaleFactor
    );
    ctx.rotate((avatarState.rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    ctx.restore();

    const exportBlob = await new Promise((resolve) => {
      exportCanvas.toBlob(
        (b) => {
          if (b) return resolve(b);
          exportCanvas.toBlob((fb) => resolve(fb), "image/jpeg", 0.9);
        },
        "image/webp",
        0.9
      );
    });

    if (!exportBlob) {
      setAvatarModalError("Erro ao processar recorte da imagem.");
      return;
    }

    const fd = new FormData();
    const ext = exportBlob.type === "image/jpeg" ? "jpg" : "webp";
    fd.append("avatar", exportBlob, `avatar.${ext}`);

    saveAvatarBtn.disabled = true;
    if (progressWrap) progressWrap.classList.remove("d-none");
    if (progressBar) progressBar.style.width = "10%";
    if (progressPct) progressPct.textContent = "10%";
    if (progressLabel) progressLabel.textContent = "Enviando imagem...";

    const baseApi = String(window.__API_URL__ || "/api").trim().replace(/\/+$/, "");
    const token = localStorage.getItem("token") || "";

    try {
      const data = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PATCH", `${baseApi}/users/me/avatar`, true);
        if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

        xhr.upload.onprogress = (ev) => {
          if (!ev.lengthComputable) return;
          const pct = Math.min(95, Math.max(10, Math.round((ev.loaded / ev.total) * 95)));
          if (progressBar) progressBar.style.width = `${pct}%`;
          if (progressPct) progressPct.textContent = `${pct}%`;
        };

        xhr.onload = () => {
          if (progressBar) progressBar.style.width = "100%";
          if (progressPct) progressPct.textContent = "100%";
          let parsed = null;
          try {
            parsed = JSON.parse(xhr.responseText || "{}");
          } catch {
            parsed = null;
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed || {});
            return;
          }
          const msg =
            parsed?.error ||
            (xhr.status === 503
              ? "O envio de fotos está indisponível no momento. Tente novamente mais tarde."
              : xhr.status === 413
                ? "Imagem excedeu o tamanho máximo permitido."
                : "Não foi possível enviar sua foto.");
          reject(new Error(msg));
        };

        xhr.onerror = () => {
          reject(new Error("Falha de conexão ao enviar sua foto. Verifique sua internet."));
        };

        xhr.send(fd);
      });

      const prefs = getProfile();
      prefs.avatarUrl = data?.avatarUrl || null;
      delete prefs.avatarDataUrl;
      if (!isValidProfileColorKey(prefs.color)) prefs.color = getDefaultProfileColorKey();
      setProfile(prefs);

      const user = getLoggedUser() || {};
      user.avatarUrl = prefs.avatarUrl;
      localStorage.setItem("user", JSON.stringify(user));

      applyProfileToNavbar({ source: "avatar" });
      bootstrap.Modal.getInstance(avatarModalEl)?.hide();

      if (typeof showAlert === "function") {
        showAlert("Foto de perfil atualizada!", "success", "check-circle");
      }
    } catch (err) {
      setAvatarModalError(err.message || "Erro ao enviar foto de perfil.");
      if (progressWrap) progressWrap.classList.add("d-none");
      saveAvatarBtn.disabled = false;
    }
  });
}

async function initNotificationsMenu() {
  const menu = document.getElementById("notificationsMenu");
  const badgeEl = document.getElementById("notificationsBadge");
  const listEl = document.getElementById("notificationsList");
  const markAllBtn = document.getElementById("markAllNotificationsReadBtn");
  if (!menu || !badgeEl || !listEl || !localStorage.getItem("token")) return;

  const esc = (v) =>
    typeof escapeHtml === "function"
      ? escapeHtml(v)
      : String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const renderNotifications = (items, unreadCount) => {
    const count = Number(unreadCount || 0);
    // Same count on the phone avatar and the side menu entry
    document.querySelectorAll(".js-notif-count").forEach((el) => {
      el.textContent = count > 9 ? "9+" : String(count);
      el.classList.toggle("d-none", count <= 0);
    });
    if (count > 0) {
      badgeEl.textContent = count > 9 ? "9+" : String(count);
      badgeEl.classList.remove("d-none");
      markAllBtn?.classList.remove("d-none");
    } else {
      badgeEl.classList.add("d-none");
      markAllBtn?.classList.add("d-none");
    }

    if (!Array.isArray(items) || !items.length) {
      listEl.innerHTML = '<div class="mf-notif-empty">Nenhuma notificação no momento.</div>';
      return;
    }

    listEl.innerHTML = items
      .map((n) => {
        const dt = n.createdAt
          ? new Date(n.createdAt).toLocaleString("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            })
          : "";
        const link = typeof n.meta?.link === "string" ? n.meta.link.trim() : "";
        return `
          <button type="button" class="mf-notif-item ${n.read ? "" : "is-unread"}" data-notif-id="${esc(n.id)}" data-notif-link="${esc(link)}">
            <div class="mf-notif-item-title">
              <span>${esc(n.title)}</span>
              ${n.read ? "" : '<span class="badge text-bg-primary" style="font-size:0.65rem;">Nova</span>'}
            </div>
            <div class="mf-notif-item-msg">${esc(n.message)}</div>
            ${dt ? `<div class="mf-notif-item-time">${esc(dt)}</div>` : ""}
          </button>
        `;
      })
      .join("");
  };

  try {
    const data = await apiFetch("/notifications", "GET", null, { silent: true });
    renderNotifications(data?.items || [], data?.unreadCount || 0);
  } catch {
    return;
  }

  if (!menu.dataset.notifBound) {
    menu.dataset.notifBound = "1";

    listEl.addEventListener("click", async (e) => {
      const itemBtn = e.target.closest("[data-notif-id]");
      if (!itemBtn) return;
      const id = itemBtn.dataset.notifId;
      const link = String(itemBtn.dataset.notifLink || "").trim();
      if (!id) return;
      try {
        await apiFetch(`/notifications/${encodeURIComponent(id)}/read`, "PATCH", null, { silent: true });
        if (link && !/^(javascript|data):/i.test(link)) {
          window.location.href = link;
          return;
        }
        const refreshed = await apiFetch("/notifications", "GET", null, { silent: true });
        renderNotifications(refreshed?.items || [], refreshed?.unreadCount || 0);
      } catch {
        // noop
      }
    });

    // Blur the page while the panel is open; tapping the blurred area closes it (outside click)
    const backdrop = document.getElementById("mfNotifBackdrop");
    if (backdrop) {
      menu.addEventListener("show.bs.dropdown", () => backdrop.classList.add("show"));
      menu.addEventListener("hide.bs.dropdown", () => backdrop.classList.remove("show"));
    }

    // Phones: the side menu entry closes the menu and opens the same notifications panel
    document.getElementById("mobileNotificationsBtn")?.addEventListener("click", (e) => {
      e.preventDefault();
      document.getElementById("mfSidebarClose")?.click();
      const toggle = document.getElementById("notificationsBtn");
      if (!toggle || typeof bootstrap === "undefined") return;
      // After this click finishes, so Bootstrap's outside-click handler does not close it at once
      setTimeout(() => bootstrap.Dropdown.getOrCreateInstance(toggle).show(), 0);
    });

    markAllBtn?.addEventListener("click", async () => {
      try {
        await apiFetch("/notifications/read-all", "PATCH", null, { silent: true });
        const refreshed = await apiFetch("/notifications", "GET", null, { silent: true });
        renderNotifications(refreshed?.items || [], refreshed?.unreadCount || 0);
      } catch {
        // noop
      }
    });
  }
}

/* ===============================
   WEB PUSH (avisos no aparelho)
================================ */
function urlBase64ToUint8Array(base64) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function sameServerKey(subscription, publicKey) {
  try {
    const current = subscription?.options?.applicationServerKey;
    if (!current) return true;
    const a = new Uint8Array(current);
    const b = urlBase64ToUint8Array(publicKey);
    return a.length === b.length && a.every((v, i) => v === b[i]);
  } catch {
    return true;
  }
}

async function initPushToggle() {
  const row = document.getElementById("pushSettingRow");
  const toggle = document.getElementById("pushToggle");
  const hint = document.getElementById("pushHint");
  if (!row || !toggle || row.dataset.pushBound || !localStorage.getItem("token")) return;
  row.dataset.pushBound = "1";

  const setHint = (text, warning = false) => {
    hint.textContent = text;
    hint.classList.toggle("is-warning", warning);
  };
  const defaultHint = "Vencimentos e orçamento chegam mesmo com o app fechado.";

  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos) {
      row.classList.remove("d-none");
      toggle.disabled = true;
      setHint("No iPhone, adicione o MyFinance à tela de início para receber avisos.");
    }
    return;
  }

  let publicKey = "";
  try {
    const cfg = await apiFetch("/notifications/push/public-key", "GET", null, { silent: true });
    if (!cfg?.enabled || !cfg.publicKey) return;
    publicKey = cfg.publicKey;
  } catch {
    return;
  }

  row.classList.remove("d-none");
  const registration = await navigator.serviceWorker.ready;

  const sendToServer = (subscription) =>
    apiFetch("/notifications/push/subscribe", "POST", { subscription: subscription.toJSON() }, { silent: true });

  const subscribe = async () => {
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameServerKey(subscription, publicKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await sendToServer(subscription);
    return subscription;
  };

  const refreshState = async () => {
    const subscription = await registration.pushManager.getSubscription();
    if (Notification.permission === "denied") {
      toggle.checked = false;
      toggle.disabled = true;
      setHint("As notificações estão bloqueadas neste navegador. Libere nas configurações do site.", true);
      return;
    }
    toggle.disabled = false;
    toggle.checked = Boolean(subscription) && Notification.permission === "granted";
    setHint(defaultHint);
    // Mantém o servidor em dia (troca de conta, chave nova, servidor reiniciado).
    if (toggle.checked) subscribe().catch(() => {});
  };

  await refreshState();

  toggle.addEventListener("change", async () => {
    toggle.disabled = true;
    try {
      if (toggle.checked) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          toggle.checked = false;
          await refreshState();
          return;
        }
        await subscribe();
        setHint("Pronto. Enviamos um aviso de teste para este aparelho.");
        apiFetch("/notifications/push/test", "POST", null, { silent: true }).catch(() => {});
      } else {
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await apiFetch("/notifications/push/subscribe", "DELETE", { endpoint: subscription.endpoint }, { silent: true }).catch(() => {});
          await subscription.unsubscribe();
        }
        setHint(defaultHint);
      }
    } catch {
      toggle.checked = false;
      setHint("Não foi possível ativar os avisos neste aparelho. Tente novamente.", true);
    } finally {
      toggle.disabled = Notification.permission === "denied";
    }
  });

  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "PUSH_SUBSCRIPTION_CHANGED" && Notification.permission === "granted") {
      subscribe().catch(() => {});
    }
  });
}

function initProfileMenu() {
  ensureDefaultProfileName();

  const prefs = getProfile();
  if (!isValidProfileColorKey(prefs.color)) {
    prefs.color = getDefaultProfileColorKey();
    setProfile(prefs);
  }

  bindProfileMenu();
  applyProfileToNavbar({ source: "init" });
  initNotificationsMenu();
  initPushToggle().catch(() => {});
}

document.addEventListener("navbarLoaded", initProfileMenu);
window.initProfileMenu = initProfileMenu;
