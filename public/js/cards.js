if (typeof requireAuth === "function") {
  requireAuth();
}

const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const CARD_FINISHES = [
  { id: "graphite", label: "Grafite" },
  { id: "black", label: "Preto" },
  { id: "carbon", label: "Carbono" },
  { id: "platinum", label: "Platinum" },
  { id: "gold", label: "Dourado" },
  { id: "amber", label: "Bronze" },
  { id: "purple", label: "Roxo" },
  { id: "violet", label: "Ultravioleta" },
  { id: "orange", label: "Laranja" },
  { id: "orange-blue", label: "Laranja/Azul" },
  { id: "red", label: "Vermelho" },
  { id: "crimson", label: "Bordô" },
  { id: "yellow", label: "Amarelo" },
  { id: "blue", label: "Azul" },
  { id: "indigo", label: "Azul-noite" },
  { id: "sky", label: "Azul-claro" },
  { id: "green", label: "Verde" },
  { id: "emerald", label: "Esmeralda" },
];

const CARD_FINISH_IDS = new Set(CARD_FINISHES.map((f) => f.id));

const BRAND_LABELS = {
  mastercard: "Mastercard",
  visa: "Visa",
  elo: "Elo",
  amex: "Amex",
  hipercard: "Hipercard",
  outro: "Crédito",
};

const STATUS_META = {
  open: { label: "Aberta", cls: "is-open" },
  closed: { label: "Fechada", cls: "is-closed" },
  paid: { label: "Paga", cls: "is-paid" },
  overdue: { label: "Vencida", cls: "is-overdue" },
  empty: { label: "Sem lançamentos", cls: "" },
};

const cardsState = {
  year: new Date().getFullYear(),
  month: new Date().getMonth() + 1,
  cards: [],
  categories: [],
  pendingDeleteCardId: null,
};

function getEl(id) {
  return document.getElementById(id);
}

function cardFinish(color) {
  return CARD_FINISH_IDS.has(color) ? color : "graphite";
}

function moneyBR(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function toNumberVal(raw) {
  if (typeof window.parseMoneyBR === "function") return window.parseMoneyBR(raw);
  const str = String(raw || "").trim().replace(/[^\d,.-]/g, "");
  if (!str) return 0;
  if (str.includes(",")) return Number(str.replace(/\./g, "").replace(",", ".")) || 0;
  return Number(str) || 0;
}

function esc(value) {
  if (typeof window.escapeHtml === "function") return window.escapeHtml(value);
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function formatMonthLabel(year, month) {
  return `${MONTH_NAMES[month - 1] || ""} ${year}`;
}

function openModal(id) {
  const el = getEl(id);
  if (!el || typeof bootstrap === "undefined") return;
  bootstrap.Modal.getOrCreateInstance(el).show();
}

function closeModal(id) {
  const el = getEl(id);
  if (!el || typeof bootstrap === "undefined") return;
  const inst = bootstrap.Modal.getInstance(el);
  if (inst) inst.hide();
}

function brandMarkHTML(brand) {
  switch (brand) {
    case "mastercard":
      return `<span class="mf-brand mf-brand-mc" aria-label="Mastercard"><i></i><i></i></span>`;
    case "visa":
      return `<span class="mf-brand mf-brand-visa">VISA</span>`;
    case "elo":
      return `<span class="mf-brand mf-brand-elo">elo</span>`;
    case "amex":
      return `<span class="mf-brand mf-brand-amex">AMEX</span>`;
    case "hipercard":
      return `<span class="mf-brand mf-brand-hiper">Hipercard</span>`;
    default:
      return `<span class="mf-brand"><i class="fa-solid fa-credit-card"></i></span>`;
  }
}

function cardFaceInnerHTML({ name, last4, brand }) {
  const digits = String(last4 || "").replace(/\D/g, "").slice(0, 4);
  return `
    <div class="mf-cc-face-top">
      <span class="mf-cc-face-name">${esc(name || "Meu cartão")}</span>
      <i class="fa-solid fa-wifi mf-cc-contactless" aria-hidden="true"></i>
    </div>
    <span class="mf-cc-chip" aria-hidden="true"></span>
    <div class="mf-cc-face-bottom">
      <span class="mf-cc-face-number">•••• •••• •••• ${digits ? esc(digits) : "••••"}</span>
      ${brandMarkHTML(brand)}
    </div>
  `;
}

function setMonthHeader() {
  const label = getEl("cardsMonthLabel");
  if (label) label.textContent = formatMonthLabel(cardsState.year, cardsState.month);
  const sumLabel = getEl("cardsMonthSummaryLabel");
  if (sumLabel) sumLabel.textContent = `Faturas (${String(cardsState.month).padStart(2, "0")}/${cardsState.year})`;
}

async function loadExpenseCategories() {
  try {
    const list = await apiFetch("/categories");
    const expenses = (Array.isArray(list) ? list : [])
      .filter((c) => c.type === "expense")
      .map((c) => c.name);
    const defaults = ["Cartão de Crédito", "Alimentação", "Moradia", "Transporte", "Lazer", "Compras", "Saúde"];
    cardsState.categories = Array.from(new Set(["Cartão de Crédito", ...expenses, ...defaults]));
  } catch {
    cardsState.categories = ["Cartão de Crédito", "Alimentação", "Moradia", "Transporte", "Lazer", "Compras"];
  }

  populateCategorySelect("cardCategorySelect", "Cartão de Crédito");
  populateCategorySelect("purchaseCategorySelect", "Cartão de Crédito");
}

function populateCategorySelect(selectId, selectedVal) {
  const el = getEl(selectId);
  if (!el) return;
  const options = cardsState.categories.slice();
  if (selectedVal && !options.includes(selectedVal)) {
    options.unshift(selectedVal);
  }
  el.innerHTML = options.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
  if (selectedVal) el.value = selectedVal;
}

function populatePurchaseCardSelect(defaultCardId) {
  const sel = getEl("purchaseCardSelect");
  if (!sel) return;
  sel.innerHTML = cardsState.cards
    .map((c) => `<option value="${esc(c._id)}">${esc(c.name)}${c.last4 ? ` (•••• ${esc(c.last4)})` : ""}</option>`)
    .join("");
  if (defaultCardId && cardsState.cards.some((c) => c._id === defaultCardId)) {
    sel.value = defaultCardId;
  }
}

function renderCardsSkeleton() {
  const grid = getEl("cardsGrid");
  if (!grid) return;
  if (window.MFSkeleton) {
    window.MFSkeleton.cards(grid, { count: 3, lines: 2 });
  }
}

async function fetchCards() {
  setMonthHeader();
  renderCardsSkeleton();

  try {
    const data = await apiFetch(`/cards?year=${cardsState.year}&month=${cardsState.month}`);
    cardsState.cards = Array.isArray(data?.cards) ? data.cards : [];
    const summary = data?.summary || {};

    const setMoney = (id, val) => {
      const el = getEl(id);
      if (el) el.textContent = moneyBR(val);
    };

    setMoney("cardsTotalLimit", summary.totalLimit || 0);
    setMoney("cardsTotalUsed", summary.totalUsedLimit || 0);
    setMoney("cardsTotalAvailable", summary.totalAvailableLimit || 0);
    setMoney("cardsMonthInvoicesTotal", summary.totalMonthInvoices || 0);

    const openPurchaseBtn = getEl("openNewPurchaseBtn");
    if (openPurchaseBtn) openPurchaseBtn.disabled = cardsState.cards.length === 0;

    const hasSyncedCards = cardsState.cards.some((c) => Boolean(c.bankConnectionId));
    getEl("syncCardsBtn")?.classList.toggle("d-none", !hasSyncedCards);

    const countHint = getEl("cardsCountHint");
    if (countHint) {
      countHint.textContent =
        cardsState.cards.length > 0
          ? `${cardsState.cards.length} cart${cardsState.cards.length === 1 ? "ão" : "ões"}`
          : "";
    }

    if (!cardsState.cards.length) {
      getEl("cardsGrid").innerHTML = "";
      getEl("cardsEmptyState")?.classList.remove("d-none");
      return;
    }

    getEl("cardsEmptyState")?.classList.add("d-none");
    renderCardsGrid();
    populatePurchaseCardSelect();
  } catch (err) {
    console.error("LOAD CARDS ERROR:", err);
    getEl("cardsGrid").innerHTML = "";
  }
}

function buildDetailUrl(cardId) {
  return `card-detail.html?id=${encodeURIComponent(cardId)}&year=${encodeURIComponent(cardsState.year)}&month=${encodeURIComponent(cardsState.month)}`;
}

function renderCardsGrid() {
  const grid = getEl("cardsGrid");
  if (!grid) return;

  grid.innerHTML = cardsState.cards
    .map((card) => {
      const colorClass = `theme-${cardFinish(card.color)}`;
      const pct = Math.min(100, Math.max(0, Number(card.utilizationPercent || 0)));
      const highClass = pct >= 85 ? "is-high" : "";
      const inv = card.invoice || {};
      const isAutoPaid =
        inv.status === "paid" &&
        (inv.payment?.source === "open_finance" || inv.payment?.source === "open_finance_balance");
      const st = isAutoPaid
        ? { label: "Paga (automático)", cls: "is-paid" }
        : STATUS_META[inv.status] || STATUS_META.open;

      const bankIconHtml =
        window.MFBankIcons && typeof window.MFBankIcons.renderBankIconHtml === "function"
          ? window.MFBankIcons.renderBankIconHtml({
              name: card.institutionName || card.name,
              color: card.institutionColor,
              size: 36,
            })
          : "";

      const last4Digits = String(card.last4 || "").replace(/\D/g, "").slice(0, 4);
      const itemsCount = Number(inv.itemsCount || 0);

      return `
        <article
          class="mf-cc-compact ${colorClass}"
          data-card-id="${esc(card._id)}"
          tabindex="0"
          role="link"
          aria-label="Abrir fatura de ${esc(card.name)}"
        >
          <div class="mf-cc-compact-top">
            <div class="mf-cc-compact-id">
              ${bankIconHtml}
              <div class="mf-cc-compact-copy">
                <div class="mf-cc-compact-title" title="${esc(card.name)}">${esc(card.name)}</div>
                <div class="mf-cc-compact-meta">
                  <span>Fecha ${String(card.closingDay).padStart(2, "0")} · Vence ${String(card.dueDay).padStart(2, "0")}</span>
                </div>
              </div>
            </div>

            <div class="mf-cc-actions">
              <button type="button" class="mf-cc-icon-btn" data-card-action="edit" data-id="${esc(card._id)}" title="Editar cartão" aria-label="Editar cartão">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="mf-cc-icon-btn" data-card-action="delete" data-id="${esc(card._id)}" title="Excluir cartão" aria-label="Excluir cartão">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </div>

          <div class="mf-cc-compact-chiprow" aria-hidden="true">
            <span class="mf-cc-chip"></span>
            <i class="fa-solid fa-wifi mf-cc-contactless"></i>
          </div>

          <div class="mf-cc-compact-mid">
            <div>
              <div class="mf-cc-inv-label">Fatura ${String(cardsState.month).padStart(2, "0")}/${cardsState.year}</div>
              <div class="mf-cc-inv-val mf-money-blur">${moneyBR(inv.total || 0)}</div>
            </div>

            <div class="mf-cc-compact-right">
              <span class="mf-inv-status ${st.cls}">${esc(st.label)}</span>
              <span class="mf-cc-open-hint">
                ${itemsCount > 0 ? `${itemsCount} lanç.` : "Ver fatura"}
                <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
              </span>
            </div>
          </div>

          <div class="mf-cc-progress-wrap">
            <div class="mf-cc-progress-track">
              <div class="mf-cc-progress-fill ${highClass}" style="width: ${pct.toFixed(1)}%"></div>
            </div>
            <div class="mf-cc-progress-meta">
              <span class="mf-money-blur">Usado ${moneyBR(card.usedLimit || 0)} (${pct.toFixed(0)}%)</span>
              <span class="mf-money-blur">Disp. ${moneyBR(card.availableLimit || 0)}</span>
            </div>
          </div>

          <div class="mf-cc-compact-bottom">
            <span class="mf-cc-face-number">•••• •••• •••• ${last4Digits ? esc(last4Digits) : "••••"}</span>
            ${brandMarkHTML(card.brand)}
          </div>
        </article>
      `;
    })
    .join("");

  // Wallet stack: the front card (last) is always whole. A card behind it is pulled out on
  // the first tap and opened on the second.
  const tiles = [...grid.querySelectorAll(".mf-cc-compact")];
  const isRevealed = (tile) => tile.classList.contains("is-active") || tile === tiles[tiles.length - 1];
  const reveal = (tile) => {
    tiles.forEach((t) => t.classList.toggle("is-active", t === tile));
    tile.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  tiles.forEach((tile) => {
    const openDetail = () => {
      const id = tile.dataset.cardId;
      if (!id) return;
      window.location.href = buildDetailUrl(id);
    };
    const activate = () => (isRevealed(tile) ? openDetail() : reveal(tile));
    tile.addEventListener("click", (e) => {
      if (e.target.closest("[data-card-action]")) return;
      activate();
    });
    tile.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
  });

  grid.querySelectorAll("[data-card-action]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const action = btn.dataset.cardAction;
      const id = btn.dataset.id;
      if (action === "edit") openEditCardModal(id);
      if (action === "delete") openDeleteCardModal(id);
    });
  });
}

async function syncAllConnectedCards() {
  const btn = getEl("syncCardsBtn");
  const connIds = Array.from(
    new Set(cardsState.cards.map((c) => String(c.bankConnectionId || "").trim()).filter(Boolean))
  );
  if (!connIds.length) return;

  setLoading(btn, true);
  let totalAutoPaid = 0;
  let totalNewPurchases = 0;
  try {
    for (const connId of connIds) {
      const res = await apiFetch(`/open-finance/connections/${encodeURIComponent(connId)}/sync`, "POST", {
        days: 90,
        triggerRefresh: true,
        syncCreditCards: true,
      });
      const s = res?.syncSummary || {};
      totalAutoPaid += Number(s.autoPaidInvoices || 0);
      totalNewPurchases += Number(s.importedCardPurchases || 0);
    }

    const parts = [];
    if (totalNewPurchases > 0) parts.push(`${totalNewPurchases} nova(s) compra(s)`);
    if (totalAutoPaid > 0) parts.push(`${totalAutoPaid} fatura(s) baixada(s) automaticamente`);
    showAlert(
      parts.length ? `Cartões atualizados: ${parts.join(" e ")}.` : "Cartões e faturas atualizados!",
      "success",
      "check-circle"
    );
    await fetchCards();
  } catch (err) {
    console.error(err);
    showAlert(err.message || "Falha ao atualizar cartões conectados.", "danger", "triangle-exclamation");
  } finally {
    setLoading(btn, false);
  }
}

/* ========== Card Finish Swatches & Preview ========== */

function renderCardFinishPicker() {
  const host = getEl("cardColorPicker");
  if (!host || host.dataset.ready) return;
  host.dataset.ready = "1";
  host.innerHTML = CARD_FINISHES.map(
    (f) => `
      <button type="button" class="mf-cc-swatch" data-finish="${f.id}" role="radio" aria-checked="false" tabindex="-1">
        <span class="mf-cc-swatch-card theme-${f.id}" aria-hidden="true"></span>
        <span>${f.label}</span>
      </button>
    `
  ).join("");

  host.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-finish]");
    if (!btn) return;
    setCardFinish(btn.dataset.finish);
    updateCardPreview();
  });
}

function setCardFinish(id) {
  renderCardFinishPicker();
  const value = cardFinish(id);
  getEl("cardColorSelect").value = value;
  getEl("cardColorPicker")?.querySelectorAll("[data-finish]").forEach((btn) => {
    const on = btn.dataset.finish === value;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-checked", on ? "true" : "false");
    btn.tabIndex = on ? 0 : -1;
  });
}

function updateCardPreview() {
  const face = getEl("cardPreviewFace");
  if (!face) return;
  face.className = `mf-cc-face theme-${cardFinish(getEl("cardColorSelect").value)}`;
  face.innerHTML = cardFaceInnerHTML({
    name: getEl("cardNameInput").value.trim(),
    last4: getEl("cardLast4Input").value.trim(),
    brand: getEl("cardBrandSelect").value,
  });
}

/* ========== Card CRUD ========== */

function openCreateCardModal() {
  getEl("cardIdInput").value = "";
  getEl("cardNameInput").value = "";
  getEl("cardLast4Input").value = "";
  getEl("cardBrandSelect").value = "mastercard";
  setCardFinish("graphite");
  getEl("cardLimitInput").value = "";
  getEl("cardClosingDayInput").value = "25";
  getEl("cardDueDayInput").value = "5";
  populateCategorySelect("cardCategorySelect", "Cartão de Crédito");
  updateCardPreview();
  getEl("cardModalTitle").innerHTML = `<i class="fa-solid fa-credit-card text-primary me-2"></i>Novo cartão`;
  openModal("cardModal");
}

function openEditCardModal(id) {
  const card = cardsState.cards.find((c) => c._id === id);
  if (!card) return;

  getEl("cardIdInput").value = card._id;
  getEl("cardNameInput").value = card.name || "";
  getEl("cardLast4Input").value = card.last4 || "";
  getEl("cardBrandSelect").value = card.brand || "mastercard";
  setCardFinish(cardFinish(card.color));
  getEl("cardLimitInput").value = Number(card.limit || 0).toFixed(2).replace(".", ",");
  getEl("cardClosingDayInput").value = String(card.closingDay || 25);
  getEl("cardDueDayInput").value = String(card.dueDay || 5);
  populateCategorySelect("cardCategorySelect", card.defaultCategory || "Cartão de Crédito");
  updateCardPreview();
  getEl("cardModalTitle").innerHTML = `<i class="fa-solid fa-pen text-primary me-2"></i>Editar cartão`;
  openModal("cardModal");
}

async function saveCard() {
  const id = getEl("cardIdInput").value.trim();
  const payload = {
    name: getEl("cardNameInput").value.trim(),
    last4: getEl("cardLast4Input").value.trim(),
    brand: getEl("cardBrandSelect").value,
    color: getEl("cardColorSelect").value,
    limit: toNumberVal(getEl("cardLimitInput").value),
    closingDay: Number(getEl("cardClosingDayInput").value),
    dueDay: Number(getEl("cardDueDayInput").value),
    defaultCategory: getEl("cardCategorySelect").value || "Cartão de Crédito",
  };

  if (!payload.name || payload.name.length < 2) {
    showAlert("Informe o nome do cartão", "warning", "triangle-exclamation");
    return;
  }
  if (!payload.limit || payload.limit <= 0) {
    showAlert("Informe um limite válido", "warning", "triangle-exclamation");
    return;
  }
  if (payload.last4 && !/^\d{4}$/.test(payload.last4)) {
    showAlert("Informe exatamente 4 dígitos no final do cartão ou deixe vazio", "warning", "triangle-exclamation");
    return;
  }

  const btn = getEl("saveCardBtn");
  setLoading(btn, true);
  try {
    if (id) {
      await apiFetch(`/cards/${encodeURIComponent(id)}`, "PUT", payload);
      showAlert("Cartão atualizado", "success", "check-circle");
    } else {
      await apiFetch("/cards", "POST", payload);
      showAlert("Cartão cadastrado com sucesso", "success", "check-circle");
    }
    closeModal("cardModal");
    await fetchCards();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

function openDeleteCardModal(id) {
  const card = cardsState.cards.find((c) => c._id === id);
  if (!card) return;
  cardsState.pendingDeleteCardId = id;
  getEl("deleteCardConfirmText").textContent = `Tem certeza que deseja excluir o cartão "${card.name}"?`;
  openModal("deleteCardModal");
}

async function confirmDeleteCard() {
  const id = cardsState.pendingDeleteCardId;
  if (!id) return;
  const btn = getEl("confirmDeleteCardBtn");
  setLoading(btn, true);
  try {
    await apiFetch(`/cards/${encodeURIComponent(id)}`, "DELETE");
    showAlert("Cartão excluído", "success", "check-circle");
    closeModal("deleteCardModal");
    await fetchCards();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

/* ========== Quick Purchase Modal ========== */

function updatePurchasePreview() {
  const box = getEl("purchasePreviewBox");
  if (!box) return;

  const cardId = getEl("purchaseCardSelect")?.value;
  const card = cardsState.cards.find((c) => c._id === cardId);
  const total = toNumberVal(getEl("purchaseTotalInput")?.value);
  const installments = Math.max(1, Math.min(48, Number(getEl("purchaseInstallmentsInput")?.value || 1)));
  const dateStr = getEl("purchaseDateInput")?.value;

  if (!card || !total || total <= 0 || !dateStr) {
    box.textContent = "Informe o valor e a data para calcular a fatura inicial automaticamente.";
    return;
  }

  const [y, m, d] = dateStr.split("-").map(Number);
  let offset = d >= card.closingDay ? 1 : 0;
  if (card.closingDay >= card.dueDay) offset += 1;

  const totalMonths = y * 12 + (m - 1) + offset;
  const billYear = Math.floor(totalMonths / 12);
  const billMonth = (totalMonths % 12) + 1;
  const each = total / installments;

  box.innerHTML =
    installments > 1
      ? `<strong>${installments}x de ${moneyBR(each)}</strong> · 1ª parcela na fatura de <strong>${formatMonthLabel(billYear, billMonth)}</strong> (fechamento dia ${card.closingDay}).`
      : `À vista: <strong>${moneyBR(total)}</strong> · entra na fatura de <strong>${formatMonthLabel(billYear, billMonth)}</strong> (fechamento dia ${card.closingDay}).`;
}

function openPurchaseModal() {
  if (!cardsState.cards.length) return;
  populatePurchaseCardSelect();
  getEl("purchaseDescInput").value = "";
  getEl("purchaseTotalInput").value = "";
  getEl("purchaseInstallmentsInput").value = "1";
  getEl("purchaseDateInput").value = todayIso();
  populateCategorySelect("purchaseCategorySelect", "Cartão de Crédito");
  updatePurchasePreview();
  openModal("cardPurchaseModal");
}

async function savePurchase() {
  const cardId = getEl("purchaseCardSelect").value;
  const description = getEl("purchaseDescInput").value.trim();
  const totalAmount = toNumberVal(getEl("purchaseTotalInput").value);
  const installments = Math.max(1, Math.min(48, Number(getEl("purchaseInstallmentsInput").value || 1)));
  const purchaseDate = getEl("purchaseDateInput").value;
  const category = getEl("purchaseCategorySelect").value || "Cartão de Crédito";

  if (!cardId || !description) {
    showAlert("Informe o cartão e a descrição da compra", "warning", "triangle-exclamation");
    return;
  }
  if (!totalAmount || totalAmount <= 0) {
    showAlert("Informe um valor válido", "warning", "triangle-exclamation");
    return;
  }
  if (!purchaseDate) {
    showAlert("Informe a data da compra", "warning", "triangle-exclamation");
    return;
  }

  const btn = getEl("savePurchaseBtn");
  setLoading(btn, true);
  try {
    const created = await apiFetch(`/cards/${encodeURIComponent(cardId)}/purchases`, "POST", {
      description,
      totalAmount,
      installments,
      purchaseDate,
      category,
    });
    showAlert("Compra lançada no cartão", "success", "check-circle");
    closeModal("cardPurchaseModal");

    if (created?.firstBillingYear && created?.firstBillingMonth) {
      cardsState.year = created.firstBillingYear;
      cardsState.month = created.firstBillingMonth;
    }
    await fetchCards();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

function shiftMonth(delta) {
  const total = cardsState.year * 12 + (cardsState.month - 1) + delta;
  cardsState.year = Math.floor(total / 12);
  cardsState.month = (total % 12) + 1;
  fetchCards();
}

document.addEventListener("DOMContentLoaded", async () => {
  const params = new URLSearchParams(window.location.search);
  const qYear = Number(params.get("year"));
  const qMonth = Number(params.get("month"));
  if (Number.isInteger(qYear) && qYear >= 2000 && qYear <= 2100) cardsState.year = qYear;
  if (Number.isInteger(qMonth) && qMonth >= 1 && qMonth <= 12) cardsState.month = qMonth;

  getEl("cardsPrevMonthBtn")?.addEventListener("click", () => shiftMonth(-1));
  getEl("cardsNextMonthBtn")?.addEventListener("click", () => shiftMonth(1));
  getEl("syncCardsBtn")?.addEventListener("click", syncAllConnectedCards);
  getEl("openNewCardBtn")?.addEventListener("click", openCreateCardModal);
  getEl("emptyCreateCardBtn")?.addEventListener("click", openCreateCardModal);
  getEl("openNewPurchaseBtn")?.addEventListener("click", openPurchaseModal);
  getEl("saveCardBtn")?.addEventListener("click", saveCard);
  getEl("confirmDeleteCardBtn")?.addEventListener("click", confirmDeleteCard);
  getEl("savePurchaseBtn")?.addEventListener("click", savePurchase);

  ["cardNameInput", "cardLast4Input", "cardBrandSelect"].forEach((id) => {
    const el = getEl(id);
    if (el) el.addEventListener(el.tagName === "SELECT" ? "change" : "input", updateCardPreview);
  });

  ["purchaseCardSelect", "purchaseTotalInput", "purchaseInstallmentsInput", "purchaseDateInput"].forEach((id) => {
    const el = getEl(id);
    if (!el) return;
    el.addEventListener("input", updatePurchasePreview);
    el.addEventListener("change", updatePurchasePreview);
  });

  await loadExpenseCategories();
  await fetchCards();
});
