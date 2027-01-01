let boxesCache = [];
let investmentPreviewBaseValue = 0;

const ALLOWED_INVESTMENT_TYPES = new Set([
  "none",
  "cdb_cdi",
  "lci_lca",
  "tesouro_selic",
  "poupanca",
  "prefixado",
  "ipca_plus",
  "renda_variavel",
]);
const BENCHMARK_LINKED_TYPES = new Set(["cdb_cdi", "lci_lca", "tesouro_selic", "poupanca"]);
const ALWAYS_IR_EXEMPT_TYPES = new Set(["lci_lca", "poupanca"]);
const LIQUIDITY_LABELS = {
  daily: "Liquidez diária",
  d1: "Resgate em D+1",
  d30: "Carência / D+30",
  maturity: "No vencimento",
};

const marketCdiState = {
  annualRatePercent: 0,
  dailyRatePercent: 0,
  referenceDate: "",
  stale: false,
  fallback: false,
  loaded: false,
  loading: false,
};

function moneyBR(value) {
  if (typeof formatCurrency === "function") return formatCurrency(Number(value || 0));
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function percentBR(value) {
  if (typeof formatPercentBR === "function") return formatPercentBR(Number(value || 0));
  return `${Number(value || 0).toFixed(2).replace(".", ",")}%`;
}

function getEl(id) {
  return document.getElementById(id);
}

function openModal(id) {
  const el = getEl(id);
  if (!el) return null;
  const modal = bootstrap.Modal.getOrCreateInstance(el);
  modal.show();
  return modal;
}

function closeModal(id) {
  const el = getEl(id);
  if (!el) return;
  const modal = bootstrap.Modal.getInstance(el);
  if (modal) modal.hide();
}

function toNumber(value, fallback = 0) {
  if (typeof toNumericValue === "function") return toNumericValue(value, fallback);
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round2(value) {
  const n = toNumber(value, 0);
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function todayYmd() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateBR(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("pt-BR");
}

function toYmd(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;

  const normalized = String(value).trim().toLowerCase();
  if (["false", "0", "no", "off", "nao", "não"].includes(normalized)) return false;
  if (["true", "1", "yes", "on", "sim"].includes(normalized)) return true;
  return fallback;
}

function getApiBaseUrl() {
  return String(window.__API_URL__ || "/api").trim().replace(/\/+$/, "");
}

function getStoredToken() {
  try {
    return localStorage.getItem("token");
  } catch (_) {
    return null;
  }
}

function setCdiInfoText(message) {
  const info = getEl("boxCdiInfo");
  if (!info) return;
  info.textContent = message;
}

function updateManualCdiFieldState() {
  const autoCdiInput = getEl("boxAutoCdi");
  const cdiInput = getEl("boxCdiAnnualRate");
  if (!autoCdiInput || !cdiInput) return;
  cdiInput.disabled = !!autoCdiInput.checked;
}

async function fetchMarketCdiRate({ forceRefresh = false } = {}) {
  if (marketCdiState.loading && !forceRefresh) {
    return marketCdiState.annualRatePercent;
  }

  const baseUrl = getApiBaseUrl();
  if (!baseUrl) return 0;

  const token = getStoredToken();
  const query = forceRefresh ? "?refresh=1" : "";
  const endpoint = `${baseUrl}/boxes/market/cdi${query}`;

  marketCdiState.loading = true;
  setCdiInfoText("Carregando CDI oficial...");

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        Accept: "application/json",
      },
    });

    if (response.status === 401) {
      if (typeof appLogout === "function") appLogout("401");
      throw new Error("Sessão expirada");
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    const annualRate = Math.max(round2(toNumber(data?.annualRatePercent, 0)), 0);

    if (annualRate <= 0) {
      throw new Error("CDI oficial indisponível");
    }

    marketCdiState.annualRatePercent = annualRate;
    marketCdiState.dailyRatePercent = Math.max(round2(toNumber(data?.dailyRatePercent, 0)), 0);
    marketCdiState.referenceDate = String(data?.referenceDate || "").trim();
    marketCdiState.stale = !!data?.stale;
    marketCdiState.fallback = !!data?.fallback;
    marketCdiState.loaded = true;

    const tags = [];
    if (marketCdiState.stale) tags.push("cache");
    if (marketCdiState.fallback) tags.push("fallback");
    const suffix = tags.length ? ` (${tags.join(", ")})` : "";
    const dateLabel = marketCdiState.referenceDate ? ` em ${marketCdiState.referenceDate}` : "";

    setCdiInfoText(`CDI oficial: ${percentBR(annualRate)}${dateLabel}${suffix}`);
    return annualRate;
  } catch (_) {
    if (marketCdiState.loaded && marketCdiState.annualRatePercent > 0) {
      setCdiInfoText(`CDI oficial em cache: ${percentBR(marketCdiState.annualRatePercent)}`);
      return marketCdiState.annualRatePercent;
    }

    setCdiInfoText("Não foi possível carregar o CDI oficial. Informe manualmente.");
    return 0;
  } finally {
    marketCdiState.loading = false;
  }
}

function annualToDailyRate(annualRatePercent) {
  const annual = Math.max(toNumber(annualRatePercent, 0), 0);
  if (annual <= 0) return 0;
  return Math.pow(1 + annual / 100, 1 / 252) - 1;
}

function monthlyToAnnualPercent(monthlyRatePercent) {
  const monthly = Math.max(toNumber(monthlyRatePercent, 0), 0);
  if (monthly <= 0) return 0;
  return round2((Math.pow(1 + monthly / 100, 12) - 1) * 100);
}

function mapLegacyType(typeRaw) {
  const val = String(typeRaw || "none").trim().toLowerCase();
  if (ALLOWED_INVESTMENT_TYPES.has(val)) return val;
  if (val === "cdi") return "cdb_cdi";
  if (val === "selic") return "tesouro_selic";
  if (val === "ipca") return "ipca_plus";
  if (val === "fixed") return "prefixado";
  if (val === "custom") return "renda_variavel";
  return "none";
}

function normalizeInvestment(raw = {}) {
  let investmentType = mapLegacyType(raw.investmentType);
  const autoCdi = toBoolean(raw.autoCdi, true);

  let cdiAnnualRate = Math.max(
    round2(toNumber(raw.cdiAnnualRate ?? raw.benchmarkAnnualRate, 0)),
    0
  );

  let cdiPercentage = Math.max(
    round2(toNumber(raw.cdiPercentage ?? raw.yieldPercentage, 100)),
    0
  );
  if (cdiPercentage <= 0 && ["cdb_cdi", "lci_lca"].includes(investmentType)) {
    cdiPercentage = 100;
  }

  if (cdiAnnualRate <= 0 && ["cdb_cdi", "lci_lca"].includes(investmentType)) {
    const monthlyFromLegacy = Math.max(round2(toNumber(raw.yieldMonthlyRate, 0)), 0);
    if (monthlyFromLegacy > 0) {
      const effectiveAnnual = monthlyToAnnualPercent(monthlyFromLegacy);
      cdiAnnualRate = cdiPercentage > 0
        ? round2(effectiveAnnual / (cdiPercentage / 100))
        : effectiveAnnual;
    }
  }

  const fixedAnnualRate = Math.max(round2(toNumber(raw.fixedAnnualRate, 0)), 0);
  const ipcaAnnualRate = Math.max(round2(toNumber(raw.ipcaAnnualRate, 4.5)), 0);
  const spreadAnnualRate = round2(toNumber(raw.spreadAnnualRate, 0));
  const customAnnualRate = Math.max(round2(toNumber(raw.customAnnualRate, 0)), 0);
  const liquidityType = LIQUIDITY_LABELS[raw.liquidityType] ? raw.liquidityType : "daily";
  const irExempt = ALWAYS_IR_EXEMPT_TYPES.has(investmentType)
    ? true
    : ["cdb_cdi", "tesouro_selic"].includes(investmentType)
      ? false
      : toBoolean(raw.irExempt, false);

  if (investmentType === "none") {
    return {
      investmentType: "none",
      cdiAnnualRate: 0,
      cdiPercentage: 0,
      fixedAnnualRate: 0,
      ipcaAnnualRate: 0,
      spreadAnnualRate: 0,
      customAnnualRate: 0,
      liquidityType: "daily",
      irExempt: false,
      autoCdi: false,
    };
  }

  return {
    investmentType,
    cdiAnnualRate,
    cdiPercentage,
    fixedAnnualRate,
    ipcaAnnualRate,
    spreadAnnualRate,
    customAnnualRate,
    liquidityType,
    irExempt,
    autoCdi: BENCHMARK_LINKED_TYPES.has(investmentType) ? autoCdi : false,
  };
}

function getEffectiveAnnualRate(investment) {
  const type = investment.investmentType;
  if (type === "none") return 0;

  if (type === "cdb_cdi" || type === "lci_lca") {
    const annualRate = Math.max(round2(toNumber(investment.cdiAnnualRate, 0)), 0);
    return round2(annualRate * (investment.cdiPercentage / 100));
  }
  if (type === "tesouro_selic") {
    return Math.max(round2(toNumber(investment.cdiAnnualRate, 0) + toNumber(investment.spreadAnnualRate, 0)), 0);
  }
  if (type === "poupanca") {
    const refRate = Math.max(toNumber(investment.cdiAnnualRate, 0), 0);
    if (refRate <= 0) return 0;
    return refRate > 8.5 ? round2((Math.pow(1 + 0.005, 12) - 1) * 100) : round2(refRate * 0.7);
  }
  if (type === "prefixado") {
    return Math.max(round2(toNumber(investment.fixedAnnualRate, 0)), 0);
  }
  if (type === "ipca_plus") {
    const ipca = Math.max(toNumber(investment.ipcaAnnualRate, 0), 0) / 100;
    const real = Math.max(toNumber(investment.fixedAnnualRate, 0), 0) / 100;
    return round2(((1 + ipca) * (1 + real) - 1) * 100);
  }
  if (type === "renda_variavel") {
    return Math.max(round2(toNumber(investment.customAnnualRate, 0)), 0);
  }
  return 0;
}

function getEstimatedDailyYield(currentValue, effectiveAnnualRate) {
  const base = Math.max(toNumber(currentValue, 0), 0);
  const dailyRate = annualToDailyRate(effectiveAnnualRate);
  return round2(base * dailyRate);
}

function getInvestmentDisplayName(box, investment) {
  if (box?.investmentDisplayName) return box.investmentDisplayName;
  switch (investment.investmentType) {
    case "cdb_cdi":
      return `CDB (${percentBR(investment.cdiPercentage)} CDI)`;
    case "lci_lca":
      return `LCI/LCA (${percentBR(investment.cdiPercentage)} CDI)`;
    case "tesouro_selic":
      return "Tesouro Selic";
    case "poupanca":
      return "Poupança";
    case "prefixado":
      return `Prefixado (${percentBR(investment.fixedAnnualRate)})`;
    case "ipca_plus":
      return `IPCA + ${percentBR(investment.fixedAnnualRate)}`;
    case "renda_variavel":
      return "Renda Variável";
    default:
      return "Sem rendimento";
  }
}

function getFormAutoCdiEnabled() {
  const autoInput = getEl("boxAutoCdi");
  return autoInput ? !!autoInput.checked : true;
}

function getFormAutoYieldToWalletEnabled() {
  const autoInput = getEl("boxAutoYieldToWallet");
  return autoInput ? !!autoInput.checked : true;
}

function getFormManualCdiAnnualRate() {
  return Math.max(round2(toNumber(getEl("boxCdiAnnualRate")?.value, 0)), 0);
}

function getFormEffectiveCdiAnnualRate() {
  const manualRate = getFormManualCdiAnnualRate();
  if (!getFormAutoCdiEnabled()) return manualRate;

  if (marketCdiState.loaded && marketCdiState.annualRatePercent > 0) {
    return marketCdiState.annualRatePercent;
  }

  return manualRate;
}

function pickPositive(primary, fallback = 0) {
  const p = toNumber(primary, NaN);
  if (Number.isFinite(p) && p > 0) return p;
  const f = toNumber(fallback, 0);
  return f > 0 ? f : 0;
}

function buildBoxUpdatePayload(box, overrides = {}) {
  const current = box && typeof box === "object" ? box : {};
  const investment = normalizeInvestment(current);
  const isYieldActive = investment.investmentType !== "none";

  const payload = {
    name: String(current.name || "").trim() || "Caixinha",
    isEmergency: !!current.isEmergency,
    goalAmount: Math.max(round2(toNumber(current.goalAmount, 0)), 0),
    investmentType: investment.investmentType,
    autoCdi: isYieldActive && BENCHMARK_LINKED_TYPES.has(investment.investmentType) ? !!investment.autoCdi : false,
    autoYieldToWallet: isYieldActive ? toBoolean(current.autoYieldToWallet, true) : false,
    cdiAnnualRate: BENCHMARK_LINKED_TYPES.has(investment.investmentType)
      ? pickPositive(current.cdiAnnualRate, investment.cdiAnnualRate)
      : 0,
    cdiPercentage: ["cdb_cdi", "lci_lca"].includes(investment.investmentType)
      ? Math.max(round2(toNumber(current.cdiPercentage, investment.cdiPercentage)), 0)
      : 0,
    fixedAnnualRate: investment.fixedAnnualRate,
    ipcaAnnualRate: investment.ipcaAnnualRate,
    spreadAnnualRate: investment.spreadAnnualRate,
    customAnnualRate: investment.customAnnualRate,
    liquidityType: investment.liquidityType,
    irExempt: investment.irExempt,
  };

  return {
    ...payload,
    ...overrides,
  };
}

async function toggleBoxAutoYieldToWallet(boxId, enabled, inputEl = null) {
  const box = boxesCache.find((item) => String(item?._id || "") === String(boxId || ""));
  if (!box) return;

  const previousValue = toBoolean(box.autoYieldToWallet, true);
  const nextValue = !!enabled;
  if (previousValue === nextValue) return;

  if (inputEl) inputEl.disabled = true;

  try {
    const payload = buildBoxUpdatePayload(box, { autoYieldToWallet: nextValue });
    const updated = await apiFetch(`/boxes/${boxId}`, "PUT", payload);

    if (updated && typeof updated === "object") {
      boxesCache = boxesCache.map((item) => (item._id === boxId ? updated : item));
    } else {
      boxesCache = boxesCache.map((item) =>
        item._id === boxId ? { ...item, autoYieldToWallet: nextValue } : item
      );
    }

    renderBoxes();
    showAlert("Configuração de rendimento atualizada", "success", "check-circle");
  } catch (err) {
    if (inputEl) inputEl.checked = previousValue;
    showAlert(err.message || "Erro ao atualizar caixinha", "warning", "triangle-exclamation");
  } finally {
    if (inputEl && document.body.contains(inputEl)) {
      inputEl.disabled = false;
    }
  }
}

async function fetchBoxes() {
  const skel = window.MFSkeleton;
  const grid = getEl("boxesGrid");
  const empty = getEl("emptyBoxes");
  if (skel && grid && !boxesCache.length) {
    empty?.classList.add("d-none");
    skel.cards(grid, { count: 3, colClass: "col-12 col-md-6 col-xl-4", lines: 4 });
  }
  try {
    const data = await apiFetch("/boxes");
    boxesCache = Array.isArray(data) ? data : [];
    renderBoxes();
  } finally {
    skel?.clearBusy(grid);
  }
}

function renderBoxes() {
  const grid = getEl("boxesGrid");
  const empty = getEl("emptyBoxes");
  const newBoxBtn = getEl("newBoxBtn");
  if (!grid || !empty) return;

  grid.innerHTML = "";

  if (!boxesCache.length) {
    empty.classList.remove("d-none");
    if (newBoxBtn) newBoxBtn.classList.add("d-none");
    return;
  }

  empty.classList.add("d-none");
  if (newBoxBtn) newBoxBtn.classList.remove("d-none");

  boxesCache.forEach((box) => {
    const isEmergency = !!box.isEmergency;
    const investment = normalizeInvestment(box);
    const hasYield = investment.investmentType !== "none";
    const isTaxExempt = !!box.isTaxExempt || investment.irExempt;

    const investmentName = getInvestmentDisplayName(box, investment);
    const fallbackCdiAnnualRate =
      investment.autoCdi && marketCdiState.annualRatePercent > 0
        ? marketCdiState.annualRatePercent
        : investment.cdiAnnualRate;

    const cdiAnnualRate = pickPositive(box.cdiAnnualRate, fallbackCdiAnnualRate);
    const effectiveAnnualRate = pickPositive(
      box.effectiveAnnualRate,
      getEffectiveAnnualRate({ ...investment, cdiAnnualRate })
    );

    const dailyGrossYield = toNumber(
      box.estimatedDailyGrossYield ?? box.dailyGrossYield,
      getEstimatedDailyYield(box.currentValue, effectiveAnnualRate)
    );
    const dailyNetYield = toNumber(
      box.estimatedDailyNetYield ?? box.dailyLiquidity,
      isTaxExempt ? dailyGrossYield : round2(dailyGrossYield * 0.775)
    );
    const principalValue = Math.max(toNumber(box.principalValue, box.currentValue), 0);
    const netCurrentValue = Math.max(toNumber(box.netCurrentValue, box.currentValue), 0);
    const totalGrossYield = Math.max(
      toNumber(box.grossProfit, round2(toNumber(box.currentValue, 0) - principalValue)),
      0
    );
    const totalNetYield = Math.max(
      toNumber(box.netProfit, round2(netCurrentValue - principalValue)),
      0
    );
    const holdingDays = Math.max(toNumber(box.holdingDays, 0), 0);
    const applicationDateLabel = formatDateBR(box.firstContributionAt || box.createdAt);
    const goalAmount = Math.max(round2(toNumber(box.goalAmount, 0)), 0);
    const goalHasTarget = goalAmount > 0;
    const goalProgressPercent = goalHasTarget
      ? Math.max(Math.min(round2(toNumber(box.goalProgressPercent, (box.currentValue / goalAmount) * 100)), 100), 0)
      : 0;
    const goalRemainingValue = goalHasTarget
      ? Math.max(round2(toNumber(box.goalRemainingValue, goalAmount - box.currentValue)), 0)
      : 0;
    const goalReached = goalHasTarget && goalProgressPercent >= 100;
    const autoYieldToWalletEnabled = hasYield ? toBoolean(box.autoYieldToWallet, true) : false;

    const safeBoxId = escapeHtml(box._id || "");
    const safeBoxName = escapeHtml(box.name || "Sem nome");
    const safeInvestmentName = escapeHtml(investmentName);

    const goalHtml = goalHasTarget
      ? `
        <div class="box-goal-progress-wrap mt-3">
          <div class="box-goal-progress-label">
            <span>Meta: ${moneyBR(goalAmount)}</span>
            <span>${percentBR(goalProgressPercent)}</span>
          </div>
          <div class="progress box-goal-progress" role="progressbar" aria-valuenow="${goalProgressPercent}" aria-valuemin="0" aria-valuemax="100">
            <div class="progress-bar ${goalReached ? "bg-success" : ""}" style="width: ${goalProgressPercent}%"></div>
          </div>
          <div class="box-goal-progress-note">
            ${goalReached ? "Meta atingida!" : `Faltam ${moneyBR(goalRemainingValue)}`}
          </div>
        </div>
      `
      : "";

    const quickActionsHtml = `
      <div class="mf-box-quick-actions">
        <button type="button" class="btn btn-sm btn-outline-success mf-box-quick-btn" data-action="deposit" data-id="${safeBoxId}">
          <i class="fa-solid fa-plus"></i>Depositar
        </button>
        <button type="button" class="btn btn-sm btn-outline-secondary mf-box-quick-btn" data-action="withdraw" data-id="${safeBoxId}">
          <i class="fa-solid fa-minus"></i>Retirar
        </button>
        <button type="button" class="btn btn-sm btn-outline-secondary mf-box-quick-btn" data-action="history" data-id="${safeBoxId}">
          <i class="fa-solid fa-receipt"></i>Extrato
        </button>
      </div>
    `;

    let yieldSectionHtml = "";
    if (!hasYield) {
      yieldSectionHtml = `
        <div class="mt-3">
          <div class="text-muted small">Saldo guardado</div>
          <div class="box-value mf-money-blur">${moneyBR(box.currentValue)}</div>
        </div>

        ${goalHtml}

        <div class="mf-box-kpi-grid">
          <div class="mf-box-kpi-cell">
            <span class="mf-box-kpi-label">Valor aplicado</span>
            <strong class="mf-box-kpi-val mf-money-blur">${moneyBR(principalValue)}</strong>
          </div>
          <div class="mf-box-kpi-cell">
            <span class="mf-box-kpi-label">Criada em</span>
            <strong class="mf-box-kpi-val">${applicationDateLabel}</strong>
          </div>
        </div>

        ${quickActionsHtml}
      `;
    } else {
      const irRatePercent = Math.round(toNumber(box?.tax?.irRate, isTaxExempt ? 0 : 0.225) * 1000) / 10;
      const taxPillHtml = isTaxExempt
        ? '<span class="mf-box-ir-badge">Isento IR</span>'
        : `<span class="badge text-bg-secondary">IR ${percentBR(irRatePercent)}</span>`;

      const liquidityLabel = LIQUIDITY_LABELS[investment.liquidityType] || "Liquidez diária";
      let benchmarkExtraRows = "";
      if (BENCHMARK_LINKED_TYPES.has(investment.investmentType)) {
        benchmarkExtraRows += `
          <div class="box-meta-row">
            <span class="label">Taxa referência (CDI/Selic)</span>
            <span class="value">${percentBR(cdiAnnualRate)} (${investment.autoCdi ? "Oficial auto" : "Manual"})</span>
          </div>
        `;
      }
      if (investment.investmentType === "ipca_plus") {
        benchmarkExtraRows += `
          <div class="box-meta-row">
            <span class="label">IPCA considerado</span>
            <span class="value">${percentBR(investment.ipcaAnnualRate)} + ${percentBR(investment.fixedAnnualRate)}</span>
          </div>
        `;
      }

      yieldSectionHtml = `
        <div class="d-flex flex-wrap align-items-center gap-1 mt-2">
          <span class="investment-pill active">${safeInvestmentName}</span>
          ${taxPillHtml}
        </div>

        <div class="mt-3">
          <div class="text-muted small">${isTaxExempt ? "Saldo atual" : "Saldo bruto"}</div>
          <div class="box-value mf-money-blur">${moneyBR(box.currentValue)}</div>
          ${!isTaxExempt ? `<div class="mf-box-sub-net mf-money-blur">Líquido est.: ${moneyBR(netCurrentValue)}</div>` : ""}
        </div>

        <div class="mf-box-kpi-grid">
          <div class="mf-box-kpi-cell">
            <span class="mf-box-kpi-label">Taxa efetiva anual</span>
            <strong class="mf-box-kpi-val">${percentBR(effectiveAnnualRate)}</strong>
          </div>
          <div class="mf-box-kpi-cell">
            <span class="mf-box-kpi-label">Rend. diário líq.</span>
            <strong class="mf-box-kpi-val mf-money-blur ${dailyNetYield > 0 ? "yield-positive" : ""}">${moneyBR(dailyNetYield)}</strong>
          </div>
          <div class="mf-box-kpi-cell">
            <span class="mf-box-kpi-label">Rend. líq. total</span>
            <strong class="mf-box-kpi-val mf-money-blur ${totalNetYield > 0 ? "yield-positive" : ""}">${moneyBR(totalNetYield)}</strong>
          </div>
          <div class="mf-box-kpi-cell">
            <span class="mf-box-kpi-label">Valor aplicado</span>
            <strong class="mf-box-kpi-val mf-money-blur">${moneyBR(principalValue)}</strong>
          </div>
        </div>

        ${goalHtml}

        ${quickActionsHtml}

        <div class="box-meta mt-3">
          <div class="box-meta-row box-meta-row-toggle">
            <span class="label">Lançar rend. na carteira</span>
            <label class="form-check form-switch box-inline-switch mb-0">
              <input
                class="form-check-input js-box-auto-yield-toggle"
                type="checkbox"
                data-id="${safeBoxId}"
                ${autoYieldToWalletEnabled ? "checked" : ""}
              />
              <span class="box-inline-switch-text">${autoYieldToWalletEnabled ? "Ativo" : "Off"}</span>
            </label>
          </div>
        </div>

        <details class="mf-box-details">
          <summary>
            <span>Detalhes do rendimento</span>
            <i class="fa-solid fa-chevron-down"></i>
          </summary>
          <div class="box-meta mt-2">
            ${benchmarkExtraRows}
            <div class="box-meta-row">
              <span class="label">Diário bruto</span>
              <span class="value mf-money-blur">${moneyBR(dailyGrossYield)}</span>
            </div>
            <div class="box-meta-row">
              <span class="label">Total bruto</span>
              <span class="value mf-money-blur">${moneyBR(totalGrossYield)}</span>
            </div>
            <div class="box-meta-row">
              <span class="label">Liquidez</span>
              <span class="value">${escapeHtml(liquidityLabel)}</span>
            </div>
            <div class="box-meta-row">
              <span class="label">Aplicação</span>
              <span class="value">${applicationDateLabel} (${holdingDays}d)</span>
            </div>
          </div>
        </details>
      `;
    }

    const col = document.createElement("div");
    col.className = "col-12 col-md-6 col-xl-4";

    col.innerHTML = `
      <div class="card box-card shadow-sm h-100">
        <div class="card-body d-flex flex-column">
          <div class="d-flex justify-content-between align-items-start gap-2">
            <div class="min-w-0">
              <div class="box-title d-flex align-items-center gap-2">
                <i class="fa-solid ${isEmergency ? "fa-shield-heart text-warning" : "fa-piggy-bank text-primary"}"></i>
                <span class="text-truncate">${safeBoxName}</span>
              </div>
              <div class="text-muted small mt-1">
                ${isEmergency ? "Reserva de emergência" : "Caixinha"}
              </div>
            </div>

            <div class="dropdown flex-shrink-0">
              <button class="btn btn-sm btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown" type="button" aria-label="Mais ações">
                <i class="fa-solid fa-ellipsis-vertical"></i>
              </button>
              <ul class="dropdown-menu dropdown-menu-end">
                <li>
                  <button class="dropdown-item" data-action="edit" data-id="${safeBoxId}">
                    <i class="fa-solid fa-pen me-2"></i>Editar
                  </button>
                </li>
                <li>
                  <button class="dropdown-item text-danger" data-action="delete" data-id="${safeBoxId}">
                    <i class="fa-solid fa-trash me-2"></i>Excluir
                  </button>
                </li>
              </ul>
            </div>
          </div>

          ${yieldSectionHtml}
        </div>
      </div>
    `;

    grid.appendChild(col);
  });

  grid.querySelectorAll("[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (!id) return;

      if (action === "deposit") openMoveModal(id, "in");
      if (action === "withdraw") openMoveModal(id, "out");
      if (action === "history") openBoxHistoryModal(id);
      if (action === "edit") openEditModal(id);
      if (action === "delete") openDeleteModal(id);
    });
  });

  grid.querySelectorAll(".js-box-auto-yield-toggle").forEach((input) => {
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("change", async () => {
      const id = String(input.dataset.id || "").trim();
      if (!id) return;
      await toggleBoxAutoYieldToWallet(id, !!input.checked, input);
    });
  });
}

/* ========= Criar / Editar ========= */

function syncApplicationDateFieldState() {
  const applicationInput = getEl("boxApplicationDate");
  const initialInput = getEl("boxInitialValue");

  const isEditing = String(getEl("boxId")?.value || "").trim().length > 0;
  if (applicationInput) applicationInput.disabled = isEditing;
  if (initialInput) {
    initialInput.disabled = isEditing;
    if (isEditing) initialInput.value = "";
  }
  if (applicationInput && !isEditing && !applicationInput.value) {
    applicationInput.value = todayYmd();
  }
  window.MFDatePicker?.sync(applicationInput);
}

function syncAutoYieldWarning() {
  const warningEl = getEl("boxAutoYieldWarning");
  const investmentType = String(getEl("boxInvestmentType")?.value || "none").toLowerCase();
  const autoYieldEnabled = !!getEl("boxAutoYieldToWallet")?.checked;
  const shouldShow = investmentType !== "none" && autoYieldEnabled;
  if (warningEl) warningEl.classList.toggle("d-none", !shouldShow);
}

function syncInvestmentFields() {
  const type = String(getEl("boxInvestmentType")?.value || "none").toLowerCase();

  const cdbWrap = getEl("boxCdbWrap");
  const previewWrap = getEl("boxYieldPreviewWrap");
  const benchmarkWrap = getEl("boxBenchmarkWrap");
  const cdiPctWrap = getEl("boxCdiPctWrap");
  const spreadWrap = getEl("boxSpreadWrap");
  const ipcaWrap = getEl("boxIpcaWrap");
  const fixedRateWrap = getEl("boxFixedRateWrap");
  const customRateWrap = getEl("boxCustomRateWrap");
  const fixedLabel = getEl("boxFixedAnnualRateLabel");
  const fixedHelp = getEl("boxFixedAnnualRateHelp");
  const irExemptInput = getEl("boxIrExempt");

  const isActive = type !== "none";
  const usesBenchmark = BENCHMARK_LINKED_TYPES.has(type);
  const usesCdiPct = type === "cdb_cdi" || type === "lci_lca";
  const usesSpread = type === "tesouro_selic";
  const usesIpca = type === "ipca_plus";
  const usesFixed = type === "prefixado" || type === "ipca_plus";
  const usesCustom = type === "renda_variavel";

  if (cdbWrap) cdbWrap.classList.toggle("d-none", !isActive);
  if (previewWrap) previewWrap.classList.toggle("d-none", !isActive);
  if (benchmarkWrap) benchmarkWrap.classList.toggle("d-none", !usesBenchmark);
  if (cdiPctWrap) cdiPctWrap.classList.toggle("d-none", !usesCdiPct);
  if (spreadWrap) spreadWrap.classList.toggle("d-none", !usesSpread);
  if (ipcaWrap) ipcaWrap.classList.toggle("d-none", !usesIpca);
  if (fixedRateWrap) fixedRateWrap.classList.toggle("d-none", !usesFixed);
  if (customRateWrap) customRateWrap.classList.toggle("d-none", !usesCustom);

  if (fixedLabel && fixedHelp) {
    if (type === "ipca_plus") {
      fixedLabel.textContent = "Taxa real acima do IPCA (% a.a.)";
      fixedHelp.textContent = "Ex.: 6,20% a.a. somado ao IPCA via composição.";
    } else {
      fixedLabel.textContent = "Taxa fixa anual (% a.a.)";
      fixedHelp.textContent = "Rentabilidade prefixada contratada ao ano.";
    }
  }

  if (irExemptInput) {
    if (ALWAYS_IR_EXEMPT_TYPES.has(type)) {
      irExemptInput.checked = true;
      irExemptInput.disabled = true;
    } else if (type === "cdb_cdi" || type === "tesouro_selic") {
      irExemptInput.checked = false;
      irExemptInput.disabled = true;
    } else {
      irExemptInput.disabled = false;
    }
  }

  updateManualCdiFieldState();
  syncApplicationDateFieldState();

  if (usesBenchmark) {
    fetchMarketCdiRate().then(() => {
      updateInvestmentPreview();
    });
  } else {
    setCdiInfoText("CDI oficial será carregado automaticamente.");
  }

  syncAutoYieldWarning();
  updateInvestmentPreview();
}

function getInvestmentPayloadFromForm() {
  let investmentType = String(getEl("boxInvestmentType")?.value || "none").toLowerCase();
  if (!ALLOWED_INVESTMENT_TYPES.has(investmentType)) investmentType = "none";

  const autoCdi = getFormAutoCdiEnabled();
  const manualCdiAnnualRate = getFormManualCdiAnnualRate();
  const effectiveCdiAnnualRate = getFormEffectiveCdiAnnualRate();
  const isActive = investmentType !== "none";

  const payload = {
    investmentType,
    autoCdi: isActive && BENCHMARK_LINKED_TYPES.has(investmentType) ? autoCdi : false,
    autoYieldToWallet: isActive ? getFormAutoYieldToWalletEnabled() : false,
    cdiAnnualRate: BENCHMARK_LINKED_TYPES.has(investmentType) ? effectiveCdiAnnualRate : 0,
    cdiPercentage: ["cdb_cdi", "lci_lca"].includes(investmentType)
      ? Math.max(round2(toNumber(getEl("boxCdiPercentage")?.value, 0)), 0)
      : 0,
    fixedAnnualRate: ["prefixado", "ipca_plus"].includes(investmentType)
      ? Math.max(round2(toNumber(getEl("boxFixedAnnualRate")?.value, 0)), 0)
      : 0,
    ipcaAnnualRate: investmentType === "ipca_plus"
      ? Math.max(round2(toNumber(getEl("boxIpcaAnnualRate")?.value, 4.5)), 0)
      : 0,
    spreadAnnualRate: investmentType === "tesouro_selic"
      ? round2(toNumber(getEl("boxSpreadAnnualRate")?.value, 0))
      : 0,
    customAnnualRate: investmentType === "renda_variavel"
      ? Math.max(round2(toNumber(getEl("boxCustomAnnualRate")?.value, 0)), 0)
      : 0,
    liquidityType: getEl("boxLiquidityType")?.value || "daily",
    irExempt: ALWAYS_IR_EXEMPT_TYPES.has(investmentType)
      ? true
      : ["cdb_cdi", "tesouro_selic"].includes(investmentType)
        ? false
        : Boolean(getEl("boxIrExempt")?.checked),
    manualCdiAnnualRate,
  };

  if (payload.investmentType === "none") {
    payload.autoCdi = false;
    payload.autoYieldToWallet = false;
    payload.cdiAnnualRate = 0;
    payload.cdiPercentage = 0;
    payload.manualCdiAnnualRate = 0;
  }

  return payload;
}

function validateInvestmentPayload(payload) {
  if (payload.investmentType === "none") return null;

  if (["cdb_cdi", "lci_lca"].includes(payload.investmentType)) {
    if (!payload.cdiPercentage || payload.cdiPercentage <= 0) {
      return "Informe o percentual do CDI";
    }
    if (!payload.autoCdi && (!payload.manualCdiAnnualRate || payload.manualCdiAnnualRate <= 0)) {
      return "Informe a taxa CDI anual (%) no modo manual";
    }
    return null;
  }

  if (["tesouro_selic", "poupanca"].includes(payload.investmentType)) {
    if (!payload.autoCdi && (!payload.manualCdiAnnualRate || payload.manualCdiAnnualRate <= 0)) {
      return "Informe a taxa Selic/CDI anual (%) no modo manual";
    }
    return null;
  }

  if (payload.investmentType === "prefixado" && (!payload.fixedAnnualRate || payload.fixedAnnualRate <= 0)) {
    return "Informe a taxa prefixada anual (%)";
  }

  if (payload.investmentType === "ipca_plus" && (!payload.fixedAnnualRate || payload.fixedAnnualRate <= 0)) {
    return "Informe a taxa real acima do IPCA (%)";
  }

  return null;
}

function updateInvestmentPreview() {
  const previewEl = getEl("boxYieldPreview");
  const previewNetEl = getEl("boxYieldNetPreview");
  const annualEl = getEl("boxEffectiveAnnualPreview");
  const taxBadgeEl = getEl("boxTaxRegimeBadge");

  if (!previewEl || !annualEl) return;

  const editingId = String(getEl("boxId")?.value || "").trim();
  if (!editingId) {
    investmentPreviewBaseValue = Math.max(toNumber(getEl("boxInitialValue")?.value, 0), 0);
  }

  const investment = getInvestmentPayloadFromForm();
  const effectiveAnnual = getEffectiveAnnualRate(investment);
  const estimatedDailyGross = getEstimatedDailyYield(investmentPreviewBaseValue, effectiveAnnual);
  const estimatedDailyNet = investment.irExempt
    ? estimatedDailyGross
    : round2(estimatedDailyGross * 0.775);

  previewEl.textContent = moneyBR(estimatedDailyGross);
  if (previewNetEl) previewNetEl.textContent = moneyBR(estimatedDailyNet);
  annualEl.textContent = effectiveAnnual > 0 ? percentBR(effectiveAnnual) : percentBR(0);

  if (taxBadgeEl) {
    taxBadgeEl.textContent = investment.irExempt ? "Isento de IR" : "IR regressivo (22,5% → 15%)";
    taxBadgeEl.className = investment.irExempt
      ? "badge text-bg-success"
      : "badge text-bg-secondary";
  }
}

function resetBoxForm() {
  getEl("boxId").value = "";
  getEl("boxName").value = "";
  getEl("boxInitialValue").value = "";
  getEl("boxGoalAmount").value = "";
  getEl("boxInitialValue").disabled = false;
  getEl("boxApplicationDate").value = todayYmd();
  getEl("boxApplicationDate").max = todayYmd();
  getEl("boxApplicationDate").disabled = false;
  window.MFDatePicker?.sync("boxApplicationDate");
  getEl("boxIsEmergency").checked = false;

  getEl("boxInvestmentType").value = "none";
  getEl("boxAutoCdi").checked = true;
  getEl("boxAutoYieldToWallet").checked = true;
  getEl("boxCdiAnnualRate").value = "";
  getEl("boxCdiPercentage").value = "100";
  if (getEl("boxSpreadAnnualRate")) getEl("boxSpreadAnnualRate").value = "0.10";
  if (getEl("boxIpcaAnnualRate")) getEl("boxIpcaAnnualRate").value = "4.50";
  if (getEl("boxFixedAnnualRate")) getEl("boxFixedAnnualRate").value = "13.00";
  if (getEl("boxCustomAnnualRate")) getEl("boxCustomAnnualRate").value = "0";
  if (getEl("boxLiquidityType")) getEl("boxLiquidityType").value = "daily";
  if (getEl("boxIrExempt")) getEl("boxIrExempt").checked = false;

  investmentPreviewBaseValue = 0;
  setCdiInfoText("CDI oficial será carregado automaticamente.");
  syncInvestmentFields();
}

function openCreateModal() {
  resetBoxForm();
  getEl("boxModalTitle").innerHTML = `
    <i class="fa-solid fa-piggy-bank text-primary me-2"></i>Nova Caixinha
  `;
  openModal("boxModal");
}

function openEditModal(id) {
  const box = boxesCache.find((b) => b._id === id);
  if (!box) return;

  const investment = normalizeInvestment(box);

  resetBoxForm();
  getEl("boxId").value = box._id;
  getEl("boxName").value = box.name || "";
  getEl("boxIsEmergency").checked = !!box.isEmergency;
  getEl("boxInitialValue").value = "";
  const goalInput = getEl("boxGoalAmount");
  const normalizedGoal = Math.max(round2(toNumber(box.goalAmount, 0)), 0);
  if (typeof setMoneyInputValue === "function") {
    setMoneyInputValue(goalInput, normalizedGoal > 0 ? normalizedGoal : "", { allowEmpty: true });
  } else if (goalInput) {
    goalInput.value = normalizedGoal > 0 ? String(normalizedGoal) : "";
  }
  getEl("boxApplicationDate").value = toYmd(box.firstContributionAt || box.createdAt);
  getEl("boxApplicationDate").max = todayYmd();
  getEl("boxApplicationDate").disabled = true;
  window.MFDatePicker?.sync("boxApplicationDate");

  getEl("boxInvestmentType").value = investment.investmentType;
  getEl("boxAutoCdi").checked = BENCHMARK_LINKED_TYPES.has(investment.investmentType)
    ? !!investment.autoCdi
    : true;
  getEl("boxAutoYieldToWallet").checked =
    investment.investmentType !== "none" ? toBoolean(box.autoYieldToWallet, true) : true;
  getEl("boxCdiAnnualRate").value =
    BENCHMARK_LINKED_TYPES.has(investment.investmentType) && !investment.autoCdi && investment.cdiAnnualRate > 0
      ? String(investment.cdiAnnualRate)
      : "";
  getEl("boxCdiPercentage").value = investment.cdiPercentage > 0 ? String(investment.cdiPercentage) : "100";
  if (getEl("boxSpreadAnnualRate")) getEl("boxSpreadAnnualRate").value = String(investment.spreadAnnualRate || 0);
  if (getEl("boxIpcaAnnualRate")) getEl("boxIpcaAnnualRate").value = String(investment.ipcaAnnualRate || 4.5);
  if (getEl("boxFixedAnnualRate")) getEl("boxFixedAnnualRate").value = String(investment.fixedAnnualRate || 0);
  if (getEl("boxCustomAnnualRate")) getEl("boxCustomAnnualRate").value = String(investment.customAnnualRate || 0);
  if (getEl("boxLiquidityType")) getEl("boxLiquidityType").value = investment.liquidityType || "daily";
  if (getEl("boxIrExempt")) getEl("boxIrExempt").checked = !!investment.irExempt;

  investmentPreviewBaseValue = Math.max(toNumber(box.currentValue, 0), 0);

  getEl("boxModalTitle").innerHTML = `
    <i class="fa-solid fa-pen text-primary me-2"></i>Editar Caixinha
  `;

  if (BENCHMARK_LINKED_TYPES.has(investment.investmentType) && investment.autoCdi && investment.cdiAnnualRate > 0) {
    setCdiInfoText(`Taxa atual registrada: ${percentBR(investment.cdiAnnualRate)}`);
  }

  syncInvestmentFields();
  openModal("boxModal");
}

async function saveBox() {
  const id = getEl("boxId").value.trim();
  const name = getEl("boxName").value.trim();
  const isEmergency = getEl("boxIsEmergency").checked;
  const initialValue = toNumber(getEl("boxInitialValue").value, 0);
  const goalAmount = Math.max(round2(toNumber(getEl("boxGoalAmount")?.value, 0)), 0);
  const applicationDate = String(getEl("boxApplicationDate")?.value || "").trim();
  const investmentPayload = getInvestmentPayloadFromForm();
  const { manualCdiAnnualRate, ...apiInvestmentPayload } = investmentPayload;

  if (!name) {
    showAlert("Informe o nome da caixinha", "warning", "triangle-exclamation");
    return;
  }

  const investmentError = validateInvestmentPayload(investmentPayload);
  if (investmentError) {
    showAlert(investmentError, "warning", "triangle-exclamation");
    return;
  }

  if (initialValue < 0) {
    showAlert("Valor inicial não pode ser negativo", "warning", "triangle-exclamation");
    return;
  }

  const btn = getEl("saveBoxBtn");
  setLoading(btn, true);

  try {
    if (!id) {
      const newBoxPayload = {
        name,
        isEmergency,
        goalAmount,
        initialValue: Math.max(round2(toNumber(initialValue, 0)), 0),
        applicationDate: applicationDate || todayYmd(),
        ...apiInvestmentPayload,
      };

      await apiFetch("/boxes", "POST", newBoxPayload);
      showAlert("Caixinha criada com sucesso", "success", "check-circle");
    } else {
      await apiFetch(`/boxes/${id}`, "PUT", {
        name,
        isEmergency,
        goalAmount,
        ...apiInvestmentPayload,
      });
      showAlert("Caixinha atualizada", "success", "check-circle");
    }

    closeModal("boxModal");
    await fetchBoxes();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

/* ========= Extrato da Caixinha ========= */

let activeBoxHistoryState = {
  boxName: "Caixinha",
  allItems: [],
  filter: "all",
};

function csvSafeCellBox(val) {
  const str = String(val ?? "").replace(/"/g, '""');
  const guarded = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${guarded}"`;
}

function renderBoxHistoryItems() {
  const listEl = getEl("boxHistoryList");
  const emptyEl = getEl("boxHistoryEmpty");
  if (!listEl) return;

  const filter = activeBoxHistoryState.filter;
  const filtered = activeBoxHistoryState.allItems.filter((tx) =>
    filter === "all" ? true : tx.type === filter
  );

  if (!filtered.length) {
    listEl.innerHTML = "";
    if (emptyEl) emptyEl.classList.remove("d-none");
    return;
  }

  if (emptyEl) emptyEl.classList.add("d-none");

  const typeMeta = {
    in: { label: "Depósito", sign: "+", icon: "fa-circle-plus text-success" },
    out: { label: "Retirada", sign: "-", icon: "fa-circle-minus text-danger" },
    yield: { label: "Rendimento", sign: "+", icon: "fa-chart-line text-info" },
  };

  listEl.innerHTML = filtered
    .map((tx) => {
      const meta = typeMeta[tx.type] || typeMeta.in;
      const dateLabel = formatDateBR(tx.date || tx.createdAt);
      const extraDetails =
        tx.type === "yield" && tx.grossValue !== null && tx.grossValue !== undefined
          ? `<div class="small text-muted mf-money-blur">Bruto: ${moneyBR(tx.grossValue)} · IR (${((tx.irRate || 0) * 100).toFixed(1)}%): ${moneyBR(tx.irTax || 0)}</div>`
          : "";
      const balanceAfterHtml =
        tx.balanceAfter !== null && tx.balanceAfter !== undefined
          ? `<div class="mf-stmt-balance-after mf-money-blur">Saldo após: ${moneyBR(tx.balanceAfter)}</div>`
          : "";

      return `
        <li class="list-group-item bg-transparent d-flex justify-content-between align-items-center gap-3 px-0">
          <div class="d-flex align-items-center gap-2">
            <i class="fa-solid ${meta.icon}"></i>
            <div>
              <div class="fw-semibold">${meta.label}</div>
              <div class="small text-muted">${escapeHtml(dateLabel)}</div>
              ${extraDetails}
            </div>
          </div>
          <div class="text-end">
            <div class="fw-bold font-monospace mf-money-blur ${tx.type === "out" ? "text-danger" : "text-success"}">${meta.sign} ${moneyBR(tx.value)}</div>
            ${balanceAfterHtml}
          </div>
        </li>
      `;
    })
    .join("");
}

function exportBoxHistoryCsv() {
  const items = activeBoxHistoryState.allItems;
  if (!items.length) return;

  const typeLabels = { in: "Depósito", out: "Retirada", yield: "Rendimento" };
  const headers = ["Data", "Tipo", "Valor (R$)", "Bruto (R$)", "IR (R$)", "Saldo Após (R$)"];
  const rows = items.map((tx) => [
    formatDateBR(tx.date || tx.createdAt),
    typeLabels[tx.type] || tx.type,
    Number(tx.value || 0).toFixed(2).replace(".", ","),
    tx.grossValue !== null && tx.grossValue !== undefined
      ? Number(tx.grossValue).toFixed(2).replace(".", ",")
      : "",
    tx.irTax !== null && tx.irTax !== undefined
      ? Number(tx.irTax).toFixed(2).replace(".", ",")
      : "",
    tx.balanceAfter !== null && tx.balanceAfter !== undefined
      ? Number(tx.balanceAfter).toFixed(2).replace(".", ",")
      : "",
  ]);

  const csv = [headers, ...rows]
    .map((cols) => cols.map(csvSafeCellBox).join(";"))
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const slug = String(activeBoxHistoryState.boxName || "caixinha")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  a.href = url;
  a.download = `extrato-${slug || "caixinha"}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function openBoxHistoryModal(id) {
  const box = boxesCache.find((b) => b._id === id);
  const nameEl = getEl("boxHistoryName");
  const subtitleEl = getEl("boxHistorySubtitle");
  const countEl = getEl("boxHistoryCount");
  const listEl = getEl("boxHistoryList");
  const emptyEl = getEl("boxHistoryEmpty");
  const exportBtn = getEl("exportBoxHistoryCsvBtn");

  activeBoxHistoryState = {
    boxName: box?.name || "Caixinha",
    allItems: [],
    filter: "all",
  };

  document.querySelectorAll("#boxHistoryFilters .mf-stmt-filter-btn").forEach((b) => {
    b.classList.toggle("is-active", b.dataset.stmtFilter === "all");
  });

  if (nameEl) nameEl.textContent = box?.name || "Caixinha";
  if (subtitleEl) subtitleEl.textContent = "Carregando movimentações...";
  if (countEl) countEl.textContent = "...";
  if (exportBtn) exportBtn.disabled = true;
  if (listEl) {
    if (window.MFSkeleton) {
      window.MFSkeleton.listRows(listEl, { count: 4, showIcon: true, showRight: true });
    } else {
      listEl.innerHTML = "";
    }
  }
  if (emptyEl) emptyEl.classList.add("d-none");

  openModal("boxHistoryModal");

  try {
    const data = await apiFetch(`/boxes/${encodeURIComponent(id)}/transactions?limit=200`);
    const items = Array.isArray(data?.transactions) ? data.transactions : [];
    const total = Number(data?.pagination?.total ?? items.length);
    const summary = data?.summary || {};
    const currentVal = data?.box?.currentValue ?? box?.currentValue ?? 0;

    activeBoxHistoryState.allItems = items;

    if (subtitleEl) subtitleEl.textContent = `Saldo atual: ${moneyBR(currentVal)}`;
    if (countEl) countEl.textContent = `${total} registro${total === 1 ? "" : "s"}`;
    if (getEl("boxStmtDeposited")) getEl("boxStmtDeposited").textContent = moneyBR(summary.totalDeposited || 0);
    if (getEl("boxStmtWithdrawn")) getEl("boxStmtWithdrawn").textContent = moneyBR(summary.totalWithdrawn || 0);
    if (getEl("boxStmtYield")) getEl("boxStmtYield").textContent = moneyBR(summary.totalYieldNet || 0);
    if (getEl("boxStmtBalance")) getEl("boxStmtBalance").textContent = moneyBR(currentVal);

    const counts = summary.counts || { all: items.length, in: 0, out: 0, yield: 0 };
    const filterLabels = {
      all: `Todos (${counts.all ?? items.length})`,
      in: `Depósitos (${counts.in ?? 0})`,
      out: `Retiradas (${counts.out ?? 0})`,
      yield: `Rendimentos (${counts.yield ?? 0})`,
    };
    document.querySelectorAll("#boxHistoryFilters .mf-stmt-filter-btn").forEach((btn) => {
      const k = btn.dataset.stmtFilter;
      if (filterLabels[k]) btn.textContent = filterLabels[k];
    });

    if (exportBtn) exportBtn.disabled = items.length === 0;

    renderBoxHistoryItems();
  } catch (err) {
    console.error(err);
    if (subtitleEl) subtitleEl.textContent = "Não foi possível carregar o extrato.";
  }
}

/* ========= Movimentar ========= */

function openMoveModal(id, type) {
  const box = boxesCache.find((b) => b._id === id);
  if (!box) return;

  getEl("moveBoxId").value = id;
  getEl("moveType").value = type;
  getEl("moveValue").value = "";
  const syncWalletEl = getEl("moveSyncWallet");
  if (syncWalletEl) syncWalletEl.checked = false;

  getEl("moveBoxName").textContent = box.name || "";

  getEl("moveModalTitle").innerHTML =
    type === "in"
      ? `<i class="fa-solid fa-circle-plus text-success me-2"></i>Depositar`
      : `<i class="fa-solid fa-circle-minus text-danger me-2"></i>Retirar`;

  openModal("moveModal");
}

async function confirmMove() {
  const id = getEl("moveBoxId").value.trim();
  const type = getEl("moveType").value.trim();
  const value = toNumber(getEl("moveValue").value, 0);
  const syncWallet = Boolean(getEl("moveSyncWallet")?.checked);

  if (!id || (type !== "in" && type !== "out")) return;

  if (!value || value <= 0) {
    showAlert("Informe um valor válido", "warning", "triangle-exclamation");
    return;
  }

  const btn = getEl("confirmMoveBtn");
  setLoading(btn, true);

  try {
    await apiFetch(`/boxes/${id}/move`, "POST", { type, value, syncWallet });
    showAlert(type === "in" ? "Depósito realizado" : "Retirada realizada", "success", "check-circle");

    closeModal("moveModal");
    await fetchBoxes();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

/* ========= Excluir ========= */

function openDeleteModal(id) {
  getEl("deleteBoxId").value = id;
  openModal("deleteConfirmModal");
}

async function confirmDelete() {
  const id = getEl("deleteBoxId").value.trim();
  if (!id) return;

  const btn = getEl("confirmDeleteBtn");
  setLoading(btn, true);

  try {
    await apiFetch(`/boxes/${id}`, "DELETE");
    showAlert("Caixinha excluída", "success", "check-circle");

    closeModal("deleteConfirmModal");
    await fetchBoxes();
  } catch (err) {
    console.error(err);
  } finally {
    setLoading(btn, false);
  }
}

/* ========= Init ========= */

document.addEventListener("DOMContentLoaded", () => {
  const newBtn = getEl("newBoxBtn");
  if (newBtn) newBtn.addEventListener("click", openCreateModal);

  const emptyBtn = getEl("emptyCreateBtn");
  if (emptyBtn) emptyBtn.addEventListener("click", openCreateModal);

  const saveBtn = getEl("saveBoxBtn");
  if (saveBtn) saveBtn.addEventListener("click", saveBox);

  const moveBtn = getEl("confirmMoveBtn");
  if (moveBtn) moveBtn.addEventListener("click", confirmMove);

  const delBtn = getEl("confirmDeleteBtn");
  if (delBtn) delBtn.addEventListener("click", confirmDelete);

  const exportHistoryBtn = getEl("exportBoxHistoryCsvBtn");
  if (exportHistoryBtn) exportHistoryBtn.addEventListener("click", exportBoxHistoryCsv);

  document.querySelectorAll("#boxHistoryFilters .mf-stmt-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeBoxHistoryState.filter = btn.dataset.stmtFilter || "all";
      document.querySelectorAll("#boxHistoryFilters .mf-stmt-filter-btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      renderBoxHistoryItems();
    });
  });

  const investmentTypeInput = getEl("boxInvestmentType");
  if (investmentTypeInput) investmentTypeInput.addEventListener("change", syncInvestmentFields);

  const autoCdiInput = getEl("boxAutoCdi");
  if (autoCdiInput) {
    autoCdiInput.addEventListener("change", () => {
      updateManualCdiFieldState();
      updateInvestmentPreview();
      if (autoCdiInput.checked) {
        fetchMarketCdiRate({ forceRefresh: false }).then(updateInvestmentPreview);
      }
    });
  }

  const autoYieldInput = getEl("boxAutoYieldToWallet");
  if (autoYieldInput) autoYieldInput.addEventListener("change", syncAutoYieldWarning);

  const irExemptInput = getEl("boxIrExempt");
  if (irExemptInput) irExemptInput.addEventListener("change", updateInvestmentPreview);

  [
    "boxCdiAnnualRate",
    "boxCdiPercentage",
    "boxSpreadAnnualRate",
    "boxIpcaAnnualRate",
    "boxFixedAnnualRate",
    "boxCustomAnnualRate",
  ].forEach((id) => {
    const el = getEl(id);
    if (!el) return;
    el.addEventListener("input", updateInvestmentPreview);
    el.addEventListener("change", updateInvestmentPreview);
  });

  const initialInput = getEl("boxInitialValue");
  if (initialInput) {
    initialInput.addEventListener("input", updateInvestmentPreview);
    initialInput.addEventListener("change", updateInvestmentPreview);
  }

  const refreshCdiBtn = getEl("boxRefreshCdiBtn");
  if (refreshCdiBtn) {
    refreshCdiBtn.addEventListener("click", async () => {
      const originalHtml = refreshCdiBtn.innerHTML;
      refreshCdiBtn.disabled = true;
      refreshCdiBtn.innerHTML = `<span class="spinner-border spinner-border-sm"></span>`;
      await fetchMarketCdiRate({ forceRefresh: true });
      updateInvestmentPreview();
      refreshCdiBtn.disabled = false;
      refreshCdiBtn.innerHTML = originalHtml;
    });
  }

  syncInvestmentFields();
  fetchMarketCdiRate({ forceRefresh: false }).then(updateInvestmentPreview);
  fetchBoxes();
});
