if (typeof requireAuth === "function") {
  requireAuth();
}

const CD_MONTH_NAMES = [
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

const CD_MONTH_SHORT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

const CD_WEEKDAYS = [
  "Domingo",
  "Segunda-Feira",
  "Terça-Feira",
  "Quarta-Feira",
  "Quinta-Feira",
  "Sexta-Feira",
  "Sábado",
];

const CD_BRAND_LABELS = {
  mastercard: "Mastercard",
  visa: "Visa",
  elo: "Elo",
  amex: "American Express",
  hipercard: "Hipercard",
  outro: "Crédito",
};

const CD_STATUS_META = {
  open: { label: "Aberta", cls: "is-open" },
  closed: { label: "Fechada", cls: "is-closed" },
  paid: { label: "Paga", cls: "is-paid" },
  overdue: { label: "Vencida", cls: "is-overdue" },
  empty: { label: "Sem lançamentos", cls: "" },
};

const CD_CAT_COLORS = ["#f43f5e", "#a78bfa", "#38bdf8", "#facc15", "#34d399", "#fb923c", "#60a5fa"];

const cdState = {
  cardId: "",
  year: new Date().getFullYear(),
  month: new Date().getMonth() + 1,
  card: null,
  invoice: null,
  categoryBreakdown: [],
  recentMonths: [],
  categories: [],
  categoryMap: new Map(),
  searchQuery: "",
  categoryFilter: "all",
};

const cdEl = (id) => document.getElementById(id);

function cdMoney(val) {
  return Number(val || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function cdToNum(raw) {
  if (typeof window.parseMoneyBR === "function") return window.parseMoneyBR(raw);
  const str = String(raw || "").trim().replace(/[^\d,.-]/g, "");
  if (!str) return 0;
  if (str.includes(",")) return Number(str.replace(/\./g, "").replace(",", ".")) || 0;
  return Number(str) || 0;
}

function cdEsc(val) {
  if (typeof window.escapeHtml === "function") return window.escapeHtml(val);
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cdTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function cdFormatDateBR(dateLike) {
  if (!dateLike) return "--";
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return "--";
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

function cdMonthLabel(year, month) {
  return `${CD_MONTH_NAMES[month - 1] || ""} ${year}`;
}

function cdOpenModal(id) {
  const el = cdEl(id);
  if (!el || typeof bootstrap === "undefined") return;
  bootstrap.Modal.getOrCreateInstance(el).show();
}

function cdCloseModal(id) {
  const el = cdEl(id);
  if (!el || typeof bootstrap === "undefined") return;
  const inst = bootstrap.Modal.getInstance(el);
  if (inst) inst.hide();
}

function updateUrlQuery() {
  const url = new URL(window.location.href);
  url.searchParams.set("id", cdState.cardId);
  url.searchParams.set("year", String(cdState.year));
  url.searchParams.set("month", String(cdState.month));
  window.history.replaceState({}, "", url.toString());

  const backLink = cdEl("cdBackLink");
  if (backLink) {
    backLink.href = `cards.html?year=${encodeURIComponent(cdState.year)}&month=${encodeURIComponent(cdState.month)}`;
  }
}

async function loadCdCategories() {
  try {
    const list = await apiFetch("/categories");
    const raw = Array.isArray(list) ? list : [];
    if (window.MFCategoryIcons?.buildCategoryMap) {
      cdState.categoryMap = window.MFCategoryIcons.buildCategoryMap(raw);
    }
    const expenses = raw.filter((c) => c.type === "expense").map((c) => c.name);
    const defaults = ["Cartão de Crédito", "Alimentação", "Moradia", "Transporte", "Lazer", "Compras", "Saúde"];
    cdState.categories = Array.from(new Set(["Cartão de Crédito", ...expenses, ...defaults]));
  } catch {
    cdState.categories = ["Cartão de Crédito", "Alimentação", "Moradia", "Transporte", "Lazer", "Compras"];
  }

  const sel = cdEl("cdPurchaseCategorySelect");
  if (sel) {
    sel.innerHTML = cdState.categories
      .map((name) => `<option value="${cdEsc(name)}">${cdEsc(name)}</option>`)
      .join("");
  }
}

function cdSetNotFound(notFound) {
  cdEl("cdContentShell")?.classList.toggle("d-none", notFound);
  cdEl("cdErrorState")?.classList.toggle("d-none", !notFound);
  // Sem cartão não há fatura para navegar, lançar ou pagar.
  cdEl("cdToolbarActions")?.classList.toggle("d-none", notFound);
}

async function fetchCardInvoice() {
  if (!cdState.cardId) {
    cdSetNotFound(true);
    return;
  }

  updateUrlQuery();
  const monthLabelEl = cdEl("cdMonthLabel");
  if (monthLabelEl) monthLabelEl.textContent = cdMonthLabel(cdState.year, cdState.month);

  const txBody = cdEl("cdTransactionsBody");
  if (txBody && window.MFSkeleton && !cdState.invoice) {
    window.MFSkeleton.listRows(txBody, { count: 4, showIcon: true, showRight: true });
  }

  try {
    const data = await apiFetch(
      `/cards/${encodeURIComponent(cdState.cardId)}/invoice?year=${cdState.year}&month=${cdState.month}`
    );
    cdState.card = data?.card || null;
    cdState.invoice = data?.invoice || null;
    cdState.categoryBreakdown = Array.isArray(data?.categoryBreakdown) ? data.categoryBreakdown : [];
    cdState.recentMonths = Array.isArray(data?.recentMonths) ? data.recentMonths : [];

    if (!cdState.card || !cdState.invoice) {
      cdSetNotFound(true);
      return;
    }

    cdSetNotFound(false);

    renderHeroAndKpis();
    renderMonthsStrip();
    renderCategoryBreakdown();
    populateCategoryFilterDropdown();
    renderTransactionsLedger();
  } catch (err) {
    console.error("CARD DETAIL LOAD ERROR:", err);
    if (err?.status === 404 || err?.status === 400) {
      cdSetNotFound(true);
    }
  }
}

function cdBrandMarkHTML(brand) {
  switch (brand) {
    case "mastercard":
      return `<span class="mf-brand mf-brand-mc" aria-hidden="true"><i></i><i></i></span>`;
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

function renderHeroAndKpis() {
  const card = cdState.card;
  const inv = cdState.invoice;
  if (!card || !inv) return;

  document.title = `${card.name} — Fatura ${String(inv.month).padStart(2, "0")}/${inv.year} | MyFinance`;

  const heroPanel = cdEl("cdHeroPanel");
  if (heroPanel) {
    heroPanel.className = `mf-cd-hero theme-${card.color || "graphite"} mb-3`;
  }

  const iconWrap = cdEl("cdBankIconWrap");
  if (iconWrap) {
    iconWrap.innerHTML =
      window.MFBankIcons && typeof window.MFBankIcons.renderBankIconHtml === "function"
        ? window.MFBankIcons.renderBankIconHtml({
            name: card.institutionName || card.name,
            color: card.institutionColor,
            size: 44,
          })
        : "";
  }

  cdEl("cdCardName").textContent = card.name;

  const isAutoPaid =
    inv.status === "paid" &&
    (inv.payment?.source === "open_finance" || inv.payment?.source === "open_finance_balance");
  const st = isAutoPaid
    ? { label: "Paga (automático)", cls: "is-paid" }
    : CD_STATUS_META[inv.status] || CD_STATUS_META.open;

  const badge = cdEl("cdInvoiceStatusBadge");
  if (badge) {
    badge.className = `mf-inv-status ${st.cls}`;
    badge.textContent = st.label;
  }

  cdEl("cdCardMeta").innerHTML = `
    <span>Fecha dia ${String(card.closingDay).padStart(2, "0")} · Vence dia ${String(card.dueDay).padStart(2, "0")}</span>
  `;

  const last4Digits = String(card.last4 || "").replace(/\D/g, "").slice(0, 4);
  const numberEl = cdEl("cdCardNumber");
  if (numberEl) numberEl.textContent = `•••• •••• •••• ${last4Digits || "••••"}`;
  const brandEl = cdEl("cdCardBrand");
  if (brandEl) {
    brandEl.innerHTML = cdBrandMarkHTML(card.brand);
    brandEl.setAttribute("aria-label", CD_BRAND_LABELS[card.brand] || "Crédito");
  }

  const isLinked = Boolean(card.bankConnectionId);
  cdEl("cdOpenFinanceBadge")?.classList.toggle("d-none", !isLinked);
  cdEl("cdSyncBtn")?.classList.toggle("d-none", !isLinked);

  // Paid banner
  const paidBanner = cdEl("cdPaidBanner");
  const paidText = cdEl("cdPaidBannerText");
  const autoChip = cdEl("cdAutoPaidChip");
  if (inv.payment) {
    paidBanner?.classList.remove("d-none");
    if (isAutoPaid) {
      paidText.textContent = `Fatura quitada automaticamente via Open Finance em ${cdFormatDateBR(inv.payment.paidAt)} — ${cdMoney(inv.payment.amount)}`;
      autoChip?.classList.remove("d-none");
    } else {
      paidText.textContent = `Fatura paga em ${cdFormatDateBR(inv.payment.paidAt)} — ${cdMoney(inv.payment.amount)}`;
      autoChip?.classList.add("d-none");
    }
  } else {
    paidBanner?.classList.add("d-none");
  }

  // Pay button state
  const payBtn = cdEl("cdPayInvoiceBtn");
  if (payBtn) {
    const canPay = !inv.payment && Number(inv.total || 0) > 0;
    payBtn.disabled = !canPay;
    payBtn.innerHTML = inv.payment
      ? `<i class="fa-solid fa-circle-check me-1"></i>Fatura paga`
      : `<i class="fa-solid fa-check me-1"></i>Pagar fatura`;
  }

  // 4 KPIs
  cdEl("cdTotalLabel").textContent = `Fatura ${String(inv.month).padStart(2, "0")}/${inv.year}`;
  cdEl("cdInvoiceTotal").textContent = cdMoney(inv.total || 0);
  cdEl("cdDatesCaption").textContent = `Fecha ${cdFormatDateBR(inv.closingDate)} · Vence ${cdFormatDateBR(inv.dueDate)}`;

  const pct = Math.min(100, Math.max(0, Number(card.utilizationPercent || 0)));
  cdEl("cdUsedLimit").textContent = `${cdMoney(card.usedLimit || 0)} (${pct.toFixed(0)}%)`;
  const fill = cdEl("cdLimitBarFill");
  if (fill) {
    fill.style.width = `${pct.toFixed(1)}%`;
    fill.classList.toggle("is-high", pct >= 85);
  }

  cdEl("cdAvailableLimit").textContent = cdMoney(card.availableLimit || 0);
  cdEl("cdTotalLimitCaption").textContent = `Limite total ${cdMoney(card.limit || 0)}`;

  const count = Number(inv.itemsCount || 0);
  const avg = count > 0 ? Number(inv.total || 0) / count : 0;
  cdEl("cdItemsCount").textContent = String(count);
  cdEl("cdAvgTicketCaption").textContent = `Ticket médio ${cdMoney(avg)}`;
}

function renderMonthsStrip() {
  const strip = cdEl("cdMonthsStrip");
  if (!strip) return;
  const months = cdState.recentMonths || [];
  strip.innerHTML = months
    .map((m) => {
      const active = m.year === cdState.year && m.month === cdState.month;
      const dotCls =
        m.status === "paid"
          ? "is-paid"
          : m.status === "overdue"
            ? "is-overdue"
            : m.status === "closed"
              ? "is-closed"
              : m.status === "open"
                ? "is-open"
                : "";
      const label = `${CD_MONTH_SHORT[(m.month - 1) % 12]}/${String(m.year).slice(-2)}`;
      return `
        <button
          type="button"
          class="mf-cd-month-pill ${active ? "is-active" : ""}"
          data-m-year="${m.year}"
          data-m-month="${m.month}"
          role="tab"
          aria-selected="${active ? "true" : "false"}"
        >
          <div class="mf-cd-month-pill-top">
            <span>${cdEsc(label)}</span>
            <span class="mf-cd-month-dot ${dotCls}" title="${cdEsc(CD_STATUS_META[m.status]?.label || "")}"></span>
          </div>
          <div class="mf-cd-month-pill-val mf-money-blur">${cdMoney(m.total || 0)}</div>
        </button>
      `;
    })
    .join("");

  strip.querySelectorAll("[data-m-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const y = Number(btn.dataset.mYear);
      const m = Number(btn.dataset.mMonth);
      if (y === cdState.year && m === cdState.month) return;
      cdState.year = y;
      cdState.month = m;
      cdState.categoryFilter = "all";
      fetchCardInvoice();
    });
  });

  const activePill = strip.querySelector(".mf-cd-month-pill.is-active");
  if (activePill && typeof activePill.scrollIntoView === "function") {
    requestAnimationFrame(() => {
      try {
        activePill.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
      } catch {
        activePill.scrollIntoView({ inline: "center", block: "nearest" });
      }
    });
  }
}

function renderCategoryBreakdown() {
  const listEl = cdEl("cdCategoriesList");
  const emptyEl = cdEl("cdCategoriesEmpty");
  const clearBtn = cdEl("cdClearCatFilterBtn");
  if (!listEl) return;

  clearBtn?.classList.toggle("d-none", cdState.categoryFilter === "all");

  const rows = cdState.categoryBreakdown || [];
  if (!rows.length) {
    listEl.innerHTML = "";
    emptyEl?.classList.remove("d-none");
    return;
  }

  emptyEl?.classList.add("d-none");
  const maxTotal = Math.max(...rows.map((r) => Number(r.total || 0)), 1);

  listEl.innerHTML = rows
    .map((row, idx) => {
      const pctBar = Math.max(4, Math.min(100, (Number(row.total || 0) / maxTotal) * 100));
      const color = CD_CAT_COLORS[idx % CD_CAT_COLORS.length];
      const active = cdState.categoryFilter === row.category;
      return `
        <button
          type="button"
          class="mf-cd-cat-btn ${active ? "is-active" : ""}"
          data-cat-pick="${cdEsc(row.category)}"
        >
          <div class="mf-cd-cat-top">
            <span class="mf-cd-cat-name">${cdEsc(row.category)}</span>
            <span class="mf-cd-cat-val mf-money-blur">${cdMoney(row.total)} · ${Number(row.sharePercent || 0).toFixed(0)}%</span>
          </div>
          <div class="mf-cd-bar-track">
            <div class="mf-cd-bar-fill" style="width:${pctBar.toFixed(1)}%;background:${color};"></div>
          </div>
        </button>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-cat-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const picked = btn.dataset.catPick;
      cdState.categoryFilter = cdState.categoryFilter === picked ? "all" : picked;
      const sel = cdEl("cdCategoryFilter");
      if (sel) sel.value = cdState.categoryFilter;
      renderCategoryBreakdown();
      renderTransactionsLedger();
    });
  });
}

function populateCategoryFilterDropdown() {
  const sel = cdEl("cdCategoryFilter");
  if (!sel) return;
  const cats = Array.from(
    new Set((cdState.invoice?.items || []).map((i) => i.category || "Cartão de Crédito"))
  ).sort((a, b) => a.localeCompare(b, "pt-BR"));

  sel.innerHTML = '<option value="all">Todas categorias</option>';
  cats.forEach((cat) => {
    const opt = document.createElement("option");
    opt.value = cat;
    opt.textContent = cat;
    sel.appendChild(opt);
  });
  if (cats.includes(cdState.categoryFilter)) {
    sel.value = cdState.categoryFilter;
  } else {
    cdState.categoryFilter = "all";
    sel.value = "all";
  }
}

function renderTransactionsLedger() {
  const bodyEl = cdEl("cdTransactionsBody");
  const emptyEl = cdEl("cdTransactionsEmpty");
  const summaryEl = cdEl("cdFilteredSummary");
  const footerCountEl = cdEl("cdFooterCount");
  const footerTotalEl = cdEl("cdFooterTotal");
  if (!bodyEl) return;

  const rawItems = Array.isArray(cdState.invoice?.items) ? cdState.invoice.items : [];
  const q = cdState.searchQuery.trim().toLowerCase();

  const filtered = rawItems.filter((item) => {
    if (cdState.categoryFilter !== "all" && item.category !== cdState.categoryFilter) return false;
    if (q) {
      const hay = `${item.description} ${item.category} ${item.notes || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const subtotal = filtered.reduce((acc, item) => acc + Number(item.amount || 0), 0);
  const countLabel = `${filtered.length} lançament${filtered.length === 1 ? "o" : "os"}`;
  if (summaryEl) summaryEl.textContent = countLabel;
  if (footerCountEl) footerCountEl.textContent = countLabel;
  if (footerTotalEl) footerTotalEl.textContent = cdMoney(subtotal);

  if (!filtered.length) {
    bodyEl.innerHTML = "";
    emptyEl?.classList.remove("d-none");
    return;
  }

  emptyEl?.classList.add("d-none");

  // Group by purchase date (UTC YYYY-MM-DD)
  const groups = [];
  const groupMap = new Map();
  filtered.forEach((item) => {
    const dt = new Date(item.purchaseDate);
    const valid = !Number.isNaN(dt.getTime());
    const key = valid
      ? `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`
      : "sem-data";
    let grp = groupMap.get(key);
    if (!grp) {
      grp = {
        key,
        day: valid ? dt.getUTCDate() : "--",
        weekday: valid
          ? `${CD_WEEKDAYS[dt.getUTCDay()]} · ${CD_MONTH_SHORT[dt.getUTCMonth()]}/${dt.getUTCFullYear()}`
          : "Data não informada",
        items: [],
      };
      groupMap.set(key, grp);
      groups.push(grp);
    }
    grp.items.push(item);
  });

  bodyEl.innerHTML = groups
    .map((grp) => {
      const rowsHtml = grp.items
        .map((item) => {
          const instLabel =
            item.installments > 1 ? `${item.installmentNumber}/${item.installments}` : "À vista";
          const catBadge = window.MFCategoryIcons?.renderBadgeHtml
            ? window.MFCategoryIcons.renderBadgeHtml(item.category, cdState.categoryMap, { size: "sm" })
            : `<span>${cdEsc(item.category)}</span>`;
          const noteHtml =
            item.notes && item.notes !== "Sincronizado via Open Finance"
              ? `<span>· ${cdEsc(item.notes)}</span>`
              : "";

          return `
            <div class="mf-cd-tx-row">
              <div class="mf-cd-tx-left">
                <div class="mf-cd-tx-copy">
                  <div class="mf-cd-tx-desc" title="${cdEsc(item.description)}">${cdEsc(item.description)}</div>
                  <div class="mf-cd-tx-meta">
                    ${catBadge}
                    <span class="mf-inst-pill">${cdEsc(instLabel)}</span>
                    ${noteHtml}
                  </div>
                </div>
              </div>
              <div class="mf-cd-tx-right">
                <span class="mf-cd-tx-amount mf-money-blur">${cdMoney(item.amount)}</span>
                <button
                  type="button"
                  class="mf-cc-icon-btn js-cd-del-purchase"
                  data-purchase-id="${cdEsc(item.purchaseId)}"
                  title="Remover compra"
                  aria-label="Remover compra"
                >
                  <i class="fa-solid fa-trash"></i>
                </button>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div>
          <div class="mf-cd-day-head">
            <span class="mf-cd-day-num">${grp.day}</span>
            <span class="mf-cd-day-week">${cdEsc(grp.weekday)}</span>
          </div>
          ${rowsHtml}
        </div>
      `;
    })
    .join("");

  bodyEl.querySelectorAll(".js-cd-del-purchase").forEach((btn) => {
    btn.addEventListener("click", () => handleDeletePurchase(btn.dataset.purchaseId));
  });
}

async function handleSyncCard() {
  const connId = cdState.card?.bankConnectionId;
  if (!connId) return;
  const btn = cdEl("cdSyncBtn");
  setLoading(btn, true);
  try {
    const res = await apiFetch(`/open-finance/connections/${encodeURIComponent(connId)}/sync`, "POST", {
      days: 90,
      triggerRefresh: true,
      syncCreditCards: true,
    });
    const s = res?.syncSummary || {};
    const parts = [];
    if (Number(s.importedCardPurchases || 0) > 0) parts.push(`${s.importedCardPurchases} nova(s) compra(s)`);
    if (Number(s.autoPaidInvoices || 0) > 0) parts.push(`${s.autoPaidInvoices} fatura(s) baixada(s) automaticamente`);
    showAlert(
      parts.length ? `Fatura atualizada: ${parts.join(" e ")}.` : "Fatura sincronizada com o banco!",
      "success",
      "check-circle"
    );
    await fetchCardInvoice();
  } catch (err) {
    console.error(err);
    showAlert(err.message || "Falha ao atualizar fatura via Open Finance.", "danger", "triangle-exclamation");
  } finally {
    setLoading(btn, false);
  }
}

function updateCdPurchasePreview() {
  const box = cdEl("cdPurchasePreviewBox");
  const card = cdState.card;
  if (!box || !card) return;

  const total = cdToNum(cdEl("cdPurchaseTotalInput")?.value);
  const installments = Math.max(1, Math.min(48, Number(cdEl("cdPurchaseInstallmentsInput")?.value || 1)));
  const dateStr = cdEl("cdPurchaseDateInput")?.value;

  if (!total || total <= 0 || !dateStr) {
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
      ? `<strong>${installments}x de ${cdMoney(each)}</strong> · 1ª parcela em <strong>${cdMonthLabel(billYear, billMonth)}</strong> (fechamento dia ${card.closingDay}).`
      : `À vista: <strong>${cdMoney(total)}</strong> · entra em <strong>${cdMonthLabel(billYear, billMonth)}</strong> (fechamento dia ${card.closingDay}).`;
}

function openCdPurchaseModal() {
  cdEl("cdPurchaseDescInput").value = "";
  cdEl("cdPurchaseTotalInput").value = "";
  cdEl("cdPurchaseInstallmentsInput").value = "1";
  cdEl("cdPurchaseDateInput").value = cdTodayIso();
  if (cdEl("cdPurchaseCategorySelect")) {
    cdEl("cdPurchaseCategorySelect").value = cdState.card?.defaultCategory || "Cartão de Crédito";
  }
  updateCdPurchasePreview();
  cdOpenModal("cdPurchaseModal");
}

async function saveCdPurchase() {
  const description = cdEl("cdPurchaseDescInput").value.trim();
  const totalAmount = cdToNum(cdEl("cdPurchaseTotalInput").value);
  const installments = Math.max(1, Math.min(48, Number(cdEl("cdPurchaseInstallmentsInput").value || 1)));
  const purchaseDate = cdEl("cdPurchaseDateInput").value;
  const category = cdEl("cdPurchaseCategorySelect").value || "Cartão de Crédito";

  if (!description) {
    showAlert("Informe a descrição da compra.", "warning", "triangle-exclamation");
    return;
  }
  if (!totalAmount || totalAmount <= 0) {
    showAlert("Informe um valor válido.", "warning", "triangle-exclamation");
    return;
  }

  const btn = cdEl("cdSavePurchaseBtn");
  setLoading(btn, true);
  try {
    const created = await apiFetch(`/cards/${encodeURIComponent(cdState.cardId)}/purchases`, "POST", {
      description,
      totalAmount,
      installments,
      purchaseDate,
      category,
    });
    showAlert("Compra lançada na fatura!", "success", "check-circle");
    cdCloseModal("cdPurchaseModal");
    if (created?.firstBillingYear && created?.firstBillingMonth) {
      cdState.year = created.firstBillingYear;
      cdState.month = created.firstBillingMonth;
    }
    await fetchCardInvoice();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

async function handleDeletePurchase(purchaseId) {
  if (!purchaseId) return;
  try {
    await apiFetch(
      `/cards/${encodeURIComponent(cdState.cardId)}/purchases/${encodeURIComponent(purchaseId)}`,
      "DELETE"
    );
    showAlert("Compra removida da fatura.", "success", "check-circle");
    await fetchCardInvoice();
  } catch (err) {
    console.error(err);
  }
}

function openCdPayModal() {
  const card = cdState.card;
  const inv = cdState.invoice;
  if (!card || !inv || inv.payment || inv.total <= 0) return;

  cdEl("cdPayInvoiceMeta").textContent = `${card.name} · Fatura de ${cdMonthLabel(inv.year, inv.month)} (vence em ${cdFormatDateBR(inv.dueDate)})`;
  cdEl("cdPayInvoiceAmountInput").value = Number(inv.total).toFixed(2).replace(".", ",");
  cdEl("cdPayInvoiceDateInput").value = cdTodayIso();
  cdEl("cdPayInvoiceSyncWallet").checked = true;
  cdOpenModal("cdPayInvoiceModal");
}

async function confirmCdPayInvoice() {
  const inv = cdState.invoice;
  if (!inv) return;

  const amount = cdToNum(cdEl("cdPayInvoiceAmountInput").value);
  const paidAt = cdEl("cdPayInvoiceDateInput").value || cdTodayIso();
  const syncWallet = Boolean(cdEl("cdPayInvoiceSyncWallet").checked);

  if (!amount || amount <= 0) {
    showAlert("Informe um valor válido.", "warning", "triangle-exclamation");
    return;
  }

  const btn = cdEl("cdConfirmPayInvoiceBtn");
  setLoading(btn, true);
  try {
    await apiFetch(`/cards/${encodeURIComponent(cdState.cardId)}/invoice/pay`, "POST", {
      year: inv.year,
      month: inv.month,
      amount,
      paidAt,
      syncWallet,
    });
    showAlert("Fatura paga e registrada com sucesso!", "success", "check-circle");
    cdCloseModal("cdPayInvoiceModal");
    await fetchCardInvoice();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

function openCdEditCardModal() {
  const card = cdState.card;
  if (!card) return;
  cdEl("cdEditNameInput").value = card.name || "";
  cdEl("cdEditLast4Input").value = card.last4 || "";
  cdEl("cdEditLimitInput").value = Number(card.limit || 0).toFixed(2).replace(".", ",");
  cdEl("cdEditClosingInput").value = String(card.closingDay || 25);
  cdEl("cdEditDueInput").value = String(card.dueDay || 5);
  cdOpenModal("cdEditCardModal");
}

async function saveCdEditCard() {
  const payload = {
    name: cdEl("cdEditNameInput").value.trim(),
    last4: cdEl("cdEditLast4Input").value.trim(),
    limit: cdToNum(cdEl("cdEditLimitInput").value),
    closingDay: Number(cdEl("cdEditClosingInput").value),
    dueDay: Number(cdEl("cdEditDueInput").value),
  };
  if (!payload.name || payload.name.length < 2) {
    showAlert("Informe o nome do cartão.", "warning", "triangle-exclamation");
    return;
  }
  if (!payload.limit || payload.limit <= 0) {
    showAlert("Informe um limite válido.", "warning", "triangle-exclamation");
    return;
  }

  const btn = cdEl("cdSaveEditCardBtn");
  setLoading(btn, true);
  try {
    await apiFetch(`/cards/${encodeURIComponent(cdState.cardId)}`, "PUT", payload);
    showAlert("Cartão atualizado!", "success", "check-circle");
    cdCloseModal("cdEditCardModal");
    await fetchCardInvoice();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

function shiftCdMonth(delta) {
  const total = cdState.year * 12 + (cdState.month - 1) + delta;
  cdState.year = Math.floor(total / 12);
  cdState.month = (total % 12) + 1;
  cdState.categoryFilter = "all";
  fetchCardInvoice();
}

document.addEventListener("DOMContentLoaded", async () => {
  const params = new URLSearchParams(window.location.search);
  cdState.cardId = String(params.get("id") || "").trim();
  const qYear = Number(params.get("year"));
  const qMonth = Number(params.get("month"));
  if (Number.isInteger(qYear) && qYear >= 2000 && qYear <= 2100) cdState.year = qYear;
  if (Number.isInteger(qMonth) && qMonth >= 1 && qMonth <= 12) cdState.month = qMonth;

  cdEl("cdPrevMonthBtn")?.addEventListener("click", () => shiftCdMonth(-1));
  cdEl("cdNextMonthBtn")?.addEventListener("click", () => shiftCdMonth(1));
  cdEl("cdSyncBtn")?.addEventListener("click", handleSyncCard);
  cdEl("cdAddPurchaseBtn")?.addEventListener("click", openCdPurchaseModal);
  cdEl("cdPayInvoiceBtn")?.addEventListener("click", openCdPayModal);
  cdEl("cdEditCardBtn")?.addEventListener("click", openCdEditCardModal);
  cdEl("cdSavePurchaseBtn")?.addEventListener("click", saveCdPurchase);
  cdEl("cdConfirmPayInvoiceBtn")?.addEventListener("click", confirmCdPayInvoice);
  cdEl("cdSaveEditCardBtn")?.addEventListener("click", saveCdEditCard);

  cdEl("cdSearchInput")?.addEventListener("input", (e) => {
    cdState.searchQuery = String(e.target.value || "");
    renderTransactionsLedger();
  });

  cdEl("cdCategoryFilter")?.addEventListener("change", (e) => {
    cdState.categoryFilter = String(e.target.value || "all");
    renderCategoryBreakdown();
    renderTransactionsLedger();
  });

  cdEl("cdClearCatFilterBtn")?.addEventListener("click", () => {
    cdState.categoryFilter = "all";
    const sel = cdEl("cdCategoryFilter");
    if (sel) sel.value = "all";
    renderCategoryBreakdown();
    renderTransactionsLedger();
  });

  ["cdPurchaseTotalInput", "cdPurchaseInstallmentsInput", "cdPurchaseDateInput"].forEach((id) => {
    const el = cdEl(id);
    if (el) el.addEventListener("input", updateCdPurchasePreview);
  });

  await loadCdCategories();
  await fetchCardInvoice();
});
