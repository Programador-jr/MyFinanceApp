if (typeof requireAuth === "function") {
  requireAuth();
}

const nowInitial = new Date();
const ofState = {
  config: {
    configured: false,
    canOpenConnectWidget: false,
    connectTokenMode: "none",
    includeSandbox: false,
    personalPlan: true,
    canLinkBanks: true,
    connectorIds: null,
    webhookPath: "/api/open-finance/webhook",
  },
  connections: [],
  overview: null,
  activeTab: "all",
  month: nowInitial.getMonth() + 1,
  year: nowInitial.getFullYear(),
  txSearch: "",
  txAccount: "all",
  txDir: "all",
  pendingDisconnectId: null,
  evolutionChart: null,
};

const getEl = (id) => document.getElementById(id);

const PT_MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const PT_MONTHS_SHORT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

const PT_WEEKDAYS = [
  "Domingo",
  "Segunda-Feira",
  "Terça-Feira",
  "Quarta-Feira",
  "Quinta-Feira",
  "Sexta-Feira",
  "Sábado",
];

function moneyBR(val) {
  const num = Number(val || 0);
  return num.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function moneyFullBR(val) {
  return Number(val || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function esc(val) {
  if (typeof window.escapeHtml === "function") return window.escapeHtml(val);
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateTimeBR(dateLike) {
  if (!dateLike) return "Nunca sincronizado";
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDayMonthShort(dateLike) {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return "--";
  return `${d.getUTCDate()} ${PT_MONTHS_SHORT[d.getUTCMonth()] || ""}`;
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

function connectionDisplayName(conn) {
  const name = String(conn?.connectorName || "").trim();
  if (!/meu\s*-?\s*pluggy/i.test(name)) return name || "Banco";
  const acc = (conn.accounts || []).find((a) => a.institutionName || a.marketingName || a.name);
  return (acc && (acc.institutionName || acc.marketingName || acc.name)) || "Banco conectado";
}

function statusMeta(rawStatus) {
  const s = String(rawStatus || "").toUpperCase();
  if (s === "UPDATED") return { label: "Atualizado", cls: "is-ok" };
  if (s === "UPDATING" || s === "MERGING") return { label: "Sincronizando", cls: "is-syncing" };
  if (s === "WAITING_USER_INPUT" || s === "OUTDATED") return { label: "Ação necessária", cls: "is-warn" };
  if (s === "LOGIN_ERROR" || s === "DELETED") return { label: "Requer reconexão", cls: "is-error" };
  return { label: s || "Conectado", cls: "is-syncing" };
}

function subtypeLabel(type, subtype) {
  const sub = String(subtype || "").toUpperCase();
  if (type === "CREDIT" || sub === "CREDIT_CARD") return "Cartão de Crédito";
  if (sub === "CHECKING_ACCOUNT") return "Conta Corrente";
  if (sub === "SAVINGS_ACCOUNT") return "Poupança";
  return type === "BANK" ? "Conta Bancária" : "Conta";
}

function getSelectedSyncDays() {
  return Math.max(7, Math.min(365, Number(getEl("ofSyncDaysSelect")?.value || 90)));
}

const OF_GUIDE_HIDDEN_KEY = "of:guide-hidden";
const OF_AUTO_SYNC_HOURS = 20;

function setGuideCollapsed(collapsed) {
  const card = getEl("ofFreeGuideCard");
  const body = getEl("ofFreeGuideBody");
  const btn = getEl("ofGuideToggleBtn");
  // Height animates through grid rows (0fr <-> 1fr); inert keeps hidden links out of tab order
  card?.classList.toggle("is-open", !collapsed);
  if (body) body.inert = collapsed;
  if (btn) {
    const label = btn.querySelector(".mf-of-guide-btn-label");
    if (label) label.textContent = collapsed ? "Ver passos" : "Ocultar";
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }
}

function renderBankAvatar(name, color, imageUrl, size = 34) {
  if (window.MFBankIcons && typeof window.MFBankIcons.renderBankIconHtml === "function") {
    return window.MFBankIcons.renderBankIconHtml({ name, color, imageUrl, size });
  }
  const initials = String(name || "BK").slice(0, 2).toUpperCase();
  const bg = color || "#3b82f6";
  return `<span class="mf-of-bank-avatar" style="background:${esc(bg)};">${esc(initials)}</span>`;
}

function applyActiveTab(tabKey) {
  ofState.activeTab = tabKey || "all";
  document.querySelectorAll("#ofViewTabs [data-of-tab]").forEach((btn) => {
    const active = btn.dataset.ofTab === ofState.activeTab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });

  const sections = document.querySelectorAll(".mf-of-section-group[data-of-section]");
  const cardsPanel = getEl("ofCreditCardsPanel");

  sections.forEach((sec) => {
    const secName = sec.dataset.ofSection;
    if (ofState.activeTab === "all") {
      sec.classList.remove("d-none");
    } else if (ofState.activeTab === "cards") {
      sec.classList.toggle("d-none", secName !== "overview");
    } else if (ofState.activeTab === "transactions") {
      sec.classList.toggle("d-none", secName !== "transactions");
    } else if (ofState.activeTab === "investments") {
      sec.classList.toggle("d-none", secName !== "investments");
    } else if (ofState.activeTab === "connections") {
      sec.classList.toggle("d-none", secName !== "connections");
    }
  });

  // Inside overview group, when "cards" tab is active, show only the Credit Cards panel
  const overviewGroup = document.querySelector('.mf-of-section-group[data-of-section="overview"]');
  if (overviewGroup) {
    Array.from(overviewGroup.children).forEach((child) => {
      if (ofState.activeTab === "cards") {
        child.classList.toggle("d-none", child !== cardsPanel);
      } else {
        child.classList.remove("d-none");
      }
    });
  }

  if (ofState.activeTab === "all" && ofState.evolutionChart) {
    setTimeout(() => {
      try {
        ofState.evolutionChart.resize();
      } catch {
        // noop
      }
    }, 60);
  }
}

/**
 * After a sync asks the bank for fresh data, the server keeps working in the background
 * (Pluggy takes seconds to minutes). Poll until those connections stop "refreshing",
 * then reload the page data. Returns how many new items came in.
 */
async function waitForBankRefresh(connectionIds, { timeoutMs = 200000, intervalMs = 6000 } = {}) {
  const ids = new Set((connectionIds || []).map(String));
  if (!ids.size) return 0;
  const before = new Map(
    ofState.connections.filter((c) => ids.has(String(c._id))).map((c) => [String(c._id), c.lastSyncAt || ""])
  );
  const deadline = Date.now() + timeoutMs;
  let latest = [];
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, intervalMs));
    try {
      const res = await apiFetch("/open-finance/connections", "GET", null, { silent: true });
      latest = (res?.connections || []).filter((c) => ids.has(String(c._id)));
      if (!latest.some((c) => c.refreshing)) break;
    } catch {
      // keep trying until the deadline
    }
  }
  await refreshAllOpenFinance();
  return latest.reduce((sum, c) => {
    if ((c.lastSyncAt || "") === before.get(String(c._id))) return sum;
    return sum + Number(c.syncStats?.lastImportedCount || 0) + Number(c.syncStats?.lastCardPurchasesImported || 0);
  }, 0);
}

function announceBankRefresh(found) {
  showAlert(
    found > 0
      ? `Dados atualizados com o banco: ${found} novo(s) lançamento(s).`
      : "Dados atualizados com o banco. Saldos, limites e faturas estão em dia.",
    "success",
    "check-circle"
  );
}

async function autoSyncStaleConnections() {
  const now = Date.now();
  const stale = ofState.connections.filter((conn) => {
    const status = String(conn.status || "").toUpperCase();
    if (status === "LOGIN_ERROR" || status === "DELETED") return false;
    const last = conn.lastSyncAt ? new Date(conn.lastSyncAt).getTime() : 0;
    return !last || now - last > OF_AUTO_SYNC_HOURS * 3600 * 1000;
  });
  if (!stale.length) return;

  let imported = 0;
  const refreshingIds = [];
  for (const conn of stale) {
    try {
      const res = await apiFetch(`/open-finance/connections/${conn._id}/sync`, "POST", {
        days: 30,
        triggerRefresh: true,
        syncCreditCards: true,
      });
      const s = res?.syncSummary || {};
      imported += Number(s.importedTransactions || 0) + Number(s.importedCardPurchases || 0);
      if (res?.refreshing) refreshingIds.push(conn._id);
    } catch (err) {
      console.error("OPEN FINANCE AUTO SYNC:", err);
    }
  }
  await refreshAllOpenFinance();
  if (imported > 0) {
    showAlert(`${imported} novo(s) lançamento(s) trazido(s) dos seus bancos.`, "success", "check-circle");
  }
  if (refreshingIds.length) {
    const found = await waitForBankRefresh(refreshingIds);
    if (found > 0) announceBankRefresh(found);
  }
}

async function loadOpenFinanceConfig() {
  try {
    const cfg = await apiFetch("/open-finance/config");
    ofState.config = cfg || ofState.config;

    const setupCard = getEl("pluggySetupCard");
    if (setupCard) {
      setupCard.classList.toggle("d-none", Boolean(cfg?.canOpenConnectWidget));
    }

    const available = Boolean(cfg?.canOpenConnectWidget);
    const canLink = available && cfg?.canLinkBanks !== false;
    const guide = getEl("ofFreeGuideCard");
    if (guide) {
      guide.classList.toggle("d-none", !(available && cfg?.personalPlan && canLink));
      const hidden = localStorage.getItem(OF_GUIDE_HIDDEN_KEY) === "1";
      if (hidden) setGuideCollapsed(true);
    }
    getEl("ofOwnerOnlyCard")?.classList.toggle("d-none", !(available && cfg?.personalPlan && !canLink));
    ["connectBankBtn", "emptyConnectBankBtn"].forEach((id) => {
      getEl(id)?.classList.toggle("d-none", available && !canLink);
    });
  } catch (err) {
    console.error("OPEN FINANCE CONFIG ERROR:", err);
  }
}

async function loadConnections() {
  const container = getEl("connectionsContainer");
  const emptyEl = getEl("connectionsEmptyState");
  const analyticsShell = getEl("ofAnalyticsShell");
  const connSection = getEl("ofConnectionsSection");
  const syncAllBtn = getEl("syncAllBanksBtn");

  if (container && window.MFSkeleton && !ofState.connections.length) {
    window.MFSkeleton.cards(container, { count: 2, lines: 2 });
  }

  try {
    const data = await apiFetch("/open-finance/connections");
    ofState.connections = Array.isArray(data?.connections) ? data.connections : [];
    const summary = data?.summary || {};

    if (getEl("ofConnectionsCount")) {
      getEl("ofConnectionsCount").textContent = String(summary.connectionsCount || 0);
    }

    const hasAny = ofState.connections.length > 0;
    emptyEl?.classList.toggle("d-none", hasAny);
    analyticsShell?.classList.toggle("d-none", !hasAny);
    connSection?.classList.toggle("d-none", !hasAny);
    syncAllBtn?.classList.toggle("d-none", !hasAny);

    if (!hasAny) {
      if (container) container.innerHTML = "";
      return false;
    }

    renderConnections();
    return true;
  } catch (err) {
    console.error("OPEN FINANCE LOAD ERROR:", err);
    if (container) container.innerHTML = "";
    return false;
  }
}

async function loadOverview() {
  try {
    const data = await apiFetch(
      `/open-finance/overview?month=${encodeURIComponent(ofState.month)}&year=${encodeURIComponent(ofState.year)}`
    );
    ofState.overview = data || null;
    renderOverviewPanels();
  } catch (err) {
    console.error("OPEN FINANCE OVERVIEW ERROR:", err);
  }
}

async function refreshAllOpenFinance() {
  const hasConns = await loadConnections();
  if (hasConns) {
    await loadOverview();
    applyActiveTab(ofState.activeTab);
  }
}

/* ==========================================================================
   RENDER: PLUGGY ANALYTICS HUB PANELS
   ========================================================================== */
function renderOverviewPanels() {
  const ov = ofState.overview;
  if (!ov) return;

  renderPendingBanner(ov.pendingApprovalCount || 0);
  renderBankAccountsAccordion(ov.bankAccounts);
  renderCreditCardsPanel(ov.creditCards);
  renderBalanceEvolutionChart(ov.balanceEvolution);
  renderTopCategories(ov.topCategories);
  renderRecurring(ov.recurring);
  renderTopExpenses(ov.topExpenses);
  renderFutureExpenses(ov.futureExpenses);
  renderInvestmentsPortfolio(ov.investments);
  renderTransactionsSection(ov.transactions);
}

function renderPendingBanner(count) {
  const banner = getEl("ofPendingApprovalBanner");
  const titleEl = getEl("ofPendingApprovalTitle");
  if (!banner) return;
  const n = Number(count || 0);
  banner.classList.toggle("d-none", n <= 0);
  if (n > 0 && titleEl) {
    titleEl.textContent =
      n === 1
        ? "1 lançamento bancário aguarda categoria para aprovação"
        : `${n} lançamentos bancários aguardam categoria para aprovação`;
  }
}

function renderCreditCardsPanel(cardsData) {
  const totalEl = getEl("ofCardsTotalInvoice");
  const limitSummaryEl = getEl("ofCardsLimitSummary");
  const listEl = getEl("ofCreditCardsList");
  if (!totalEl || !listEl) return;

  const cards = Array.isArray(cardsData?.cards) ? cardsData.cards : [];
  const totalInvoice = Number(cardsData?.totalInvoice || 0);
  const totalLimit = Number(cardsData?.totalLimit || 0);
  const totalAvailable = Number(cardsData?.totalAvailable || 0);

  totalEl.textContent = moneyBR(totalInvoice, { compactZero: true });
  if (limitSummaryEl) {
    limitSummaryEl.textContent =
      totalLimit > 0
        ? `Limite total ${moneyFullBR(totalLimit)} · Disponível ${moneyFullBR(totalAvailable)}`
        : "";
  }

  if (!cards.length) {
    listEl.innerHTML =
      '<div class="mf-of-empty-inline">Nenhum cartão de crédito sincronizado via Open Finance.</div>';
    return;
  }

  listEl.innerHTML = cards
    .map((card) => {
      const avatarHtml = renderBankAvatar(
        card.institutionName,
        card.institutionColor,
        card.institutionImageUrl,
        36
      );
      const tail = card.number ? ` · •••• ${esc(String(card.number).slice(-4))}` : "";
      const brandLabel = card.brand ? `${card.brand} · ` : "";
      const pct = Math.min(100, Math.max(0, Number(card.utilizationPercent || 0)));
      const dueStr = card.balanceDueDate
        ? `Vence em ${new Date(card.balanceDueDate).toLocaleDateString("pt-BR")}`
        : "";
      const detailLinkHtml = card.linkedCardId
        ? `<a href="card-detail.html?id=${encodeURIComponent(card.linkedCardId)}" class="btn btn-sm btn-outline-secondary ms-2">Fatura</a>`
        : "";

      return `
        <div class="mf-of-card-row">
          <div class="mf-of-card-row-top">
            <div class="mf-of-inst-left">
              ${avatarHtml}
              <div class="min-w-0">
                <div class="mf-of-inst-name">${esc(card.name)}</div>
                <div class="mf-of-inst-sub">${esc(card.institutionName)} · ${esc(brandLabel)}Cartão de Crédito${tail}</div>
              </div>
            </div>
            <div class="d-flex align-items-center flex-shrink-0">
              <div class="text-end">
                <div class="mf-of-inst-bal mf-mono mf-money-blur is-negative">${moneyFullBR(card.balance || 0)}</div>
                <div class="mf-of-inst-sub">Fatura atual</div>
              </div>
              ${detailLinkHtml}
            </div>
          </div>
          ${
            card.creditLimit > 0
              ? `
                <div class="mf-of-card-limit-bar">
                  <div class="mf-of-card-limit-fill" style="width:${pct.toFixed(1)}%;"></div>
                </div>
                <div class="mf-of-card-limit-meta">
                  <span>Uso do limite: <strong class="mf-mono">${pct.toFixed(0)}%</strong>${dueStr ? ` · ${esc(dueStr)}` : ""}</span>
                  <span class="mf-mono mf-money-blur">Disponível ${moneyFullBR(card.availableCreditLimit || 0)} de ${moneyFullBR(card.creditLimit)}</span>
                </div>
              `
              : ""
          }
        </div>
      `;
    })
    .join("");
}

function renderBankAccountsAccordion(bankData) {
  const totalEl = getEl("ofBankTotalValue");
  const listEl = getEl("ofInstitutionsList");
  if (!totalEl || !listEl) return;

  const totalBal = Number(bankData?.totalBalance || 0);
  totalEl.textContent = moneyBR(totalBal, { compactZero: true });

  const institutions = Array.isArray(bankData?.institutions) ? bankData.institutions : [];
  if (!institutions.length) {
    listEl.innerHTML = '<div class="mf-of-empty-inline">Nenhuma conta bancária sincronizada.</div>';
    return;
  }

  listEl.innerHTML = institutions
    .map((inst, idx) => {
      const avatarHtml = renderBankAvatar(inst.name, inst.color, inst.imageUrl, 36);
      const countLabel = `${inst.accountsCount} conta${inst.accountsCount === 1 ? "" : "s"} · ${Number(inst.sharePercent || 0).toFixed(1)}%`;
      const balCls = Number(inst.totalBalance || 0) < 0 ? "is-negative" : "";

      const subRows = (inst.accounts || [])
        .map((acc) => {
          const tail = acc.number ? ` · •••• ${esc(String(acc.number).slice(-4))}` : "";
          const subText = `${subtypeLabel(acc.type, acc.subtype)}${tail}`;
          return `
            <div class="mf-of-subacc-row">
              <div>
                <div class="small fw-semibold">${esc(acc.name)}</div>
                <div class="mf-of-inst-sub">${subText}</div>
              </div>
              <div class="mf-mono small fw-semibold mf-money-blur">${moneyFullBR(acc.balance || 0)}</div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="mf-of-inst-item" data-inst-idx="${idx}">
          <button type="button" class="mf-of-inst-trigger" aria-expanded="false">
            <div class="mf-of-inst-left">
              ${avatarHtml}
              <div class="min-w-0">
                <div class="mf-of-inst-name">${esc(inst.name)}</div>
                <div class="mf-of-inst-sub">${esc(countLabel)}</div>
              </div>
            </div>
            <div class="mf-of-inst-right">
              <span class="mf-of-inst-bal mf-mono mf-money-blur ${balCls}">${moneyBR(inst.totalBalance || 0, { compactZero: true })}</span>
              <i class="fa-solid fa-chevron-down mf-of-chevron" aria-hidden="true"></i>
            </div>
          </button>
          <div class="mf-of-inst-drawer">
            ${subRows || '<div class="small text-muted py-1">Sem detalhes adicionais.</div>'}
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll(".mf-of-inst-trigger").forEach((btn) => {
    btn.addEventListener("click", () => {
      const parent = btn.closest(".mf-of-inst-item");
      if (!parent) return;
      const open = parent.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });
}

function renderBalanceEvolutionChart(evo) {
  const valEl = getEl("ofEvolutionCurrentValue");
  const canvas = getEl("ofBalanceEvolutionChart");
  const emptyEl = getEl("ofEvolutionEmpty");
  if (!canvas || typeof Chart === "undefined") return;

  const currentVal = Number(evo?.currentTotal || 0);
  if (valEl) valEl.textContent = moneyBR(currentVal, { compactZero: true });

  const points = Array.isArray(evo?.points) ? evo.points : [];
  if (ofState.evolutionChart) {
    ofState.evolutionChart.destroy();
    ofState.evolutionChart = null;
  }

  if (!points.length) {
    emptyEl?.classList.remove("d-none");
    return;
  }
  emptyEl?.classList.add("d-none");

  const isLight = document.documentElement.getAttribute("data-bs-theme") === "light";
  const strokeColor = isLight ? "#e11d48" : "#f43f5e";
  const tickColor = isLight ? "#6b7280" : "#717684";
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.parentElement?.clientHeight || 220);
  grad.addColorStop(0, isLight ? "rgba(225, 29, 72, 0.24)" : "rgba(244, 63, 94, 0.28)");
  grad.addColorStop(1, "rgba(244, 63, 94, 0.0)");

  const lastIdx = points.length - 1;
  const midIdx = Math.floor(lastIdx / 2);

  ofState.evolutionChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: points.map((p) => p.monthKey),
      datasets: [
        {
          label: "Saldo",
          data: points.map((p) => p.balance),
          borderColor: strokeColor,
          backgroundColor: grad,
          fill: true,
          borderWidth: 2,
          tension: 0.16,
          pointRadius: points.map((_, i) => (i === lastIdx ? 4.5 : 0)),
          pointHoverRadius: 5,
          pointBackgroundColor: strokeColor,
          pointBorderColor: isLight ? "#ffffff" : "rgba(244, 63, 94, 0.45)",
          pointBorderWidth: points.map((_, i) => (i === lastIdx ? 5 : 0)),
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      animation: { duration: 750, easing: "easeOutQuart" },
      layout: { padding: { top: 10, right: 10, left: 6, bottom: 0 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: isLight ? "#111827" : "#0b0c0e",
          padding: 10,
          callbacks: {
            label(context) {
              return ` Saldo: ${moneyFullBR(context.raw || 0)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: tickColor,
            font: { size: 11, family: "'IBM Plex Mono', monospace" },
            autoSkip: false,
            maxRotation: 0,
            callback(value, index) {
              if (index === 0 || index === midIdx || index === lastIdx) {
                return this.getLabelForValue(value);
              }
              return "";
            },
          },
        },
        y: {
          display: false,
          grace: "15%",
        },
      },
    },
  });
}

function renderTopCategories(categories) {
  const listEl = getEl("ofTopCategoriesList");
  if (!listEl) return;

  const items = Array.isArray(categories) ? categories : [];
  if (!items.length) {
    listEl.innerHTML = '<div class="mf-of-empty-inline">Sem gastos categorizados neste mês.</div>';
    return;
  }

  const maxVal = Math.max(...items.map((i) => Number(i.total || 0)), 1);

  listEl.innerHTML = items
    .map((item) => {
      const pctWidth = Math.max(4, Math.min(100, (Number(item.total || 0) / maxVal) * 100));
      let varHtml = "";
      if (item.variationPercent !== null && item.variationPercent !== undefined) {
        const v = Number(item.variationPercent);
        const cls = v > 0 ? "is-up" : v < 0 ? "is-down" : "is-flat";
        const sign = v > 0 ? "+" : "";
        varHtml = `<span class="mf-of-var-pill ${cls}">${sign}${v}%</span>`;
      }

      return `
        <div class="mf-of-cat-row">
          <div class="mf-of-cat-top">
            <span class="mf-of-cat-name">${esc(item.name)}</span>
            <span class="mf-of-cat-right">
              ${varHtml}
              <span class="mf-of-cat-val mf-mono mf-money-blur">${moneyBR(item.total)}</span>
            </span>
          </div>
          <div class="mf-of-bar-track">
            <div class="mf-of-bar-fill" style="width: ${pctWidth.toFixed(1)}%; background: ${esc(item.color || "#f43f5e")};"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderRecurring(recurring) {
  const totalEl = getEl("ofRecurringMonthlyTotal");
  const listEl = getEl("ofRecurringList");
  if (!listEl) return;

  if (totalEl) {
    totalEl.textContent = moneyBR(recurring?.monthlyTotal || 0, { compactZero: true });
  }

  const items = Array.isArray(recurring?.items) ? recurring.items : [];
  if (!items.length) {
    listEl.innerHTML =
      '<div class="mf-of-empty-inline">Nenhuma cobrança recorrente identificada ainda (requer 2+ meses sincronizados).</div>';
    return;
  }

  listEl.innerHTML = items
    .map((item) => {
      const nextStr = item.nextDate ? formatDayMonthShort(item.nextDate) : "--";
      const monthsStr = item.monthsActive === 1 ? "há 1 mês" : `há ${item.monthsActive} meses`;
      return `
        <div class="mf-of-simple-row">
          <div class="mf-of-simple-copy">
            <div class="mf-of-simple-title">${esc(item.description)}</div>
            <div class="mf-of-simple-sub">Próxima por volta de ${esc(nextStr)} · ${esc(monthsStr)}</div>
          </div>
          <div class="mf-of-simple-val mf-mono mf-money-blur">${moneyBR(item.amount)}</div>
        </div>
      `;
    })
    .join("");
}

function renderTopExpenses(expenses) {
  const listEl = getEl("ofTopExpensesList");
  if (!listEl) return;

  const items = Array.isArray(expenses) ? expenses : [];
  if (!items.length) {
    listEl.innerHTML = '<div class="mf-of-empty-inline">Nenhum gasto registrado neste mês.</div>';
    return;
  }

  listEl.innerHTML = items
    .map((item) => {
      const dtStr = formatDayMonthShort(item.date);
      return `
        <div class="mf-of-simple-row">
          <div class="mf-of-simple-copy">
            <div class="mf-of-simple-title">${esc(item.description)}</div>
            <div class="mf-of-simple-sub">${esc(dtStr)} · ${esc(item.category)}</div>
          </div>
          <div class="mf-of-simple-val mf-mono mf-money-blur">${moneyBR(item.amount)}</div>
        </div>
      `;
    })
    .join("");
}

function renderFutureExpenses(future) {
  const totalEl = getEl("ofFutureTotalValue");
  const subEl = getEl("ofFutureSubLabel");
  const listEl = getEl("ofFutureCategoriesList");
  if (!listEl) return;

  const total = Number(future?.total || 0);
  const count = Number(future?.pendingCount || 0);
  if (totalEl) totalEl.textContent = moneyBR(total, { compactZero: true });
  if (subEl) {
    subEl.textContent =
      count > 0
        ? `${count} transaç${count === 1 ? "ão pendente" : "ões pendentes"}`
        : "Transações pendentes";
  }

  const cats = Array.isArray(future?.categories) ? future.categories : [];
  if (!cats.length) {
    listEl.innerHTML = '<div class="mf-of-empty-inline">Nenhuma despesa pendente ou futura encontrada.</div>';
    return;
  }

  const maxVal = Math.max(...cats.map((c) => Number(c.total || 0)), 1);
  listEl.innerHTML = cats
    .map((item) => {
      const pctWidth = Math.max(4, Math.min(100, (Number(item.total || 0) / maxVal) * 100));
      return `
        <div class="mf-of-cat-row">
          <div class="mf-of-cat-top">
            <span class="mf-of-cat-name">${esc(item.name)}</span>
            <span class="mf-of-cat-val mf-mono mf-money-blur">${moneyBR(item.total)}</span>
          </div>
          <div class="mf-of-bar-track">
            <div class="mf-of-bar-fill" style="width: ${pctWidth.toFixed(1)}%; background: ${esc(item.color || "#a78bfa")};"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderInvestmentsPortfolio(invData) {
  const totalHeader = getEl("ofInvestmentsTotalHeader");
  const bannerEl = getEl("ofInvestmentsSummaryBanner");
  const groupsEl = getEl("ofInvestmentsGroups");
  if (!bannerEl || !groupsEl) return;

  const total = Number(invData?.totalBalance || 0);
  const groups = Array.isArray(invData?.groups) ? invData.groups : [];

  if (totalHeader) {
    totalHeader.textContent = moneyBR(total, { compactZero: true });
    totalHeader.classList.toggle("d-none", total <= 0);
  }

  const groupColors = ["#22c55e", "#38bdf8", "#a78bfa", "#facc15", "#f43f5e", "#fb923c"];

  if (total <= 0) {
    bannerEl.innerHTML = "Nenhum investimento com saldo.";
  } else {
    const segs = groups
      .filter((g) => g.totalBalance > 0)
      .map((g, i) => {
        const pct = Math.max(2, (g.totalBalance / total) * 100);
        return `<span style="width:${pct.toFixed(1)}%;background:${groupColors[i % groupColors.length]};" title="${esc(g.label)}: ${moneyFullBR(g.totalBalance)}"></span>`;
      })
      .join("");
    const legend = groups
      .filter((g) => g.totalBalance > 0)
      .map((g, i) => {
        const pct = ((g.totalBalance / total) * 100).toFixed(1);
        return `<span><span class="mf-of-mini-dot me-1" style="background:${groupColors[i % groupColors.length]};"></span>${esc(g.label)} (${pct}%)</span>`;
      })
      .join("");

    bannerEl.innerHTML = `
      <div class="mf-of-inv-alloc-bar">${segs}</div>
      <div class="mf-of-inv-alloc-legend">${legend}</div>
    `;
  }

  if (!groups.length) {
    groupsEl.innerHTML = "";
    return;
  }

  groupsEl.innerHTML = groups
    .map((group) => {
      const rowsHtml = (group.items || [])
        .map((item) => {
          const rateLabel =
            item.rate && item.rateType
              ? `${item.rate}% ${item.rateType}`
              : item.annualRate
                ? `${Number(item.annualRate).toFixed(2).replace(".", ",")}% a.a.`
                : "—";
          const dueLabel = item.dueDate
            ? new Date(item.dueDate).toLocaleDateString("pt-BR")
            : "Liquidez diária";
          return `
            <div class="mf-of-inv-item">
              <button type="button" class="mf-of-inv-trigger" aria-expanded="false">
                <div class="mf-of-inst-left">
                  ${renderBankAvatar(item.institutionName, item.institutionColor, "", 34)}
                  <div class="min-w-0">
                    <div class="mf-of-inst-name text-truncate">${esc(item.name)}</div>
                    <div class="mf-of-inst-sub d-flex align-items-center gap-1">
                      <span>${esc(item.institutionName)} · ${esc(item.subtype || group.label)}</span>
                    </div>
                  </div>
                </div>
                <div class="mf-of-inst-right">
                  <div class="text-end">
                    <div class="mf-of-inst-bal mf-mono mf-money-blur">${moneyBR(item.balance, { compactZero: true })}</div>
                    <div class="mf-of-inst-sub">${Number(item.sharePercent || 0).toFixed(1)}%</div>
                  </div>
                  <i class="fa-solid fa-chevron-down mf-of-chevron" aria-hidden="true"></i>
                </div>
              </button>
              <div class="mf-of-inv-drawer">
                <div class="mf-of-inv-kv">
                  <small>Valor aplicado</small>
                  <strong class="mf-mono mf-money-blur">${moneyFullBR(item.amount || 0)}</strong>
                </div>
                <div class="mf-of-inv-kv">
                  <small>Rendimento</small>
                  <strong class="mf-mono mf-money-blur ${Number(item.amountProfit || 0) >= 0 ? "text-success" : "text-danger"}">${moneyFullBR(item.amountProfit || 0)}</strong>
                </div>
                <div class="mf-of-inv-kv">
                  <small>Rentabilidade</small>
                  <strong class="mf-mono">${esc(rateLabel)}</strong>
                </div>
                <div class="mf-of-inv-kv">
                  <small>Vencimento</small>
                  <strong>${esc(dueLabel)}</strong>
                </div>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div>
          <div class="mf-of-inv-group-head">
            <span>${esc(group.label)}</span>
            <span class="mf-mono mf-money-blur">${moneyBR(group.totalBalance, { compactZero: true })}</span>
          </div>
          <div>${rowsHtml}</div>
        </div>
      `;
    })
    .join("");

  groupsEl.querySelectorAll(".mf-of-inv-trigger").forEach((btn) => {
    btn.addEventListener("click", () => {
      const parent = btn.closest(".mf-of-inv-item");
      if (!parent) return;
      const open = parent.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });
}

function renderTransactionsSection(txData) {
  const monthLabelEl = getEl("ofTxMonthLabel");
  const accSelectEl = getEl("ofTxAccountFilter");

  if (monthLabelEl) {
    monthLabelEl.textContent = `${PT_MONTHS[(ofState.month - 1) % 12] || ""} De ${ofState.year}`;
  }

  if (accSelectEl && Array.isArray(txData?.accounts)) {
    const prevVal = ofState.txAccount;
    accSelectEl.innerHTML = '<option value="all">Todas contas e cartões</option>';
    const bankAccs = txData.accounts.filter((a) => a.type !== "CREDIT");
    const cardAccs = txData.accounts.filter((a) => a.type === "CREDIT");

    if (bankAccs.length) {
      const grp = document.createElement("optgroup");
      grp.label = "Contas Bancárias";
      bankAccs.forEach((acc) => {
        const opt = document.createElement("option");
        opt.value = acc.id;
        opt.textContent = `${acc.label} (${acc.institutionName})`;
        grp.appendChild(opt);
      });
      accSelectEl.appendChild(grp);
    }
    if (cardAccs.length) {
      const grp = document.createElement("optgroup");
      grp.label = "Cartões de Crédito";
      cardAccs.forEach((acc) => {
        const opt = document.createElement("option");
        opt.value = acc.id;
        opt.textContent = `${acc.label} (${acc.institutionName})`;
        grp.appendChild(opt);
      });
      accSelectEl.appendChild(grp);
    }

    if (txData.accounts.some((a) => a.id === prevVal)) {
      accSelectEl.value = prevVal;
    } else {
      ofState.txAccount = "all";
      accSelectEl.value = "all";
    }
  }

  renderFilteredTransactionsList();
}

function renderFilteredTransactionsList() {
  const ledgerEl = getEl("ofTxLedgerBody");
  const inflowEl = getEl("ofTxTotalInflow");
  const outflowEl = getEl("ofTxTotalOutflow");
  const countEl = getEl("ofTxCountLabel");
  const netEl = getEl("ofTxNetBalance");
  if (!ledgerEl) return;

  const rawItems = Array.isArray(ofState.overview?.transactions?.items)
    ? ofState.overview.transactions.items
    : [];

  const q = ofState.txSearch.trim().toLowerCase();
  const filtered = rawItems.filter((tx) => {
    if (ofState.txAccount !== "all" && tx.pluggyAccountId !== ofState.txAccount) return false;
    if (ofState.txDir !== "all" && tx.type !== ofState.txDir) return false;
    if (q) {
      const hay = `${tx.description} ${tx.accountName} ${tx.institutionName} ${tx.category} ${tx.rawCategory}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  let inflowSum = 0;
  let outflowSum = 0;
  filtered.forEach((tx) => {
    const amt = Number(tx.amount || 0);
    if (tx.type === "CREDIT") inflowSum += amt;
    else outflowSum += amt;
  });

  const netSum = inflowSum - outflowSum;
  if (inflowEl) inflowEl.textContent = moneyBR(inflowSum, { compactZero: true });
  if (outflowEl) outflowEl.textContent = moneyBR(outflowSum, { compactZero: true });
  if (countEl) {
    countEl.textContent = `${filtered.length} transaç${filtered.length === 1 ? "ão" : "ões"}`;
  }
  if (netEl) {
    netEl.textContent = moneyBR(netSum, { compactZero: true });
    netEl.classList.toggle("text-success", netSum > 0);
    netEl.classList.toggle("text-danger", netSum < 0);
  }

  if (!filtered.length) {
    ledgerEl.innerHTML =
      '<div class="mf-of-empty-inline">Nenhuma transação encontrada para este mês ou filtro.</div>';
    return;
  }

  // Group by UTC day (YYYY-MM-DD)
  const groups = [];
  const groupMap = new Map();
  filtered.forEach((tx) => {
    const dt = new Date(tx.date);
    if (Number.isNaN(dt.getTime())) return;
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
    let grp = groupMap.get(key);
    if (!grp) {
      grp = {
        key,
        day: dt.getUTCDate(),
        weekday: PT_WEEKDAYS[dt.getUTCDay()] || "",
        items: [],
      };
      groupMap.set(key, grp);
      groups.push(grp);
    }
    grp.items.push(tx);
  });

  ledgerEl.innerHTML = groups
    .map((grp) => {
      const rowsHtml = grp.items
        .map((tx) => {
          const isIn = tx.type === "CREDIT";
          const dirCls = isIn ? "is-inflow" : "is-outflow";
          const arrowCls = isIn ? "fa-arrow-right mf-of-diag-in" : "fa-arrow-right mf-of-diag-out";
          const amountLabel = isIn ? `+${moneyBR(tx.amount)}` : moneyBR(tx.amount);
          const pendingBadge =
            tx.status === "PENDING"
              ? '<span class="mf-of-pending-pill">Pendente</span>'
              : "";
          const isCard = tx.accountType === "CREDIT" || tx.sourceKind === "card";
          const sourceChip = isCard
            ? '<span class="mf-of-source-chip is-card"><i class="fa-regular fa-credit-card"></i>Cartão</span>'
            : '<span class="mf-of-source-chip"><i class="fa-solid fa-landmark"></i>Conta</span>';
          const bankIconMini = renderBankAvatar(
            tx.institutionName,
            tx.institutionColor,
            tx.institutionImageUrl,
            18
          );
          return `
            <div class="mf-of-tx-row">
              <div class="mf-of-tx-left">
                <span class="mf-of-tx-dir-badge ${dirCls}">
                  <i class="fa-solid ${arrowCls}" aria-hidden="true"></i>
                </span>
                <div class="mf-of-tx-copy">
                  <div class="mf-of-tx-desc">${esc(tx.description)}</div>
                  <div class="mf-of-tx-meta">
                    ${bankIconMini}
                    <span>${esc(tx.accountName)}</span>
                    <span>·</span>
                    <span>${esc(tx.category)}</span>
                    ${sourceChip}
                    ${pendingBadge}
                  </div>
                </div>
              </div>
              <div class="mf-of-tx-amount mf-mono mf-money-blur ${dirCls}">${amountLabel}</div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="mf-of-day-group">
          <div class="mf-of-day-header">
            <span class="mf-of-day-num">${grp.day}</span>
            <span class="mf-of-day-weekday">${esc(grp.weekday)}</span>
          </div>
          ${rowsHtml}
        </div>
      `;
    })
    .join("");

  ledgerEl.scrollTop = 0;
  bindStickyDayHeaders(ledgerEl);
}

// Marks the day header currently pinned at the top of the scrolling list (compact look)
function bindStickyDayHeaders(ledgerEl) {
  const update = () => {
    const top = ledgerEl.getBoundingClientRect().top;
    ledgerEl.querySelectorAll(".mf-of-day-group").forEach((group) => {
      const r = group.getBoundingClientRect();
      const header = group.querySelector(".mf-of-day-header");
      if (header) header.classList.toggle("is-stuck", r.top < top - 1 && r.bottom > top + header.offsetHeight);
    });
  };
  if (!ledgerEl.dataset.stickyBound) {
    ledgerEl.dataset.stickyBound = "1";
    let ticking = false;
    ledgerEl.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          update();
        });
      },
      { passive: true }
    );
  }
  update();
}

/* ==========================================================================
   RENDER: CONNECTION MANAGEMENT CARDS
   ========================================================================== */
function renderConnections() {
  const container = getEl("connectionsContainer");
  if (!container) return;

  container.innerHTML = ofState.connections
    .map((conn) => {
      const st = statusMeta(conn.status);
      const displayName = connectionDisplayName(conn);
      const logoHtml = renderBankAvatar(
        displayName,
        conn.connectorColor,
        conn.connectorImageUrl,
        40
      );
      const totalImported = Number(conn.syncStats?.totalSyncedTransactions || 0);
      const accounts = Array.isArray(conn.accounts) ? conn.accounts : [];
      const bankAccs = accounts.filter((a) => a.type !== "CREDIT");
      const creditAccs = accounts.filter((a) => a.type === "CREDIT");

      // Older API responses have no canManage: treat them as manageable
      const canManage = conn.canManage !== false;
      const connectedByLabel = conn.connectedBy
        ? conn.connectedBy.isMe
          ? "Conectado por você"
          : `Conectado por ${conn.connectedBy.name}`
        : "";

      const renderAccountRow = (acc) => {
        const isCredit = acc.type === "CREDIT";
        const icon = isCredit ? "fa-credit-card" : "fa-landmark";
        const sub = subtypeLabel(acc.type, acc.subtype);
        const numberTail = acc.number ? ` · •••• ${esc(String(acc.number).slice(-4))}` : "";
        const metricLabel = isCredit ? "Fatura / Limite" : "Saldo atual";
        const metricValue = isCredit
          ? `${moneyFullBR(acc.balance || 0)}${acc.creditLimit ? ` / ${moneyFullBR(acc.creditLimit)}` : ""}`
          : moneyFullBR(acc.balance || 0);
        const quickLink = isCredit
          ? '<a href="cards.html" class="btn btn-sm btn-outline-secondary">Ver em Cartões</a>'
          : '<a href="transactions.html" class="btn btn-sm btn-outline-secondary">Ver Lançamentos</a>';

        return `
          <div class="mf-of-acc-row">
            <div class="mf-of-acc-left">
              <span class="mf-of-acc-icon"><i class="fa-solid ${icon}"></i></span>
              <div>
                <div class="mf-of-acc-title">${esc(acc.marketingName || acc.name)}</div>
                <div class="mf-of-acc-sub">${esc(sub)}${numberTail}</div>
              </div>
            </div>

            <div class="mf-of-acc-right">
              <div class="text-end">
                <div class="mf-of-acc-bal-label">${metricLabel}</div>
                <div class="mf-of-acc-bal-val mf-money-blur">${metricValue}</div>
              </div>

              ${quickLink}

              <div class="form-check form-switch mb-0" title="Ativar ou pausar sincronização desta conta">
                <input
                  class="form-check-input js-of-account-toggle"
                  type="checkbox"
                  data-conn-id="${esc(conn._id)}"
                  data-acc-id="${esc(acc.pluggyAccountId)}"
                  ${acc.syncEnabled ? "checked" : ""}
                  ${canManage ? "" : "disabled"}
                  aria-label="Sincronizar ${esc(acc.name)}"
                />
              </div>
            </div>
          </div>
        `;
      };

      const accountsHtml = accounts.length
        ? [
            bankAccs.length
              ? `<div class="mf-of-conn-group-title"><i class="fa-solid fa-landmark me-1"></i>Contas Bancárias</div>${bankAccs.map(renderAccountRow).join("")}`
              : "",
            creditAccs.length
              ? `<div class="mf-of-conn-group-title"><i class="fa-regular fa-credit-card me-1"></i>Cartões de Crédito</div>${creditAccs.map(renderAccountRow).join("")}`
              : "",
          ].join("")
        : '<div class="p-3 small text-muted">Nenhuma conta listada ainda. Clique em Sincronizar para atualizar.</div>';

      return `
        <article class="mf-of-conn-card" data-conn-id="${esc(conn._id)}">
          <div class="mf-of-conn-head">
            <div class="mf-of-conn-id">
              ${logoHtml}
              <div>
                <div class="d-flex flex-wrap align-items-center gap-2">
                  <span class="mf-of-conn-name">${esc(displayName)}</span>
                  <span class="mf-of-status ${st.cls}">${esc(st.label)}</span>
                </div>
                ${connectedByLabel ? `<div class="mf-of-conn-owner"><i class="fa-solid fa-user me-1" aria-hidden="true"></i>${esc(connectedByLabel)}</div>` : ""}
                <div class="mf-of-conn-meta">
                  Última sincronização: ${esc(formatDateTimeBR(conn.lastSyncAt))} · ${totalImported} lançamento${totalImported === 1 ? "" : "s"}
                </div>
                ${conn.lastError ? `<div class="small text-danger mt-1">${esc(conn.lastError)}</div>` : ""}
              </div>
            </div>

            <div class="mf-of-conn-actions">
              <button type="button" class="btn btn-sm btn-outline-primary js-of-sync" data-id="${esc(conn._id)}">
                <i class="fa-solid fa-rotate me-1"></i>Sincronizar
              </button>
              ${canManage ? `
              <button type="button" class="btn btn-sm btn-outline-secondary js-of-reconnect" data-item-id="${esc(conn.pluggyItemId)}">
                <i class="fa-solid fa-key me-1"></i>Reconectar
              </button>
              <button type="button" class="btn btn-sm btn-outline-danger js-of-disconnect" data-id="${esc(conn._id)}" title="Desconectar">
                <i class="fa-solid fa-link-slash"></i>
              </button>` : ""}
            </div>
          </div>

          <div class="mf-of-accounts-list">
            ${accountsHtml}
          </div>
        </article>
      `;
    })
    .join("");

  container.querySelectorAll(".js-of-sync").forEach((btn) => {
    btn.addEventListener("click", () => handleSyncConnection(btn.dataset.id, btn));
  });
  container.querySelectorAll(".js-of-reconnect").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (ofState.config.personalPlan) {
        window.open("https://meu.pluggy.ai", "_blank", "noopener");
        showAlert(
          "Reconecte o banco no Meu Pluggy. Depois, volte aqui e toque em Sincronizar.",
          "info",
          "circle-info"
        );
        return;
      }
      launchPluggyConnect(btn.dataset.itemId, btn);
    });
  });
  container.querySelectorAll(".js-of-disconnect").forEach((btn) => {
    btn.addEventListener("click", () => openDisconnectModal(btn.dataset.id));
  });
  container.querySelectorAll(".js-of-account-toggle").forEach((input) => {
    input.addEventListener("change", () =>
      handleToggleAccountSync(input.dataset.connId, input.dataset.accId, input.checked, input)
    );
  });
}

/* ==========================================================================
   PLUGGY CONNECT, SYNC & MANAGEMENT ACTIONS
   ========================================================================== */
async function launchPluggyConnect(existingItemId = null, triggerBtn = null) {
  if (!ofState.config.canOpenConnectWidget && !ofState.config.configured) {
    showAlert(
      "A conexão automática com bancos ainda não está disponível. Tente novamente mais tarde.",
      "warning",
      "triangle-exclamation"
    );
    getEl("pluggySetupCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  if (typeof window.PluggyConnect !== "function") {
    showAlert(
      "Não foi possível abrir a conexão com o banco. Verifique sua internet e tente novamente.",
      "danger",
      "triangle-exclamation"
    );
    return;
  }

  if (triggerBtn) setLoading(triggerBtn, true);

  try {
    const body = existingItemId ? { itemId: existingItemId } : {};
    const tokenRes = await apiFetch("/open-finance/connect-token", "POST", body);
    const connectToken = tokenRes?.connectToken || tokenRes?.accessToken;

    if (!connectToken) {
      throw new Error("Não foi possível iniciar a conexão com o banco agora.");
    }

    const widgetConfig = {
      connectToken,
      includeSandbox: Boolean(tokenRes.includeSandbox),
      ...(Array.isArray(tokenRes.connectorIds) && tokenRes.connectorIds.length
        ? { connectorIds: tokenRes.connectorIds }
        : {}),
      onSuccess: async (itemData) => {
        const itemId = itemData?.item?.id;
        if (!itemId) return;

        showAlert("Conexão autorizada! Sincronizando contas, investimentos e lançamentos...", "info", "rotate");
        try {
          const res = await apiFetch("/open-finance/connections", "POST", {
            itemId,
            syncDays: getSelectedSyncDays(),
            syncCreditCards: true,
          });
          const s = res?.syncSummary || {};
          const pendingHint =
            Number(s.pendingApprovalTransactions || 0) > 0
              ? ` (${s.pendingApprovalTransactions} pendente(s) de categoria em Lançamentos)`
              : "";
          showAlert(
            `Sincronizado: ${s.importedTransactions || 0} lançamento(s) bancário(s) e ${s.importedCardPurchases || 0} compra(s) no cartão.${pendingHint}`,
            "success",
            "check-circle"
          );
          await refreshAllOpenFinance();
        } catch (syncErr) {
          console.error(syncErr);
          showAlert(syncErr.message || "Erro ao sincronizar após conectar", "danger", "triangle-exclamation");
        }
      },
      onError: (err) => {
        console.error("PLUGGY CONNECT ERROR:", err);
        showAlert(err?.message || "Erro durante a conexão com o banco", "danger", "triangle-exclamation");
      },
      onClose: () => {},
    };

    if (existingItemId) {
      widgetConfig.updateItem = existingItemId;
    }

    const pluggyConnect = new window.PluggyConnect(widgetConfig);
    await pluggyConnect.init();
  } catch (err) {
    console.error(err);
    showAlert(err.message || "Não foi possível iniciar a conexão com o banco", "danger", "triangle-exclamation");
  } finally {
    if (triggerBtn) setLoading(triggerBtn, false);
  }
}

async function handleSyncConnection(id, btn) {
  if (!id) return;
  if (btn) setLoading(btn, true);
  try {
    const res = await apiFetch(`/open-finance/connections/${encodeURIComponent(id)}/sync`, "POST", {
      days: getSelectedSyncDays(),
      triggerRefresh: true,
      syncCreditCards: true,
    });
    const s = res?.syncSummary || {};
    const pendingHint =
      Number(s.pendingApprovalTransactions || 0) > 0
        ? ` (${s.pendingApprovalTransactions} aguardando categoria em Lançamentos)`
        : "";
    await refreshAllOpenFinance();
    if (res?.refreshing) {
      showAlert("Buscando dados novos no banco. Isso leva até 2 minutos; pode continuar usando o app.", "info", "rotate");
      announceBankRefresh(await waitForBankRefresh([id]));
    } else {
      showAlert(
        `Sincronização concluída: ${s.importedTransactions || 0} novo(s) lançamento(s), ${s.importedCardPurchases || 0} compra(s) no cartão.${pendingHint}`,
        "success",
        "check-circle"
      );
    }
  } catch (err) {
    console.error(err);
    showAlert(err.message || "Falha ao sincronizar conexão", "danger", "triangle-exclamation");
  } finally {
    if (btn) setLoading(btn, false);
  }
}

async function handleSyncAllConnections(btn) {
  if (!ofState.connections.length) return;
  if (btn) setLoading(btn, true);
  let totalImp = 0;
  const refreshingIds = [];
  try {
    for (const conn of ofState.connections) {
      const res = await apiFetch(`/open-finance/connections/${encodeURIComponent(conn._id)}/sync`, "POST", {
        days: getSelectedSyncDays(),
        triggerRefresh: true,
        syncCreditCards: true,
      });
      const s = res?.syncSummary || {};
      totalImp += Number(s.importedTransactions || 0) + Number(s.importedCardPurchases || 0);
      if (res?.refreshing) refreshingIds.push(conn._id);
    }
    await refreshAllOpenFinance();
    if (refreshingIds.length) {
      showAlert("Buscando dados novos nos bancos. Isso leva até 2 minutos; pode continuar usando o app.", "info", "rotate");
      announceBankRefresh(totalImp + (await waitForBankRefresh(refreshingIds)));
    } else {
      showAlert(
        totalImp > 0
          ? `Sincronização concluída: ${totalImp} novo(s) lançamento(s) importado(s).`
          : "Tudo sincronizado! Nenhum lançamento novo encontrado.",
        "success",
        "check-circle"
      );
    }
  } catch (err) {
    console.error(err);
    showAlert(err.message || "Falha ao sincronizar bancos", "danger", "triangle-exclamation");
  } finally {
    if (btn) setLoading(btn, false);
  }
}

async function handleToggleAccountSync(connId, pluggyAccountId, syncEnabled, inputEl) {
  if (!connId || !pluggyAccountId) return;
  inputEl.disabled = true;
  try {
    await apiFetch(
      `/open-finance/connections/${encodeURIComponent(connId)}/accounts/${encodeURIComponent(pluggyAccountId)}`,
      "PATCH",
      { syncEnabled: Boolean(syncEnabled) }
    );
    showAlert(
      syncEnabled ? "Sincronização ativada para esta conta" : "Sincronização pausada para esta conta",
      "success",
      "check-circle"
    );
  } catch (err) {
    inputEl.checked = !syncEnabled;
    console.error(err);
  } finally {
    inputEl.disabled = false;
  }
}

function openDisconnectModal(id) {
  const conn = ofState.connections.find((c) => c._id === id);
  if (!conn) return;
  ofState.pendingDisconnectId = id;
  getEl("disconnectBankText").textContent = `Deseja desconectar "${connectionDisplayName(conn)}"?`;
  openModal("disconnectBankModal");
}

async function confirmDisconnect() {
  const id = ofState.pendingDisconnectId;
  if (!id) return;
  const btn = getEl("confirmDisconnectBankBtn");
  setLoading(btn, true);
  try {
    await apiFetch(`/open-finance/connections/${encodeURIComponent(id)}`, "DELETE");
    showAlert("Instituição desconectada com sucesso", "success", "check-circle");
    closeModal("disconnectBankModal");
    await refreshAllOpenFinance();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

function shiftStateMonth(delta) {
  const total = ofState.year * 12 + (ofState.month - 1) + delta;
  ofState.year = Math.floor(total / 12);
  ofState.month = (total % 12) + 1;
  loadOverview();
}

document.addEventListener("DOMContentLoaded", async () => {
  getEl("connectBankBtn")?.addEventListener("click", (e) => launchPluggyConnect(null, e.currentTarget));
  getEl("emptyConnectBankBtn")?.addEventListener("click", (e) => launchPluggyConnect(null, e.currentTarget));
  getEl("syncAllBanksBtn")?.addEventListener("click", (e) => handleSyncAllConnections(e.currentTarget));
  getEl("confirmDisconnectBankBtn")?.addEventListener("click", confirmDisconnect);

  getEl("ofGuideToggleBtn")?.addEventListener("click", () => {
    const collapsed = !getEl("ofFreeGuideCard")?.classList.contains("is-open");
    setGuideCollapsed(!collapsed);
    localStorage.setItem(OF_GUIDE_HIDDEN_KEY, collapsed ? "0" : "1");
  });

  document.querySelectorAll("#ofViewTabs [data-of-tab]").forEach((btn) => {
    btn.addEventListener("click", () => applyActiveTab(btn.dataset.ofTab));
  });

  getEl("ofPrevMonthBtn")?.addEventListener("click", () => shiftStateMonth(-1));
  getEl("ofNextMonthBtn")?.addEventListener("click", () => shiftStateMonth(1));

  getEl("ofTxSearchInput")?.addEventListener("input", (e) => {
    ofState.txSearch = String(e.target.value || "");
    renderFilteredTransactionsList();
  });

  getEl("ofTxAccountFilter")?.addEventListener("change", (e) => {
    ofState.txAccount = String(e.target.value || "all");
    renderFilteredTransactionsList();
  });

  document.querySelectorAll(".mf-of-dir-toggle [data-of-dir]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ofState.txDir = String(btn.dataset.ofDir || "all");
      document.querySelectorAll(".mf-of-dir-toggle [data-of-dir]").forEach((b) => {
        const active = b.dataset.ofDir === ofState.txDir;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", active ? "true" : "false");
      });
      renderFilteredTransactionsList();
    });
  });

  // Re-render evolution chart cleanly when theme changes
  const themeObserver = new MutationObserver(() => {
    if (ofState.overview?.balanceEvolution) {
      renderBalanceEvolutionChart(ofState.overview.balanceEvolution);
    }
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-bs-theme"],
  });

  await Promise.all([loadOpenFinanceConfig(), refreshAllOpenFinance()]);
  if (ofState.config.canOpenConnectWidget) autoSyncStaleConnections();
});
