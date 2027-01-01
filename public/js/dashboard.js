let monthlyEconomyChart = null;
let activeExpandedChart = null;
let chartExpandersBound = false;
const chartExpanderButtons = new WeakMap();
let dashboardMobileCarouselResizeBound = false;
const DASHBOARD_LAYOUT_LIMIT = 3;
let overviewStageChart = null;
let overviewStageMode = "evolution";
const overviewHiddenSeries = new Set();
let dashboardOverviewSnapshot = null;
let overviewKpiAnimFrame = 0;
let overviewChartRenderTimer = 0;
let dashboardFinancialSettings = {
  savingsGoalPercent: 20,
  monthlySpendingLimit: 0,
  balanceConfig: {
    includeWalletTransactions: true,
    includeCash: true,
    includeAssets: false,
    includeBoxes: false,
    includeOpenFinance: false,
    excludedOpenFinanceAccountIds: [],
    initialAdjustment: 0,
  },
};
let dashboardBalanceBreakdown = {
  walletBalance: 0,
  cashTotal: 0,
  assetsTotal: 0,
  boxesTotal: 0,
  openFinanceTotal: 0,
  initialAdjustment: 0,
  adjustmentsTotal: 0,
};
let dashboardPatrimonyItems = [];
let dashboardBankAccounts = [];
let dashboardCategoryMap = new Map();
const SPENDING_PROFILE_GROUP_LABELS = {
  fixed: "Fixo",
  variable: "Vari\u00e1vel",
  planned: "Previsto",
  unexpected: "Imprevisto",
};
let spendingProfileGroupModal = null;
const spendingProfileState = {
  month: 0,
  year: 0,
  formatMoney: null,
  groups: {
    fixed: [],
    variable: [],
    planned: [],
    unexpected: [],
  },
};

document.addEventListener("DOMContentLoaded", () => {
  checkAuth();
  initTheme();
  initFilter();
  bindUI();
  bindEconomyGoalModal();
  bindBalanceConfigModal();
  bindOverviewStage();
  applyDefaultFilter();
  bindInviteModal();
  initChartExpanders();
  bindDashboardMobileCarouselResize();
  bindSpendingProfileGroupActions();
  bindSpendingProfileGroupModalState();
});

function isMobileChartViewport() {
 return window.matchMedia("(max-width: 991.98px)").matches;
}

function shouldRotateExpandedChartOnMobile() {
  return (
    isMobileChartViewport() &&
    window.matchMedia("(orientation: portrait)").matches
  );
}

function getChartInstanceFromContainer(container) {
  if (!container || typeof Chart === "undefined") return null;
  const canvas = container.querySelector("canvas");
  if (!canvas || typeof Chart.getChart !== "function") return null;
  return Chart.getChart(canvas) || null;
}

function resizeChartInContainer(container) {
  const chart = getChartInstanceFromContainer(container);
  if (!chart) return;

  try {
    chart.resize();
    chart.update("none");
  } catch {
    try {
      chart.resize();
    } catch {
      // noop
    }
  }
}

function resizeExpandedChartSoon(container) {
  if (!container) return;
  [40, 180, 320].forEach((delay) => {
    setTimeout(() => resizeChartInContainer(container), delay);
  });
}

function syncChartExpandButton(button, isExpanded) {
  if (!button) return;
  const title = button.dataset.chartTitle || "gráfico";
  button.innerHTML = isExpanded
    ? '<i class="fa-solid fa-down-left-and-up-right-to-center"></i>'
    : '<i class="fa-solid fa-up-right-and-down-left-from-center"></i>';
  button.setAttribute(
    "aria-label",
    isExpanded ? `Reduzir ${title}` : `Expandir ${title}`
  );
  button.setAttribute("title", isExpanded ? `Reduzir ${title}` : `Expandir ${title}`);
}

function applyExpandedChartClasses(container, isExpanded) {
  if (!container) return;

  container.classList.toggle("is-chart-expanded", isExpanded);
  container.classList.toggle(
    "is-chart-expanded-mobile-rotate",
    isExpanded && shouldRotateExpandedChartOnMobile()
  );

  const button = chartExpanderButtons.get(container);
  if (button) {
    button.classList.toggle("is-active", isExpanded);
    syncChartExpandButton(button, isExpanded);
  }

  const keepBodyLocked =
    isExpanded ||
    !!document.fullscreenElement ||
    (activeExpandedChart && activeExpandedChart.classList.contains("is-chart-expanded"));
  document.body.classList.toggle("chart-expanded-open", keepBodyLocked);
}

async function lockLandscapeOnMobileIfPossible() {
  if (!isMobileChartViewport()) return;
  if (!screen.orientation || typeof screen.orientation.lock !== "function") return;
  try {
    await screen.orientation.lock("landscape");
  } catch {
    // fallback css handles portrait lock limitations
  }
}

function unlockLandscapeIfPossible() {
  if (!screen.orientation || typeof screen.orientation.unlock !== "function") return;
  try {
    screen.orientation.unlock();
  } catch {
    // noop
  }
}

async function openExpandedChart(container) {
  if (!container) return;

  if (activeExpandedChart && activeExpandedChart !== container) {
    await closeExpandedChart(activeExpandedChart);
  }

  activeExpandedChart = container;
  applyExpandedChartClasses(container, true);

  if (!document.fullscreenElement && typeof container.requestFullscreen === "function") {
    try {
      await container.requestFullscreen({ navigationUI: "hide" });
    } catch {
      // sem fullscreen, segue com fallback por css
    }
  }

  await lockLandscapeOnMobileIfPossible();
  resizeExpandedChartSoon(container);
}

async function closeExpandedChart(container = activeExpandedChart) {
  if (!container) return;

  if (document.fullscreenElement === container && typeof document.exitFullscreen === "function") {
    try {
      await document.exitFullscreen();
    } catch {
      // noop
    }
  }

  applyExpandedChartClasses(container, false);
  if (activeExpandedChart === container) activeExpandedChart = null;
  unlockLandscapeIfPossible();
  resizeExpandedChartSoon(container);
}

async function toggleExpandedChart(container) {
  if (!container) return;
  const isExpanded = container.classList.contains("is-chart-expanded");
  if (isExpanded) {
    await closeExpandedChart(container);
    return;
  }
  await openExpandedChart(container);
}

function createChartExpandButton(container) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chart-expand-btn";
  button.dataset.chartTitle = container.dataset.chartTitle || "grafico";
  syncChartExpandButton(button, false);
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await toggleExpandedChart(container);
  });
  return button;
}

function updateChartExpandersAvailability() {
  const containers = Array.from(document.querySelectorAll(".chart-expandable"));
  if (!containers.length) return;

  containers.forEach((container) => {
    const button =
      chartExpanderButtons.get(container) ||
      container.querySelector(".chart-expand-btn");
    if (!button) return;

    const hasChart = !!getChartInstanceFromContainer(container);

    let shouldShowByContext = true;
    const expandWhen = String(container.dataset.expandWhen || "").trim();
    if (expandWhen === "flow-range-not-current") {
      const rangeSelect = document.getElementById("incomeExpenseFlowRange");
      const currentRange = String(rangeSelect?.value || "").trim().toLowerCase();
      shouldShowByContext = currentRange !== "current_month";
    }

    const canExpand = hasChart && shouldShowByContext;
    button.classList.toggle("d-none", !canExpand);
    button.disabled = !canExpand;
    button.setAttribute("aria-hidden", canExpand ? "false" : "true");

    if (!canExpand && activeExpandedChart === container) {
      closeExpandedChart(container);
    }
  });
}

function bindChartExpandGlobalListeners() {
  if (chartExpandersBound) return;
  chartExpandersBound = true;

  document.addEventListener("keydown", async (event) => {
    if (event.key !== "Escape") return;
    if (!activeExpandedChart) return;
    await closeExpandedChart(activeExpandedChart);
  });

  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement) return;
    if (!activeExpandedChart) {
      document.body.classList.remove("chart-expanded-open");
      unlockLandscapeIfPossible();
      return;
    }

    const chart = activeExpandedChart;
    applyExpandedChartClasses(chart, false);
    activeExpandedChart = null;
    unlockLandscapeIfPossible();
    resizeExpandedChartSoon(chart);
  });

  window.addEventListener("resize", () => {
    if (!activeExpandedChart) return;
    activeExpandedChart.classList.toggle(
      "is-chart-expanded-mobile-rotate",
      shouldRotateExpandedChartOnMobile()
    );
    resizeExpandedChartSoon(activeExpandedChart);
  });
}

function initChartExpanders() {
  const containers = Array.from(document.querySelectorAll(".chart-expandable"));
  if (!containers.length) return;

  containers.forEach((container) => {
    if (container.dataset.chartExpandReady === "1") return;
    container.dataset.chartExpandReady = "1";

    let button = container.querySelector(".chart-expand-btn");
    if (!button) {
      button = createChartExpandButton(container);
      container.appendChild(button);
    } else {
      button.dataset.chartTitle = container.dataset.chartTitle || "grafico";
      syncChartExpandButton(button, false);
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        event.stopPropagation();
        await toggleExpandedChart(container);
      });
    }

    chartExpanderButtons.set(container, button);
  });

  bindChartExpandGlobalListeners();
  updateChartExpandersAvailability();
}

window.updateChartExpandersAvailability = updateChartExpandersAvailability;

function isMobileDashboardViewport() {
 return window.matchMedia("(max-width: 991.98px)").matches;
}

function setDashboardCarouselActive(container, items, dots, index) {
  const safeIndex = Math.max(0, Math.min(index, items.length - 1));
  container.dataset.carouselIndex = String(safeIndex);

  items.forEach((item, itemIndex) => {
    item.classList.toggle("is-active-slide", itemIndex === safeIndex);
  });

  dots.forEach((dot, dotIndex) => {
    const isActive = dotIndex === safeIndex;
    dot.classList.toggle("is-active", isActive);
    dot.setAttribute("aria-selected", isActive ? "true" : "false");
  });
}

function getDashboardCarouselClosestIndex(container, items) {
  if (!items.length) return 0;
  const centerX = container.scrollLeft + (container.clientWidth / 2);
  let closestIndex = 0;
  let closestDistance = Number.POSITIVE_INFINITY;

  items.forEach((item, index) => {
    const itemCenter = item.offsetLeft + (item.offsetWidth / 2);
    const distance = Math.abs(itemCenter - centerX);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  });

  return closestIndex;
}

function scrollDashboardCarouselTo(container, items, dots, index) {
  if (!items.length) return;
  const total = items.length;
  const normalizedIndex = ((index % total) + total) % total;
  const target = items[normalizedIndex];
  if (!target) return;

  setDashboardCarouselActive(container, items, dots, normalizedIndex);
  const targetLeft = target.offsetLeft - container.offsetLeft;
  container.scrollTo({
    left: targetLeft,
    behavior: "smooth"
  });
}

function setupDashboardSectionMobileCarousel(sectionId, sourceCount) {
  const container = document.getElementById(sectionId);
  if (!container) return false;

  const controlsId = `${sectionId}MobileCarouselControls`;
  const oldControls = document.getElementById(controlsId);
  if (oldControls) oldControls.remove();

  let items = Array.from(container.children).filter((child) =>
    child?.classList?.contains("dashboard-layout-item")
  );
  if (!items.length) {
    items = Array.from(container.querySelectorAll(".dashboard-layout-item"));
  }
  items.forEach((item) => item.classList.remove("is-active-slide"));
  container.classList.remove("dashboard-mobile-carousel");
  container.onscroll = null;
  container.dataset.carouselIndex = "0";

  const shouldEnable =
    isMobileDashboardViewport() &&
    toNumber(sourceCount, items.length) > 1 &&
    items.length > 1;

  if (!shouldEnable) return false;

  container.classList.add("dashboard-mobile-carousel");

  const controls = document.createElement("div");
  controls.id = controlsId;
  controls.className = "dashboard-mobile-carousel-controls";
  controls.innerHTML = `
    <button type="button" class="dashboard-mobile-carousel-nav" data-dir="-1" aria-label="Item anterior">
      <i class="fa-solid fa-chevron-left"></i>
    </button>
    <div class="dashboard-mobile-carousel-dots" role="tablist" aria-label="Navegação do carrossel"></div>
    <button type="button" class="dashboard-mobile-carousel-nav" data-dir="1" aria-label="Próximo item">
      <i class="fa-solid fa-chevron-right"></i>
    </button>
  `;

  container.insertAdjacentElement("afterend", controls);

  const dotsWrap = controls.querySelector(".dashboard-mobile-carousel-dots");
  const dots = items.map((_, index) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "dashboard-mobile-carousel-dot";
    dot.setAttribute("aria-label", `Ver item ${index + 1}`);
    dot.setAttribute("role", "tab");
    dot.addEventListener("click", () => {
      scrollDashboardCarouselTo(container, items, dots, index);
    });
    dotsWrap.appendChild(dot);
    return dot;
  });

  controls.querySelectorAll(".dashboard-mobile-carousel-nav").forEach((button) => {
    button.addEventListener("click", () => {
      const direction = Number(button.dataset.dir || "0");
      const currentIndex = Math.max(
        0,
        Math.min(
          toNumber(container.dataset.carouselIndex, 0),
          items.length - 1
        )
      );
      scrollDashboardCarouselTo(container, items, dots, currentIndex + direction);
    });
  });

  let scrollRafId = 0;
  container.onscroll = () => {
    if (scrollRafId) cancelAnimationFrame(scrollRafId);
    scrollRafId = requestAnimationFrame(() => {
      const closestIndex = getDashboardCarouselClosestIndex(container, items);
      setDashboardCarouselActive(container, items, dots, closestIndex);
      scrollRafId = 0;
    });
  };

  setDashboardCarouselActive(container, items, dots, 0);
  return true;
}

function bindDashboardMobileCarouselResize() {
  if (dashboardMobileCarouselResizeBound) return;
  dashboardMobileCarouselResizeBound = true;

  let resizeTimeout = null;
  window.addEventListener("resize", () => {
    if (resizeTimeout) clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
      const boxesEl = document.getElementById("boxes");
      const accountsEl = document.getElementById("accounts");
      if (boxesEl) {
        setupDashboardSectionMobileCarousel(
          "boxes",
          toNumber(boxesEl.dataset.sourceCount, boxesEl.children.length)
        );
      }
      if (accountsEl) {
        setupDashboardSectionMobileCarousel(
          "accounts",
          toNumber(accountsEl.dataset.sourceCount, accountsEl.children.length)
        );
      }
      resizeTimeout = null;
    }, 120);
  });
}

/* ===============================
   FILTROS
================================ */

function initFilter() {
  const monthSelect = document.getElementById("month");
  const yearSelect = document.getElementById("year");

  const now = new Date();

  const months = [
    "Janeiro", "Fevereiro", "Março", "Abril",
    "Maio", "Junho", "Julho", "Agosto",
    "Setembro", "Outubro", "Novembro", "Dezembro"
  ];

  months.forEach((name, index) => {
    const option = document.createElement("option");
    option.value = index + 1;
    option.text = name;
    if (index === now.getMonth()) option.selected = true;
    monthSelect.appendChild(option);
  });

  const currentYear = now.getFullYear();
  for (let y = currentYear - 3; y <= currentYear + 1; y++) {
    const option = document.createElement("option");
    option.value = y;
    option.text = y;
    if (y === currentYear) option.selected = true;
    yearSelect.appendChild(option);
  }
}

function applyDefaultFilter() {
  const year = document.getElementById("year").value;
  const month = document.getElementById("month").value;
  loadSummary(month, year);
  loadCharts(month, year);
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function extractArrayFromPayload(payload, preferredKeys = []) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];

  for (const key of preferredKeys) {
    if (Array.isArray(payload[key])) return payload[key];
  }

  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && typeof payload.data === "object") {
    for (const key of preferredKeys) {
      if (Array.isArray(payload.data[key])) return payload.data[key];
    }
    if (Array.isArray(payload.data.items)) return payload.data.items;
  }

  if (Array.isArray(payload.items)) return payload.items;

  for (const value of Object.values(payload)) {
    if (Array.isArray(value)) return value;
  }

  return [];
}

function extractArrayFromPayloadStrict(payload, preferredKeys = []) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];

  for (const key of preferredKeys) {
    if (Array.isArray(payload[key])) return payload[key];
  }

  if (payload.data && typeof payload.data === "object") {
    for (const key of preferredKeys) {
      if (Array.isArray(payload.data[key])) return payload.data[key];
    }
  }

  return [];
}

function round2(value) {
  const parsed = toNumber(value, 0);
  return Math.round((parsed + Number.EPSILON) * 100) / 100;
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;

  const normalized = String(value).trim().toLowerCase();
  if (["false", "0", "no", "off", "nao", "não"].includes(normalized)) return false;
  if (["true", "1", "yes", "on", "sim"].includes(normalized)) return true;
  return fallback;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getBoxYieldSnapshot(box) {
  const rawType = String(box?.investmentType || "").trim().toLowerCase();
  const hasYieldSignal =
    toNumber(box?.effectiveAnnualRate, 0) > 0 ||
    toNumber(box?.cdiAnnualRate, 0) > 0 ||
    toNumber(box?.benchmarkAnnualRate, 0) > 0 ||
    toNumber(box?.dailyGrossYield, 0) > 0 ||
    toNumber(box?.estimatedDailyGrossYield, 0) > 0 ||
    toNumber(box?.netProfit, 0) > 0 ||
    toNumber(box?.grossProfit, 0) > 0;

  const autoCdi = parseBoolean(box?.autoCdi, false);
  const YIELD_BOX_TYPES = new Set([
    "cdb_cdi",
    "lci_lca",
    "tesouro_selic",
    "poupanca",
    "prefixado",
    "ipca_plus",
    "renda_variavel",
    "cdi",
    "fixed",
  ]);
  const hasYieldType = YIELD_BOX_TYPES.has(rawType);
  const isExplicitNone = rawType === "none";
  const investmentType = isExplicitNone
    ? "none"
    : hasYieldType
      ? (rawType === "cdi" || rawType === "fixed" ? "cdb_cdi" : rawType)
      : (hasYieldSignal || autoCdi ? "cdb_cdi" : "none");

  const cdiAnnualRate = Math.max(
    round2(toNumber(box?.cdiAnnualRate ?? box?.benchmarkAnnualRate, 0)),
    0
  );
  const cdiPercentage = Math.max(
    round2(toNumber(box?.cdiPercentage ?? box?.yieldPercentage, 100)),
    0
  );

  const effectiveAnnualRateRaw =
    toNumber(box?.effectiveAnnualRate, 0) > 0
      ? toNumber(box?.effectiveAnnualRate, 0)
      : cdiAnnualRate > 0 && cdiPercentage > 0
        ? cdiAnnualRate * (cdiPercentage / 100)
        : 0;
  const effectiveAnnualRate = Math.max(round2(effectiveAnnualRateRaw), 0);

  const currentValue = Math.max(toNumber(box?.currentValue, 0), 0);
  const principalValue = Math.max(
    toNumber(box?.principalValue, currentValue),
    0
  );
  const netCurrentValue = Math.max(
    toNumber(box?.netCurrentValue, currentValue),
    0
  );

  const totalYieldRaw =
    Number.isFinite(toNumber(box?.netProfit, NaN))
      ? toNumber(box?.netProfit, 0)
      : netCurrentValue - principalValue;
  const totalYield = round2(totalYieldRaw);
  const goalAmount = Math.max(round2(toNumber(box?.goalAmount, 0)), 0);
  const goalProgressFallback = goalAmount > 0
    ? (currentValue / goalAmount) * 100
    : 0;
  const goalProgressPercent = goalAmount > 0
    ? Math.max(
      0,
      Math.min(round2(toNumber(box?.goalProgressPercent, goalProgressFallback)), 100)
    )
    : 0;
  const goalRemainingFallback = goalAmount > 0 ? goalAmount - currentValue : 0;
  const goalRemainingValue = goalAmount > 0
    ? Math.max(round2(toNumber(box?.goalRemainingValue, goalRemainingFallback)), 0)
    : 0;
  const hasGoal = goalAmount > 0;
  const goalReached = hasGoal && goalProgressPercent >= 100;

  return {
    investmentType,
    principalValue: round2(principalValue),
    currentValue: round2(currentValue),
    liquidValue: round2(netCurrentValue),
    effectiveAnnualRate,
    totalYield,
    goalAmount,
    goalProgressPercent,
    goalRemainingValue,
    hasGoal,
    goalReached,
  };
}

function getBoxIdentity(box) {
  if (box?._id) return String(box._id);
  if (box?.id) return String(box.id);
  return `${String(box?.name || "box")}::${toNumber(box?.currentValue, 0)}`;
}

function getBoxSortValue(box) {
  return Math.max(toNumber(box?.netCurrentValue, box?.currentValue), 0);
}

function getFeaturedDashboardBoxes(allBoxes) {
  const sorted = [...allBoxes].sort((a, b) => getBoxSortValue(b) - getBoxSortValue(a));
  const featured = [];

  const pushUnique = (box) => {
    if (!box) return;
    const identity = getBoxIdentity(box);
    if (featured.some((item) => getBoxIdentity(item) === identity)) return;
    featured.push(box);
  };

  if (!sorted.length) return featured;

  // 1) Caixinha de maior valor
  pushUnique(sorted[0]);

  // 2) Reserva de emergência de maior valor
  const emergency = sorted.find((box) => parseBoolean(box?.isEmergency, false));
  if (emergency) pushUnique(emergency);

  // Completa com as maiores restantes até o limite de 3
  for (const box of sorted) {
    if (featured.length >= 3) break;
    pushUnique(box);
  }

  return featured.slice(0, 3);
}

function getOrderedDashboardBoxes(allBoxes) {
  const sorted = [...allBoxes].sort((a, b) => getBoxSortValue(b) - getBoxSortValue(a));
  const ordered = [];
  const pushUnique = (box) => {
    if (!box) return;
    const identity = getBoxIdentity(box);
    if (ordered.some((item) => getBoxIdentity(item) === identity)) return;
    ordered.push(box);
  };

  getFeaturedDashboardBoxes(allBoxes).forEach(pushUnique);
  sorted.forEach(pushUnique);
  return ordered;
}

function getDashboardBoxInvestmentLabel(investmentType) {
  const labels = {
    cdb_cdi: "CDB",
    lci_lca: "LCI / LCA",
    tesouro_selic: "Tesouro Selic",
    poupanca: "Poupança",
    prefixado: "Prefixado",
    ipca_plus: "IPCA+",
    renda_variavel: "Renda variável",
  };
  return labels[String(investmentType || "").toLowerCase()] || "Rendimento";
}

function formatDashboardBoxPercent(pct, decimals = 1) {
  return `${Math.max(0, Math.min(100, Number(pct || 0))).toLocaleString("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

function renderDashboardBoxes(boxesData, formatMoney) {
  const boxes = document.getElementById("boxes");
  const boxesSection = boxes?.parentElement || null;
  const emptyBoxes = document.getElementById("emptyBoxes");
  const moreBtn = document.getElementById("seeMoreBoxesBtn");
  const newBoxBtn = document.getElementById("newBoxBtnDashboard");
  const summaryEl = document.getElementById("boxesSectionSummary");
  if (!boxes || !emptyBoxes) return;
  const list = Array.isArray(boxesData) ? boxesData : [];
  const orderedList = getOrderedDashboardBoxes(list);
  const featuredList = orderedList.slice(0, DASHBOARD_LAYOUT_LIMIT);
  boxes.innerHTML = "";
  boxes.classList.add("dashboard-limit-layout");
  boxes.dataset.layoutLimit = String(DASHBOARD_LAYOUT_LIMIT);
  boxes.dataset.sourceCount = String(orderedList.length);

  if (!featuredList.length) {
    if (boxesSection) boxesSection.classList.add("d-none");
    emptyBoxes.classList.add("d-none");
    if (moreBtn) moreBtn.classList.add("d-none");
    if (newBoxBtn) newBoxBtn.classList.add("d-none");
    if (summaryEl) {
      summaryEl.textContent = "";
      summaryEl.classList.add("d-none");
    }
    setupDashboardSectionMobileCarousel("boxes", 0);
    return;
  }

  if (boxesSection) boxesSection.classList.remove("d-none");
  emptyBoxes.classList.add("d-none");
  if (newBoxBtn) newBoxBtn.classList.remove("d-none");

  const snapshots = orderedList.map((box) => ({ box, snapshot: getBoxYieldSnapshot(box) }));
  const totalSaved = round2(snapshots.reduce((acc, item) => acc + toNumber(item.snapshot.liquidValue, 0), 0));
  const totalYieldSum = round2(snapshots.reduce((acc, item) => acc + toNumber(item.snapshot.totalYield, 0), 0));

  if (summaryEl) {
    const count = orderedList.length;
    const yieldPart =
      totalYieldSum > 0.005
        ? ` · <span class="mf-box-summary-yield mf-mono mf-money-blur">+${formatMoney(totalYieldSum)} rend.</span>`
        : "";
    summaryEl.classList.remove("d-none");
    summaryEl.innerHTML = `${count} caixinha${count === 1 ? "" : "s"} · Total guardado <strong class="mf-mono mf-money-blur">${formatMoney(totalSaved)}</strong>${yieldPart}`;
  }

  snapshots.forEach(({ box, snapshot }) => {
    const hasYield = snapshot.investmentType !== "none" && snapshot.effectiveAnnualRate > 0;
    const isEmergency = parseBoolean(box?.isEmergency, false);
    const invLabel = getDashboardBoxInvestmentLabel(snapshot.investmentType);

    const iconTone = isEmergency ? "is-emergency" : (hasYield ? "is-yield" : "is-plain");
    const iconClass = isEmergency ? "fa-shield-heart" : (hasYield ? "fa-chart-line" : "fa-piggy-bank");

    const subtitleText = isEmergency
      ? (hasYield ? `Reserva de emergência · ${invLabel}` : "Reserva de emergência")
      : (hasYield ? `Rendimento · ${invLabel}` : "Caixinha simples");

    const rateText = `${Number(snapshot.effectiveAnnualRate || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}% a.a.`;

    let rightBadgeHtml = "";
    if (snapshot.goalReached) {
      rightBadgeHtml = '<span class="mf-box-badge is-done">Meta atingida</span>';
    } else if (hasYield) {
      rightBadgeHtml = `<span class="mf-box-badge is-yield mf-mono">${escapeHtml(rateText)}</span>`;
    } else if (snapshot.hasGoal) {
      rightBadgeHtml = `<span class="mf-box-badge is-neutral mf-mono">${formatDashboardBoxPercent(snapshot.goalProgressPercent, 1)}</span>`;
    } else if (isEmergency) {
      rightBadgeHtml = '<span class="mf-box-badge is-emergency">Emergência</span>';
    }

    const heroSuffix = hasYield ? "líquido" : "guardado";

    let goalBlockHtml = "";
    if (snapshot.hasGoal) {
      const pct = Math.max(0, Math.min(100, Number(snapshot.goalProgressPercent || 0)));
      const pctLabel = formatDashboardBoxPercent(pct, 1);
      const footText = snapshot.goalReached
        ? "Meta concluída"
        : `Faltam <span class="mf-mono mf-money-blur">${formatMoney(snapshot.goalRemainingValue)}</span>`;
      goalBlockHtml = `
        <div class="mf-box-goal">
          <div class="mf-box-goal-row">
            <span>Meta <strong class="mf-mono mf-money-blur">${formatMoney(snapshot.goalAmount)}</strong></span>
            <span class="mf-box-goal-pct mf-mono">${pctLabel}</span>
          </div>
          <div class="mf-box-progress-track" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso da meta">
            <span class="mf-box-progress-fill ${snapshot.goalReached ? "is-done" : ""}" style="width:${pct}%"></span>
          </div>
          <div class="mf-box-goal-note">${footText}</div>
        </div>
      `;
    } else {
      goalBlockHtml = `
        <div class="mf-box-goal is-empty">
          <div class="mf-box-goal-note">Sem meta definida</div>
        </div>
      `;
    }

    const yieldFormatted =
      snapshot.totalYield > 0.005
        ? `+${formatMoney(snapshot.totalYield)}`
        : snapshot.totalYield < -0.005
          ? `-${formatMoney(Math.abs(snapshot.totalYield))}`
          : formatMoney(0);
    const yieldToneClass =
      snapshot.totalYield > 0.005
        ? "is-positive"
        : snapshot.totalYield < -0.005
          ? "is-negative"
          : "";

    const factsHtml = hasYield
      ? `
        <dl class="mf-box-facts">
          <div>
            <dt>Aplicado</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(snapshot.principalValue)}</dd>
          </div>
          <div>
            <dt>Rendimento líq.</dt>
            <dd class="mf-mono mf-money-blur ${yieldToneClass}">${yieldFormatted}</dd>
          </div>
        </dl>
      `
      : `
        <dl class="mf-box-facts">
          <div>
            <dt>Aplicado</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(snapshot.principalValue)}</dd>
          </div>
          <div>
            <dt>Rendimento</dt>
            <dd class="is-muted">Desativado</dd>
          </div>
        </dl>
      `;

    const safeName = escapeHtml(box?.name || "Caixinha");

    boxes.innerHTML += `
      <div class="col-12 col-sm-6 col-lg-4 dashboard-layout-item">
        <a href="boxes.html" class="mf-box-link text-decoration-none text-reset d-block h-100">
          <article class="card mf-box-card h-100">
            <div class="mf-box-head">
              <div class="mf-box-id">
                <span class="mf-box-icon ${iconTone}" aria-hidden="true">
                  <i class="fa-solid ${iconClass}"></i>
                </span>
                <div class="mf-box-titles">
                  <h3 class="mf-box-name mb-0" title="${safeName}">${safeName}</h3>
                  <div class="mf-box-sub">${escapeHtml(subtitleText)}</div>
                </div>
              </div>
              ${rightBadgeHtml}
            </div>

            <div class="mf-box-hero">
              <strong class="mf-box-amount mf-mono mf-money-blur">${formatMoney(snapshot.liquidValue)}</strong>
              <span class="mf-box-period">${heroSuffix}</span>
            </div>

            ${goalBlockHtml}

            ${factsHtml}
          </article>
        </a>
      </div>
    `;
  });

  setupDashboardSectionMobileCarousel("boxes", orderedList.length);

  if (moreBtn) {
    moreBtn.classList.remove("d-none");
    const hiddenCount = Math.max(orderedList.length - DASHBOARD_LAYOUT_LIMIT, 0);
    moreBtn.innerHTML = hiddenCount > 0
      ? `Ver todas (${orderedList.length}) <i class="fa-solid fa-arrow-right ms-1" aria-hidden="true"></i>`
      : `Ver todas <i class="fa-solid fa-arrow-right ms-1" aria-hidden="true"></i>`;
  }
}

function normalizeAccountInstallments(value) {
  const n = Math.floor(toNumber(value, 1));
  return Math.max(1, n);
}

const DASHBOARD_ACCOUNT_TYPE_INSTALLMENT = "installment";
const DASHBOARD_ACCOUNT_TYPE_SUBSCRIPTION = "subscription";
const DASHBOARD_ACCOUNT_TYPE_FIXED = "fixed";
const DASHBOARD_BILLING_MONTHLY = "monthly";
const DASHBOARD_BILLING_ANNUAL = "annual";

function normalizeDashboardAccountType(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === DASHBOARD_ACCOUNT_TYPE_SUBSCRIPTION) return DASHBOARD_ACCOUNT_TYPE_SUBSCRIPTION;
  if (raw === DASHBOARD_ACCOUNT_TYPE_FIXED) return DASHBOARD_ACCOUNT_TYPE_FIXED;
  return DASHBOARD_ACCOUNT_TYPE_INSTALLMENT;
}

function normalizeDashboardBillingCycle(value) {
  return String(value || "").trim().toLowerCase() === DASHBOARD_BILLING_ANNUAL
    ? DASHBOARD_BILLING_ANNUAL
    : DASHBOARD_BILLING_MONTHLY;
}

function isDashboardRecurringType(accountType) {
  return (
    accountType === DASHBOARD_ACCOUNT_TYPE_SUBSCRIPTION ||
    accountType === DASHBOARD_ACCOUNT_TYPE_FIXED
  );
}

function parseDashboardDate(value) {
  if (typeof parseDateLikeLocal === "function") {
    return parseDateLikeLocal(value, { middayHour: 12 });
  }
  const raw = String(value || "").trim();
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dashboardTodayISO() {
  if (typeof toLocalISODate === "function") return toLocalISODate(new Date());
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeDashboardDateInput(value, fallback = "") {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    if (typeof toLocalISODate === "function") return toLocalISODate(value);
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  const raw = String(value || "").trim();
  if (!raw) return fallback;
  const date = parseDashboardDate(raw);
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return fallback;
  if (typeof toLocalISODate === "function") return toLocalISODate(date);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isSameYearMonthUTC(dateA, dateB) {
  if (!(dateA instanceof Date) || Number.isNaN(dateA.getTime())) return false;
  if (!(dateB instanceof Date) || Number.isNaN(dateB.getTime())) return false;
  return (
    dateA.getFullYear() === dateB.getFullYear() &&
    dateA.getMonth() === dateB.getMonth()
  );
}

function countElapsedDashboardCycles(firstDueDate, cycle, referenceDate = new Date()) {
  const first = parseDashboardDate(firstDueDate);
  if (!first) return 0;
  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  if (Number.isNaN(ref.getTime()) || first > ref) return 0;

  if (cycle === DASHBOARD_BILLING_ANNUAL) {
    let yearsDiff = ref.getFullYear() - first.getFullYear();
    const anchor = new Date(first);
    anchor.setFullYear(anchor.getFullYear() + yearsDiff);
    if (anchor > ref) yearsDiff -= 1;
    return Math.max(yearsDiff + 1, 0);
  }

  let monthsDiff =
    (ref.getFullYear() - first.getFullYear()) * 12 +
    (ref.getMonth() - first.getMonth());
  const anchor = new Date(first);
  anchor.setMonth(anchor.getMonth() + monthsDiff);
  if (anchor > ref) monthsDiff -= 1;
  return Math.max(monthsDiff + 1, 0);
}

function getDashboardRecurringCyclesPaidBySchedule(firstPaymentDate, nextDueDate, billingCycle) {
  const first = normalizeDashboardDateInput(firstPaymentDate, "");
  const next = normalizeDashboardDateInput(nextDueDate, "");
  if (!first || !next) return 0;

  const firstDate = parseDashboardDate(first);
  const nextDate = parseDashboardDate(next);
  if (
    !(firstDate instanceof Date) ||
    Number.isNaN(firstDate.getTime()) ||
    !(nextDate instanceof Date) ||
    Number.isNaN(nextDate.getTime())
  ) return 0;

  if (firstDate > new Date()) return 0;
  return Math.max(countElapsedDashboardCycles(first, billingCycle, nextDate) - 1, 0);
}

function resolveDashboardRecurringValueOnDate(account, atDate) {
  const currentValue = Math.max(
    toNumber(account?.recurringValue ?? account?.installmentValue, 0),
    0
  );
  const history = Array.isArray(account?.adjustmentHistory)
    ? [...account.adjustmentHistory].sort((a, b) => {
      const da = parseDashboardDate(a?.changedAt)?.getTime() || 0;
      const db = parseDashboardDate(b?.changedAt)?.getTime() || 0;
      return da - db;
    })
    : [];

  if (!history.length) return round2(currentValue);

  let value = currentValue;
  const firstOldValue = Math.max(toNumber(history[0]?.oldValue, 0), 0);
  if (firstOldValue > 0) value = firstOldValue;

  history.forEach((item) => {
    const changedAtDate = parseDashboardDate(item?.changedAt);
    if (!(changedAtDate instanceof Date) || Number.isNaN(changedAtDate.getTime())) return;
    if (changedAtDate <= atDate) {
      const nextValue = Math.max(toNumber(item?.newValue, value), 0);
      value = round2(nextValue);
    }
  });

  return round2(value);
}

function calculateDashboardRecurringTotalSpent(account, paidCycles, billingCycle) {
  const cycles = Math.max(Math.floor(toNumber(paidCycles, 0)), 0);
  if (cycles <= 0) return 0;

  const firstPaymentDate = normalizeDashboardDateInput(
    account?.firstPaymentDate || account?.firstDueDate,
    ""
  );
  if (!firstPaymentDate) {
    const fallbackValue = Math.max(
      toNumber(account?.recurringValue ?? account?.installmentValue, 0),
      0
    );
    return round2(fallbackValue * cycles);
  }

  let cursorDate = parseDashboardDate(firstPaymentDate);
  if (!(cursorDate instanceof Date) || Number.isNaN(cursorDate.getTime())) return 0;

  let total = 0;
  for (let i = 0; i < cycles; i++) {
    total += resolveDashboardRecurringValueOnDate(account, cursorDate);

    const cursorIso = normalizeDashboardDateInput(cursorDate, firstPaymentDate);
    const nextCycleDate = addMonthsISO(
      cursorIso,
      billingCycle === DASHBOARD_BILLING_ANNUAL ? 12 : 1
    );
    if (!nextCycleDate) break;
    const parsedNext = parseDashboardDate(nextCycleDate);
    if (!(parsedNext instanceof Date) || Number.isNaN(parsedNext.getTime())) break;
    cursorDate = parsedNext;
  }

  return round2(total);
}

function normalizeDashboardAccount(raw) {
  const accountType = normalizeDashboardAccountType(raw?.accountType);
  const recurringType = isDashboardRecurringType(accountType);
  const billingCycle = accountType === DASHBOARD_ACCOUNT_TYPE_FIXED
    ? DASHBOARD_BILLING_MONTHLY
    : normalizeDashboardBillingCycle(raw?.billingCycle);
  const installments = recurringType
    ? 1
    : normalizeAccountInstallments(raw?.installments);
  const downPayment = recurringType
    ? 0
    : Math.max(round2(toNumber(raw?.downPayment, 0)), 0);
  const recurringValue = Math.max(
    round2(toNumber(raw?.recurringValue ?? raw?.installmentValue, 0)),
    0
  );
  const installmentValue = recurringType
    ? recurringValue
    : Math.max(round2(toNumber(raw?.installmentValue, 0)), 0);
  const paidInstallments = recurringType
    ? 0
    : Math.min(
      Math.max(Math.floor(toNumber(raw?.paidInstallments, 0)), 0),
      installments
    );
  const nextDueDateRaw = String(raw?.nextDueDate || "").trim();
  const firstDueDateRaw = String(raw?.firstPaymentDate || raw?.firstDueDate || "").trim();
  const fallbackFirstDue = normalizeDashboardDateInput(nextDueDateRaw, dashboardTodayISO());
  const firstDueDate = normalizeDashboardDateInput(firstDueDateRaw, fallbackFirstDue);
  const nextDueDate = normalizeDashboardDateInput(nextDueDateRaw, firstDueDate);
  const lastPaymentAt = String(raw?.lastPaymentAt || "").trim();
  const subscriptionPayments = Math.max(
    Math.floor(toNumber(raw?.subscriptionPayments, 0)),
    0
  );
  const adjustmentHistory = Array.isArray(raw?.adjustmentHistory)
    ? raw.adjustmentHistory
      .map((item) => ({
        changedAt: normalizeDashboardDateInput(item?.changedAt, ""),
        oldValue: round2(Math.max(toNumber(item?.oldValue, 0), 0)),
        newValue: round2(Math.max(toNumber(item?.newValue, 0), 0)),
      }))
      .filter((item) => item.changedAt && item.newValue > 0)
      .sort((a, b) => {
        const da = parseDashboardDate(a.changedAt)?.getTime() || 0;
        const db = parseDashboardDate(b.changedAt)?.getTime() || 0;
        return da - db;
      })
    : [];

  return {
    id: String(raw?._id || raw?.id || "").trim(),
    name: String(raw?.name || "").trim(),
    accountType,
    billingCycle,
    recurringValue,
    downPayment,
    installmentValue,
    installments,
    firstPaymentDate: firstDueDate,
    firstDueDate,
    nextDueDate,
    lastPaymentAt,
    subscriptionPayments,
    adjustmentHistory,
    category: String(raw?.category || "").trim(),
    paidInstallments,
  };
}

function addMonthsISO(baseIsoDate, monthsToAdd) {
  const base = parseDashboardDate(baseIsoDate);
  if (!(base instanceof Date) || Number.isNaN(base.getTime())) return "";
  const copy = new Date(base);
  copy.setMonth(copy.getMonth() + monthsToAdd);
  if (typeof toLocalISODate === "function") return toLocalISODate(copy);
  const y = copy.getFullYear();
  const m = String(copy.getMonth() + 1).padStart(2, "0");
  const d = String(copy.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function calculatePaidInstallmentsFromDates(firstDueDate, nextDueDate) {
  const first = parseDashboardDate(firstDueDate);
  const next = parseDashboardDate(nextDueDate);
  if (!first || !next) return 0;
  if (first > next) return 0;

  let monthsDiff = (next.getFullYear() - first.getFullYear()) * 12 +
                (next.getMonth() - first.getMonth());
  return Math.max(monthsDiff, 0);
}

function formatDateBR(isoDate) {
  if (!isoDate) return "-";
  if (typeof formatDateUserLocal === "function") {
    return formatDateUserLocal(isoDate, { locale: "pt-BR", includeTime: false });
  }
 const date = new Date(`${String(isoDate).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("pt-BR");
}

function calculateDashboardAccount(account) {
  if (isDashboardRecurringType(account.accountType)) {
    const recurringValue = Math.max(toNumber(account.recurringValue ?? account.installmentValue, 0), 0);
    const billingCycle = account.accountType === DASHBOARD_ACCOUNT_TYPE_FIXED
      ? DASHBOARD_BILLING_MONTHLY
      : normalizeDashboardBillingCycle(account.billingCycle);
    const firstPaymentDate = normalizeDashboardDateInput(
      account.firstPaymentDate || account.firstDueDate,
      dashboardTodayISO()
    );
    const nextDueDate = normalizeDashboardDateInput(
      account.nextDueDate || firstPaymentDate,
      firstPaymentDate
    );
    const elapsedCycles = getDashboardRecurringCyclesPaidBySchedule(
      firstPaymentDate,
      nextDueDate,
      billingCycle
    );
    const paidCycles = Math.max(
      Math.floor(toNumber(account.subscriptionPayments, 0)),
      elapsedCycles
    );
    const totalSpent = calculateDashboardRecurringTotalSpent(account, paidCycles, billingCycle);
    const paidThisMonth = isSameYearMonthUTC(parseDashboardDate(account.lastPaymentAt), new Date());
    const nowDate = new Date();
    const nextDueDateObj = parseDashboardDate(nextDueDate);
    const canPayNow = !!(
      nextDueDateObj instanceof Date &&
      !Number.isNaN(nextDueDateObj.getTime()) &&
      nextDueDateObj <= nowDate
    );

    return {
      accountType: account.accountType,
      billingCycle,
      installments: 1,
      installmentValue: round2(recurringValue),
      recurringValue: round2(recurringValue),
      totalAccountValue: round2(recurringValue),
      totalSpent,
      paidInstallments: 0,
      remainingInstallments: 1,
      remainingAmount: account.accountType === DASHBOARD_ACCOUNT_TYPE_FIXED
        ? round2(recurringValue)
        : 0,
      progressPercent: 0,
      nextDueDate,
      paidThisMonth,
      canPayNow,
      status: "active",
      sortAmount: round2(recurringValue),
    };
  }

  const installments = normalizeAccountInstallments(account.installments);
  const installmentValue = Math.max(toNumber(account.installmentValue, 0), 0);
  const downPayment = Math.max(toNumber(account.downPayment, 0), 0);
  const financedAmount = installmentValue * installments;
  const totalAccountValue = downPayment + financedAmount;

  const calculatedPaidFromDates = calculatePaidInstallmentsFromDates(
    account.firstPaymentDate || account.firstDueDate,
    account.nextDueDate
  );
  const paidInstallments = Math.min(
    Math.max(
      toNumber(account.paidInstallments) > 0
        ? toNumber(account.paidInstallments)
        : calculatedPaidFromDates,
      0
    ),
    installments
  );
  const paidAmount = installmentValue * paidInstallments;
  const remainingInstallments = Math.max(installments - paidInstallments, 0);
  const remainingAmount = Math.max(financedAmount - paidAmount, 0);
  const status = remainingInstallments === 0 ? "paid" : "active";
  const totalSpent = round2(downPayment + paidAmount);
  const progressPercent = installments > 0
    ? Math.max(0, Math.min(round2((paidInstallments / installments) * 100), 100))
    : 0;
  const nextDueDate = status === "active"
    ? addMonthsISO(account.firstDueDate, paidInstallments)
    : "";

  return {
    accountType: DASHBOARD_ACCOUNT_TYPE_INSTALLMENT,
    installments,
    installmentValue: round2(installmentValue),
    totalAccountValue: round2(totalAccountValue),
    totalSpent,
    paidInstallments,
    remainingInstallments,
    remainingAmount: round2(remainingAmount),
    progressPercent,
    nextDueDate,
    status,
    canPayNow: status === "active",
    sortAmount: status === "active" ? round2(remainingAmount) : round2(totalAccountValue),
  };
}

function isDashboardAccountActiveForView(item) {
  const calc = item?.calc || {};
  return calc.status === "active";
}

function getAccountIdentity(account) {
  if (account?.id) return String(account.id);
  if (account?._id) return String(account._id);
  return `${String(account?.name || "account")}::${toNumber(account?.installmentValue, 0)}::${toNumber(account?.installments, 1)}`;
}

function getSortedDashboardAccounts(accountsData) {
  return accountsData
    .map((raw) => normalizeDashboardAccount(raw))
    .map((account) => ({ account, calc: calculateDashboardAccount(account) }))
    .sort((a, b) => {
      if (a.calc.status !== b.calc.status) return a.calc.status === "active" ? -1 : 1;
      if (a.calc.sortAmount !== b.calc.sortAmount) return b.calc.sortAmount - a.calc.sortAmount;
      if (!a.calc.nextDueDate && !b.calc.nextDueDate) return 0;
      if (!a.calc.nextDueDate) return 1;
      if (!b.calc.nextDueDate) return -1;
      return a.calc.nextDueDate.localeCompare(b.calc.nextDueDate);
    });
}

function collectUniqueDashboardAccounts(items, limit = Number.POSITIVE_INFINITY) {
  const collected = [];
  const maxItems = Number.isFinite(limit) ? Math.max(0, limit) : Number.POSITIVE_INFINITY;

  const pushUnique = (item) => {
    if (!item) return;
    const identity = getAccountIdentity(item.account);
    if (collected.some((x) => getAccountIdentity(x.account) === identity)) return;
    collected.push(item);
  };

  for (const item of items) {
    if (collected.length >= maxItems) break;
    pushUnique(item);
  }

  return collected;
}

function getFeaturedDashboardAccounts(accountsData) {
  const sorted = getSortedDashboardAccounts(accountsData);
  return collectUniqueDashboardAccounts(sorted, DASHBOARD_LAYOUT_LIMIT);
}

function getOrderedDashboardAccounts(accountsData) {
  const sorted = getSortedDashboardAccounts(accountsData);
  const featured = collectUniqueDashboardAccounts(sorted, DASHBOARD_LAYOUT_LIMIT);
  return collectUniqueDashboardAccounts([...featured, ...sorted], Number.POSITIVE_INFINITY);
}

function getDashboardBillingCycleMeta(cycle) {
  const norm = String(cycle || "monthly").trim().toLowerCase();
  if (norm === "annual") return { suffix: "/ano", label: "Anual", monthsPerCycle: 12, cyclesPerYear: 1 };
  if (norm === "semiannual") return { suffix: "/semestre", label: "Semestral", monthsPerCycle: 6, cyclesPerYear: 2 };
  if (norm === "quarterly") return { suffix: "/trimestre", label: "Trimestral", monthsPerCycle: 3, cyclesPerYear: 4 };
  return { suffix: "/mês", label: "Mensal", monthsPerCycle: 1, cyclesPerYear: 12 };
}

function getDashboardAccountDueMeta(calc, isRecurring) {
  if (isRecurring && calc.paidThisMonth && !calc.canPayNow) {
    return { tone: "paid", label: "Paga no mês", daysDiff: null };
  }

  const rawIso = String(calc?.nextDueDate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawIso)) {
    return { tone: "ok", label: "Em dia", daysDiff: null };
  }

  const [y, m, d] = rawIso.split("-").map(Number);
  const dueLocal = new Date(y, m - 1, d, 0, 0, 0, 0);
  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const daysDiff = Math.round((dueLocal.getTime() - todayLocal.getTime()) / (24 * 60 * 60 * 1000));

  if (daysDiff < 0) {
    return { tone: "overdue", label: `Vencida há ${Math.abs(daysDiff)}d`, daysDiff };
  }
  if (daysDiff === 0) {
    return { tone: "soon", label: "Vence hoje", daysDiff: 0 };
  }
  if (daysDiff <= 5) {
    return { tone: "soon", label: `Vence em ${daysDiff}d`, daysDiff };
  }
  return { tone: "ok", label: `Em ${daysDiff}d`, daysDiff };
}

function renderDashboardAccounts(accountsData, formatMoney) {
  const accounts = document.getElementById("accounts");
  const accountsSection = accounts?.parentElement || null;
  const emptyAccounts = document.getElementById("emptyAccounts");
  const newAccountBtn = document.getElementById("newAccountBtnDashboard");
  const viewAllBtn = document.getElementById("viewAllAccountsBtnDashboard");
  const summaryEl = document.getElementById("accountsSectionSummary");
  if (!accounts || !emptyAccounts) return;
  const rawList = Array.isArray(accountsData) ? accountsData : [];
  const orderedList = getOrderedDashboardAccounts(rawList);
  const activeOrderedList = orderedList.filter((item) => isDashboardAccountActiveForView(item));
  const hasActiveAccount = activeOrderedList.length > 0;
  accounts.innerHTML = "";
  accounts.classList.add("dashboard-limit-layout");
  accounts.dataset.layoutLimit = String(DASHBOARD_LAYOUT_LIMIT);
  accounts.dataset.sourceCount = String(activeOrderedList.length);

  if (!hasActiveAccount) {
    if (accountsSection) accountsSection.classList.add("d-none");
    emptyAccounts.classList.add("d-none");
    if (newAccountBtn) newAccountBtn.classList.add("d-none");
    if (viewAllBtn) viewAllBtn.classList.add("d-none");
    if (summaryEl) {
      summaryEl.textContent = "";
      summaryEl.classList.add("d-none");
    }
    setupDashboardSectionMobileCarousel("accounts", 0);
    return;
  }

  if (accountsSection) accountsSection.classList.remove("d-none");
  emptyAccounts.classList.add("d-none");
  if (newAccountBtn) newAccountBtn.classList.remove("d-none");
  if (viewAllBtn) viewAllBtn.classList.remove("d-none");

  const monthlyCommitment = round2(
    activeOrderedList.reduce((acc, { account, calc }) => {
      const isRecurring = isDashboardRecurringType(account.accountType);
      if (isRecurring) {
        const cycleMeta = getDashboardBillingCycleMeta(calc.billingCycle);
        return acc + toNumber(calc.recurringValue, 0) / cycleMeta.monthsPerCycle;
      }
      return acc + toNumber(calc.installmentValue, 0);
    }, 0)
  );

  if (summaryEl) {
    const activeCount = activeOrderedList.length;
    summaryEl.classList.remove("d-none");
    summaryEl.innerHTML = `${activeCount} ativa${activeCount === 1 ? "" : "s"} · Compromisso mensal <strong class="mf-mono mf-money-blur">${formatMoney(monthlyCommitment)}</strong>`;
  }

  activeOrderedList.forEach(({ account, calc }) => {
    const isSubscription = account.accountType === DASHBOARD_ACCOUNT_TYPE_SUBSCRIPTION;
    const isFixed = account.accountType === DASHBOARD_ACCOUNT_TYPE_FIXED;
    const isInstallment = !isSubscription && !isFixed;
    const isRecurring = !isInstallment;

    const typeLabel = isSubscription ? "Assinatura" : (isFixed ? "Fixa" : "Parcelada");
    const categoryText = account.category || "Sem categoria";
    const catInfo =
      dashboardCategoryMap instanceof Map
        ? dashboardCategoryMap.get(normalizeDashboardText(categoryText))
        : null;
    const catIconHtml = window.MFCategoryIcons?.renderBadgeHtml
      ? window.MFCategoryIcons.renderBadgeHtml(catInfo || categoryText, dashboardCategoryMap, {
          showName: false,
          size: "sm",
        })
      : '<span class="mf-cat-badge is-sm"><span class="mf-cat-icon-box" aria-hidden="true"><i class="fa-solid fa-file-invoice-dollar"></i></span></span>';

    const dueMeta = getDashboardAccountDueMeta(calc, isRecurring);
    const dueDateLabel = formatDateBR(calc.nextDueDate);
    const cycleMeta = getDashboardBillingCycleMeta(calc.billingCycle);

    const heroAmount = isInstallment ? calc.installmentValue : calc.recurringValue;
    const heroPeriod = isInstallment ? "/parcela" : cycleMeta.suffix;

    let scheduleLineHtml = "";
    let progressHtml = "";
    let factsHtml = "";

    if (isInstallment) {
      const pct = Math.max(0, Math.min(100, Math.round(calc.progressPercent || 0)));
      scheduleLineHtml = `
        <div class="mf-acc-schedule">
          <span class="mf-acc-due ${dueMeta.tone === "overdue" ? "is-overdue" : dueMeta.tone === "soon" ? "is-soon" : ""}">
            <i class="fa-regular fa-calendar" aria-hidden="true"></i>Vence ${escapeHtml(dueDateLabel)}
          </span>
          <span class="mf-acc-cycle mf-mono">${calc.paidInstallments}/${calc.installments} (${pct}%)</span>
        </div>
      `;
      progressHtml = `
        <div class="mf-acc-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso de parcelas">
          <span class="mf-acc-progress-fill" style="width:${pct}%"></span>
        </div>
      `;
      factsHtml = `
        <dl class="mf-acc-facts">
          <div>
            <dt>Restante</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(calc.remainingAmount)}</dd>
          </div>
          <div>
            <dt>Total pago</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(calc.totalSpent)}</dd>
          </div>
        </dl>
      `;
    } else if (isFixed) {
      const annualEstimate = round2(toNumber(calc.recurringValue, 0) * 12);
      const fixedTag = account.isVariableAmount ? "Valor variável" : "Fixa mensal";
      scheduleLineHtml = `
        <div class="mf-acc-schedule">
          <span class="mf-acc-due ${dueMeta.tone === "overdue" ? "is-overdue" : dueMeta.tone === "soon" ? "is-soon" : ""}">
            <i class="fa-regular fa-calendar" aria-hidden="true"></i>Próx. ${escapeHtml(dueDateLabel)}
          </span>
          <span class="mf-acc-cycle">${escapeHtml(fixedTag)}</span>
        </div>
      `;
      factsHtml = `
        <dl class="mf-acc-facts">
          <div>
            <dt>Total pago</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(calc.totalSpent)}</dd>
          </div>
          <div>
            <dt>Anual est.</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(annualEstimate)}</dd>
          </div>
        </dl>
      `;
    } else {
      const annualEstimate = round2(toNumber(calc.recurringValue, 0) * cycleMeta.cyclesPerYear);
      scheduleLineHtml = `
        <div class="mf-acc-schedule">
          <span class="mf-acc-due ${dueMeta.tone === "overdue" ? "is-overdue" : dueMeta.tone === "soon" ? "is-soon" : ""}">
            <i class="fa-regular fa-calendar" aria-hidden="true"></i>Próx. ${escapeHtml(dueDateLabel)}
          </span>
          <span class="mf-acc-cycle">${escapeHtml(cycleMeta.label)}</span>
        </div>
      `;
      factsHtml = `
        <dl class="mf-acc-facts">
          <div>
            <dt>Anual est.</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(annualEstimate)}</dd>
          </div>
          <div>
            <dt>Total pago</dt>
            <dd class="mf-mono mf-money-blur">${formatMoney(calc.totalSpent)}</dd>
          </div>
        </dl>
      `;
    }

    const safeName = escapeHtml(account.name || "Conta");
    const safeSub = escapeHtml(`${categoryText} · ${typeLabel}`);

    accounts.innerHTML += `
      <div class="col-12 col-sm-6 col-lg-4 dashboard-layout-item">
        <a href="contas.html" class="mf-acc-link text-decoration-none text-reset d-block h-100">
          <article class="card mf-acc-card h-100 ${dueMeta.tone === "overdue" ? "is-overdue" : ""}">
            <div class="mf-acc-head">
              <div class="mf-acc-id">
                <span class="mf-acc-icon">${catIconHtml}</span>
                <div class="mf-acc-titles">
                  <h3 class="mf-acc-name mb-0" title="${safeName}">${safeName}</h3>
                  <div class="mf-acc-sub">${safeSub}</div>
                </div>
              </div>
              <span class="mf-acc-badge is-${dueMeta.tone}">${escapeHtml(dueMeta.label)}</span>
            </div>

            <div class="mf-acc-hero">
              <strong class="mf-acc-amount mf-mono mf-money-blur">${formatMoney(heroAmount)}</strong>
              <span class="mf-acc-period">${escapeHtml(heroPeriod)}</span>
            </div>

            <div class="mf-acc-meta-wrap">
              ${scheduleLineHtml}
              ${progressHtml}
            </div>

            ${factsHtml}
          </article>
        </a>
      </div>
    `;
  });
  setupDashboardSectionMobileCarousel("accounts", activeOrderedList.length);
}

function renderMonthlyEconomy(monthlyBalance, monthExpense, formatMoney, financialSettings = {}) {
  const valueEl = document.getElementById("monthlyEconomyValue");
  const rateEl = document.getElementById("monthlyEconomyRate");
  const expenseEl = document.getElementById("monthlyEconomyExpense");
  const messageEl = document.getElementById("monthlyEconomyMessage");
  const donutPercentEl = document.getElementById("monthlyEconomyDonutPercent");
  const targetLabelEl = document.getElementById("monthlyEconomyTargetLabel");
  const capWrapEl = document.getElementById("monthlySpendingCapWrap");
  const capTextEl = document.getElementById("monthlySpendingCapText");
  const capBarEl = document.getElementById("monthlySpendingCapBar");
  const chartCanvas = document.getElementById("monthlyEconomyChart");
  if (!valueEl || !rateEl || !expenseEl || !messageEl || !chartCanvas) return;

  const moneyFmt = typeof formatMoney === "function" ? formatMoney : (v) => formatCurrency(v);
  const savingsGoalPercent = Math.max(0, Math.min(100, toNumber(financialSettings?.savingsGoalPercent, 20)));
  const monthlySpendingLimit = Math.max(0, round2(toNumber(financialSettings?.monthlySpendingLimit, 0)));

  if (targetLabelEl) {
    targetLabelEl.textContent = `Meta: ${Math.round(savingsGoalPercent)}%`;
  }

  const balance = round2(toNumber(monthlyBalance, 0));
  const expense = Math.max(round2(toNumber(monthExpense, 0)), 0);
  const incomeEstimate = Math.max(round2(balance + expense), 0);
  const rawSavingsRate = incomeEstimate > 0 ? (balance / incomeEstimate) * 100 : 0;
  const savingsRate = Math.max(0, Math.min(rawSavingsRate, 100));
  const formattedRate = typeof formatPercentBR === "function"
    ? formatPercentBR(savingsRate)
    : `${savingsRate.toFixed(2).replace(".", ",")}%`;

  if (capWrapEl && capTextEl && capBarEl) {
    if (monthlySpendingLimit > 0) {
      const capPct = Math.min((expense / monthlySpendingLimit) * 100, 100);
      capWrapEl.classList.remove("d-none");
      capTextEl.textContent = `${moneyFmt(expense)} / ${moneyFmt(monthlySpendingLimit)}`;
      capBarEl.style.width = `${capPct.toFixed(1)}%`;
      capBarEl.className = "progress-bar";
      if (expense > monthlySpendingLimit) {
        capBarEl.classList.add("bg-danger");
      } else if (expense >= monthlySpendingLimit * 0.8) {
        capBarEl.classList.add("bg-warning");
      } else {
        capBarEl.classList.add("bg-success");
      }
    } else {
      capWrapEl.classList.add("d-none");
    }
  }

  valueEl.textContent = moneyFmt(balance);
  expenseEl.textContent = moneyFmt(expense);
  rateEl.textContent = formattedRate;
  if (donutPercentEl) donutPercentEl.textContent = formattedRate;

  valueEl.classList.remove("yield-positive", "yield-negative", "yield-neutral");
  rateEl.classList.remove("is-positive", "is-negative", "is-neutral");
  messageEl.classList.remove("is-great", "is-good", "is-ok", "is-warning", "is-neutral");

  let mainColor = "rgba(148, 163, 184, 0.85)";
  let message = "Sem movimentação no período.";

  const greatThreshold = Math.min(100, Math.max(savingsGoalPercent + 10, savingsGoalPercent * 1.4));
  const overSpendingCap = monthlySpendingLimit > 0 && expense > monthlySpendingLimit;

  if (incomeEstimate <= 0 && expense <= 0) {
    valueEl.classList.add("yield-neutral");
    rateEl.classList.add("is-neutral");
    messageEl.classList.add("is-neutral");
  } else if (overSpendingCap) {
    valueEl.classList.add("yield-negative");
    rateEl.classList.add("is-negative");
    messageEl.classList.add("is-warning");
    mainColor = "#ef4444";
    message = `Você ultrapassou o limite mensal de ${moneyFmt(monthlySpendingLimit)}.`;
  } else if (savingsRate >= greatThreshold && savingsGoalPercent > 0) {
    valueEl.classList.add("yield-positive");
    rateEl.classList.add("is-positive");
    messageEl.classList.add("is-great");
    mainColor = "#22c55e";
    message = "Excelente! Economia acima da meta configurada.";
  } else if (savingsRate >= savingsGoalPercent) {
    valueEl.classList.add(balance >= 0 ? "yield-positive" : "yield-neutral");
    rateEl.classList.add("is-positive");
    messageEl.classList.add("is-good");
    mainColor = "rgba(59, 130, 246, 0.9)";
    message = `Dentro da sua meta de ${Math.round(savingsGoalPercent)}% no mês.`;
  } else if (savingsRate > 0) {
    valueEl.classList.add("yield-neutral");
    rateEl.classList.add("is-neutral");
    messageEl.classList.add("is-ok");
    mainColor = "#f59e0b";
    message = `Falta pouco para atingir sua meta de ${Math.round(savingsGoalPercent)}%.`;
  } else if (balance < 0 || expense > 0) {
    valueEl.classList.add("yield-negative");
    rateEl.classList.add("is-negative");
    messageEl.classList.add("is-warning");
    mainColor = "#ef4444";
    message = "Atenção: suas saídas estão acima das entradas.";
  } else {
    valueEl.classList.add("yield-neutral");
    rateEl.classList.add("is-neutral");
    messageEl.classList.add("is-neutral");
  }

  messageEl.textContent = message;

  if (monthlyEconomyChart) {
    monthlyEconomyChart.destroy();
    monthlyEconomyChart = null;
  }

  if (typeof Chart !== "undefined") {
    const isLight = document.documentElement.getAttribute("data-bs-theme") === "light";
    const trackColor = isLight ? "rgba(16, 24, 40, 0.08)" : "rgba(255, 255, 255, 0.07)";
    const calmColor =
      mainColor === "#22c55e"
        ? (isLight ? "#15803d" : "#34d399")
        : mainColor === "#ef4444"
          ? (isLight ? "#c2364d" : "#f87171")
          : mainColor === "#f59e0b"
            ? (isLight ? "#b45309" : "#fbbf24")
            : mainColor;

    monthlyEconomyChart = new Chart(chartCanvas, {
      type: "doughnut",
      data: {
        labels: ["Economia", "Consumo"],
        datasets: [
          {
            data: [savingsRate, Math.max(100 - savingsRate, 0)],
            backgroundColor: [calmColor, trackColor],
            borderWidth: 0,
            cutout: "76%",
            hoverOffset: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(context) {
                const value = Number(context.raw || 0);
                const formatted = typeof formatPercentBR === "function"
                  ? formatPercentBR(value)
                  : `${value.toFixed(2).replace(".", ",")}%`;
                return `${context.label}: ${formatted}`;
              }
            }
          }
        }
      }
    });
  }
}

function normalizeDashboardText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getDashboardMonthTransactions(transactions, month, year) {
  const monthNumber = Math.max(1, Math.min(12, Math.floor(toNumber(month, 0))));
  const yearNumber = Math.floor(toNumber(year, 0));
  if (!monthNumber || !yearNumber) return [];

  const source = Array.isArray(transactions) ? transactions : [];
  return source.filter((tx) => {
    const parsed = parseDashboardTransactionDate(tx?.date || tx?.createdAt);
    if (!(parsed instanceof Date) || Number.isNaN(parsed.getTime())) return false;
    return parsed.getFullYear() === yearNumber && parsed.getMonth() + 1 === monthNumber;
  });
}

function normalizeDashboardTransactionGroup(value) {
  const group = normalizeDashboardText(value);
  if (group === "fixed") return "fixed";
  if (group === "variable") return "variable";
  if (group === "planned") return "planned";
  if (group === "unexpected") return "unexpected";
  return "unexpected";
}

function createEmptySpendingProfileGroupMap() {
  return {
    fixed: [],
    variable: [],
    planned: [],
    unexpected: [],
  };
}

function getSpendingProfileGroupLabel(groupKey) {
  return SPENDING_PROFILE_GROUP_LABELS[groupKey] || SPENDING_PROFILE_GROUP_LABELS.unexpected;
}

function getSpendingProfileMoneyFormatter(formatMoney) {
  if (typeof formatMoney === "function") return formatMoney;
  if (typeof formatCurrency === "function") return formatCurrency;
  return (value) =>
    Number(value || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
}

function formatSpendingProfilePeriodLabel(month, year) {
  const monthNumber = Math.max(1, Math.min(12, Math.floor(toNumber(month, 0))));
  const yearNumber = Math.floor(toNumber(year, 0));
  if (!monthNumber || !yearNumber) return "Per\u00edodo selecionado";

  const periodDate = new Date(yearNumber, monthNumber - 1, 1);
  const rawLabel = periodDate.toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
  return rawLabel ? rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1) : "Per\u00edodo selecionado";
}

function formatSpendingPct(pct) {
  return `${Math.max(0, Math.min(100, Number(pct || 0))).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function updateSpendingProfileGroupButtons(groups, totalsByGroup, totalExpense) {
  const grouped = groups && typeof groups === "object"
    ? groups
    : createEmptySpendingProfileGroupMap();
  const totals = totalsByGroup && typeof totalsByGroup === "object" ? totalsByGroup : {};
  const grandTotal = Math.max(toNumber(totalExpense, 0), 0);

  const buttons = document.querySelectorAll(".mf-sp-group[data-spending-group-open]");
  buttons.forEach((button) => {
    const groupKey = normalizeDashboardTransactionGroup(button.dataset.spendingGroupOpen);
    const items = Array.isArray(grouped[groupKey]) ? grouped[groupKey] : [];
    const hasTransactions = items.length > 0;
    const groupLabel = getSpendingProfileGroupLabel(groupKey).toLowerCase();

    button.disabled = !hasTransactions;
    button.classList.toggle("is-empty", !hasTransactions);
    button.setAttribute(
      "aria-label",
      hasTransactions
        ? `Ver ${items.length} lançamento${items.length === 1 ? "" : "s"} de ${groupLabel}`
        : `Sem lançamentos em ${groupLabel}`
    );
  });

  const bar = document.getElementById("spendingProfileBar");
  if (!bar) return;

  const segments = bar.querySelectorAll(".mf-sp-seg[data-spending-group-open]");
  let hasAnySegment = false;
  segments.forEach((seg) => {
    const groupKey = normalizeDashboardTransactionGroup(seg.dataset.spendingGroupOpen);
    const val = Math.max(toNumber(totals[groupKey], 0), 0);
    const pct = grandTotal > 0 ? (val / grandTotal) * 100 : 0;
    const show = grandTotal > 0 && val > 0;
    if (show) hasAnySegment = true;

    seg.classList.toggle("d-none", !show);
    seg.style.flexGrow = show ? String(Math.max(pct, 2)) : "0";
    seg.title = show
      ? `${getSpendingProfileGroupLabel(groupKey)}: ${formatSpendingPct(pct)}`
      : "";
    seg.setAttribute(
      "aria-label",
      show
        ? `${getSpendingProfileGroupLabel(groupKey)}: ${formatSpendingPct(pct)} — abrir lançamentos`
        : `${getSpendingProfileGroupLabel(groupKey)}: 0%`
    );
  });

  bar.classList.toggle("is-empty", !hasAnySegment);
}

function getSpendingProfileGroupModalInstance() {
  const modalEl = document.getElementById("spendingProfileGroupModal");
  if (!modalEl || typeof bootstrap === "undefined" || !bootstrap?.Modal) return null;
  if (!spendingProfileGroupModal) {
    spendingProfileGroupModal = bootstrap.Modal.getOrCreateInstance(modalEl);
  }
  return spendingProfileGroupModal;
}

function renderSpendingProfileGroupModal(groupKey) {
  const normalizedGroup = normalizeDashboardTransactionGroup(groupKey);
  const modalEl = document.getElementById("spendingProfileGroupModal");
  const dotEl = document.getElementById("spendingProfileModalDot");
  const periodEl = document.getElementById("spendingProfileGroupPeriod");
  const nameEl = document.getElementById("spendingProfileGroupName");
  const countEl = document.getElementById("spendingProfileGroupCount");
  const totalEl = document.getElementById("spendingProfileModalTotal");
  const shareEl = document.getElementById("spendingProfileModalShare");
  const listEl = document.getElementById("spendingProfileGroupList");
  const emptyEl = document.getElementById("spendingProfileGroupEmpty");
  if (!modalEl || !periodEl || !nameEl || !countEl || !listEl || !emptyEl) return;

  const items = Array.isArray(spendingProfileState.groups?.[normalizedGroup])
    ? spendingProfileState.groups[normalizedGroup]
    : [];
  const count = items.length;
  const money = getSpendingProfileMoneyFormatter(spendingProfileState.formatMoney);
  const groupLabel = getSpendingProfileGroupLabel(normalizedGroup);
  const periodLabel = formatSpendingProfilePeriodLabel(
    spendingProfileState.month,
    spendingProfileState.year
  );

  const groupTotal = round2(items.reduce((acc, tx) => acc + Math.max(toNumber(tx?.value, 0), 0), 0));
  const allTotal = Math.max(toNumber(spendingProfileState.totalExpense, 0), 0);
  const sharePct = allTotal > 0 ? (groupTotal / allTotal) * 100 : 0;

  if (dotEl) {
    dotEl.className = `mf-sp-modal-dot is-${normalizedGroup}`;
  }
  periodEl.textContent = periodLabel;
  nameEl.textContent = `Gastos — ${groupLabel}`;
  countEl.textContent = String(count);
  if (totalEl) totalEl.textContent = money(groupTotal);
  if (shareEl) shareEl.textContent = formatSpendingPct(sharePct);

  if (!count) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("d-none");
  } else {
    emptyEl.classList.add("d-none");
    listEl.innerHTML = items
      .map((tx) => {
        const title = resolveDashboardTransactionTitle(tx, "Saída");
        const category = String(tx?.category || "Sem categoria").trim() || "Sem categoria";
        const actor = resolveDashboardTransactionActor(tx);
        const dateLabel = formatDateUserLocal(tx?.date || tx?.createdAt, {
          locale: "pt-BR",
          includeTime: false,
          dateStyle: "short",
          fallback: "-",
        });
        const catInfo =
          dashboardCategoryMap instanceof Map
            ? dashboardCategoryMap.get(normalizeDashboardText(category))
            : null;
        const catIconHtml = window.MFCategoryIcons?.renderBadgeHtml
          ? window.MFCategoryIcons.renderBadgeHtml(catInfo || category, dashboardCategoryMap, {
              showName: false,
              size: "sm",
            })
          : "";
        const metaParts = [category];
        if (actor) metaParts.push(actor);
        if (dateLabel && dateLabel !== "-") metaParts.push(dateLabel);
        const safeTitle = escapeHtml(title);
        const safeMeta = escapeHtml(metaParts.join(" · "));
        const value = Math.max(toNumber(tx?.value, 0), 0);

        return `
          <li class="mf-sp-history-item">
            <div class="mf-sp-history-left">
              ${catIconHtml}
              <div class="mf-sp-history-copy">
                <span class="mf-sp-history-title" title="${safeTitle}">${safeTitle}</span>
                <span class="mf-sp-history-meta">${safeMeta}</span>
              </div>
            </div>
            <strong class="mf-sp-history-value mf-mono mf-money-blur">${money(value)}</strong>
          </li>
        `;
      })
      .join("");
  }

  const modal = getSpendingProfileGroupModalInstance();
  if (modal) modal.show();
}

function bindSpendingProfileGroupActions() {
  const card = document.querySelector(".mf-sp-card");
  if (!card || card.dataset.spendingProfileBound === "1") return;
  card.dataset.spendingProfileBound = "1";

  card.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-spending-group-open]");
    if (!trigger || trigger.disabled || trigger.classList.contains("d-none")) return;
    event.preventDefault();
    const groupKey = trigger.dataset.spendingGroupOpen || "";
    renderSpendingProfileGroupModal(groupKey);
  });
}

function bindSpendingProfileGroupModalState() {
  // Handled globally by design-system.css bottom-sheet & Bootstrap modal backdrop
}

function renderSpendingProfile(monthTransactions, formatMoney) {
  const totalEl = document.getElementById("spendingProfileTotal");
  const metaEl = document.getElementById("spendingProfileMeta");
  const topEl = document.getElementById("spendingProfileTop");
  const messageEl = document.getElementById("spendingProfileMessage");
  const fixedEl = document.getElementById("spendingProfileFixed");
  const variableEl = document.getElementById("spendingProfileVariable");
  const plannedEl = document.getElementById("spendingProfilePlanned");
  const unexpectedEl = document.getElementById("spendingProfileUnexpected");
  if (
    !totalEl || !topEl || !messageEl ||
    !fixedEl || !variableEl || !plannedEl || !unexpectedEl
  ) {
    return;
  }

  const expenses = (Array.isArray(monthTransactions) ? monthTransactions : []).filter(
    (tx) => normalizeDashboardText(tx?.type) === "expense"
  );

  const groups = {
    fixed: 0,
    variable: 0,
    planned: 0,
    unexpected: 0,
  };
  const groupedTransactions = createEmptySpendingProfileGroupMap();

  expenses.forEach((tx) => {
    const value = Math.max(toNumber(tx?.value, 0), 0);
    const group = normalizeDashboardTransactionGroup(tx?.group);
    groups[group] += value;
    groupedTransactions[group].push(tx);
  });

  Object.keys(groupedTransactions).forEach((groupKey) => {
    groupedTransactions[groupKey].sort((a, b) => {
      const dateA = parseDashboardTransactionDate(a?.date || a?.createdAt)?.getTime() || 0;
      const dateB = parseDashboardTransactionDate(b?.date || b?.createdAt)?.getTime() || 0;
      return dateB - dateA;
    });
  });

  const total = round2(groups.fixed + groups.variable + groups.planned + groups.unexpected);
  const count = expenses.length;
  const avgTicket = count > 0 ? round2(total / count) : 0;

  const pcts = {
    fixed: total > 0 ? (groups.fixed / total) * 100 : 0,
    variable: total > 0 ? (groups.variable / total) * 100 : 0,
    planned: total > 0 ? (groups.planned / total) * 100 : 0,
    unexpected: total > 0 ? (groups.unexpected / total) * 100 : 0,
  };

  const ordered = Object.entries(groups).sort((a, b) => b[1] - a[1]);
  const topKey = ordered[0]?.[0] || "fixed";
  const topPct = pcts[topKey] || 0;

  const month = Math.max(1, Math.min(12, Math.floor(toNumber(document.getElementById("month")?.value, 0))));
  const year = Math.floor(toNumber(document.getElementById("year")?.value, 0));
  spendingProfileState.month = month;
  spendingProfileState.year = year;
  spendingProfileState.groups = groupedTransactions;
  spendingProfileState.totalExpense = total;
  spendingProfileState.formatMoney = getSpendingProfileMoneyFormatter(formatMoney);

  updateSpendingProfileGroupButtons(groupedTransactions, groups, total);
  bindSpendingProfileGroupActions();

  totalEl.textContent = formatMoney(total);
  if (metaEl) {
    metaEl.innerHTML =
      count > 0
        ? `<span id="spendingProfileCount">${count}</span> saída${count === 1 ? "" : "s"} no mês · Ticket médio <span class="mf-mono mf-money-blur">${formatMoney(avgTicket)}</span>`
        : `<span id="spendingProfileCount">0</span> saídas no mês`;
  }

  const groupDomMap = [
    { key: "fixed", valEl: fixedEl, pctId: "spendingProfileFixedPct", cntId: "spendingProfileFixedCount" },
    { key: "variable", valEl: variableEl, pctId: "spendingProfileVariablePct", cntId: "spendingProfileVariableCount" },
    { key: "planned", valEl: plannedEl, pctId: "spendingProfilePlannedPct", cntId: "spendingProfilePlannedCount" },
    { key: "unexpected", valEl: unexpectedEl, pctId: "spendingProfileUnexpectedPct", cntId: "spendingProfileUnexpectedCount" },
  ];

  groupDomMap.forEach(({ key, valEl, pctId, cntId }) => {
    const c = groupedTransactions[key]?.length || 0;
    valEl.textContent = formatMoney(groups[key]);
    const pctEl = document.getElementById(pctId);
    const cntEl = document.getElementById(cntId);
    if (pctEl) pctEl.textContent = formatSpendingPct(pcts[key]);
    if (cntEl) cntEl.textContent = `${c} lanç.`;
  });

  topEl.className = "mf-sp-lead-chip";
  messageEl.className = "mf-sp-insight";
  const insightTextEl = messageEl.querySelector(".mf-sp-insight-text");

  if (count <= 0 || total <= 0) {
    topEl.classList.add("is-neutral");
    topEl.textContent = "Sem dados";
    messageEl.classList.add("is-neutral");
    if (insightTextEl) insightTextEl.textContent = "Sem saídas no período selecionado.";
    else messageEl.textContent = "Sem saídas no período selecionado.";
    return;
  }

  topEl.classList.add(`is-${topKey}`);
  topEl.textContent = `${getSpendingProfileGroupLabel(topKey)} ${formatSpendingPct(topPct)}`;

  const predictablePct = pcts.fixed + pcts.planned;
  let insightHtml = "";
  if (pcts.unexpected >= 20) {
    messageEl.classList.add("is-warning");
    insightHtml = `<strong>${formatSpendingPct(pcts.unexpected)} imprevistos</strong> (<span class="mf-mono mf-money-blur">${formatMoney(groups.unexpected)}</span>) · ${formatSpendingPct(predictablePct)} previsíveis`;
  } else {
    messageEl.classList.add(predictablePct >= 50 ? "is-good" : "is-neutral");
    insightHtml = `<strong>${formatSpendingPct(predictablePct)} previsíveis</strong> (Fixo + Previsto) · ${formatSpendingPct(pcts.unexpected)} imprevistos`;
  }

  if (insightTextEl) {
    insightTextEl.innerHTML = insightHtml;
  } else {
    messageEl.innerHTML = insightHtml;
  }
}

function parseDashboardTransactionDate(value) {
  if (typeof parseDateLikeLocal === "function") {
    return parseDateLikeLocal(value, { middayHour: 12 });
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getDashboardLatestTransactions(transactions, limit = 3) {
  const list = Array.isArray(transactions) ? transactions : [];
  const maxItems = Math.max(0, Math.floor(toNumber(limit, 3)));

  return list
    .map((tx) => {
      const parsedDate = parseDashboardTransactionDate(tx?.date || tx?.createdAt);
      return {
        tx,
        dateMs: parsedDate ? parsedDate.getTime() : 0,
      };
    })
    .sort((a, b) => b.dateMs - a.dateMs)
    .slice(0, maxItems)
    .map((item) => item.tx);
}

function resolveDashboardTransactionTitle(tx, typeLabel) {
  const raw = [
    tx?.description,
    tx?.title,
    tx?.name,
    tx?.category,
    tx?.accountName,
    tx?.boxName,
  ].find((value) => String(value || "").trim());

  return raw ? String(raw).trim() : typeLabel;
}

function resolveDashboardTransactionActor(tx) {
  const candidates = [
    tx?.userName,
    tx?.createdByName,
    tx?.authorName,
    tx?.memberName,
    tx?.user?.name,
    tx?.createdBy?.name,
  ];

  const raw = candidates.find((value) => String(value || "").trim());
  return raw ? String(raw).trim() : "";
}

function renderLatestTransactions(transactions, formatMoney) {
  const section = document.getElementById("latestTransactionsSection");
  const list = document.getElementById("latestTransactionsList");
  if (!section || !list) return;

  const latest = getDashboardLatestTransactions(transactions, 3);
  if (!latest.length) {
    list.innerHTML = "";
    section.classList.add("d-none");
    return;
  }

  const money =
    typeof formatMoney === "function"
      ? formatMoney
      : (value) => {
        if (typeof formatCurrency === "function") return formatCurrency(value);
        return Number(value || 0).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        });
      };

  list.innerHTML = "";

  latest.forEach((tx) => {
    const type = String(tx?.type || "").trim().toLowerCase() === "income" ? "income" : "expense";
    const toneClass = type === "income" ? "is-income" : "is-expense";
    const icon = type === "income" ? "fa-arrow-down-long" : "fa-arrow-up-long";
    const typeLabel = type === "income" ? "Entrada" : "Saída";
    const title = resolveDashboardTransactionTitle(tx, typeLabel);
    const value = Number(tx?.value || 0);
    const actor = resolveDashboardTransactionActor(tx);
    const category = String(tx?.category || typeLabel).trim();
    const catInfo =
      dashboardCategoryMap instanceof Map
        ? dashboardCategoryMap.get(normalizeDashboardText(category))
        : null;
    const catBadgeHtml =
      catInfo && window.MFCategoryIcons?.renderBadgeHtml
        ? window.MFCategoryIcons.renderBadgeHtml(catInfo, category, { size: "sm" })
        : "";
    const dateLabel = formatDateUserLocal(tx?.date || tx?.createdAt, {
      locale: "pt-BR",
      includeTime: true,
      dateStyle: "short",
      timeStyle: "short",
      fallback: "-",
    });
    const metaParts = [];
    if (!catBadgeHtml && category) metaParts.push(category);
    if (actor) metaParts.push(actor);
    if (dateLabel && dateLabel !== "-") metaParts.push(dateLabel);
    const metaLine = metaParts.join(" · ");
    const bankMiniHtml =
      tx?.institutionName && window.MFBankIcons?.renderMiniBadgeHtml
        ? window.MFBankIcons.renderMiniBadgeHtml({
            name: tx.institutionName,
            color: tx.institutionColor,
            imageUrl: tx.institutionImageUrl,
          })
        : "";

    list.innerHTML += `
      <li class="list-group-item latest-transaction-item ${toneClass}">
        <div class="latest-transaction-main">
          <div class="latest-transaction-title-wrap">
            <span class="latest-transaction-icon">
              <i class="fa-solid ${icon}"></i>
            </span>
            <span class="latest-transaction-title">${escapeHtml(title)}</span>
          </div>
          <div class="latest-transaction-meta d-flex align-items-center flex-wrap gap-2">
            ${catBadgeHtml}
            ${bankMiniHtml}
            ${metaLine ? `<span>${escapeHtml(metaLine)}</span>` : ""}
          </div>
        </div>
        <strong class="latest-transaction-value">${money(value)}</strong>
      </li>
    `;
  });
  section.classList.remove("d-none");
}

function normalizeDashboardTransactionType(value) {
  const normalized = normalizeDashboardText(value);
  if (["income", "entrada", "receita", "rendimento"].includes(normalized)) return "income";
  if (["expense", "saida", "despesa"].includes(normalized)) return "expense";
  return "";
}

function getDashboardTotalBalanceFromSummary(summary) {
  const source = summary && typeof summary === "object" ? summary : {};
  const directKeys = [
    "totalBalance",
    "currentBalance",
    "walletBalance",
    "availableBalance",
    "balanceTotal",
    "netBalance",
    "allTimeBalance",
  ];

  for (const key of directKeys) {
    const value = toNumber(source?.[key], Number.NaN);
    if (Number.isFinite(value)) return round2(value);
  }

  const nestedCandidates = [source?.totals, source?.wallet, source?.summary];
  for (const candidate of nestedCandidates) {
    if (!candidate || typeof candidate !== "object") continue;
    for (const key of directKeys) {
      const value = toNumber(candidate?.[key], Number.NaN);
      if (Number.isFinite(value)) return round2(value);
    }
  }

  return Number.NaN;
}

function calculateDashboardAllPeriodBalance(transactions) {
  const list = Array.isArray(transactions) ? transactions : [];
  let income = 0;
  let expense = 0;

  list.forEach((tx) => {
    const txType = normalizeDashboardTransactionType(tx?.type);
    const txValueRaw = toNumber(tx?.value, Number.NaN);
    const txValueAbs = Number.isFinite(txValueRaw) ? Math.abs(txValueRaw) : Number.NaN;

    const impactCandidates = [
      tx?.impactOnBalance,
      tx?.balanceImpact,
      tx?.amountSigned,
      tx?.signedValue,
    ];
    let signedImpact = Number.NaN;
    for (const candidate of impactCandidates) {
      const value = toNumber(candidate, Number.NaN);
      if (Number.isFinite(value)) {
        signedImpact = value;
        break;
      }
    }

    if (txType === "income") {
      const amount = Number.isFinite(txValueAbs)
        ? txValueAbs
        : (Number.isFinite(signedImpact) ? Math.abs(signedImpact) : 0);
      income += amount;
      return;
    }

    if (txType === "expense") {
      const amount = Number.isFinite(txValueAbs)
        ? txValueAbs
        : (Number.isFinite(signedImpact) ? Math.abs(signedImpact) : 0);
      expense += amount;
      return;
    }

    if (Number.isFinite(signedImpact)) {
      if (signedImpact >= 0) income += signedImpact;
      else expense += Math.abs(signedImpact);
      return;
    }

    if (Number.isFinite(txValueRaw)) {
      if (txValueRaw >= 0) income += txValueRaw;
      else expense += Math.abs(txValueRaw);
    }
  });

  return round2(income - expense);
}

/* ===============================
   ALERTAS DE VENCIMENTO & ORÇAMENTOS
================================ */

function renderDashboardDueAlerts(dueAlerts, formatMoney) {
  const container = document.getElementById("dashboardDueAlerts");
  if (!container) return;

  const overdue = Array.isArray(dueAlerts?.overdue) ? dueAlerts.overdue : [];
  const upcoming = Array.isArray(dueAlerts?.upcoming) ? dueAlerts.upcoming : [];

  if (!overdue.length && !upcoming.length) {
    container.classList.add("d-none");
    container.innerHTML = "";
    return;
  }

  const allItems = [
    ...overdue.map((item) => ({ ...item, _kind: "overdue" })),
    ...upcoming.map((item) => ({ ...item, _kind: "upcoming" })),
  ];

  const totalAmount = round2(
    allItems.reduce((sum, item) => sum + Math.max(toNumber(item.amount, 0), 0), 0)
  );

  const countParts = [];
  if (overdue.length) {
    countParts.push(
      `<span class="mf-due-count is-overdue"><span class="mf-due-dot is-overdue" aria-hidden="true"></span>${overdue.length} vencida${overdue.length === 1 ? "" : "s"}</span>`
    );
  }
  if (upcoming.length) {
    countParts.push(
      `<span class="mf-due-count is-upcoming"><span class="mf-due-dot is-upcoming" aria-hidden="true"></span>${upcoming.length} próxima${upcoming.length === 1 ? "" : "s"}</span>`
    );
  }

  const MAX_VISIBLE = 5;
  const visibleItems = allItems.slice(0, MAX_VISIBLE);
  const hiddenCount = Math.max(allItems.length - visibleItems.length, 0);

  const rowsHtml = visibleItems
    .map((item) => {
      const isOverdue = item._kind === "overdue";
      const days = Number(item.daysUntilDue || 0);
      let timingLabel;
      if (isOverdue) {
        const daysLate = Math.abs(days);
        timingLabel =
          daysLate === 1 ? "Atrasada há 1 dia" : `Atrasada há ${daysLate} dias`;
      } else {
        timingLabel =
          days === 0
            ? "Vence hoje"
            : days === 1
              ? "Vence amanhã"
              : `Vence em ${days} dias`;
      }

      const kindClass = isOverdue ? "is-overdue" : "is-upcoming";
      const categoryTag = item.category
        ? `<span class="mf-due-cat">${escapeHtml(item.category)}</span>`
        : "";

      const targetHref = item.accountType === "credit_card" ? "cards.html" : "contas.html";

      return `
        <a href="${targetHref}" class="mf-due-row">
          <div class="mf-due-row-left">
            <span class="mf-due-dot ${kindClass}" aria-hidden="true"></span>
            <div class="mf-due-row-text">
              <span class="mf-due-name">${escapeHtml(item.name)}</span>
              ${categoryTag}
            </div>
          </div>
          <div class="mf-due-row-right">
            <span class="mf-due-when ${kindClass}">${timingLabel}</span>
            <strong class="mf-due-amount mf-money-blur">${formatMoney(item.amount)}</strong>
            <i class="fa-solid fa-chevron-right mf-due-chevron" aria-hidden="true"></i>
          </div>
        </a>
      `;
    })
    .join("");

  const moreRowHtml =
    hiddenCount > 0
      ? `
        <a href="contas.html" class="mf-due-more">
          <span>+ ${hiddenCount} outra${hiddenCount === 1 ? "" : "s"} conta${hiddenCount === 1 ? "" : "s"} pendente${hiddenCount === 1 ? "" : "s"}</span>
          <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
        </a>
      `
      : "";

  container.innerHTML = `
    <section class="mf-due-panel" aria-label="Vencimentos pendentes">
      <header class="mf-due-head">
        <div class="mf-due-head-left">
          <span class="mf-due-title">Vencimentos</span>
          <div class="mf-due-counts">${countParts.join("")}</div>
        </div>
        <div class="mf-due-head-right">
          <span class="mf-due-total mf-money-blur" title="Soma das contas listadas">${formatMoney(totalAmount)}</span>
          <a href="contas.html" class="mf-due-manage">
            <span>Contas</span>
            <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
          </a>
        </div>
      </header>
      <div class="mf-due-rows">
        ${rowsHtml}
        ${moreRowHtml}
      </div>
    </section>
  `;
  container.classList.remove("d-none");
}

function renderDashboardBudgets(budgets, formatMoney) {
  const section = document.getElementById("dashboardBudgetSection");
  const listEl = document.getElementById("dashboardBudgetsList");
  if (!section || !listEl) return;

  const items = Array.isArray(budgets) ? budgets : [];
  if (!items.length) {
    section.classList.add("d-none");
    listEl.innerHTML = "";
    return;
  }

  const ordered = [...items].sort((a, b) => Number(b.percentUsed || 0) - Number(a.percentUsed || 0));

  listEl.innerHTML = ordered
    .slice(0, 6)
    .map((b) => {
      const pct = Math.max(0, Number(b.percentUsed || 0));
      const clampedPct = Math.min(pct, 100);
      const barClass =
        b.status === "exceeded"
          ? "bg-danger"
          : b.status === "warning"
            ? "bg-warning"
            : "bg-success";
      const badgeClass =
        b.status === "exceeded"
          ? "text-bg-danger"
          : b.status === "warning"
            ? "text-bg-warning"
            : "text-bg-success";
      const statusLabel =
        b.status === "exceeded"
          ? "Excedido"
          : b.status === "warning"
            ? "Atenção"
            : "Dentro da meta";

      const catInfo =
        dashboardCategoryMap instanceof Map
          ? dashboardCategoryMap.get(normalizeDashboardText(b.category))
          : null;
      const budgetTitleHtml =
        catInfo && window.MFCategoryIcons?.renderBadgeHtml
          ? window.MFCategoryIcons.renderBadgeHtml(catInfo, b.category)
          : `<strong class="text-truncate">${escapeHtml(b.category)}</strong>`;

      return `
        <div class="col">
          <div class="card p-3 shadow-sm h-100">
            <div class="d-flex justify-content-between align-items-center gap-2 mb-2">
              <div class="text-truncate">${budgetTitleHtml}</div>
              <span class="badge ${badgeClass}">${statusLabel}</span>
            </div>
            <div class="small text-muted mb-2">
              <span class="mf-money-blur">${formatMoney(b.spent)}</span> de <span class="mf-money-blur">${formatMoney(b.monthlyLimit)}</span> (${pct.toFixed(0)}%)
            </div>
            <div class="progress" style="height: 8px;" role="progressbar" aria-valuenow="${Math.round(clampedPct)}" aria-valuemin="0" aria-valuemax="100">
              <div class="progress-bar ${barClass}" style="width: ${clampedPct}%"></div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  section.classList.remove("d-none");
}

function buildFlowTransactionsFromSummary(monthlyFlow = []) {
  return (Array.isArray(monthlyFlow) ? monthlyFlow : [])
    .filter((row) => row && row.year && row.month && (row.type === "income" || row.type === "expense"))
    .map((row) => ({
      date: new Date(Number(row.year), Number(row.month) - 1, 15, 12, 0, 0, 0).toISOString(),
      type: row.type,
      value: Number(row.total || 0),
    }));
}

/* ===============================
   RESUMO & GRÁFICOS (1 ÚNICA REQUISIÇÃO)
================================ */

async function loadDashboardData(month, year) {
  const skel = window.MFSkeleton;
  const kpiIds = [
    "balance",
    "income",
    "expense",
    "monthlyEconomyValue",
    "monthlyEconomyExpense",
    "monthlyEconomyRate",
    "spendingProfileTotal",
    "spendingProfileFixed",
    "spendingProfileVariable",
    "spendingProfilePlanned",
    "spendingProfileUnexpected",
  ];

  if (skel) {
    skel.setTextLoading(kpiIds, true);
    skel.setChartLoading("incomeExpenseChart", true);
    skel.setChartLoading("expenseCategoryChart", true);

    const latestList = document.getElementById("latestTransactionsList");
    const latestSection = document.getElementById("latestTransactionsSection");
    if (latestList && !latestList.children.length) {
      latestSection?.classList.remove("d-none");
      skel.listRows(latestList, { count: 3, showIcon: true, showRight: true });
    }
  }

  try {
    const tzOffset = new Date().getTimezoneOffset();
    const summary = await apiFetch(
      `/dashboard/summary?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&tzOffset=${encodeURIComponent(tzOffset)}`
    );

    const formatMoney = (value) => {
      if (typeof formatCurrency === "function") return formatCurrency(value);
      return Number(value || 0).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      });
    };

    const latestTransactionsList = Array.isArray(summary?.latestTransactions)
      ? summary.latestTransactions
      : [];
    const monthTransactionsList = Array.isArray(summary?.monthTransactions)
      ? summary.monthTransactions
      : [];

    if (summary?.financialSettings) {
      dashboardFinancialSettings = summary.financialSettings;
    }
    if (summary?.balanceBreakdown) {
      dashboardBalanceBreakdown = summary.balanceBreakdown;
    }
    if (Array.isArray(summary?.patrimonyItems)) {
      dashboardPatrimonyItems = summary.patrimonyItems;
    }
    dashboardBankAccounts = Array.isArray(summary?.bankAccounts) ? summary.bankAccounts : [];
    renderDashboardPendingBanner(Number(summary?.pendingApprovalCount || 0));
    renderDashboardBankAccounts(dashboardBankAccounts, formatMoney);

    if (window.MFCategoryIcons?.buildCategoryMap) {
      dashboardCategoryMap = window.MFCategoryIcons.buildCategoryMap(summary?.categories || []);
    }
    window.getDashboardCategoryMap = () => dashboardCategoryMap;
    if (typeof window.setDashboardCategoryColors === "function") {
      window.setDashboardCategoryColors(summary?.categories || []);
    }

    renderLatestTransactions(latestTransactionsList, formatMoney);

    const incomeMonth = round2(toNumber(summary?.income, 0));
    const expenseMonth = round2(toNumber(summary?.expense, 0));
    const monthlyBalance = round2(toNumber(summary?.balance, incomeMonth - expenseMonth));
    const summaryTotalBalance = getDashboardTotalBalanceFromSummary(summary);
    const dashboardBalance = Number.isFinite(summaryTotalBalance)
      ? summaryTotalBalance
      : monthlyBalance;

    document.getElementById("income").innerText = formatMoney(incomeMonth);
    document.getElementById("expense").innerText = formatMoney(expenseMonth);
    document.getElementById("balance").innerText = formatMoney(dashboardBalance);
    updateBalanceCompositionNote(dashboardFinancialSettings?.balanceConfig);

    renderMonthlyEconomy(monthlyBalance, expenseMonth, formatMoney, dashboardFinancialSettings);
    renderSpendingProfile(monthTransactionsList, formatMoney);
    renderDashboardDueAlerts(summary?.dueAlerts, formatMoney);
    renderDashboardBudgets(summary?.budgets, formatMoney);

    const boxesData = extractArrayFromPayloadStrict(summary, ["boxes", "items"]);
    renderDashboardBoxes(boxesData, formatMoney);

    const accountsData = extractArrayFromPayloadStrict(summary, ["accounts", "items"]);
    renderDashboardAccounts(accountsData, formatMoney);

    const periodLabelText =
      String(document.getElementById("periodLabel")?.textContent || "").trim() ||
      formatSpendingProfilePeriodLabel(month, year);

    dashboardOverviewSnapshot = {
      month: Number(month),
      year: Number(year),
      periodLabel: periodLabelText,
      totalBalance: dashboardBalance,
      income: incomeMonth,
      expense: expenseMonth,
      monthlyBalance,
      monthlyFlow: Array.isArray(summary?.monthlyFlow) ? summary.monthlyFlow : [],
      monthTransactions: monthTransactionsList,
      boxes: boxesData,
      accounts: accountsData,
      balanceBreakdown: { ...dashboardBalanceBreakdown },
      financialSettings: { ...dashboardFinancialSettings },
    };

    const flipScene = document.getElementById("mfDashboardFlipScene");
    if (flipScene && flipScene.classList.contains("is-flipped")) {
      populateOverviewKpis(false);
      renderOverviewStageChart();
    }

    const flowTransactions = buildFlowTransactionsFromSummary(summary?.monthlyFlow);

    if (typeof window.setDashboardTransactions === "function") {
      window.setDashboardTransactions(monthTransactionsList);
    }
    if (typeof window.setDashboardAllTransactions === "function") {
      window.setDashboardAllTransactions(flowTransactions);
    }
    if (typeof window.setDashboardFlowReference === "function") {
      window.setDashboardFlowReference(month, year);
    }

    if (typeof renderIncomeExpenseChart === "function") {
      renderIncomeExpenseChart(flowTransactions, { month, year });
    }
    if (typeof renderExpenseCategoryChart === "function") {
      renderExpenseCategoryChart(monthTransactionsList);
    }
    if (typeof window.updateChartExpandersAvailability === "function") {
      window.updateChartExpandersAvailability();
    }
    if (typeof window.syncAdvancedComparisonPeriod === "function") {
      window.syncAdvancedComparisonPeriod(month, year);
    }
  } catch (err) {
    console.error(err);
    renderLatestTransactions([], null);
    showAlert("Erro ao carregar resumo", "danger", "triangle-exclamation");
  } finally {
    if (skel) {
      skel.setTextLoading(kpiIds, false);
      skel.setChartLoading("incomeExpenseChart", false);
      skel.setChartLoading("expenseCategoryChart", false);
      skel.clearBusy(["latestTransactionsList", "boxes", "accounts", "dashboardBudgetsList"]);
    }
  }
}

async function loadSummary(month, year) {
  return loadDashboardData(month, year);
}

async function loadCharts() {
  // Os gráficos agora são populados junto com loadDashboardData em 1 única requisição.
}

function applyFilter() {
  const month = document.getElementById("month").value;
  const year = document.getElementById("year").value;
  loadDashboardData(month, year);
}

function parseBrMoneyInput(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const text = String(raw || "").trim();
  if (!text) return 0;
  const normalized = text.includes(",")
    ? text.replace(/\./g, "").replace(",", ".")
    : text;
  const num = Number(normalized.replace(/[^\d.-]/g, ""));
  return Number.isFinite(num) ? round2(num) : 0;
}

function updateBalanceCompositionNote(cfg) {
  const noteEl = document.getElementById("balanceCompositionNote");
  if (!noteEl) return;

  const c = cfg || {};
  const parts = [];
  if (c.includeWalletTransactions !== false) parts.push("Carteira");
  if (c.includeCash !== false) parts.push("Dinheiro em papel");
  if (c.includeAssets) parts.push("Bens");
  if (c.includeBoxes) parts.push("Caixinhas");
  if (c.includeOpenFinance) parts.push("Open Finance");
  if (Math.abs(toNumber(c.initialAdjustment, 0)) > 0) parts.push("Ajuste manual");

  const isDefaultOnlyWallet =
    c.includeWalletTransactions !== false &&
    c.includeCash !== false &&
    !c.includeAssets &&
    !c.includeBoxes &&
    !c.includeOpenFinance &&
    Math.abs(toNumber(c.initialAdjustment, 0)) === 0 &&
    toNumber(dashboardBalanceBreakdown?.cashTotal, 0) === 0;

  if (isDefaultOnlyWallet) {
    noteEl.textContent = "Balanço geral entre todas as entradas e saídas";
    return;
  }

  noteEl.textContent = parts.length
    ? `Composto por: ${parts.join(" + ")}`
    : "Nenhuma fonte selecionada no saldo";
}

function bindEconomyGoalModal() {
  const modalEl = document.getElementById("economyGoalModal");
  const goalInput = document.getElementById("economyGoalPercentInput");
  const limitInput = document.getElementById("monthlySpendingLimitInput");
  const saveBtn = document.getElementById("saveEconomyGoalBtn");
  if (!modalEl || !goalInput || !limitInput || !saveBtn) return;

  modalEl.addEventListener("show.bs.modal", () => {
    const pct = Math.max(0, Math.min(100, toNumber(dashboardFinancialSettings?.savingsGoalPercent, 20)));
    const cap = Math.max(0, round2(toNumber(dashboardFinancialSettings?.monthlySpendingLimit, 0)));
    goalInput.value = String(Math.round(pct));
    limitInput.value = cap > 0 ? cap.toFixed(2).replace(".", ",") : "";
  });

  saveBtn.addEventListener("click", async () => {
    const savingsGoalPercent = Math.max(0, Math.min(100, toNumber(goalInput.value, 20)));
    const monthlySpendingLimit = Math.max(0, parseBrMoneyInput(limitInput.value));

    try {
      saveBtn.disabled = true;
      const res = await apiFetch("/dashboard/preferences", "PATCH", {
        savingsGoalPercent,
        monthlySpendingLimit,
      });
      if (res?.financialSettings) {
        dashboardFinancialSettings = res.financialSettings;
      }
      bootstrap.Modal.getOrCreateInstance(modalEl).hide();
      showAlert("Metas de economia e gastos atualizadas!", "success", "check");
      applyFilter();
    } catch (err) {
      showAlert(err.message || "Erro ao salvar metas.", "danger", "triangle-exclamation");
    } finally {
      saveBtn.disabled = false;
    }
  });
}

function renderDashboardPendingBanner(count) {
  const banner = document.getElementById("dashboardPendingApprovalsBanner");
  const titleEl = document.getElementById("dashboardPendingTitle");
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

function renderDashboardBankAccounts(bankAccounts, formatMoney) {
  const section = document.getElementById("dashboardBankAccountsSection");
  const totalEl = document.getElementById("dashboardBankAccountsTotal");
  const hintEl = document.getElementById("dashboardBankAccountsHint");
  const listEl = document.getElementById("dashboardBankAccountsList");
  if (!section || !listEl) return;

  const list = Array.isArray(bankAccounts) ? bankAccounts : [];
  if (!list.length) {
    section.classList.add("d-none");
    listEl.innerHTML = "";
    return;
  }

  const bc = dashboardFinancialSettings?.balanceConfig || {};
  const includeOF = Boolean(bc.includeOpenFinance);
  const excludedSet = new Set(
    Array.isArray(bc.excludedOpenFinanceAccountIds) ? bc.excludedOpenFinanceAccountIds : []
  );

  let selectedTotal = 0;
  let selectedCount = 0;
  list.forEach((acc) => {
    const isCounted = includeOF && acc.syncEnabled !== false && !excludedSet.has(acc.pluggyAccountId);
    if (isCounted) {
      selectedTotal = round2(selectedTotal + toNumber(acc.balance, 0));
      selectedCount += 1;
    }
  });

  if (totalEl) {
    totalEl.textContent =
      typeof formatMoney === "function" ? formatMoney(selectedTotal) : `R$ ${selectedTotal.toFixed(2)}`;
  }
  if (hintEl) {
    hintEl.textContent =
      selectedCount > 0
        ? `${selectedCount} de ${list.length} conta${list.length === 1 ? "" : "s"} bancária${list.length === 1 ? "" : "s"} ativa${selectedCount === 1 ? "" : "s"} no saldo, entradas e saídas.`
        : "Ative os bancos abaixo para somar seus saldos e movimentações no painel.";
  }

  listEl.innerHTML = list
    .map((acc, index) => {
      const isChecked = includeOF && acc.syncEnabled !== false && !excludedSet.has(acc.pluggyAccountId);
      const bankColor = /^#[0-9a-f]{3,8}$/i.test(String(acc.institutionColor || "")) ? acc.institutionColor : "#64748b";
      const iconHtml =
        window.MFBankIcons && typeof window.MFBankIcons.renderBankIconHtml === "function"
          ? window.MFBankIcons.renderBankIconHtml({
              name: acc.institutionName,
              color: acc.institutionColor,
              imageUrl: acc.institutionImageUrl,
              size: 36,
            })
          : "";
      const tail = acc.number ? ` · •••• ${escapeHtml(String(acc.number).slice(-4))}` : "";
      const subLabel =
        String(acc.subtype || "").toUpperCase() === "SAVINGS_ACCOUNT"
          ? "Poupança"
          : "Conta Corrente";
      const bal = toNumber(acc.balance, 0);
      const balStr = typeof formatMoney === "function" ? formatMoney(bal) : `R$ ${bal.toFixed(2)}`;
      return `
        <div class="mf-home-bank-row ${isChecked ? "" : "is-excluded"}" style="--bank-color:${bankColor};--cascade-i:${index}">
          <div class="mf-home-bank-left">
            ${iconHtml}
            <div class="mf-home-bank-info">
              <div class="mf-home-bank-name">${escapeHtml(acc.institutionName || "Banco")}</div>
              <div class="mf-home-bank-sub">${escapeHtml(acc.name)} · ${subLabel}${tail}</div>
            </div>
          </div>
          <div class="mf-home-bank-right">
            <span class="mf-home-bank-balance mf-mono mf-money-blur ${bal < 0 ? "is-negative" : ""}">${balStr}</span>
            <label class="mf-home-bank-toggle form-check form-switch">
              <input
                type="checkbox"
                class="form-check-input js-home-bank-toggle"
                data-account-id="${escapeHtml(acc.pluggyAccountId)}"
                ${isChecked ? "checked" : ""}
                aria-label="Incluir ${escapeHtml(acc.institutionName)} no painel"
              />
              <span>Contar</span>
            </label>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll(".js-home-bank-toggle").forEach((input) => {
    input.addEventListener("change", () => handleHomeBankToggle(input));
  });

  // Cascade: accounts sit stacked like cards; a tap fans them out (and back)
  const cascade = list.length > 1;
  listEl.classList.toggle("is-cascade", cascade);
  if (!cascade) listEl.classList.remove("is-expanded");
  listEl.setAttribute("aria-expanded", listEl.classList.contains("is-expanded") ? "true" : "false");
  if (!listEl.dataset.cascadeBound) {
    listEl.dataset.cascadeBound = "1";
    listEl.addEventListener("click", (e) => {
      if (!listEl.classList.contains("is-cascade")) return;
      if (e.target.closest("input, label, button, a")) return;
      const expanded = listEl.classList.toggle("is-expanded");
      listEl.setAttribute("aria-expanded", expanded ? "true" : "false");
    });
  }

  section.classList.remove("d-none");
}

async function handleHomeBankToggle(changedInput) {
  const allToggles = Array.from(document.querySelectorAll("#dashboardBankAccountsList .js-home-bank-toggle"));
  const nextExcluded = [];
  let checkedCount = 0;

  allToggles.forEach((el) => {
    const id = String(el.dataset.accountId || "").trim();
    if (!id) return;
    if (el.checked) checkedCount += 1;
    else nextExcluded.push(id);
  });

  allToggles.forEach((el) => {
    el.disabled = true;
  });

  try {
    const nextBalanceConfig = {
      ...(dashboardFinancialSettings?.balanceConfig || {}),
      includeOpenFinance: checkedCount > 0,
      excludedOpenFinanceAccountIds: nextExcluded,
    };
    const res = await apiFetch("/dashboard/preferences", "PATCH", {
      balanceConfig: nextBalanceConfig,
    });
    if (res?.financialSettings) {
      dashboardFinancialSettings = res.financialSettings;
    }
    applyFilter();
  } catch (err) {
    if (changedInput) changedInput.checked = !changedInput.checked;
    showAlert(err.message || "Erro ao atualizar seleção de bancos.", "danger", "triangle-exclamation");
  } finally {
    allToggles.forEach((el) => {
      el.disabled = false;
    });
  }
}

function readBalanceModalConfigFromInputs() {
  const bankCheckboxes = Array.from(
    document.querySelectorAll("#cfgBankAccountsChecklist .js-cfg-bank-check")
  );
  const excludedOpenFinanceAccountIds = bankCheckboxes.length
    ? bankCheckboxes
        .filter((cb) => !cb.checked)
        .map((cb) => String(cb.dataset.accountId || "").trim())
        .filter(Boolean)
    : Array.isArray(dashboardFinancialSettings?.balanceConfig?.excludedOpenFinanceAccountIds)
      ? dashboardFinancialSettings.balanceConfig.excludedOpenFinanceAccountIds
      : [];

  return {
    includeWalletTransactions: Boolean(document.getElementById("cfgIncludeWallet")?.checked),
    includeCash: Boolean(document.getElementById("cfgIncludeCash")?.checked),
    includeAssets: Boolean(document.getElementById("cfgIncludeAssets")?.checked),
    includeBoxes: Boolean(document.getElementById("cfgIncludeBoxes")?.checked),
    includeOpenFinance: Boolean(document.getElementById("cfgIncludeOpenFinance")?.checked),
    excludedOpenFinanceAccountIds,
    initialAdjustment: round2(toNumber(document.getElementById("cfgInitialAdjustment")?.value, 0)),
  };
}

function computeSelectedModalOpenFinanceTotal(cfg) {
  if (!Array.isArray(dashboardBankAccounts) || !dashboardBankAccounts.length) {
    return toNumber(dashboardBalanceBreakdown?.openFinanceTotal, 0);
  }
  const excludedSet = new Set(cfg?.excludedOpenFinanceAccountIds || []);
  return round2(
    dashboardBankAccounts
      .filter((a) => a.syncEnabled !== false && !excludedSet.has(a.pluggyAccountId))
      .reduce((acc, a) => acc + toNumber(a.balance, 0), 0)
  );
}

function updateBalanceModalPreview() {
  const previewEl = document.getElementById("balanceModalPreviewValue");
  const badgeEl = document.getElementById("balanceModalActiveSourcesBadge");
  const ofAmtEl = document.getElementById("cfgOpenFinanceAmt");
  const checklistEl = document.getElementById("cfgBankAccountsChecklist");
  if (!previewEl) return;

  const cfg = readBalanceModalConfigFromInputs();
  const bd = dashboardBalanceBreakdown || {};
  const selectedOfTotal = computeSelectedModalOpenFinanceTotal(cfg);
  const fmt = (v) =>
    typeof formatCurrency === "function" ? formatCurrency(round2(v)) : `R$ ${round2(v).toFixed(2)}`;

  if (ofAmtEl) {
    ofAmtEl.textContent = fmt(selectedOfTotal);
  }
  if (checklistEl && dashboardBankAccounts.length) {
    checklistEl.style.opacity = cfg.includeOpenFinance ? "1" : "0.5";
  }

  let total = 0;
  let activeCount = 0;

  if (cfg.includeWalletTransactions) {
    total += toNumber(bd.walletBalance, 0);
    activeCount++;
  }
  if (cfg.includeCash) {
    total += toNumber(bd.cashTotal, 0);
    activeCount++;
  }
  if (cfg.includeAssets) {
    total += toNumber(bd.assetsTotal, 0);
    activeCount++;
  }
  if (cfg.includeBoxes) {
    total += toNumber(bd.boxesTotal, 0);
    activeCount++;
  }
  if (cfg.includeOpenFinance) {
    total += selectedOfTotal;
    activeCount++;
  }
  total += toNumber(bd.adjustmentsTotal, 0) + toNumber(cfg.initialAdjustment, 0);

  previewEl.textContent = fmt(total);
  if (badgeEl) {
    badgeEl.textContent = `${activeCount} fonte${activeCount === 1 ? "" : "s"} ativa${activeCount === 1 ? "" : "s"}`;
  }
}

function renderPatrimonyItemsList() {
  const listEl = document.getElementById("patrimonyItemsList");
  const emptyEl = document.getElementById("patrimonyItemsEmpty");
  if (!listEl || !emptyEl) return;

  const items = Array.isArray(dashboardPatrimonyItems) ? dashboardPatrimonyItems : [];
  if (!items.length) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("d-none");
    return;
  }

  emptyEl.classList.add("d-none");
  const kindLabels = {
    cash: { label: "Dinheiro em papel", icon: "fa-money-bill-wave" },
    asset: { label: "Bem / Patrimônio", icon: "fa-gem" },
    adjustment: { label: "Ajuste", icon: "fa-sliders" },
  };

  listEl.innerHTML = items
    .map((item) => {
      const k = kindLabels[item.kind] || kindLabels.cash;
      const itemId = String(item._id || item.id || "");
      const amt = typeof formatCurrency === "function"
        ? formatCurrency(item.amount || 0)
        : `R$ ${Number(item.amount || 0).toFixed(2)}`;
      return `
        <div class="mf-patrimony-item">
          <div class="mf-patrimony-item-info">
            <span class="mf-cat-badge flex-shrink-0" style="--mf-cat-color: #3b82f6;">
              <i class="fa-solid ${k.icon}"></i>
            </span>
            <div class="min-w-0">
              <div class="fw-semibold text-truncate">${escapeHtml(item.name)}</div>
              <small class="text-muted">${k.label}</small>
            </div>
          </div>
          <div class="mf-patrimony-item-actions">
            <strong class="mf-mono mf-money-blur text-nowrap">${amt}</strong>
            <button type="button" class="btn btn-sm btn-outline-danger js-delete-patrimony" data-patrimony-id="${escapeHtml(itemId)}" aria-label="Remover item">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
        </div>
      `;
    })
    .join("");
}

function syncBreakdownFromPatrimonyItems(items) {
  const list = Array.isArray(items) ? items : [];
  dashboardBalanceBreakdown.cashTotal = round2(
    list.filter((i) => i.kind === "cash" && i.includeInBalance !== false).reduce((a, i) => a + toNumber(i.amount, 0), 0)
  );
  dashboardBalanceBreakdown.assetsTotal = round2(
    list.filter((i) => i.kind === "asset" && i.includeInBalance !== false).reduce((a, i) => a + toNumber(i.amount, 0), 0)
  );
  dashboardBalanceBreakdown.adjustmentsTotal = round2(
    list.filter((i) => i.kind === "adjustment" && i.includeInBalance !== false).reduce((a, i) => a + toNumber(i.amount, 0), 0)
  );
}

function populateBalanceConfigModal() {
  const cfg = dashboardFinancialSettings?.balanceConfig || {};
  const bd = dashboardBalanceBreakdown || {};
  const fmt = (v) => (typeof formatCurrency === "function" ? formatCurrency(v || 0) : `R$ ${Number(v || 0).toFixed(2)}`);

  const wAmt = document.getElementById("cfgWalletAmt");
  const cAmt = document.getElementById("cfgCashAmt");
  const aAmt = document.getElementById("cfgAssetsAmt");
  const bAmt = document.getElementById("cfgBoxesAmt");
  const oAmt = document.getElementById("cfgOpenFinanceAmt");
  if (wAmt) wAmt.textContent = fmt(bd.walletBalance);
  if (cAmt) cAmt.textContent = fmt(bd.cashTotal);
  if (aAmt) aAmt.textContent = fmt(bd.assetsTotal);
  if (bAmt) bAmt.textContent = fmt(bd.boxesTotal);
  if (oAmt) oAmt.textContent = fmt(bd.openFinanceTotal);

  const chkW = document.getElementById("cfgIncludeWallet");
  const chkC = document.getElementById("cfgIncludeCash");
  const chkA = document.getElementById("cfgIncludeAssets");
  const chkB = document.getElementById("cfgIncludeBoxes");
  const chkO = document.getElementById("cfgIncludeOpenFinance");
  const adjInput = document.getElementById("cfgInitialAdjustment");

  if (chkW) chkW.checked = cfg.includeWalletTransactions !== false;
  if (chkC) chkC.checked = cfg.includeCash !== false;
  if (chkA) chkA.checked = Boolean(cfg.includeAssets);
  if (chkB) chkB.checked = Boolean(cfg.includeBoxes);
  if (chkO) chkO.checked = Boolean(cfg.includeOpenFinance);
  if (adjInput) adjInput.value = toNumber(cfg.initialAdjustment, 0) !== 0 ? String(round2(cfg.initialAdjustment)) : "";

  const bankChecklistEl = document.getElementById("cfgBankAccountsChecklist");
  if (bankChecklistEl) {
    if (!dashboardBankAccounts.length) {
      bankChecklistEl.classList.add("d-none");
      bankChecklistEl.innerHTML = "";
    } else {
      const excludedSet = new Set(Array.isArray(cfg.excludedOpenFinanceAccountIds) ? cfg.excludedOpenFinanceAccountIds : []);
      bankChecklistEl.innerHTML = dashboardBankAccounts
        .map((acc) => {
          const checked = !excludedSet.has(acc.pluggyAccountId);
          const iconHtml =
            window.MFBankIcons && typeof window.MFBankIcons.renderBankIconHtml === "function"
              ? window.MFBankIcons.renderBankIconHtml({
                  name: acc.institutionName,
                  color: acc.institutionColor,
                  imageUrl: acc.institutionImageUrl,
                  size: 22,
                  extraClass: "mf-bank-emblem-mini",
                })
              : "";
          return `
            <label class="mf-cfg-bank-item">
              <span class="mf-cfg-bank-item-left">
                <input
                  type="checkbox"
                  class="form-check-input js-cfg-bank-check m-0"
                  data-account-id="${escapeHtml(acc.pluggyAccountId)}"
                  ${checked ? "checked" : ""}
                />
                ${iconHtml}
                <span class="mf-cfg-bank-item-name">${escapeHtml(acc.institutionName)} — ${escapeHtml(acc.name)}</span>
              </span>
              <span class="mf-cfg-bank-item-val mf-mono mf-money-blur">${fmt(acc.balance)}</span>
            </label>
          `;
        })
        .join("");
      bankChecklistEl.querySelectorAll(".js-cfg-bank-check").forEach((cb) => {
        cb.addEventListener("change", () => {
          if (cb.checked && chkO && !chkO.checked) chkO.checked = true;
          updateBalanceModalPreview();
        });
      });
      bankChecklistEl.classList.remove("d-none");
    }
  }

  renderPatrimonyItemsList();
  updateBalanceModalPreview();
}

function bindBalanceConfigModal() {
  const modalEl = document.getElementById("balanceConfigModal");
  if (!modalEl) return;

  modalEl.addEventListener("show.bs.modal", populateBalanceConfigModal);

  modalEl.querySelectorAll(".js-bal-toggle").forEach((el) => {
    el.addEventListener("change", updateBalanceModalPreview);
  });
  document.getElementById("cfgInitialAdjustment")?.addEventListener("input", updateBalanceModalPreview);

  const saveBtn = document.getElementById("saveBalanceConfigBtn");
  saveBtn?.addEventListener("click", async () => {
    const balanceConfig = readBalanceModalConfigFromInputs();
    try {
      saveBtn.disabled = true;
      const res = await apiFetch("/dashboard/preferences", "PATCH", { balanceConfig });
      if (res?.financialSettings) {
        dashboardFinancialSettings = res.financialSettings;
      }
      showAlert("Composição do saldo salva com sucesso!", "success", "check");
      applyFilter();
      bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    } catch (err) {
      showAlert(err.message || "Erro ao salvar composição do saldo.", "danger", "triangle-exclamation");
    } finally {
      saveBtn.disabled = false;
    }
  });

  const addBtn = document.getElementById("addPatrimonyItemBtn");
  addBtn?.addEventListener("click", async () => {
    const nameEl = document.getElementById("newPatrimonyName");
    const kindEl = document.getElementById("newPatrimonyKind");
    const amtEl = document.getElementById("newPatrimonyAmount");
    const name = String(nameEl?.value || "").trim();
    const kind = String(kindEl?.value || "cash");
    const amount = parseBrMoneyInput(amtEl?.value || 0);

    if (!name) {
      showAlert("Informe uma descrição para o item ou bem.", "warning", "triangle-exclamation");
      nameEl?.focus();
      return;
    }

    try {
      addBtn.disabled = true;
      const res = await apiFetch("/dashboard/patrimony", "POST", { name, kind, amount });
      if (Array.isArray(res?.patrimonyItems)) {
        dashboardPatrimonyItems = res.patrimonyItems;
        syncBreakdownFromPatrimonyItems(res.patrimonyItems);
      }
      if (kind === "cash" && document.getElementById("cfgIncludeCash")) {
        document.getElementById("cfgIncludeCash").checked = true;
      }
      if (kind === "asset" && document.getElementById("cfgIncludeAssets") && !document.getElementById("cfgIncludeAssets").checked) {
        // Auto-ativar se usuário acabou de cadastrar um bem para facilitar a experiência
        document.getElementById("cfgIncludeAssets").checked = true;
        await apiFetch("/dashboard/preferences", "PATCH", {
          balanceConfig: readBalanceModalConfigFromInputs(),
        });
      }
      if (nameEl) nameEl.value = "";
      if (amtEl) amtEl.value = "";
      populateBalanceConfigModal();
      applyFilter();
      showAlert("Item adicionado à composição do patrimônio!", "success", "check");
    } catch (err) {
      showAlert(err.message || "Erro ao adicionar item.", "danger", "triangle-exclamation");
    } finally {
      addBtn.disabled = false;
    }
  });

  document.getElementById("patrimonyItemsList")?.addEventListener("click", async (event) => {
    const btn = event.target.closest(".js-delete-patrimony");
    if (!btn) return;
    const itemId = btn.dataset.patrimonyId;
    if (!itemId) return;

    try {
      btn.disabled = true;
      const res = await apiFetch(`/dashboard/patrimony/${encodeURIComponent(itemId)}`, "DELETE");
      if (Array.isArray(res?.patrimonyItems)) {
        dashboardPatrimonyItems = res.patrimonyItems;
        syncBreakdownFromPatrimonyItems(res.patrimonyItems);
      }
      populateBalanceConfigModal();
      applyFilter();
    } catch (err) {
      showAlert(err.message || "Erro ao remover item.", "danger", "triangle-exclamation");
      btn.disabled = false;
    }
  });
}

/* ==========================================================================
   PALCO GIRATÓRIO DE INDICADORES (ROTATING ANIMATED OVERVIEW CHART)
   ========================================================================== */
function computeOverviewTotals(snap) {
  const s = snap || dashboardOverviewSnapshot || {};
  const balance = round2(toNumber(s.totalBalance, 0));
  const income = Math.max(round2(toNumber(s.income, 0)), 0);
  const expense = Math.max(round2(toNumber(s.expense, 0)), 0);
  const net = round2(toNumber(s.monthlyBalance, income - expense));
  const boxesFromBreakdown = round2(toNumber(s.balanceBreakdown?.boxesTotal, 0));
  const boxesSum = Array.isArray(s.boxes) && s.boxes.length
    ? round2(s.boxes.reduce((acc, b) => acc + Math.max(toNumber(b?.currentValue, 0), 0), 0))
    : boxesFromBreakdown;
  const cashAndAssets = round2(
    Math.max(toNumber(s.balanceBreakdown?.cashTotal, 0), 0) +
      Math.max(toNumber(s.balanceBreakdown?.assetsTotal, 0), 0)
  );
  const openAccounts = Array.isArray(s.accounts)
    ? round2(
        s.accounts.reduce((acc, rawAcc) => {
          const calc = calculateDashboardAccount(normalizeDashboardAccount(rawAcc));
          return acc + Math.max(toNumber(calc?.remainingAmount, 0), 0);
        }, 0)
      )
    : 0;
  const savingsRate = income > 0 ? Math.max(0, Math.min(100, (net / income) * 100)) : 0;

  return {
    balance,
    income,
    expense,
    net,
    boxes: boxesSum,
    cashAndAssets,
    openAccounts,
    savingsRate,
  };
}

function populateOverviewKpis(animate = true) {
  const snap = dashboardOverviewSnapshot;
  const periodChip = document.getElementById("mfOverviewPeriodChip");
  const rateEl = document.getElementById("ovKpiRate");
  const elBal = document.getElementById("ovKpiBalance");
  const elInc = document.getElementById("ovKpiIncome");
  const elExp = document.getElementById("ovKpiExpense");
  const elNet = document.getElementById("ovKpiNet");
  const elBox = document.getElementById("ovKpiBoxes");
  if (!elBal || !elInc || !elExp || !elNet || !elBox) return;

  if (periodChip) {
    periodChip.textContent = snap?.periodLabel || "-- ----";
  }

  const fmt = (val) =>
    typeof formatCurrency === "function"
      ? formatCurrency(round2(val))
      : `R$ ${round2(val).toFixed(2)}`;

  const totals = computeOverviewTotals(snap);

  if (rateEl) {
    rateEl.textContent = `${Math.round(totals.savingsRate)}%`;
  }

  elNet.classList.remove("value-positive", "value-negative");
  if (totals.net > 0) elNet.classList.add("value-positive");
  else if (totals.net < 0) elNet.classList.add("value-negative");

  if (overviewKpiAnimFrame) {
    cancelAnimationFrame(overviewKpiAnimFrame);
    overviewKpiAnimFrame = 0;
  }

  if (!animate) {
    elBal.textContent = fmt(totals.balance);
    elInc.textContent = fmt(totals.income);
    elExp.textContent = fmt(totals.expense);
    elNet.textContent = fmt(totals.net);
    elBox.textContent = fmt(totals.boxes);
    return;
  }

  const durationMs = 380;
  const startTs = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - startTs) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    elBal.textContent = fmt(totals.balance * eased);
    elInc.textContent = fmt(totals.income * eased);
    elExp.textContent = fmt(totals.expense * eased);
    elNet.textContent = fmt(totals.net * eased);
    elBox.textContent = fmt(totals.boxes * eased);
    if (t < 1) {
      overviewKpiAnimFrame = requestAnimationFrame(tick);
    } else {
      overviewKpiAnimFrame = 0;
    }
  };
  overviewKpiAnimFrame = requestAnimationFrame(tick);
}

function buildOverviewEvolutionSeries(snap) {
  const refMonth = Math.max(1, Math.min(12, Math.floor(toNumber(snap?.month, new Date().getMonth() + 1))));
  const refYear = Math.floor(toNumber(snap?.year, new Date().getFullYear()));
  const shortMonths = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

  const bucketMap = new Map();
  (Array.isArray(snap?.monthlyFlow) ? snap.monthlyFlow : []).forEach((row) => {
    const y = Math.floor(toNumber(row?.year, 0));
    const m = Math.floor(toNumber(row?.month, 0));
    if (!y || !m) return;
    const key = `${y}-${m}`;
    const entry = bucketMap.get(key) || { income: 0, expense: 0 };
    if (row?.type === "income") entry.income += Math.max(toNumber(row.total, 0), 0);
    else if (row?.type === "expense") entry.expense += Math.max(toNumber(row.total, 0), 0);
    bucketMap.set(key, entry);
  });

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(refYear, refMonth - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const key = `${y}-${m}`;
    const bucket = bucketMap.get(key) || { income: 0, expense: 0 };
    const inc = round2(bucket.income);
    const exp = round2(bucket.expense);
    months.push({
      label: `${shortMonths[m - 1]}/${String(y).slice(-2)}`,
      income: inc,
      expense: exp,
      net: round2(inc - exp),
      balance: 0,
    });
  }

  // Caminha de trás para frente a partir do saldo acumulado atual
  let cursorBalance = round2(toNumber(snap?.totalBalance, 0));
  for (let i = months.length - 1; i >= 0; i--) {
    months[i].balance = round2(cursorBalance);
    cursorBalance = round2(cursorBalance - months[i].net);
  }

  return months;
}

function buildOverviewDailySeries(snap) {
  const refMonth = Math.max(1, Math.min(12, Math.floor(toNumber(snap?.month, new Date().getMonth() + 1))));
  const refYear = Math.floor(toNumber(snap?.year, new Date().getFullYear()));
  const daysInMonth = new Date(refYear, refMonth, 0).getDate();

  const dailyIncome = Array(daysInMonth).fill(0);
  const dailyExpense = Array(daysInMonth).fill(0);

  (Array.isArray(snap?.monthTransactions) ? snap.monthTransactions : []).forEach((tx) => {
    const dt = parseDashboardTransactionDate(tx?.date || tx?.createdAt);
    if (!(dt instanceof Date) || Number.isNaN(dt.getTime())) return;
    if (dt.getFullYear() !== refYear || dt.getMonth() + 1 !== refMonth) return;
    const idx = Math.max(0, Math.min(daysInMonth - 1, dt.getDate() - 1));
    const val = Math.max(toNumber(tx?.value, 0), 0);
    if (String(tx?.type || "").toLowerCase() === "income") {
      dailyIncome[idx] = round2(dailyIncome[idx] + val);
    } else {
      dailyExpense[idx] = round2(dailyExpense[idx] + val);
    }
  });

  const rows = [];
  let runningNet = 0;
  for (let d = 0; d < daysInMonth; d++) {
    const inc = dailyIncome[d];
    const exp = dailyExpense[d];
    const net = round2(inc - exp);
    runningNet = round2(runningNet + net);
    rows.push({
      label: String(d + 1).padStart(2, "0"),
      income: inc,
      expense: exp,
      net,
      balance: runningNet,
    });
  }

  return rows;
}

function renderOverviewStageChart() {
  const canvas = document.getElementById("mfOverviewChartCanvas");
  const emptyEl = document.getElementById("mfOverviewEmpty");
  const togglesWrap = document.getElementById("mfOverviewSeriesToggles");
  const hintEl = document.getElementById("mfOverviewHint");
  if (!canvas || typeof Chart === "undefined") return;

  if (overviewStageChart) {
    overviewStageChart.destroy();
    overviewStageChart = null;
  }

  const snap = dashboardOverviewSnapshot || {};
  const isLight = document.documentElement.getAttribute("data-bs-theme") === "light";
  const textMuted = isLight ? "#525866" : "#9ea4b0";
  const gridColor = isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.08)";
  const tooltipBg = isLight ? "#111318" : "#0b0c0e";

  const formatMoney = (v) =>
    typeof formatCurrency === "function"
      ? formatCurrency(round2(v))
      : `R$ ${round2(v).toFixed(2)}`;

  if (togglesWrap) {
    togglesWrap.classList.toggle("d-none", overviewStageMode === "composition");
  }
  if (hintEl) {
    hintEl.textContent =
      overviewStageMode === "composition"
        ? "Comparativo direto de patrimônio, fluxo mensal e compromissos"
        : "Clique nos rótulos para filtrar as séries";
  }

  const ctx = canvas.getContext("2d");

  if (overviewStageMode === "composition") {
    const totals = computeOverviewTotals(snap);
    const compLabels = [
      "Saldo acumulado",
      "Entradas",
      "Saídas",
      "Resultado",
      "Caixinhas",
      "Dinheiro / Bens",
      "Contas em aberto",
    ];
    const compValues = [
      totals.balance,
      totals.income,
      totals.expense,
      totals.net,
      totals.boxes,
      totals.cashAndAssets,
      totals.openAccounts,
    ];
    const compColors = [
      "rgba(59, 130, 246, 0.85)",
      "rgba(34, 197, 94, 0.85)",
      "rgba(239, 68, 68, 0.85)",
      totals.net >= 0 ? "rgba(245, 158, 11, 0.85)" : "rgba(239, 68, 68, 0.65)",
      "rgba(139, 92, 246, 0.85)",
      "rgba(16, 185, 129, 0.85)",
      "rgba(100, 116, 139, 0.85)",
    ];

    if (emptyEl) emptyEl.classList.add("d-none");

    overviewStageChart = new Chart(ctx, {
      type: "bar",
      data: {
        labels: compLabels,
        datasets: [
          {
            label: "Valor (R$)",
            data: compValues,
            backgroundColor: compColors,
            borderRadius: 7,
            maxBarThickness: 46,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 820, easing: "easeOutQuart" },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tooltipBg,
            padding: 10,
            callbacks: {
              label(context) {
                return ` ${context.label}: ${formatMoney(context.raw || 0)}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: textMuted, font: { size: 11, weight: "600" } },
          },
          y: {
            grid: { color: gridColor },
            ticks: {
              color: textMuted,
              font: { size: 11 },
              callback(value) {
                return formatMoney(value);
              },
            },
          },
        },
      },
    });
    return;
  }

  const rows =
    overviewStageMode === "daily"
      ? buildOverviewDailySeries(snap)
      : buildOverviewEvolutionSeries(snap);

  const hasAnyValue = rows.some(
    (r) => r.income !== 0 || r.expense !== 0 || r.balance !== 0 || r.net !== 0
  );
  if (emptyEl) {
    emptyEl.classList.toggle("d-none", hasAnyValue);
  }

  const balanceGradient = ctx.createLinearGradient(0, 0, 0, canvas.height || 320);
  balanceGradient.addColorStop(0, "rgba(59, 130, 246, 0.28)");
  balanceGradient.addColorStop(1, "rgba(59, 130, 246, 0.0)");

  const datasets = [
    {
      type: "line",
      label: overviewStageMode === "daily" ? "Saldo acumulado no mês" : "Saldo acumulado",
      data: rows.map((r) => r.balance),
      borderColor: "#3b82f6",
      backgroundColor: balanceGradient,
      fill: true,
      tension: 0.36,
      borderWidth: 2.5,
      pointRadius: overviewStageMode === "daily" ? 2 : 4,
      pointHoverRadius: 6,
      order: 1,
      hidden: overviewHiddenSeries.has("balance"),
    },
    {
      type: "bar",
      label: "Entradas",
      data: rows.map((r) => r.income),
      backgroundColor: isLight ? "rgba(21, 128, 61, 0.8)" : "rgba(34, 197, 94, 0.8)",
      borderRadius: 5,
      maxBarThickness: 26,
      order: 2,
      hidden: overviewHiddenSeries.has("income"),
    },
    {
      type: "bar",
      label: "Saídas",
      data: rows.map((r) => r.expense),
      backgroundColor: isLight ? "rgba(194, 54, 77, 0.8)" : "rgba(239, 68, 68, 0.8)",
      borderRadius: 5,
      maxBarThickness: 26,
      order: 3,
      hidden: overviewHiddenSeries.has("expense"),
    },
    {
      type: "line",
      label: "Resultado",
      data: rows.map((r) => r.net),
      borderColor: "#f59e0b",
      borderDash: [5, 4],
      borderWidth: 2,
      tension: 0.32,
      pointRadius: overviewStageMode === "daily" ? 0 : 3,
      pointHoverRadius: 5,
      fill: false,
      order: 0,
      hidden: overviewHiddenSeries.has("net"),
    },
  ];

  overviewStageChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: rows.map((r) => r.label),
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      animation: { duration: 900, easing: "easeOutQuart" },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: tooltipBg,
          padding: 10,
          callbacks: {
            label(context) {
              return ` ${context.dataset.label}: ${formatMoney(context.raw || 0)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: textMuted,
            font: { size: 11 },
            maxRotation: 0,
            autoSkip: true,
          },
        },
        y: {
          grid: { color: gridColor },
          ticks: {
            color: textMuted,
            font: { size: 11 },
            callback(value) {
              return formatMoney(value);
            },
          },
        },
      },
    },
  });
}

let overviewFlipCleanupTimer = 0;

function openOverviewStage() {
  const scene = document.getElementById("mfDashboardFlipScene");
  const front = document.getElementById("mfDashboardFront");
  const back = document.getElementById("mfDashboardBack");
  if (!scene || !front || !back) return;

  if (overviewChartRenderTimer) {
    clearTimeout(overviewChartRenderTimer);
    overviewChartRenderTimer = 0;
  }
  if (overviewFlipCleanupTimer) {
    clearTimeout(overviewFlipCleanupTimer);
    overviewFlipCleanupTimer = 0;
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
  scene.classList.add("is-flipping");
  front.setAttribute("aria-hidden", "true");
  back.setAttribute("aria-hidden", "false");

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      scene.classList.add("is-flipped");
      populateOverviewKpis(true);
    });
  });

  overviewChartRenderTimer = window.setTimeout(() => {
    overviewChartRenderTimer = 0;
    renderOverviewStageChart();
  }, 240);
}

function closeOverviewStage() {
  const scene = document.getElementById("mfDashboardFlipScene");
  const front = document.getElementById("mfDashboardFront");
  const back = document.getElementById("mfDashboardBack");
  if (!scene || !scene.classList.contains("is-flipped")) return;

  if (overviewChartRenderTimer) {
    clearTimeout(overviewChartRenderTimer);
    overviewChartRenderTimer = 0;
  }
  if (overviewKpiAnimFrame) {
    cancelAnimationFrame(overviewKpiAnimFrame);
    overviewKpiAnimFrame = 0;
  }

  scene.classList.remove("is-flipped");
  front?.setAttribute("aria-hidden", "false");
  back?.setAttribute("aria-hidden", "true");

  overviewFlipCleanupTimer = window.setTimeout(() => {
    overviewFlipCleanupTimer = 0;
    scene.classList.remove("is-flipping");
    if (overviewStageChart) {
      overviewStageChart.destroy();
      overviewStageChart = null;
    }
  }, 700);
}

function bindOverviewStage() {
  const openBtn = document.getElementById("openOverviewChartBtn");
  const closeBtn = document.getElementById("closeOverviewStageBtn");
  const scene = document.getElementById("mfDashboardFlipScene");
  const back = document.getElementById("mfDashboardBack");
  if (!openBtn || !scene || !back) return;

  openBtn.addEventListener("click", () => {
    openOverviewStage();
  });

  closeBtn?.addEventListener("click", () => {
    closeOverviewStage();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && scene.classList.contains("is-flipped")) {
      closeOverviewStage();
    }
  });

  back.querySelectorAll("[data-ov-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = String(btn.dataset.ovMode || "evolution");
      if (nextMode === overviewStageMode) return;
      overviewStageMode = nextMode;
      back.querySelectorAll("[data-ov-mode]").forEach((b) => {
        const active = b.dataset.ovMode === nextMode;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      renderOverviewStageChart();
    });
  });

  back.querySelectorAll("[data-ov-series]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const key = String(chip.dataset.ovSeries || "");
      if (!key) return;
      if (overviewHiddenSeries.has(key)) {
        overviewHiddenSeries.delete(key);
        chip.classList.add("is-active");
        chip.setAttribute("aria-pressed", "true");
      } else {
        overviewHiddenSeries.add(key);
        chip.classList.remove("is-active");
        chip.setAttribute("aria-pressed", "false");
      }
      renderOverviewStageChart();
    });
  });

  window.addEventListener("resize", () => {
    if (!scene.classList.contains("is-flipped")) return;
    window.setTimeout(() => {
      try {
        overviewStageChart?.resize();
      } catch {
        // noop
      }
    }, 80);
  });
}



