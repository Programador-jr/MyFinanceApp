// public/js/transactions.js

/**
 * =========================================================
 * TRANSACTIONS
 * - Remove onclick do HTML e de linhas geradas via JS
 * - Usa event delegation para Editar/Excluir
 * - Centraliza init em DOMContentLoaded
 *
 * MELHORIA (EDIÇÃO):
 * - Não permite salvar se não houver mudanças (dirty = false)
 * - Não permite salvar se algum campo obrigatório estiver vazio/inválido
 * - Botão "Salvar" do modal fica desabilitado até ficar válido + dirty
 * =========================================================
 */

document.addEventListener("DOMContentLoaded", () => {
  // Segurança: não deixa executar sem token
  checkAuth();

  // Navbar/tema (utils.js)
  initTheme();
  bindInviteModal();

  // Elementos
  const transactionsCards = document.getElementById("latestTransactionsCards");
  const transactionsTableWrap = document.getElementById("latestTransactionsTableWrap");
  const transactionsTableBody = document.getElementById("latestTransactionsTableBody");
  const transactionsEmptyState = document.getElementById("transactionsEmptyState");
  const transactionsViewCardsBtn = document.getElementById("transactionsViewCardsBtn");
  const transactionsViewTableBtn = document.getElementById("transactionsViewTableBtn");
  const form = document.getElementById("transactionForm");

  const monthIncome = document.getElementById("monthIncome");
  const monthExpense = document.getElementById("monthExpense");
  const monthBalance = document.getElementById("monthBalance");

  // Modal editar
  const editType = document.getElementById("editType");
  const editValue = document.getElementById("editValue");
  const editCategory = document.getElementById("editCategory");
  const editGroup = document.getElementById("editGroup");
  const editDate = document.getElementById("editDate");
  const editDescription = document.getElementById("editDescription");
  const saveEditBtn = document.getElementById("saveEditBtn");

  // Modal excluir
  const confirmDeleteBtn = document.getElementById("confirmDelete");

  // Modal categoria
  const saveCategoryBtn = document.getElementById("saveCategoryBtn");
  const txNewCategoryPickerHost = document.getElementById("txNewCategoryPicker");
  const newCategoryNameInput = document.getElementById("newCategoryName");
  const newCategoryTypeSelect = document.getElementById("newCategoryType");

  // Segmented type & custom category dropdown
  const typeSelect = document.getElementById("type");
  const typeSegmented = document.getElementById("txTypeSegmented");
  const categorySelect = document.getElementById("category");
  const txCatSelectWrap = document.getElementById("txCatSelectWrap");
  const txCatSelectTrigger = document.getElementById("txCatSelectTrigger");
  const txCatSelectValue = document.getElementById("txCatSelectValue");
  const txCatSelectMenu = document.getElementById("txCatSelectMenu");
  const txCatSearchInput = document.getElementById("txCatSearchInput");
  const txCatSelectOptions = document.getElementById("txCatSelectOptions");
  const txInlineCreateCategoryBtn = document.getElementById("txInlineCreateCategoryBtn");

  // Modals bootstrap (instâncias)
  const editModalEl = document.getElementById("editTransactionModal");
  const deleteModalEl = document.getElementById("deleteConfirmModal");
  const categoryModalEl = document.getElementById("categoryModal");

  const editModal = editModalEl ? new bootstrap.Modal(editModalEl) : null;
  const deleteModal = deleteModalEl ? new bootstrap.Modal(deleteModalEl) : null;
  const categoryModal = categoryModalEl ? new bootstrap.Modal(categoryModalEl) : null;

  // Estado
  let editingTransactionId = null;
  let lastTransactionFormValues = null;
  let transactionToDelete = null;
  let cachedCategories = null;
  let txCategoryVisualPicker = null;
  let pendingCategoryTarget = "main"; // "main" | "edit"
  let lastValidMainCategory = "";
  let lastValidEditCategory = "";
  const latestTransactionsById = new Map();

  // Snapshot do original (para detectar se houve alteração)
  let editOriginal = null;

  const groupLabels = {
    fixed: "Fixo",
    variable: "Variável",
    planned: "Previsto",
    unexpected: "Imprevisto"
  };

  const yieldIncomeCategoryKey = "rendimentos";
  const memberNameById = new Map();
  const memberAvatarById = new Map();
  let detailCategoryMap = new Map();
  let memberDirectoryLoaded = false;
  const TRANSACTIONS_VIEW_STORAGE_KEY = "myfinance_transactions_view";
  let transactionsView = loadStoredTransactionsView();

  /* ===============================
   * Helpers
   * =============================== */

  function fmtBRL(n) {
    if (typeof formatCurrency === "function") return formatCurrency(n);
    return Number(n || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  function toAmount(value, fallback = 0) {
    if (typeof toNumericValue === "function") return toNumericValue(value, fallback);
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function todayLocalISO() {
    if (typeof toLocalISODate === "function") return toLocalISODate(new Date());
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function toApiDateValue(localDate) {
    if (typeof toApiIsoFromLocalDateInput === "function") {
      return toApiIsoFromLocalDateInput(localDate, { hour: 12 });
    }
    return `${String(localDate || "").trim()}T12:00:00`;
  }

  function formatDateCell(value) {
    if (typeof formatDateUserLocal === "function") {
      return formatDateUserLocal(value, { locale: "pt-BR", includeTime: false });
    }
    return (String(value || "").slice(0, 10)).split("-").reverse().join("/");
  }

  function normalizeText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  }

  function isYieldIncomeTransaction(transaction) {
    const type = normalizeText(transaction?.type);
    const category = normalizeText(transaction?.category);
    const group = normalizeText(transaction?.group);
    return type === "income" && category === yieldIncomeCategoryKey && group === "variable";
  }

  function normalizeId(value) {
    if (!value) return "";
    if (typeof value === "string") return value;
    if (typeof value === "number") return String(value);
    if (typeof value === "object") {
      return String(value._id || value.id || "").trim();
    }
    return String(value).trim();
  }

  function pickName(value) {
    if (typeof value === "string" && value.trim()) return value.trim();
    return "";
  }

  function seedMemberMapWithLoggedUser() {
    try {
      const raw = localStorage.getItem("user");
      if (!raw) return;
      const user = JSON.parse(raw);
      if (!user) return;

      const id = normalizeId(user.id || user._id);
      const name =
        pickName(user.name) ||
        pickName(user.nome) ||
        pickName(user.email) ||
        "Você";

      if (id) memberNameById.set(id, name);
    } catch (_) {}
  }

  async function silentApiFetch(url, options = {}) {
    return apiFetch(url, { ...options, silent: true });
  }

  async function ensureMemberDirectoryLoaded() {
    if (memberDirectoryLoaded) return;

    seedMemberMapWithLoggedUser();

    try {
      const familyData = await silentApiFetch("/family");
      const members = Array.isArray(familyData?.members) ? familyData.members : [];

      members.forEach((member) => {
        const id = normalizeId(member?.id || member?._id);
        const name =
          pickName(member?.name) ||
          pickName(member?.email) ||
          "";

        if (id && name) {
          memberNameById.set(id, name);
        }
        if (id && member?.avatarUrl) {
          memberAvatarById.set(id, String(member.avatarUrl));
        }
      });
    } catch (error) {
      if (error?.status !== 404) {
        console.warn("Não foi possível carregar o diretório de membros.", error);
      }
    } finally {
      memberDirectoryLoaded = true;
    }
  }

  function resolveMemberId(transaction) {
    return normalizeId(transaction?.userId || transaction?.createdBy || transaction?.user);
  }

  const AVATAR_COLORS = ["#3b82f6", "#8b5cf6", "#f59e0b", "#ef4444", "#10b981", "#ec4899", "#06b6d4", "#f97316"];

  function avatarColorFor(key) {
    let hash = 0;
    for (const ch of String(key || "")) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  }

  function memberInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    const first = parts[0][0] || "";
    const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
    return (first + last).toUpperCase();
  }

  // Avatar do responsável: foto do perfil quando existir, senão iniciais numa cor fixa por pessoa
  function memberAvatarHtml(transaction, name) {
    const id = resolveMemberId(transaction);
    const avatarUrl = id ? memberAvatarById.get(id) : "";
    const initials = escapeHtml(memberInitials(name));
    const color = avatarColorFor(id || name);
    if (avatarUrl) {
      return `<span class="tx-card-avatar" style="--tx-avatar-color:${color}" aria-hidden="true"><img src="${escapeHtml(avatarUrl)}" alt="" loading="lazy" data-mf-fallback="remove" /><span>${initials}</span></span>`;
    }
    return `<span class="tx-card-avatar" style="--tx-avatar-color:${color}" aria-hidden="true"><span>${initials}</span></span>`;
  }

  function resolveMemberName(transaction) {
    const inlineName =
      pickName(transaction?.memberName) ||
      pickName(transaction?.userName) ||
      pickName(transaction?.createdByName) ||
      pickName(transaction?.user?.name) ||
      pickName(transaction?.userId?.name);

    if (inlineName) return inlineName;

    const userId = normalizeId(
      transaction?.userId ||
      transaction?.createdBy ||
      transaction?.user
    );

    if (userId && memberNameById.has(userId)) {
      return memberNameById.get(userId);
    }

    return "Não informado";
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function getCurrentYearMonth() {
    const now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    };
  }

  function parseTransactionDate(value) {
    if (typeof parseDateLikeLocal === "function") {
      return parseDateLikeLocal(value, { middayHour: 12 });
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  function isSameYearMonth(date, year, month) {
    if (!date) return false;
    return date.getFullYear() === year && date.getMonth() + 1 === month;
  }

  function extractTransactions(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.transactions)) return payload.transactions;
    if (Array.isArray(payload?.items)) return payload.items;
    if (Array.isArray(payload?.data?.transactions)) return payload.data.transactions;
    return [];
  }

  function getLatestTransactions(items, limit = 5) {
    const list = Array.isArray(items) ? items : [];
    const maxItems = Math.max(0, Number(limit) || 5);

    return list
      .map((item) => {
        const date = parseTransactionDate(item?.date || item?.createdAt);
        return {
          item,
          dateMs: date ? date.getTime() : 0
        };
      })
      .sort((a, b) => b.dateMs - a.dateMs)
      .slice(0, maxItems)
      .map((entry) => entry.item);
  }

  function normalizeTransactionsView(value) {
    return value === "table" ? "table" : "cards";
  }

  function loadStoredTransactionsView() {
    try {
      return normalizeTransactionsView(localStorage.getItem(TRANSACTIONS_VIEW_STORAGE_KEY));
    } catch (_) {
      return "cards";
    }
  }

  function persistTransactionsView(value) {
    try {
      localStorage.setItem(
        TRANSACTIONS_VIEW_STORAGE_KEY,
        normalizeTransactionsView(value)
      );
    } catch (_) {}
  }

  function syncTransactionsView() {
    const showingCards = transactionsView === "cards";
    transactionsCards?.classList.toggle("d-none", !showingCards);
    transactionsTableWrap?.classList.toggle("d-none", showingCards);
    transactionsViewCardsBtn?.classList.toggle("is-active", showingCards);
    transactionsViewCardsBtn?.setAttribute("aria-pressed", showingCards ? "true" : "false");
    transactionsViewTableBtn?.classList.toggle("is-active", !showingCards);
    transactionsViewTableBtn?.setAttribute("aria-pressed", !showingCards ? "true" : "false");
  }

  function setTransactionsView(nextView) {
    transactionsView = normalizeTransactionsView(nextView);
    persistTransactionsView(transactionsView);
    syncTransactionsView();
  }

  /**
   * Retorna um objeto com os valores atuais do modal de edição, normalizados
   * (isso ajuda a comparar com o original e a validar).
   */
  function getEditPayload() {
    return {
      type: (editType?.value || "").trim(),
      value: toAmount(editValue?.value, 0),
      category: (editCategory?.value || "").trim(),
      group: (editGroup?.value || "").trim(),
      date: (editDate?.value || "").trim(), // YYYY-MM-DD
      description: (editDescription?.value || "").trim()
    };
  }

  /**
   * Validação do modal de edição (campos obrigatórios).
   * Regra do usuário: "categoria e qualquer outra opção vazia" => bloqueia.
   */
  function isEditValid(p) {
    if (!p.type) return false;
    if (!p.category) return false;
    if (!p.group) return false;
    if (!p.date) return false;

    // value precisa ser número e > 0
    if (!Number.isFinite(p.value) || p.value <= 0) return false;

    // validações opcionais (ajuda a evitar lixo)
    if (p.type !== "income" && p.type !== "expense") return false;
    if (!Object.prototype.hasOwnProperty.call(groupLabels, p.group)) return false;

    return true;
  }

  /**
   * Retorna true se houve mudança em qualquer campo do modal vs snapshot original.
   */
  function isEditDirty(p) {
    if (!editOriginal) return false;
    return (
      p.type !== editOriginal.type ||
      toAmount(p.value, 0) !== toAmount(editOriginal.value, 0) ||
      p.category !== editOriginal.category ||
      p.group !== editOriginal.group ||
      p.date !== editOriginal.date ||
      p.description !== editOriginal.description
    );
  }

  /**
   * Atualiza o estado do botão "Salvar" do modal:
   * - habilita apenas se (valid && dirty)
   */
  function updateEditSaveState() {
    if (!saveEditBtn) return;

    const p = getEditPayload();
    const valid = isEditValid(p);
    const dirty = isEditDirty(p);

    const canSave = valid && dirty;

    saveEditBtn.disabled = !canSave;
    saveEditBtn.style.opacity = canSave ? "1" : "0.6";
    saveEditBtn.style.cursor = canSave ? "pointer" : "not-allowed";
  }

  /**
   * Ao abrir modal, começa travado para evitar salvar sem mudança.
   */
  function disableEditSaveBtn() {
    if (!saveEditBtn) return;
    saveEditBtn.disabled = true;
    saveEditBtn.style.opacity = "0.6";
    saveEditBtn.style.cursor = "not-allowed";
  }

  function setEditFormDisabled(disabled) {
    [editType, editValue, editCategory, editGroup, editDate].forEach((el) => {
      if (!el) return;
      el.disabled = Boolean(disabled);
    });
  }

  function setEditModalLoading(isLoading) {
    const loading = Boolean(isLoading);
    setEditFormDisabled(loading);
    if (loading) {
      disableEditSaveBtn();
      if (editCategory) {
        editCategory.innerHTML = '<option value="">Carregando...</option>';
      }
    }
  }

  async function getCategoriesCached(force = false) {
    if (!force && Array.isArray(cachedCategories)) return cachedCategories;
    const categories = await apiFetch("/categories");
    cachedCategories = Array.isArray(categories) ? categories : [];
    return cachedCategories;
  }

  async function fillEditModalFromTransaction(transaction) {
    editType.value = transaction?.type === "income" ? "income" : "expense";
    if (typeof setMoneyInputValue === "function") {
      setMoneyInputValue(editValue, transaction?.value, { allowEmpty: false });
    } else {
      editValue.value = String(transaction?.value ?? "");
    }
    editGroup.value = String(transaction?.group || "unexpected").trim().toLowerCase();
    if (typeof toLocalInputDate === "function") {
      editDate.value = toLocalInputDate(transaction?.date || transaction?.createdAt);
    } else {
      editDate.value = String(transaction?.date || transaction?.createdAt || "").slice(0, 10);
    }
    window.MFDatePicker?.sync(editDate);
    editDescription.value = transaction?.description || "";

    await loadEditCategories(editType.value, transaction?.category);

    editOriginal = {
      type: (editType.value || "").trim(),
      value: toAmount(editValue.value, 0),
      category: (editCategory.value || "").trim(),
      group: (editGroup.value || "").trim(),
      date: (editDate.value || "").trim(),
      description: (editDescription.value || "").trim()
    };
  }

  /* ===============================
   * Carregar mês e render tabela
   * =============================== */

  async function loadLatestTransactions(limit = 5) {
    const skel = window.MFSkeleton;
    if (skel) {
      skel.setTextLoading([monthIncome, monthExpense, monthBalance], true);
      if (transactionsTableBody && !transactionsTableBody.children.length) {
        skel.tableRows(transactionsTableBody, { rows: 4, cols: 8 });
      }
      if (transactionsCards && !transactionsCards.children.length) {
        skel.cards(transactionsCards, { count: 3, colClass: "col-12 col-md-6", lines: 2 });
      }
    }

    try {
      const { year, month } = getCurrentYearMonth();

      const tzOffset = new Date().getTimezoneOffset();

      const [latestData, monthData, categoriesList] = await Promise.all([
        apiFetch(`/transactions?limit=${encodeURIComponent(limit)}&page=1`),
        apiFetch(`/transactions/month?year=${year}&month=${month}&tzOffset=${encodeURIComponent(tzOffset)}`).catch(() => null),
        getCategoriesCached().catch(() => []),
      ]);
      const categoryMap = window.MFCategoryIcons
        ? window.MFCategoryIcons.buildCategoryMap(categoriesList)
        : new Map();
      detailCategoryMap = categoryMap;

      const latestTransactions = extractTransactions(latestData);
      const monthTransactions = extractTransactions(monthData);
      latestTransactionsById.clear();
      latestTransactions.forEach((tx) => {
        const txId = String(tx?._id || tx?.id || "").trim();
        if (txId) latestTransactionsById.set(txId, tx);
      });

      await ensureMemberDirectoryLoaded();

      let income = 0;
      let expense = 0;

      monthTransactions.forEach((t) => {
        if (t.type === "income") income += toAmount(t.value, 0);
        if (t.type === "expense") expense += toAmount(t.value, 0);
      });

      monthIncome.textContent = fmtBRL(income);
      monthExpense.textContent = fmtBRL(expense);
      monthBalance.textContent = fmtBRL(income - expense);

      transactionsCards.innerHTML = "";
      if (transactionsTableBody) transactionsTableBody.innerHTML = "";

      if (!latestTransactions.length) {
        transactionsEmptyState?.classList.remove("d-none");
        return;
      }

      transactionsEmptyState?.classList.add("d-none");

      latestTransactions.forEach((t) => {
        const txId = String(t?._id || t?.id || "").trim();
        const dateStr = formatDateCell(t?.date || t?.createdAt);
        const typeLabel = t.type === "income" ? "Entrada" : "Saída";
        const isYieldIncome = isYieldIncomeTransaction(t);
        const normalizedTypeLabel =
          t.type === "income" && isYieldIncome
            ? "Entrada (Liquidez diária)"
            : typeLabel;
        const groupLabel = groupLabels[t.group] || t.group || "-";
        const memberName = resolveMemberName(t);
        const categorySafe = escapeHtml(t?.category || "Sem categoria");
        const categoryBadgeHtml = window.MFCategoryIcons
          ? window.MFCategoryIcons.renderBadgeHtml(t?.category || "Sem categoria", categoryMap, { size: "sm" })
          : `<span>${categorySafe}</span>`;
        const descriptionSafe = t?.description ? escapeHtml(t.description) : "";
        const yieldPill = isYieldIncome
          ? '<span class="transaction-origin-pill">Liquidez diária</span>'
          : "";
        const bankMiniBadge =
          t?.institutionName && window.MFBankIcons?.renderMiniBadgeHtml
            ? window.MFBankIcons.renderMiniBadgeHtml({
                name: t.institutionName,
                color: t.institutionColor,
                imageUrl: t.institutionImageUrl,
              })
            : "";
        const typeClass = t.type === "income" ? "is-income" : "is-expense";
        const typeIcon = t.type === "income" ? "fa-arrow-down-long" : "fa-arrow-up-long";
        const typeChipClass = t.type === "income" ? "is-income" : "is-expense";
        const actionsHtml = txId
          ? `
            <div class="transaction-latest-actions">
              <button class="btn btn-sm btn-outline-primary me-1 transactions-action-btn" type="button" data-action="edit" data-id="${escapeHtml(txId)}" aria-label="Editar" title="Editar">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger transactions-action-btn" type="button" data-action="delete" data-id="${escapeHtml(txId)}" aria-label="Excluir" title="Excluir">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          `
          : "";
        const tableActionsHtml = txId
          ? `
            <div class="transactions-table-actions text-end">
              <button
                type="button"
                class="btn btn-sm btn-outline-primary me-1 transactions-action-btn"
                data-action="edit"
                data-id="${escapeHtml(txId)}"
                title="Editar"
                aria-label="Editar transação"
              >
                <i class="fa-solid fa-pen"></i>
              </button>
              <button
                type="button"
                class="btn btn-sm btn-outline-danger transactions-action-btn"
                data-action="delete"
                data-id="${escapeHtml(txId)}"
                title="Excluir"
                aria-label="Excluir transação"
              >
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          `
          : '<span class="text-muted small">-</span>';

        const categoryMeta = window.MFCategoryIcons?.resolveMeta
          ? window.MFCategoryIcons.resolveMeta(t?.category || "Sem categoria", categoryMap)
          : null;
        const categoryName = escapeHtml(categoryMeta?.name || t?.category || "Sem categoria");
        const categoryIconHtml = window.MFCategoryIcons
          ? window.MFCategoryIcons.renderBadgeHtml(t?.category || "Sem categoria", categoryMap, { showName: false })
          : `<span class="mf-cat-icon-box"><i class="fa-solid fa-tag"></i></span>`;
        const cardTitle = descriptionSafe || categoryName;
        const signedValue = `${t.type === "income" ? "+" : "−"} ${fmtBRL(t.value)}`;

        transactionsCards.innerHTML += `
          <div class="col-12 col-md-6 col-xl-4">
            <article class="transaction-latest-card tx-card ${typeClass} ${isYieldIncome ? "transaction-row-yield" : ""}" data-tx-id="${escapeHtml(txId)}" tabindex="0" role="button" aria-label="Ver detalhes de ${cardTitle}">
              <div class="tx-card-main">
                <div class="tx-card-icon">${categoryIconHtml}</div>
                <div class="tx-card-copy">
                  <div class="tx-card-title" title="${cardTitle}">${cardTitle}</div>
                  <div class="tx-card-sub">
                    ${descriptionSafe ? `<span>${categoryName}</span><span class="tx-card-dot" aria-hidden="true">·</span>` : ""}
                    <span>${escapeHtml(groupLabel)}</span>
                    ${bankMiniBadge}
                    ${yieldPill}
                  </div>
                </div>
                <div class="tx-card-amount ${typeClass}">
                  <span class="visually-hidden">${escapeHtml(normalizedTypeLabel)}:</span>
                  <strong class="transaction-latest-value">${escapeHtml(signedValue)}</strong>
                  <span class="tx-card-date">${escapeHtml(dateStr)}</span>
                </div>
              </div>

              <div class="tx-card-footer">
                <div class="tx-card-member" title="Responsável: ${escapeHtml(memberName)}">
                  ${memberAvatarHtml(t, memberName)}
                  <span class="tx-card-member-name">${escapeHtml(memberName)}</span>
                </div>
                ${actionsHtml}
              </div>
            </article>
          </div>
        `;

        if (transactionsTableBody) {
          transactionsTableBody.innerHTML += `
            <tr${isYieldIncome ? ' class="transaction-row-yield"' : ""}>
              <td>${escapeHtml(dateStr)}</td>
              <td>
                <span class="transactions-type-chip ${typeChipClass}">
                  <i class="fa-solid ${typeIcon}"></i>
                  ${escapeHtml(normalizedTypeLabel)}
                </span>
              </td>
              <td>${categoryBadgeHtml} ${bankMiniBadge} ${yieldPill}</td>
              <td>${escapeHtml(t.description || "")}</td>
              <td>${escapeHtml(groupLabel)}</td>
              <td>${escapeHtml(memberName)}</td>
              <td class="text-end fw-semibold">${escapeHtml(fmtBRL(t.value))}</td>
              <td class="text-end">${tableActionsHtml}</td>
            </tr>
          `;
        }
      });
    } catch (error) {
      showAlert("Erro ao carregar transações", "danger", "triangle-exclamation");
      transactionsCards.innerHTML = "";
      if (transactionsTableBody) transactionsTableBody.innerHTML = "";
      transactionsEmptyState?.classList.remove("d-none");
      monthIncome.textContent = fmtBRL(0);
      monthExpense.textContent = fmtBRL(0);
      monthBalance.textContent = fmtBRL(0);
    } finally {
      if (skel) {
        skel.setTextLoading([monthIncome, monthExpense, monthBalance], false);
        skel.clearBusy([transactionsTableBody, transactionsCards]);
      }
    }
  }

  /* ===============================
   * CRUD Transação (criar)
   * =============================== */

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const submitBtn = form.querySelector('button[type="submit"]');
    setLoading(submitBtn, true);

    try {
      const formValue = toAmount(document.getElementById("value").value, 0);
      if (!formValue || formValue <= 0) {
        showAlert("Informe um valor maior que zero", "warning", "triangle-exclamation");
        return;
      }

      const payload = {
        type: document.getElementById("type").value,
        value: formValue,
        category: document.getElementById("category").value,
        group: document.getElementById("group").value,
        date: toApiDateValue(document.getElementById("date").value),
        description: (document.getElementById("description").value || "").trim()
      };

      await apiFetch("/transactions", "POST", payload);

      lastTransactionFormValues = {
        type: document.getElementById("type").value,
        category: document.getElementById("category").value,
        group: document.getElementById("group").value,
        date: document.getElementById("date").value
      };

      form.reset();

      if (lastTransactionFormValues) {
        document.getElementById("type").value = lastTransactionFormValues.type || "expense";
        syncSegmentedType(document.getElementById("type").value);
        await loadCategories(lastTransactionFormValues.type || "expense", lastTransactionFormValues.category || "");
        document.getElementById("group").value = lastTransactionFormValues.group || "variable";
        document.getElementById("date").value = lastTransactionFormValues.date || todayLocalISO();
      } else {
        document.getElementById("date").value = todayLocalISO();
      }
      window.MFDatePicker?.sync(document.getElementById("date"));

      showAlert("Transação criada com sucesso!", "success", "check-circle");

      await loadLatestTransactions(5);
    } catch (error) {
      showAlert(error.message || "Erro ao criar transação", "danger", "triangle-exclamation");
    } finally {
      setLoading(submitBtn, false);
    }
  });

  /* ===============================
   * Editar / Atualizar (modal)
   * =============================== */

  async function editTransaction(id) {
    const transactionId = String(id || "").trim();
    if (!transactionId) return;

    editingTransactionId = transactionId;
    setEditModalLoading(true);
    editModal?.show();

    try {
      const localTransaction = latestTransactionsById.get(transactionId) || null;
      const transaction = localTransaction || await apiFetch(`/transactions/${transactionId}`);
      await fillEditModalFromTransaction(transaction);

      // Atualiza estado do botao com base em (valid && dirty)
      updateEditSaveState();
    } catch (error) {
      showAlert("Erro ao carregar transa\u00e7\u00e3o para edi\u00e7\u00e3o", "danger", "triangle-exclamation");
      editModal?.hide();
    } finally {
      setEditModalLoading(false);
    }
  }

  async function updateTransaction() {
    if (!editingTransactionId) return;

    const p = getEditPayload();

    // Blindagem: não salva se estiver inválido
    if (!isEditValid(p)) {
      showAlert("Preencha todos os campos antes de salvar.", "warning", "triangle-exclamation");
      updateEditSaveState();
      return;
    }

    // Blindagem: não salva se não houve alteração
    if (!isEditDirty(p)) {
      showAlert("Nenhuma alteração detectada.", "warning", "triangle-exclamation");
      updateEditSaveState();
      return;
    }

    setLoading(saveEditBtn, true);

    try {
      await apiFetch(`/transactions/${editingTransactionId}`, "PUT", {
        type: p.type,
        value: p.value,
        category: p.category,
        group: p.group,
        date: toApiDateValue(p.date),
        description: p.description
      });

      editModal?.hide();
      showAlert("Transação atualizada com sucesso!", "success", "check-circle");

      await loadLatestTransactions(5);
    } catch (error) {
      showAlert(error.message || "Erro ao atualizar transação", "danger", "triangle-exclamation");
    } finally {
      setLoading(saveEditBtn, false);
      // Depois do save, ainda vale recalcular (se o modal permanecer aberto por algum motivo)
      updateEditSaveState();
    }
  }

  /* ===============================
   * Excluir (modal)
   * =============================== */

  function openDeleteModal(id) {
    transactionToDelete = id;
    deleteModal?.show();
  }

  async function deleteTransactionConfirmed() {
    if (!transactionToDelete) return;

    setLoading(confirmDeleteBtn, true);

    try {
      await apiFetch(`/transactions/${transactionToDelete}`, "DELETE");

      deleteModal?.hide();
      showAlert("Transação excluída com sucesso!", "success", "check-circle");

      await loadLatestTransactions(5);
    } catch (error) {
      showAlert(error.message || "Erro ao excluir transação", "danger", "triangle-exclamation");
    } finally {
      setLoading(confirmDeleteBtn, false);
      transactionToDelete = null;
    }
  }

  /* ===============================
   * Categorias & Dropdown Visual
   * =============================== */

  const NEW_CAT_SENTINEL = "__new_category__";

  function syncSegmentedType(val) {
    const current = val === "income" ? "income" : "expense";
    if (!typeSegmented) return;
    typeSegmented.querySelectorAll("[data-tx-type]").forEach((btn) => {
      const active = btn.dataset.txType === current;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function renderMainCategoryTrigger(listForType) {
    if (!txCatSelectValue || !categorySelect) return;
    const val = String(categorySelect.value || "").trim();
    if (!val || val === NEW_CAT_SENTINEL) {
      txCatSelectValue.innerHTML = '<span class="text-muted">Selecione uma categoria...</span>';
      return;
    }
    const matched = (listForType || []).find((c) => c.name === val) || { name: val };
    if (window.MFCategoryIcons) {
      txCatSelectValue.innerHTML = window.MFCategoryIcons.renderBadgeHtml(matched, null, { size: "sm" });
    } else {
      txCatSelectValue.textContent = val;
    }
  }

  function renderMainCategoryOptions(listForType, searchTerm = "") {
    if (!txCatSelectOptions) return;
    const q = String(searchTerm || "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

    const filtered = (listForType || []).filter((c) => {
      if (!q) return true;
      const hay = String(c.name || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      return hay.includes(q);
    });

    if (!filtered.length) {
      txCatSelectOptions.innerHTML = '<div class="small text-muted px-2 py-2">Nenhuma categoria encontrada.</div>';
      return;
    }

    const currentVal = String(categorySelect?.value || "").trim();
    txCatSelectOptions.innerHTML = filtered
      .map((c) => {
        const selected = c.name === currentVal;
        const badge = window.MFCategoryIcons
          ? window.MFCategoryIcons.renderBadgeHtml(c, null, { size: "sm" })
          : `<span>${escapeHtml(c.name)}</span>`;
        return `
          <button
            type="button"
            class="mf-cat-select-option ${selected ? "is-selected" : ""}"
            data-cat-name="${escapeHtml(c.name)}"
            role="option"
            aria-selected="${selected ? "true" : "false"}"
          >
            ${badge}
            ${selected ? '<i class="fa-solid fa-check small text-primary"></i>' : ""}
          </button>
        `;
      })
      .join("");
  }

  function closeMainCategoryMenu() {
    if (!txCatSelectMenu) return;
    txCatSelectMenu.classList.add("d-none");
    txCatSelectTrigger?.setAttribute("aria-expanded", "false");
  }

  function openMainCategoryMenu() {
    if (!txCatSelectMenu) return;
    const currentType = typeSelect?.value || "expense";
    const listForType = (cachedCategories || []).filter((c) => c.type === currentType);
    if (txCatSearchInput) txCatSearchInput.value = "";
    renderMainCategoryOptions(listForType, "");
    txCatSelectMenu.classList.remove("d-none");
    txCatSelectTrigger?.setAttribute("aria-expanded", "true");
    txCatSearchInput?.focus();
  }

  async function loadCategories(type, preferredName = "") {
    try {
      const categories = await getCategoriesCached();
      if (!categorySelect) return;

      const listForType = (categories || []).filter((c) => c.type === type);
      const prevVal = preferredName || categorySelect.value;

      categorySelect.innerHTML = "";
      listForType.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.name;
        opt.textContent = c.name;
        categorySelect.appendChild(opt);
      });

      const createOpt = document.createElement("option");
      createOpt.value = NEW_CAT_SENTINEL;
      createOpt.textContent = "+ Nova categoria...";
      categorySelect.appendChild(createOpt);

      if (prevVal && listForType.some((c) => c.name === prevVal)) {
        categorySelect.value = prevVal;
      } else if (listForType.length > 0) {
        categorySelect.value = listForType[0].name;
      } else {
        categorySelect.value = "";
      }

      if (categorySelect.value && categorySelect.value !== NEW_CAT_SENTINEL) {
        lastValidMainCategory = categorySelect.value;
      }

      renderMainCategoryTrigger(listForType);
      renderMainCategoryOptions(listForType, txCatSearchInput?.value || "");
    } catch (error) {
      showAlert("Erro ao carregar categorias", "danger", "triangle-exclamation");
    }
  }

  async function loadEditCategories(type, selected) {
    try {
      const categories = await getCategoriesCached();
      const listForType = (categories || []).filter((c) => c.type === type);

      editCategory.innerHTML = "";

      listForType.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.name;
        opt.textContent = c.name;
        editCategory.appendChild(opt);
      });

      const createOpt = document.createElement("option");
      createOpt.value = NEW_CAT_SENTINEL;
      createOpt.textContent = "+ Nova categoria...";
      editCategory.appendChild(createOpt);

      editCategory.value = selected || "";
      if (editCategory.value && editCategory.value !== NEW_CAT_SENTINEL) {
        lastValidEditCategory = editCategory.value;
      }

      updateEditSaveState();
    } catch (error) {
      showAlert("Erro ao carregar categorias", "danger", "triangle-exclamation");
    }
  }

  function ensureTxCategoryVisualPicker() {
    if (!txCategoryVisualPicker && txNewCategoryPickerHost && window.MFCategoryIcons) {
      txCategoryVisualPicker = window.MFCategoryIcons.mountPicker(txNewCategoryPickerHost, {
        icon: "fa-tag",
        color: "#3b82f6",
        name: newCategoryNameInput?.value || "",
      });
    }
    return txCategoryVisualPicker;
  }

  function openCategoryModal(target = "main") {
    pendingCategoryTarget = target === "edit" ? "edit" : "main";
    closeMainCategoryMenu();

    const defaultType =
      pendingCategoryTarget === "edit"
        ? (editType?.value || "expense")
        : (typeSelect?.value || "expense");

    if (newCategoryTypeSelect) newCategoryTypeSelect.value = defaultType;
    if (newCategoryNameInput) newCategoryNameInput.value = "";

    const picker = ensureTxCategoryVisualPicker();
    picker?.setValue({ icon: "fa-tag", color: "#3b82f6", name: "" });

    categoryModal?.show();
    setTimeout(() => newCategoryNameInput?.focus(), 140);
  }

  async function createCategoryFromModal() {
    const name = (newCategoryNameInput?.value || "").trim();
    const type = newCategoryTypeSelect?.value || "expense";
    const visual = txCategoryVisualPicker
      ? txCategoryVisualPicker.getValue()
      : { icon: "fa-tag", color: "#3b82f6" };

    if (!name) {
      showAlert("Por favor, insira um nome para a categoria.", "warning", "exclamation-circle");
      return;
    }

    setLoading(saveCategoryBtn, true);

    try {
      await apiFetch("/categories", "POST", {
        name,
        type,
        icon: visual.icon,
        color: visual.color,
      });
      cachedCategories = null;

      categoryModal?.hide();
      showAlert("Categoria criada com sucesso!", "success", "check-circle");

      if (pendingCategoryTarget === "edit" && editModalEl?.classList.contains("show")) {
        if (editType && editType.value !== type) {
          editType.value = type;
        }
        await loadEditCategories(type, name);
        editCategory.value = name;
        lastValidEditCategory = name;
        updateEditSaveState();
      }

      if (typeSelect) {
        if (pendingCategoryTarget === "main" && typeSelect.value !== type) {
          typeSelect.value = type;
          syncSegmentedType(type);
        }
        await loadCategories(typeSelect.value, typeSelect.value === type ? name : "");
      }

      if (newCategoryNameInput) newCategoryNameInput.value = "";
    } catch (error) {
      showAlert(error.message || "Erro ao criar categoria", "danger", "triangle-exclamation");
    } finally {
      setLoading(saveCategoryBtn, false);
    }
  }

  /* ===============================
   * Event delegation (cards)
   * =============================== */

  // Tapping a card (not its buttons) opens every detail of that transaction
  window.MFTxCard?.bindDetail(transactionsCards, (id) => {
    const t = latestTransactionsById.get(String(id));
    if (!t) return;
    const memberName = resolveMemberName(t);
    const memberId = resolveMemberId(t);
    window.MFTxCard.openDetail(t, {
      memberName,
      memberKey: memberId || memberName,
      memberAvatarUrl: memberId ? memberAvatarById.get(memberId) : "",
      groupLabel: groupLabels[t.group] || t.group || "",
      categoryMap: detailCategoryMap,
      canMutate: true,
      onEdit: () => editTransaction(id),
      onDelete: () => openDeleteModal(id),
    });
  });

  transactionsCards?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "edit") editTransaction(id);
    if (action === "delete") openDeleteModal(id);
  });

  transactionsTableBody?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "edit") editTransaction(id);
    if (action === "delete") openDeleteModal(id);
  });

  /* ===============================
   * Binds de botões do HTML (sem onclick)
   * =============================== */

  saveEditBtn?.addEventListener("click", updateTransaction);
  confirmDeleteBtn?.addEventListener("click", deleteTransactionConfirmed);
  saveCategoryBtn?.addEventListener("click", createCategoryFromModal);

  typeSegmented?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tx-type]");
    if (!btn || !typeSelect) return;
    const nextType = btn.dataset.txType === "income" ? "income" : "expense";
    typeSelect.value = nextType;
    syncSegmentedType(nextType);
    loadCategories(nextType);
  });

  txCatSelectTrigger?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (txCatSelectMenu?.classList.contains("d-none")) openMainCategoryMenu();
    else closeMainCategoryMenu();
  });

  txCatSearchInput?.addEventListener("input", () => {
    const currentType = typeSelect?.value || "expense";
    const listForType = (cachedCategories || []).filter((c) => c.type === currentType);
    renderMainCategoryOptions(listForType, txCatSearchInput.value || "");
  });

  txCatSelectOptions?.addEventListener("click", (e) => {
    const opt = e.target.closest("[data-cat-name]");
    if (!opt || !categorySelect) return;
    const name = opt.dataset.catName || "";
    categorySelect.value = name;
    lastValidMainCategory = name;
    const currentType = typeSelect?.value || "expense";
    const listForType = (cachedCategories || []).filter((c) => c.type === currentType);
    renderMainCategoryTrigger(listForType);
    closeMainCategoryMenu();
  });

  txInlineCreateCategoryBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openCategoryModal("main");
  });

  categorySelect?.addEventListener("change", () => {
    if (categorySelect.value === NEW_CAT_SENTINEL) {
      openCategoryModal("main");
      return;
    }
    lastValidMainCategory = categorySelect.value;
    const currentType = typeSelect?.value || "expense";
    const listForType = (cachedCategories || []).filter((c) => c.type === currentType);
    renderMainCategoryTrigger(listForType);
  });

  editCategory?.addEventListener("change", () => {
    if (editCategory.value === NEW_CAT_SENTINEL) {
      openCategoryModal("edit");
      return;
    }
    lastValidEditCategory = editCategory.value;
  });

  categoryModalEl?.addEventListener("hidden.bs.modal", () => {
    if (pendingCategoryTarget === "main" && categorySelect?.value === NEW_CAT_SENTINEL) {
      categorySelect.value = lastValidMainCategory || "";
      const currentType = typeSelect?.value || "expense";
      const listForType = (cachedCategories || []).filter((c) => c.type === currentType);
      renderMainCategoryTrigger(listForType);
    }
    if (pendingCategoryTarget === "edit" && editCategory?.value === NEW_CAT_SENTINEL) {
      editCategory.value = lastValidEditCategory || "";
      updateEditSaveState();
    }
  });

  newCategoryNameInput?.addEventListener("input", () => {
    txCategoryVisualPicker?.setPreviewName(newCategoryNameInput.value || "");
  });

  document.addEventListener("click", (e) => {
    if (txCatSelectWrap && !txCatSelectWrap.contains(e.target)) {
      closeMainCategoryMenu();
    }
  });

  transactionsViewCardsBtn?.addEventListener("click", () => {
    setTransactionsView("cards");
  });
  transactionsViewTableBtn?.addEventListener("click", () => {
    setTransactionsView("table");
  });

  // Sempre que o usuário mexer nos campos do modal de edição, recalcula botão salvar
  [editType, editValue, editCategory, editGroup, editDate, editDescription].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", updateEditSaveState);
    el.addEventListener("change", updateEditSaveState);
  });

  // Tipo no form principal muda as categorias
  typeSelect?.addEventListener("change", function () {
    syncSegmentedType(this.value);
    loadCategories(this.value);
  });

  // Tipo no modal de edição muda as categorias do modal (e recalcula estado do salvar)
  editType.addEventListener("change", async function () {
    await loadEditCategories(this.value, editCategory.value);
    updateEditSaveState();
  });

  /* ===============================
   * Importação CSV em lote
   * =============================== */

  const openImportCsvBtn = document.getElementById("openImportCsvBtn");
  const importCsvModalEl = document.getElementById("importCsvModal");
  const importCsvModal = importCsvModalEl && typeof bootstrap !== "undefined"
    ? new bootstrap.Modal(importCsvModalEl)
    : null;
  const importCsvFile = document.getElementById("importCsvFile");
  const importCsvDefaultCategory = document.getElementById("importCsvDefaultCategory");
  const importCsvSkipDuplicates = document.getElementById("importCsvSkipDuplicates");
  const importCsvPreview = document.getElementById("importCsvPreview");
  const confirmImportCsvBtn = document.getElementById("confirmImportCsvBtn");
  const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
  const IMPORT_CHUNK = 500;
  let parsedCsvRows = [];
  let lastCsvBytes = null;

  function resetCsvImport() {
    parsedCsvRows = [];
    lastCsvBytes = null;
    if (importCsvFile) importCsvFile.value = "";
    if (importCsvPreview) {
      importCsvPreview.replaceChildren();
      importCsvPreview.classList.add("d-none");
    }
    if (confirmImportCsvBtn) confirmImportCsvBtn.disabled = true;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function showCsvMessage(kind, title, detail) {
    if (!importCsvPreview) return;
    const box = el("div", `mf-import-msg is-${kind}`);
    box.setAttribute("role", kind === "error" ? "alert" : "status");
    const icon = el("i", `fa-solid ${kind === "error" ? "fa-circle-exclamation" : "fa-circle-check"}`);
    icon.setAttribute("aria-hidden", "true");
    const body = el("div");
    body.append(el("strong", "", title));
    if (detail) body.append(el("div", "mf-import-msg-detail", detail));
    box.append(icon, body);
    importCsvPreview.replaceChildren(box);
    importCsvPreview.classList.remove("d-none");
  }

  function formatImportMoney(value) {
    return typeof formatCurrency === "function"
      ? formatCurrency(value)
      : Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  function renderCsvPreview(result) {
    const rows = result.rows;
    const incomes = rows.filter((r) => r.type === "income").length;
    const expenses = rows.length - incomes;
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

    showCsvMessage(
      "ok",
      `${plural(rows.length, "lançamento pronto", "lançamentos prontos")} para importar`,
      `${plural(incomes, "entrada", "entradas")} e ${plural(expenses, "saída", "saídas")}.`
    );

    const sample = el("ul", "mf-import-sample");
    sample.setAttribute("aria-label", "Primeiros lançamentos do arquivo");
    rows.slice(0, 4).forEach((row) => {
      const li = el("li");
      const [y, m, d] = row.date.split("-");
      li.append(
        el("span", "mf-import-sample-date", `${d}/${m}/${y}`),
        el("span", "mf-import-sample-desc", row.description || row.category),
        el("span", `mf-import-sample-value ${row.type === "income" ? "text-success" : "text-danger"}`,
          `${row.type === "income" ? "+" : "−"} ${formatImportMoney(row.value)}`)
      );
      sample.append(li);
    });
    if (rows.length > 4) sample.append(el("li", "mf-import-sample-more", `e mais ${rows.length - 4}`));
    importCsvPreview.append(sample);

    if (result.issues.length) {
      const warn = el("div", "mf-import-msg is-warning");
      warn.setAttribute("role", "status");
      const icon = el("i", "fa-solid fa-triangle-exclamation");
      icon.setAttribute("aria-hidden", "true");
      const body = el("div");
      body.append(el("strong", "", `${plural(result.issues.length, "linha será pulada", "linhas serão puladas")}`));
      const list = el("ul", "mf-import-issues");
      result.issues.slice(0, 5).forEach((issue) => list.append(el("li", "", `Linha ${issue.line}: ${issue.message}`)));
      if (result.issues.length > 5) list.append(el("li", "", `e mais ${result.issues.length - 5}`));
      body.append(list);
      warn.append(icon, body);
      importCsvPreview.append(warn);
    }

    if (result.ignored) {
      importCsvPreview.append(el("p", "mf-import-note",
        `${plural(result.ignored, "linha de saldo ou valor zerado foi ignorada", "linhas de saldo ou valor zerado foram ignoradas")}.`));
    }
  }

  function parseSelectedCsv() {
    if (!lastCsvBytes || !window.MFCsv) return;
    const defaultCategory = String(importCsvDefaultCategory?.value || "").trim() || "Importado";
    const result = window.MFCsv.parse(lastCsvBytes, { defaultCategory });
    parsedCsvRows = result.rows;

    if (result.error) {
      showCsvMessage("error", "Não foi possível ler o arquivo", result.error);
    } else if (!result.rows.length) {
      showCsvMessage("error", "Nenhum lançamento pôde ser lido",
        `Todas as linhas têm problema. Exemplo: linha ${result.issues[0].line}, ${result.issues[0].message}.`);
    } else {
      renderCsvPreview(result);
    }
    if (confirmImportCsvBtn) confirmImportCsvBtn.disabled = parsedCsvRows.length === 0;
  }

  openImportCsvBtn?.addEventListener("click", () => {
    resetCsvImport();
    importCsvModal?.show();
  });

  importCsvFile?.addEventListener("change", async () => {
    parsedCsvRows = [];
    lastCsvBytes = null;
    if (confirmImportCsvBtn) confirmImportCsvBtn.disabled = true;
    const file = importCsvFile.files?.[0];
    if (!file) {
      importCsvPreview?.classList.add("d-none");
      return;
    }

    if (file.size > IMPORT_MAX_BYTES) {
      showCsvMessage("error", "Arquivo grande demais", "O limite é 5 MB. Exporte um período menor no seu banco.");
      return;
    }
    if (!window.MFCsv) {
      showCsvMessage("error", "Não foi possível ler o arquivo", "Recarregue a página e tente de novo.");
      return;
    }

    try {
      lastCsvBytes = await file.arrayBuffer();
    } catch {
      showCsvMessage("error", "Não foi possível abrir o arquivo", "Ele pode ter sido movido ou estar aberto em outro programa. Escolha o arquivo de novo.");
      return;
    }
    parseSelectedCsv();
  });

  importCsvDefaultCategory?.addEventListener("change", parseSelectedCsv);

  confirmImportCsvBtn?.addEventListener("click", async () => {
    if (!parsedCsvRows.length) return;
    setLoading(confirmImportCsvBtn, true);

    const payload = parsedCsvRows.map((row) => ({
      date: toApiDateValue(row.date),
      value: row.value,
      type: row.type,
      category: row.category,
      group: row.group,
      description: row.description,
    }));

    let imported = 0;
    let skipped = 0;
    try {
      for (let i = 0; i < payload.length; i += IMPORT_CHUNK) {
        const res = await apiFetch("/transactions/bulk", "POST", {
          transactions: payload.slice(i, i + IMPORT_CHUNK),
          skipDuplicates: Boolean(importCsvSkipDuplicates?.checked),
        }, { silent: true });
        imported += Number(res?.importedCount || 0);
        skipped += Number(res?.skippedCount || 0);
      }

      importCsvModal?.hide();
      const parts = [`${imported} ${imported === 1 ? "lançamento importado" : "lançamentos importados"}`];
      if (skipped) parts.push(`${skipped} ${skipped === 1 ? "repetido ignorado" : "repetidos ignorados"}`);
      showAlert(`Importação concluída: ${parts.join(", ")}.`, "success", "check-circle");
      await loadLatestTransactions(5);
    } catch (err) {
      const reason = err?.message || "Tente de novo em instantes.";
      const detail = imported
        ? `${imported} lançamentos já foram importados. ${reason}`
        : reason;
      showCsvMessage("error", "A importação não terminou", detail);
      if (imported) await loadLatestTransactions(5);
    } finally {
      setLoading(confirmImportCsvBtn, false);
    }
  });

  /* ===============================
   * Lançamentos bancários pendentes de categoria
   * =============================== */

  const pendingApprovalsSection = document.getElementById("pendingApprovalsSection");
  const pendingApprovalsList = document.getElementById("pendingApprovalsList");
  const pendingApprovalsBadge = document.getElementById("pendingApprovalsBadge");
  let pendingApprovalItems = [];

  async function loadPendingApprovals() {
    if (!pendingApprovalsSection || !pendingApprovalsList) return;
    try {
      const [pendingRes, cats] = await Promise.all([
        apiFetch("/transactions/pending", "GET", null, { silent: true }),
        Array.isArray(cachedCategories) && cachedCategories.length
          ? Promise.resolve(cachedCategories)
          : apiFetch("/categories", "GET", null, { silent: true }),
      ]);
      if (Array.isArray(cats)) cachedCategories = cats;
      pendingApprovalItems = Array.isArray(pendingRes?.transactions) ? pendingRes.transactions : [];
      renderPendingApprovals();

      if (pendingApprovalItems.length && window.location.hash === "#pending") {
        setTimeout(() => {
          pendingApprovalsSection.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 120);
      }
    } catch (err) {
      console.warn("PENDING APPROVALS LOAD WARNING:", err);
    }
  }

  function renderPendingApprovals() {
    if (!pendingApprovalsSection || !pendingApprovalsList) return;
    const count = pendingApprovalItems.length;
    pendingApprovalsSection.classList.toggle("d-none", count === 0);
    if (pendingApprovalsBadge) {
      pendingApprovalsBadge.textContent =
        count === 1 ? "1 pendente" : `${count} pendentes`;
    }
    if (!count) {
      pendingApprovalsList.innerHTML = "";
      return;
    }

    const cats = Array.isArray(cachedCategories) ? cachedCategories : [];

    pendingApprovalsList.innerHTML = pendingApprovalItems
      .map((tx) => {
        const txId = String(tx._id || tx.id || "");
        const isIncome = tx.type === "income";
        const typeCats = cats.filter((c) => c.type === (isIncome ? "income" : "expense"));
        const defaultSuggested = String(tx.suggestedCategory || "").trim();
        const catOptions = [
          `<option value="">Escolher categoria...</option>`,
          ...typeCats.map((c) => {
            const selected =
              defaultSuggested &&
              String(c.name || "").toLowerCase() === defaultSuggested.toLowerCase()
                ? "selected"
                : "";
            return `<option value="${escapeHtml(c.name)}" ${selected}>${escapeHtml(c.name)}</option>`;
          }),
          `<option value="__new_pending_cat__">+ Nova categoria...</option>`,
        ].join("");

        const bankIconHtml =
          window.MFBankIcons && typeof window.MFBankIcons.renderBankIconHtml === "function"
            ? window.MFBankIcons.renderBankIconHtml({
                name: tx.institutionName || "Banco",
                color: tx.institutionColor,
                size: 34,
              })
            : '<span class="badge text-bg-secondary"><i class="fa-solid fa-landmark"></i></span>';
        const dateStr = formatDateCell(tx.date || tx.createdAt);
        const sign = isIncome ? "+" : "-";
        const valCls = isIncome ? "value-positive" : "value-negative";

        return `
          <div class="mf-pending-row" data-pending-id="${escapeHtml(txId)}" data-pending-type="${isIncome ? "income" : "expense"}">
            <div class="mf-pending-info">
              ${bankIconHtml}
              <div class="min-w-0">
                <div class="mf-pending-desc" title="${escapeHtml(tx.description || "Lançamento bancário")}">${escapeHtml(tx.description || "Lançamento bancário")}</div>
                <div class="mf-pending-meta">
                  <span>${escapeHtml(tx.institutionName || "Banco")}</span>
                  ${tx.accountName ? `<span>· ${escapeHtml(tx.accountName)}</span>` : ""}
                  <span>· ${escapeHtml(dateStr)}</span>
                  <span class="badge text-bg-secondary">${isIncome ? "Entrada" : "Saída"}</span>
                </div>
              </div>
            </div>

            <div class="mf-pending-amount mf-mono mf-money-blur ${valCls}">${sign}${fmtBRL(tx.value)}</div>

            <div>
              <select class="form-select form-select-sm js-pending-cat-select" aria-label="Categoria para aprovar">
                ${catOptions}
              </select>
            </div>

            <div class="mf-pending-actions">
              <button type="button" class="btn btn-sm btn-success js-approve-pending" data-id="${escapeHtml(txId)}">
                <i class="fa-solid fa-check me-1"></i>Aprovar
              </button>
              <button type="button" class="btn btn-sm btn-outline-danger js-discard-pending" data-id="${escapeHtml(txId)}" title="Descartar lançamento" aria-label="Descartar lançamento">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  pendingApprovalsList?.addEventListener("change", (e) => {
    const sel = e.target.closest(".js-pending-cat-select");
    if (!sel || sel.value !== "__new_pending_cat__") return;
    const row = sel.closest(".mf-pending-row");
    const txType = row?.dataset.pendingType === "income" ? "income" : "expense";
    sel.value = "";
    pendingCategoryTarget = "main";
    if (newCategoryTypeSelect) newCategoryTypeSelect.value = txType;
    if (newCategoryNameInput) newCategoryNameInput.value = "";
    categoryModal?.show();
  });

  pendingApprovalsList?.addEventListener("click", async (e) => {
    const approveBtn = e.target.closest(".js-approve-pending");
    if (approveBtn) {
      const row = approveBtn.closest(".mf-pending-row");
      const id = approveBtn.dataset.id;
      const sel = row?.querySelector(".js-pending-cat-select");
      const category = String(sel?.value || "").trim();
      if (!category || category === "__new_pending_cat__") {
        showAlert("Escolha uma categoria antes de aprovar.", "warning", "triangle-exclamation");
        sel?.focus();
        return;
      }

      setLoading(approveBtn, true);
      try {
        await apiFetch(`/transactions/${encodeURIComponent(id)}/approve`, "PATCH", { category });
        showAlert("Lançamento aprovado e adicionado ao seu painel!", "success", "check-circle");
        await Promise.all([loadPendingApprovals(), loadLatestTransactions(5)]);
        if (typeof window.initProfileMenu === "function") window.initProfileMenu();
      } catch (err) {
        showAlert(err.message || "Erro ao aprovar lançamento.", "danger", "triangle-exclamation");
      } finally {
        setLoading(approveBtn, false);
      }
      return;
    }

    const discardBtn = e.target.closest(".js-discard-pending");
    if (discardBtn) {
      const id = discardBtn.dataset.id;
      if (!id) return;
      setLoading(discardBtn, true);
      try {
        await apiFetch(`/transactions/${encodeURIComponent(id)}`, "DELETE");
        showAlert("Lançamento pendente descartado.", "info", "trash");
        await loadPendingApprovals();
      } catch (err) {
        showAlert(err.message || "Erro ao descartar lançamento.", "danger", "triangle-exclamation");
      } finally {
        setLoading(discardBtn, false);
      }
    }
  });

  /* ===============================
   * INIT
   * =============================== */

  // Define mês atual no filtro

  // Define data atual no input do formulário
  const dateInputEl = document.getElementById("date");
  if (dateInputEl) {
    dateInputEl.value = todayLocalISO();
    window.MFDatePicker?.sync(dateInputEl);
  }

  // Carrega categorias iniciais e lista do mês atual
  syncSegmentedType(typeSelect?.value || "expense");
  loadCategories(typeSelect?.value || "expense").then(() => loadPendingApprovals());

  setTransactionsView(transactionsView);
  loadLatestTransactions(5);

  window.addEventListener("mf:transactionsUpdated", () => {
    loadLatestTransactions(5);
    loadPendingApprovals();
  });

});

