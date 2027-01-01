(function initAdvancedComparisonModule() {
  let advancedChart = null;
  let timelineChart = null;

  const MONTH_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const MONTH_FULL = [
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

  const advState = {
    year: new Date().getFullYear(),
    monthIndex0: new Date().getMonth(),
    userOverrodePeriod: false,
    compareMode: "month_prev", // month_prev | month_yoy | month_avg3 | year_prev
    metric: "expense", // expense | income | balance
    chartTab: "category", // category | timeline
    timelineMode: "cumulative", // cumulative | daily
    filter: "all", // all | up | down | new
    sortBy: "impact", // impact | percent | current
    hasLoaded: false,
    inFlight: false,
    pendingReload: false,
    lastPayload: null,
  };

  /* ===============================
     Formatting & Math Helpers
  ================================ */
  function formatBRL(value) {
    return Number(value || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatSignedBRL(value) {
    const num = Number(value || 0);
    if (Math.abs(num) < 0.005) return formatBRL(0);
    return `${num > 0 ? "+" : "-"}${formatBRL(Math.abs(num))}`;
  }

  function formatPercentBR(value) {
    return `${Math.abs(Number(value || 0)).toLocaleString("pt-BR", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}%`;
  }

  function formatSignedPercent(value) {
    const num = Number(value || 0);
    if (Math.abs(num) < 0.05) return "0,0%";
    const sign = num > 0 ? "+" : "-";
    return `${sign}${formatPercentBR(num)}`;
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function escapeHtmlText(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatDateShortBR(dateLike) {
    if (!dateLike) return "-";
    if (typeof window.formatDateUserLocal === "function") {
      return window.formatDateUserLocal(dateLike, {
        locale: "pt-BR",
        includeTime: false,
        dateStyle: "short",
        fallback: "-",
      });
    }
    const d = new Date(dateLike);
    if (Number.isNaN(d.getTime())) return "-";
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  function sumObjectValues(obj) {
    return Object.values(obj || {}).reduce((acc, value) => acc + Number(value || 0), 0);
  }

  function getMetricLabel(metric) {
    if (metric === "income") return "Entradas";
    if (metric === "expense") return "Saídas";
    return "Saldo";
  }

  function getTrendSemantic(metric, diff) {
    const value = Number(diff || 0);
    if (Math.abs(value) < 0.005) return "neutral";
    if (metric === "expense") return value > 0 ? "bad" : "good";
    return value > 0 ? "good" : "bad";
  }

  function getTrendClass(metric, diff) {
    const semantic = getTrendSemantic(metric, diff);
    if (semantic === "good") return "is-good";
    if (semantic === "bad") return "is-bad";
    return "is-neutral";
  }

  function getCategoryVisual(categoryName) {
    const catMap = typeof window.getDashboardCategoryMap === "function" ? window.getDashboardCategoryMap() : null;
    if (window.MFCategoryIcons?.resolveMeta) {
      return window.MFCategoryIcons.resolveMeta(categoryName, catMap);
    }
    const s = String(categoryName || "").toLowerCase().trim();
    let hash = 0;
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    return {
      name: String(categoryName || "Sem categoria"),
      icon: "fa-tag",
      color: `hsl(${hash % 360} 65% 54%)`,
    };
  }

  function renderCategoryIconHtml(categoryName, size = "sm") {
    const catMap = typeof window.getDashboardCategoryMap === "function" ? window.getDashboardCategoryMap() : null;
    if (window.MFCategoryIcons?.renderBadgeHtml) {
      return window.MFCategoryIcons.renderBadgeHtml(categoryName, catMap, { showName: false, size });
    }
    const visual = getCategoryVisual(categoryName);
    return `<span class="mf-cat-badge ${size === "sm" ? "is-sm" : ""}" style="--mf-cat-color:${escapeHtmlText(visual.color)};"><span class="mf-cat-icon-box" aria-hidden="true"><i class="fa-solid ${escapeHtmlText(visual.icon)}"></i></span></span>`;
  }

  /* ===============================
     Date Ranges & Real Period Labels
  ================================ */
  function monthRangeLocal(year, monthIndex0) {
    const start = new Date(year, monthIndex0, 1, 0, 0, 0, 0);
    const end = new Date(year, monthIndex0 + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }

  function shiftMonth(year, monthIndex0, deltaMonths) {
    const d = new Date(year, monthIndex0 + deltaMonths, 1);
    return { year: d.getFullYear(), monthIndex0: d.getMonth() };
  }

  function yearRangeLocal(year) {
    const start = new Date(year, 0, 1, 0, 0, 0, 0);
    const end = new Date(year, 11, 31, 23, 59, 59, 999);
    return { start, end };
  }

  function formatMonthShort(year, monthIndex0) {
    return `${MONTH_SHORT[monthIndex0]}/${year}`;
  }

  function formatMonthCompact(year, monthIndex0) {
    return `${MONTH_SHORT[monthIndex0]}/${String(year).slice(-2)}`;
  }

  function formatMonthFull(year, monthIndex0) {
    return `${MONTH_FULL[monthIndex0]} ${year}`;
  }

  function getMonthYearFromDashboardOrNow() {
    const monthEl = document.getElementById("month");
    const yearEl = document.getElementById("year");
    const now = new Date();

    const year = yearEl?.value ? Number(yearEl.value) : now.getFullYear();
    let rawMonth;
    if (monthEl?.value !== undefined && monthEl?.value !== "") {
      rawMonth = Number(monthEl.value);
    }

    if (!Number.isFinite(rawMonth)) {
      return { year: Number.isFinite(year) ? year : now.getFullYear(), monthIndex0: now.getMonth() };
    }

    // dashboard #month uses 1..12 (periodFilter.js) or 0..11 fallback
    const monthIndex0 = rawMonth >= 1 && rawMonth <= 12 ? rawMonth - 1 : Math.min(11, Math.max(0, rawMonth));
    return {
      year: Number.isFinite(year) ? year : now.getFullYear(),
      monthIndex0: Math.min(11, Math.max(0, monthIndex0)),
    };
  }

  function buildRangesFromState() {
    const { year, monthIndex0, compareMode } = advState;

    if (compareMode === "year_prev") {
      const a = yearRangeLocal(year);
      const b = yearRangeLocal(year - 1);
      return {
        startA: a.start,
        endA: a.end,
        startB: b.start,
        endB: b.end,
        compareMode,
        divisorB: 1,
        granularity: "month",
        currentLabel: String(year),
        previousLabel: String(year - 1),
        currentSub: `Ano completo de ${year}`,
        previousSub: `Ano completo de ${year - 1}`,
        pairLabel: `${year} vs ${year - 1}`,
        avgMonths: null,
      };
    }

    const a = monthRangeLocal(year, monthIndex0);
    const currentLabel = formatMonthShort(year, monthIndex0);
    const currentFull = formatMonthFull(year, monthIndex0);

    if (compareMode === "month_yoy") {
      const b = monthRangeLocal(year - 1, monthIndex0);
      const previousLabel = formatMonthShort(year - 1, monthIndex0);
      return {
        startA: a.start,
        endA: a.end,
        startB: b.start,
        endB: b.end,
        compareMode,
        divisorB: 1,
        granularity: "day",
        currentLabel,
        previousLabel,
        currentSub: currentFull,
        previousSub: `Mesmo mês em ${year - 1}`,
        pairLabel: `${currentLabel} vs ${previousLabel}`,
        avgMonths: null,
      };
    }

    if (compareMode === "month_avg3") {
      const m1 = shiftMonth(year, monthIndex0, -3);
      const m2 = shiftMonth(year, monthIndex0, -2);
      const m3 = shiftMonth(year, monthIndex0, -1);
      const firstRange = monthRangeLocal(m1.year, m1.monthIndex0);
      const lastRange = monthRangeLocal(m3.year, m3.monthIndex0);
      const spanLabel = `${formatMonthCompact(m1.year, m1.monthIndex0)}–${formatMonthCompact(m3.year, m3.monthIndex0)}`;
      return {
        startA: a.start,
        endA: a.end,
        startB: firstRange.start,
        endB: lastRange.end,
        compareMode,
        divisorB: 3,
        granularity: "day",
        currentLabel,
        previousLabel: `Média 3M`,
        currentSub: currentFull,
        previousSub: `Média mensal (${spanLabel})`,
        pairLabel: `${currentLabel} vs Média ${spanLabel}`,
        avgMonths: [m1, m2, m3],
      };
    }

    // Default: month_prev
    const prev = shiftMonth(year, monthIndex0, -1);
    const b = monthRangeLocal(prev.year, prev.monthIndex0);
    const previousLabel = formatMonthShort(prev.year, prev.monthIndex0);
    return {
      startA: a.start,
      endA: a.end,
      startB: b.start,
      endB: b.end,
      compareMode: "month_prev",
      divisorB: 1,
      granularity: "day",
      currentLabel,
      previousLabel,
      currentSub: currentFull,
      previousSub: formatMonthFull(prev.year, prev.monthIndex0),
      pairLabel: `${currentLabel} vs ${previousLabel}`,
      avgMonths: null,
    };
  }

  /* ===============================
     Aggregations
  ================================ */
  function matchesMetric(tx, metric) {
    if (metric === "income") return tx?.type === "income";
    if (metric === "expense") return tx?.type === "expense";
    return tx?.type === "income" || tx?.type === "expense";
  }

  function txMetricAmount(tx, metric) {
    const val = Number(tx?.value || 0);
    if (metric === "balance") {
      return tx?.type === "income" ? val : -val;
    }
    return val;
  }

  function groupByCategory(transactions, metric, divisor = 1) {
    const result = {};
    (transactions || []).forEach((t) => {
      if (!matchesMetric(t, metric)) return;
      const cat = String(t?.category || "").trim() || "Sem categoria";
      if (!result[cat]) result[cat] = 0;
      result[cat] += txMetricAmount(t, metric);
    });

    if (divisor > 1) {
      Object.keys(result).forEach((cat) => {
        result[cat] = result[cat] / divisor;
      });
    }
    return result;
  }

  function compareCategories(current, previous) {
    const categories = new Set([...Object.keys(current || {}), ...Object.keys(previous || {})]);
    const rows = [];

    categories.forEach((category) => {
      const curr = Number(current[category] || 0);
      const prev = Number(previous[category] || 0);
      if (Math.abs(curr) < 0.005 && Math.abs(prev) < 0.005) return;

      const diff = curr - prev;
      let status = "regular"; // regular | new | cleared
      let percent = null;

      if (Math.abs(prev) < 0.005 && Math.abs(curr) >= 0.005) {
        status = "new";
        percent = null;
      } else if (Math.abs(curr) < 0.005 && Math.abs(prev) >= 0.005) {
        status = "cleared";
        percent = -100;
      } else if (Math.abs(prev) >= 0.005) {
        percent = (diff / Math.abs(prev)) * 100;
      }

      rows.push({
        category,
        current: curr,
        previous: prev,
        diff,
        percent,
        status,
      });
    });

    rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    return rows;
  }

  /* ===============================
     Header / Controls UI Sync
  ================================ */
  function updatePeriodNavUI() {
    const labelEl = document.getElementById("advPeriodLabel");
    if (labelEl) {
      labelEl.textContent =
        advState.compareMode === "year_prev"
          ? String(advState.year)
          : formatMonthFull(advState.year, advState.monthIndex0);
    }

    const dailyBtn = document.querySelector('#advTimelineModeSeg [data-adv-timeline-mode="daily"]');
    if (dailyBtn) {
      dailyBtn.textContent = advState.compareMode === "year_prev" ? "Mensal" : "Diário";
    }
  }

  function updateControlsActiveUI() {
    document.querySelectorAll("#advMetricSeg [data-adv-metric]").forEach((btn) => {
      const active = btn.dataset.advMetric === advState.metric;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const modeSelect = document.getElementById("compareMode");
    if (modeSelect && modeSelect.value !== advState.compareMode) {
      modeSelect.value = advState.compareMode;
    }

    document.querySelectorAll("#advChartTabs [data-adv-chart-tab]").forEach((btn) => {
      const active = btn.dataset.advChartTab === advState.chartTab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const catWrap = document.getElementById("advCategoryChartWrap");
    const tlWrap = document.getElementById("advTimelineChartWrap");
    const tlSeg = document.getElementById("advTimelineModeSeg");
    const isTimeline = advState.chartTab === "timeline";

    catWrap?.classList.toggle("d-none", isTimeline);
    tlWrap?.classList.toggle("d-none", !isTimeline);
    tlSeg?.classList.toggle("d-none", !isTimeline);

    document.querySelectorAll("#advTimelineModeSeg [data-adv-timeline-mode]").forEach((btn) => {
      const active = btn.dataset.advTimelineMode === advState.timelineMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    document.querySelectorAll("#advFilterPills [data-adv-filter]").forEach((btn) => {
      const active = btn.dataset.advFilter === advState.filter;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const sortSelect = document.getElementById("advSortSelect");
    if (sortSelect && sortSelect.value !== advState.sortBy) {
      sortSelect.value = advState.sortBy;
    }
  }

  /* ===============================
     Render: KPI Strip & Highlight
  ================================ */
  function renderAdvancedSummary(payload) {
    const summary = document.getElementById("advancedSummary");
    const highlight = document.getElementById("advancedHighlight");
    const subLabel = document.getElementById("comparisonTableLabel");
    if (!summary) return;

    const { currentGrouped, previousGrouped, comparison, ranges, metric } = payload;
    const totalA = sumObjectValues(currentGrouped);
    const totalB = sumObjectValues(previousGrouped);
    const diff = totalA - totalB;

    const hasPrevBase = Math.abs(totalB) >= 0.005;
    const percent = hasPrevBase ? (diff / Math.abs(totalB)) * 100 : null;
    const trendClass = getTrendClass(metric, diff);
    const trendIcon = diff > 0.005 ? "fa-arrow-up" : diff < -0.005 ? "fa-arrow-down" : "fa-minus";

    if (subLabel) {
      subLabel.textContent = `${getMetricLabel(metric)} · ${ranges.pairLabel}`;
    }

    const percentChipHtml =
      percent !== null
        ? `<span class="mf-adv-chip ${trendClass}"><i class="fa-solid ${trendIcon}" aria-hidden="true"></i>${formatSignedPercent(percent)}</span>`
        : Math.abs(totalA) >= 0.005
          ? `<span class="mf-adv-chip is-neutral">Sem base anterior</span>`
          : `<span class="mf-adv-chip is-neutral">0,0%</span>`;

    const diffColorClass =
      trendClass === "is-good" ? "value-positive" : trendClass === "is-bad" ? "value-negative" : "";

    summary.innerHTML = `
      <div class="mf-strip-cell">
        <span class="mf-strip-label">${escapeHtmlText(ranges.currentLabel)}</span>
        <strong class="mf-strip-value mf-mono mf-money-blur">${formatBRL(totalA)}</strong>
        <span class="mf-adv-strip-sub">${escapeHtmlText(ranges.currentSub)}</span>
      </div>
      <div class="mf-strip-cell">
        <span class="mf-strip-label">${escapeHtmlText(ranges.previousLabel)}</span>
        <strong class="mf-strip-value mf-mono mf-money-blur">${formatBRL(totalB)}</strong>
        <span class="mf-adv-strip-sub">${escapeHtmlText(ranges.previousSub)}</span>
      </div>
      <div class="mf-strip-cell">
        <div class="mf-adv-strip-head">
          <span class="mf-strip-label">Variação</span>
          ${percentChipHtml}
        </div>
        <strong class="mf-strip-value mf-mono mf-money-blur ${diffColorClass}">${formatSignedBRL(diff)}</strong>
        <span class="mf-adv-strip-sub">${escapeHtmlText(getMetricLabel(metric))} · ${escapeHtmlText(ranges.pairLabel)}</span>
      </div>
    `;

    if (!highlight) return;

    if (!comparison.length) {
      highlight.classList.add("d-none");
      highlight.innerHTML = "";
      return;
    }

    const upsCount = comparison.filter((c) => c.diff > 0.005).length;
    const downsCount = comparison.filter((c) => c.diff < -0.005).length;
    const topImpact = comparison[0];
    const topTrendClass = getTrendClass(metric, topImpact.diff);
    const topBadgeText =
      topImpact.status === "new"
        ? "Nova"
        : topImpact.status === "cleared"
          ? "Zerada"
          : formatSignedPercent(topImpact.percent);

    const upsLabel = upsCount === 1 ? "1 alta" : `${upsCount} altas`;
    const downsLabel = downsCount === 1 ? "1 queda" : `${downsCount} quedas`;

    highlight.classList.remove("d-none");
    highlight.innerHTML = `
      <span class="mf-adv-highlight-dot ${topTrendClass}" aria-hidden="true"></span>
      <span class="mf-adv-highlight-text">
        Maior impacto: <strong>${escapeHtmlText(topImpact.category)}</strong>
        (<span class="mf-mono mf-money-blur">${formatSignedBRL(topImpact.diff)}</span> · ${escapeHtmlText(topBadgeText)})
        <span class="mf-adv-highlight-sep" aria-hidden="true">·</span>
        <span class="mf-adv-highlight-counts">${upsLabel}, ${downsLabel}</span>
      </span>
    `;
  }

  /* ===============================
     Theme Tokens for Charts
  ================================ */
  function getChartTheme() {
    const isLight = document.documentElement.getAttribute("data-bs-theme") === "light";
    return {
      isLight,
      tickColor: isLight ? "#526071" : "#8e95a2",
      legendColor: isLight ? "#475569" : "#a1a8b5",
      gridColor: isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.07)",
      zeroLineColor: isLight ? "rgba(15, 23, 42, 0.25)" : "rgba(255, 255, 255, 0.24)",
      prevBarBg: isLight ? "rgba(100, 116, 139, 0.26)" : "rgba(148, 163, 184, 0.28)",
      prevBarBorder: isLight ? "rgba(100, 116, 139, 0.48)" : "rgba(148, 163, 184, 0.48)",
      prevLineColor: isLight ? "#64748b" : "#94a3b8",
      tooltipBg: isLight ? "#ffffff" : "#16181c",
      tooltipBorder: isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.12)",
      tooltipTitle: isLight ? "#111214" : "#f4f4f6",
      tooltipBody: isLight ? "#475569" : "#d1d5db",
    };
  }

  /* ===============================
     Render: Category Bar Chart
  ================================ */
  function renderAdvancedChart(payload) {
    const canvasId = "advancedComparisonChart";
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    if (advancedChart) {
      advancedChart.destroy();
      advancedChart = null;
    }

    const { comparison, ranges, metric } = payload;
    if (!comparison.length) {
      if (typeof window.renderEmptyMessage === "function") {
        window.renderEmptyMessage(canvasId, "Sem lançamentos no período comparado");
      }
      return;
    }

    const top = comparison.slice(0, 8);
    const labels = top.map((c) => c.category);
    const curr = top.map((c) => c.current);
    const prev = top.map((c) => c.previous);
    const colors = labels.map((name) => getCategoryVisual(name).color);
    const theme = getChartTheme();
    const metricLabel = getMetricLabel(metric);

    advancedChart = new Chart(ctx, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: `${metricLabel} (${ranges.currentLabel})`,
            data: curr,
            backgroundColor: colors,
            borderColor: colors,
            borderWidth: 1,
            borderRadius: 6,
            borderSkipped: false,
            categoryPercentage: 0.72,
            barPercentage: 0.86,
            maxBarThickness: 16,
          },
          {
            label: `${metricLabel} (${ranges.previousLabel})`,
            data: prev,
            backgroundColor: theme.prevBarBg,
            borderColor: theme.prevBarBorder,
            borderWidth: 1,
            borderRadius: 6,
            borderSkipped: false,
            categoryPercentage: 0.72,
            barPercentage: 0.86,
            maxBarThickness: 16,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: "y",
        layout: {
          padding: { right: 12 },
        },
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              usePointStyle: true,
              color: theme.legendColor,
              boxWidth: 10,
              boxHeight: 10,
              padding: 14,
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: 500 },
            },
          },
          tooltip: {
            backgroundColor: theme.tooltipBg,
            borderColor: theme.tooltipBorder,
            borderWidth: 1,
            titleColor: theme.tooltipTitle,
            bodyColor: theme.tooltipBody,
            padding: 10,
            callbacks: {
              label: (itemCtx) => `${itemCtx.dataset.label}: ${formatBRL(itemCtx.parsed.x)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { color: theme.gridColor },
            ticks: {
              color: theme.tickColor,
              font: { size: 11 },
              callback: (v) => formatBRL(v),
            },
          },
          y: {
            grid: { display: false },
            ticks: {
              color: theme.legendColor,
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: 500 },
            },
          },
        },
      },
    });
  }

  /* ===============================
     Render: Timeline Chart (Cumulative / Daily)
  ================================ */
  function dayKeyLocal(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function monthKeyLocal(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function groupByDayLocal(transactions, metric) {
    const grouped = {};
    (transactions || []).forEach((t) => {
      if (!matchesMetric(t, metric)) return;
      const k = dayKeyLocal(t.date);
      if (!grouped[k]) grouped[k] = 0;
      grouped[k] += txMetricAmount(t, metric);
    });
    return grouped;
  }

  function groupByMonthLocal(transactions, metric) {
    const grouped = {};
    (transactions || []).forEach((t) => {
      if (!matchesMetric(t, metric)) return;
      const k = monthKeyLocal(t.date);
      if (!grouped[k]) grouped[k] = 0;
      grouped[k] += txMetricAmount(t, metric);
    });
    return grouped;
  }

  function toCumulativeSeries(values, cutoffIndex = null) {
    let running = 0;
    return values.map((val, idx) => {
      if (cutoffIndex !== null && idx > cutoffIndex) return null;
      if (val === null || val === undefined) return null;
      running += Number(val || 0);
      return Math.round((running + Number.EPSILON) * 100) / 100;
    });
  }

  function getTimelinePalette(metric, isLight) {
    if (metric === "income") {
      return {
        currentLine: isLight ? "#15803d" : "#22c55e",
        currentFill: isLight ? "rgba(21, 128, 61, 0.12)" : "rgba(34, 197, 94, 0.14)",
      };
    }
    if (metric === "expense") {
      return {
        currentLine: isLight ? "#e11d48" : "#f43f5e",
        currentFill: isLight ? "rgba(225, 29, 72, 0.11)" : "rgba(244, 63, 94, 0.14)",
      };
    }
    return {
      currentLine: isLight ? "#2563eb" : "#3b82f6",
      currentFill: isLight ? "rgba(37, 99, 235, 0.12)" : "rgba(59, 130, 246, 0.14)",
    };
  }

  function renderTimeline(payload) {
    const canvasId = "timelineChart";
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    if (timelineChart) {
      timelineChart.destroy();
      timelineChart = null;
    }

    const { currTx, prevTx, ranges, metric } = payload;
    if (!currTx.length && !prevTx.length) {
      if (typeof window.renderEmptyMessage === "function") {
        window.renderEmptyMessage(canvasId, "Sem dados para a linha do tempo");
      }
      return;
    }

    const theme = getChartTheme();
    const palette = getTimelinePalette(metric, theme.isLight);
    const isCumulative = advState.timelineMode === "cumulative";
    const now = new Date();

    let labels = [];
    let rawCurr = [];
    let rawPrev = [];
    let tooltipDetails = [];
    let cutoffIndex = null;

    if (ranges.granularity === "month") {
      const currByMonth = groupByMonthLocal(currTx, metric);
      const prevByMonth = groupByMonthLocal(prevTx, metric);
      const yearA = ranges.startA.getFullYear();
      const yearB = ranges.startB.getFullYear();

      labels = [...MONTH_SHORT];
      rawCurr = Array.from({ length: 12 }, (_, i) => currByMonth[`${yearA}-${pad2(i + 1)}`] || 0);
      rawPrev = Array.from({ length: 12 }, (_, i) => prevByMonth[`${yearB}-${pad2(i + 1)}`] || 0);
      tooltipDetails = labels.map((m) => `${m}/${yearA} vs ${m}/${yearB}`);

      if (yearA === now.getFullYear()) {
        cutoffIndex = now.getMonth();
      }
    } else {
      const currByDay = groupByDayLocal(currTx, metric);
      const prevByDay = groupByDayLocal(prevTx, metric);

      const yearA = ranges.startA.getFullYear();
      const monthA = ranges.startA.getMonth();
      const daysInA = new Date(yearA, monthA + 1, 0).getDate();

      if (ranges.avgMonths && Array.isArray(ranges.avgMonths)) {
        const size = Math.max(
          daysInA,
          ...ranges.avgMonths.map((m) => new Date(m.year, m.monthIndex0 + 1, 0).getDate())
        );
        labels = Array.from({ length: size }, (_, i) => String(i + 1));
        rawCurr = Array.from({ length: size }, (_, i) => {
          const day = i + 1;
          if (day > daysInA) return null;
          return currByDay[`${yearA}-${pad2(monthA + 1)}-${pad2(day)}`] || 0;
        });
        rawPrev = Array.from({ length: size }, (_, i) => {
          const day = i + 1;
          let sum = 0;
          let validMonths = 0;
          ranges.avgMonths.forEach((m) => {
            const dim = new Date(m.year, m.monthIndex0 + 1, 0).getDate();
            if (day <= dim) {
              sum += prevByDay[`${m.year}-${pad2(m.monthIndex0 + 1)}-${pad2(day)}`] || 0;
              validMonths += 1;
            }
          });
          return validMonths > 0 ? sum / validMonths : null;
        });
        tooltipDetails = Array.from({ length: size }, (_, i) => `Dia ${i + 1} · ${ranges.currentLabel} vs Média 3M`);
      } else {
        const yearB = ranges.startB.getFullYear();
        const monthB = ranges.startB.getMonth();
        const daysInB = new Date(yearB, monthB + 1, 0).getDate();
        const size = Math.max(daysInA, daysInB);

        labels = Array.from({ length: size }, (_, i) => String(i + 1));
        rawCurr = Array.from({ length: size }, (_, i) => {
          const day = i + 1;
          if (day > daysInA) return null;
          return currByDay[`${yearA}-${pad2(monthA + 1)}-${pad2(day)}`] || 0;
        });
        rawPrev = Array.from({ length: size }, (_, i) => {
          const day = i + 1;
          if (day > daysInB) return null;
          return prevByDay[`${yearB}-${pad2(monthB + 1)}-${pad2(day)}`] || 0;
        });
        tooltipDetails = Array.from({ length: size }, (_, i) => {
          const day = i + 1;
          const dateA = day <= daysInA ? `${pad2(day)}/${pad2(monthA + 1)}/${yearA}` : "-";
          const dateB = day <= daysInB ? `${pad2(day)}/${pad2(monthB + 1)}/${yearB}` : "-";
          return `${dateA} vs ${dateB}`;
        });
      }

      if (yearA === now.getFullYear() && monthA === now.getMonth()) {
        cutoffIndex = Math.min(daysInA - 1, now.getDate() - 1);
      }
    }

    const currSeries = isCumulative ? toCumulativeSeries(rawCurr, cutoffIndex) : rawCurr;
    const prevSeries = isCumulative ? toCumulativeSeries(rawPrev, null) : rawPrev;

    const denseSeries = labels.length > 20;
    const pointRadius = denseSeries ? 0 : 2.5;
    const pointHoverRadius = denseSeries ? 3.5 : 4.5;

    const totalCurrent = rawCurr.reduce((s, v) => s + Number(v || 0), 0);
    const totalPrevious = rawPrev.reduce((s, v) => s + Number(v || 0), 0);

    timelineChart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: `${ranges.currentLabel} (${formatBRL(totalCurrent)})`,
            data: currSeries,
            borderColor: palette.currentLine,
            backgroundColor: palette.currentFill,
            fill: true,
            tension: 0.28,
            pointRadius,
            pointHoverRadius,
            pointHitRadius: 16,
            borderWidth: 2.2,
            spanGaps: false,
          },
          {
            label: `${ranges.previousLabel} (${formatBRL(totalPrevious)})`,
            data: prevSeries,
            borderColor: theme.prevLineColor,
            backgroundColor: "transparent",
            fill: false,
            tension: 0.28,
            pointRadius,
            pointHoverRadius,
            pointHitRadius: 16,
            borderWidth: 1.8,
            borderDash: [5, 4],
            spanGaps: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              usePointStyle: true,
              color: theme.legendColor,
              boxWidth: 10,
              boxHeight: 10,
              padding: 14,
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: 500 },
            },
          },
          tooltip: {
            backgroundColor: theme.tooltipBg,
            borderColor: theme.tooltipBorder,
            borderWidth: 1,
            titleColor: theme.tooltipTitle,
            bodyColor: theme.tooltipBody,
            padding: 10,
            callbacks: {
              title(items) {
                if (!items?.length) return "";
                const idx = items[0].dataIndex;
                return tooltipDetails[idx] || items[0].label;
              },
              label(context) {
                if (context.raw === null || context.raw === undefined) {
                  return `${context.dataset.label.split(" (")[0]}: sem registro`;
                }
                const shortName = context.dataset.label.split(" (")[0];
                const prefix = isCumulative ? "Acumulado" : "No dia";
                return `${shortName} (${prefix}): ${formatBRL(context.parsed.y)}`;
              },
              afterBody(items) {
                if (!Array.isArray(items) || items.length < 2) return [];
                const cItem = items.find((i) => i.datasetIndex === 0);
                const pItem = items.find((i) => i.datasetIndex === 1);
                if (!cItem || !pItem || cItem.raw === null || pItem.raw === null) return [];
                const d = Number(cItem.parsed.y || 0) - Number(pItem.parsed.y || 0);
                return [`Diferença: ${formatSignedBRL(d)}`];
              },
            },
          },
        },
        scales: {
          x: {
            ticks: {
              color: theme.tickColor,
              autoSkip: true,
              maxTicksLimit: denseSeries ? 10 : 12,
              maxRotation: 0,
              font: { size: 11 },
            },
            grid: { display: false },
          },
          y: {
            ticks: {
              color: theme.tickColor,
              font: { size: 11 },
              callback: (value) => formatBRL(value),
            },
            grid: {
              color: (context) =>
                metric === "balance" && Number(context.tick?.value || 0) === 0
                  ? theme.zeroLineColor
                  : theme.gridColor,
              lineWidth: (context) => (metric === "balance" && Number(context.tick?.value || 0) === 0 ? 1.4 : 1),
            },
          },
        },
      },
    });
  }

  /* ===============================
     Render: Unified Category List
  ================================ */
  function updateFilterCounts(comparison) {
    const counts = {
      all: comparison.length,
      up: comparison.filter((c) => c.diff > 0.005).length,
      down: comparison.filter((c) => c.diff < -0.005).length,
      new: comparison.filter((c) => c.status === "new").length,
    };

    const labels = {
      all: "Todas",
      up: "Altas",
      down: "Quedas",
      new: "Novas",
    };

    document.querySelectorAll("#advFilterPills [data-adv-filter]").forEach((btn) => {
      const key = btn.dataset.advFilter;
      const count = counts[key] ?? 0;
      btn.innerHTML = `${labels[key]} <span class="mf-adv-pill-count">${count}</span>`;
    });
  }

  function getFilteredSortedRows(comparison) {
    let rows = [...(comparison || [])];

    if (advState.filter === "up") {
      rows = rows.filter((c) => c.diff > 0.005);
    } else if (advState.filter === "down") {
      rows = rows.filter((c) => c.diff < -0.005);
    } else if (advState.filter === "new") {
      rows = rows.filter((c) => c.status === "new");
    }

    if (advState.sortBy === "percent") {
      rows.sort((a, b) => {
        const pa = a.percent === null ? Infinity : Math.abs(a.percent);
        const pb = b.percent === null ? Infinity : Math.abs(b.percent);
        if (pb !== pa) return pb - pa;
        return Math.abs(b.diff) - Math.abs(a.diff);
      });
    } else if (advState.sortBy === "current") {
      rows.sort((a, b) => Math.abs(b.current) - Math.abs(a.current));
    } else {
      rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    }

    return rows;
  }

  function renderCategoryBreakdown(payload) {
    const list = document.getElementById("comparisonTable");
    if (!list) return;

    const { comparison, ranges, metric } = payload;
    updateFilterCounts(comparison);

    const rows = getFilteredSortedRows(comparison);
    if (!rows.length) {
      const emptyCopy =
        comparison.length === 0
          ? "Sem lançamentos registrados nos períodos comparados."
          : "Nenhuma categoria corresponde ao filtro selecionado.";
      list.innerHTML = `<li class="mf-adv-empty">${emptyCopy}</li>`;
      return;
    }

    const maxAbsDiff = Math.max(...rows.map((r) => Math.abs(r.diff)), 0.01);

    list.innerHTML = rows
      .map((item) => {
        const toneClass = getTrendClass(metric, item.diff);
        const barWidth = Math.max(4, Math.min(100, Math.round((Math.abs(item.diff) / maxAbsDiff) * 100)));
        const iconHtml = renderCategoryIconHtml(item.category, "sm");
        const safeCat = escapeHtmlText(item.category);

        let badgeHtml = "";
        if (item.status === "new") {
          badgeHtml = `<span class="mf-adv-chip is-new">Nova</span>`;
        } else if (item.status === "cleared") {
          badgeHtml = `<span class="mf-adv-chip ${toneClass}">Zerada</span>`;
        } else {
          const arrow = item.diff > 0.005 ? "fa-arrow-up" : item.diff < -0.005 ? "fa-arrow-down" : "fa-minus";
          badgeHtml = `<span class="mf-adv-chip ${toneClass}"><i class="fa-solid ${arrow}" aria-hidden="true"></i>${formatSignedPercent(item.percent)}</span>`;
        }

        return `
          <li class="mf-adv-row">
            <button type="button" class="mf-adv-row-btn" data-adv-cat="${safeCat}" aria-label="Ver lançamentos de ${safeCat}">
              <div class="mf-adv-row-top">
                <div class="mf-adv-row-left">
                  ${iconHtml}
                  <div class="mf-adv-row-copy">
                    <span class="mf-adv-row-name">${safeCat}</span>
                    <span class="mf-adv-row-sub mf-money-blur">
                      ${escapeHtmlText(ranges.currentLabel)}: <strong class="mf-mono">${formatBRL(item.current)}</strong>
                      <span class="mf-adv-sub-sep" aria-hidden="true">·</span>
                      ${escapeHtmlText(ranges.previousLabel)}: <span class="mf-mono">${formatBRL(item.previous)}</span>
                    </span>
                  </div>
                </div>

                <div class="mf-adv-row-right">
                  <div class="mf-adv-row-figures">
                    <span class="mf-adv-row-diff mf-mono mf-money-blur ${toneClass}">${formatSignedBRL(item.diff)}</span>
                    ${badgeHtml}
                  </div>
                  <i class="fa-solid fa-chevron-right mf-adv-row-chevron" aria-hidden="true"></i>
                </div>
              </div>

              <div class="mf-adv-bar-track" aria-hidden="true">
                <span class="mf-adv-bar-fill ${toneClass}" style="width:${barWidth}%"></span>
              </div>
            </button>
          </li>
        `;
      })
      .join("");
  }

  /* ===============================
     Category Drill-Down Modal
  ================================ */
  function openCategoryDrilldown(categoryName) {
    const payload = advState.lastPayload;
    if (!payload) return;

    const modalEl = document.getElementById("advancedCategoryDrilldownModal");
    if (!modalEl || typeof bootstrap === "undefined") return;

    const { currTx, prevTx, ranges, metric, comparison } = payload;
    const targetNorm = String(categoryName || "").trim().toLowerCase();
    const row = comparison.find((r) => r.category.toLowerCase() === targetNorm);

    const filterCatTx = (list) =>
      (list || [])
        .filter((t) => {
          if (!matchesMetric(t, metric)) return false;
          const cat = (String(t?.category || "").trim() || "Sem categoria").toLowerCase();
          return cat === targetNorm;
        })
        .sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0));

    const currItems = filterCatTx(currTx);
    const prevItems = filterCatTx(prevTx);

    const badgeWrap = document.getElementById("advDrilldownCatBadge");
    const titleEl = document.getElementById("advDrilldownTitle");
    const subEl = document.getElementById("advDrilldownSub");
    const summaryEl = document.getElementById("advDrilldownSummary");
    const currLabelEl = document.getElementById("advDrilldownCurrLabel");
    const prevLabelEl = document.getElementById("advDrilldownPrevLabel");
    const currTotalEl = document.getElementById("advDrilldownCurrTotal");
    const prevTotalEl = document.getElementById("advDrilldownPrevTotal");
    const currListEl = document.getElementById("advDrilldownCurrList");
    const prevListEl = document.getElementById("advDrilldownPrevList");

    if (badgeWrap) badgeWrap.innerHTML = renderCategoryIconHtml(categoryName, "md");
    if (titleEl) titleEl.textContent = categoryName;
    if (subEl) subEl.textContent = `${getMetricLabel(metric)} · ${ranges.pairLabel}`;

    const currTotal = row ? row.current : 0;
    const prevTotal = row ? row.previous : 0;
    const diff = row ? row.diff : 0;
    const toneClass = getTrendClass(metric, diff);

    if (summaryEl) {
      const badgeText =
        !row
          ? "0,0%"
          : row.status === "new"
            ? "Nova"
            : row.status === "cleared"
              ? "Zerada"
              : formatSignedPercent(row.percent);

      summaryEl.innerHTML = `
        <div class="mf-adv-drill-kpi">
          <span>${escapeHtmlText(ranges.currentLabel)}</span>
          <strong class="mf-mono mf-money-blur">${formatBRL(currTotal)}</strong>
        </div>
        <div class="mf-adv-drill-kpi">
          <span>${escapeHtmlText(ranges.previousLabel)}</span>
          <strong class="mf-mono mf-money-blur">${formatBRL(prevTotal)}</strong>
        </div>
        <div class="mf-adv-drill-kpi">
          <span>Diferença (${escapeHtmlText(badgeText)})</span>
          <strong class="mf-mono mf-money-blur ${toneClass}">${formatSignedBRL(diff)}</strong>
        </div>
      `;
    }

    if (currLabelEl) currLabelEl.textContent = `${ranges.currentLabel} (${currItems.length})`;
    if (prevLabelEl) {
      prevLabelEl.textContent =
        ranges.divisorB > 1
          ? `${ranges.previousLabel} · ${prevItems.length} lanç. em 3M`
          : `${ranges.previousLabel} (${prevItems.length})`;
    }
    if (currTotalEl) currTotalEl.textContent = formatBRL(currTotal);
    if (prevTotalEl) prevTotalEl.textContent = formatBRL(prevTotal);

    const renderTxItems = (items) => {
      if (!items.length) {
        return `<li class="mf-adv-drill-empty">Nenhum lançamento neste período.</li>`;
      }
      return items
        .map((t) => {
          const desc = escapeHtmlText(String(t?.description || t?.category || "Lançamento").trim());
          const dateStr = escapeHtmlText(formatDateShortBR(t?.date || t?.createdAt));
          const val = txMetricAmount(t, metric);
          return `
            <li class="mf-adv-drill-item">
              <div class="mf-adv-drill-item-copy">
                <span class="mf-adv-drill-item-desc">${desc}</span>
                <span class="mf-adv-drill-item-date">${dateStr}</span>
              </div>
              <strong class="mf-adv-drill-item-val mf-mono mf-money-blur">${formatBRL(Math.abs(val))}</strong>
            </li>
          `;
        })
        .join("");
    };

    if (currListEl) currListEl.innerHTML = renderTxItems(currItems);
    if (prevListEl) prevListEl.innerHTML = renderTxItems(prevItems);

    bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }

  /* ===============================
     Render All From Cached Payload
  ================================ */
  function renderActiveChart(payload) {
    if (!payload) return;
    if (advState.chartTab === "timeline") {
      renderTimeline(payload);
    } else {
      renderAdvancedChart(payload);
    }
    if (typeof window.updateChartExpandersAvailability === "function") {
      window.updateChartExpandersAvailability();
    }
  }

  function renderAllFromPayload(payload) {
    if (!payload) return;
    renderAdvancedSummary(payload);
    renderActiveChart(payload);
    renderCategoryBreakdown(payload);
  }

  /* ===============================
     Fetch & Load
  ================================ */
  async function loadAdvancedComparison() {
    if (advState.inFlight) {
      advState.pendingReload = true;
      return;
    }
    advState.inFlight = true;
    advState.pendingReload = false;

    const refreshBtn = document.getElementById("compareBtn");
    const refreshIcon = refreshBtn?.querySelector("i");
    if (refreshBtn) refreshBtn.disabled = true;
    refreshIcon?.classList.add("fa-spin");

    const skel = window.MFSkeleton;
    const summaryEl = document.getElementById("advancedSummary");
    if (skel && !advState.hasLoaded) {
      skel.setChartLoading("advancedComparisonChart", true);
      if (summaryEl) {
        summaryEl.innerHTML = `
          <div class="mf-strip-cell"><div class="mf-skel mf-skel-line" style="width:45%"></div><div class="mf-skel mf-skel-line mt-2" style="width:70%;height:22px"></div></div>
          <div class="mf-strip-cell"><div class="mf-skel mf-skel-line" style="width:45%"></div><div class="mf-skel mf-skel-line mt-2" style="width:70%;height:22px"></div></div>
          <div class="mf-strip-cell"><div class="mf-skel mf-skel-line" style="width:45%"></div><div class="mf-skel mf-skel-line mt-2" style="width:70%;height:22px"></div></div>
        `;
      }
    }

    try {
      const ranges = buildRangesFromState();
      const [currentRes, previousRes] = await Promise.all([
        apiFetch(`/transactions/range?start=${ranges.startA.toISOString()}&end=${ranges.endA.toISOString()}`),
        apiFetch(`/transactions/range?start=${ranges.startB.toISOString()}&end=${ranges.endB.toISOString()}`),
      ]);

      const currTx = Array.isArray(currentRes?.transactions) ? currentRes.transactions : [];
      const prevTx = Array.isArray(previousRes?.transactions) ? previousRes.transactions : [];

      const metric = advState.metric;
      const currentGrouped = groupByCategory(currTx, metric, 1);
      const previousGrouped = groupByCategory(prevTx, metric, ranges.divisorB);
      const comparison = compareCategories(currentGrouped, previousGrouped);

      advState.lastPayload = {
        currTx,
        prevTx,
        ranges,
        metric,
        currentGrouped,
        previousGrouped,
        comparison,
      };
      advState.hasLoaded = true;

      renderAllFromPayload(advState.lastPayload);
    } catch (err) {
      console.error("[advancedComparison] Erro ao carregar:", err);
      if (typeof showAlert === "function") {
        showAlert("Erro ao comparar períodos", "danger", "triangle-exclamation");
      }
    } finally {
      if (skel) {
        skel.setChartLoading("advancedComparisonChart", false);
        skel.setChartLoading("timelineChart", false);
      }
      if (refreshBtn) refreshBtn.disabled = false;
      refreshIcon?.classList.remove("fa-spin");
      advState.inFlight = false;

      if (advState.pendingReload) {
        advState.pendingReload = false;
        loadAdvancedComparison();
      }
    }
  }

  function recomputeMetricFromCacheOrLoad() {
    if (!advState.lastPayload) {
      loadAdvancedComparison();
      return;
    }
    const { currTx, prevTx, ranges } = advState.lastPayload;
    const metric = advState.metric;
    const currentGrouped = groupByCategory(currTx, metric, 1);
    const previousGrouped = groupByCategory(prevTx, metric, ranges.divisorB);
    const comparison = compareCategories(currentGrouped, previousGrouped);

    advState.lastPayload = {
      ...advState.lastPayload,
      metric,
      currentGrouped,
      previousGrouped,
      comparison,
    };
    renderAllFromPayload(advState.lastPayload);
  }

  /* ===============================
     External Hook: Sync with Dashboard Period
  ================================ */
  window.syncAdvancedComparisonPeriod = function syncAdvancedComparisonPeriod(month, year) {
    const parsedYear = Number(year);
    const parsedMonth = Number(month);
    if (!Number.isFinite(parsedYear) || !Number.isFinite(parsedMonth)) return;

    // Dashboard month is 1..12
    const nextMonthIndex0 =
      parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth - 1 : Math.min(11, Math.max(0, parsedMonth));

    const periodChanged =
      !advState.userOverrodePeriod &&
      (advState.year !== parsedYear || advState.monthIndex0 !== nextMonthIndex0);

    if (!advState.userOverrodePeriod) {
      advState.year = parsedYear;
      advState.monthIndex0 = nextMonthIndex0;
      updatePeriodNavUI();
    }

    if (advState.hasLoaded) {
      if (periodChanged) {
        loadAdvancedComparison();
      } else if (advState.lastPayload) {
        // Re-render to pick up freshly loaded category icons/colors from dashboard summary
        renderAllFromPayload(advState.lastPayload);
      }
    }
  };

  /* ===============================
     Event Bindings & Lazy Init
  ================================ */
  function bindEvents() {
    const prevBtn = document.getElementById("advPrevPeriodBtn");
    const nextBtn = document.getElementById("advNextPeriodBtn");
    const modeSelect = document.getElementById("compareMode");
    const refreshBtn = document.getElementById("compareBtn");
    const metricSeg = document.getElementById("advMetricSeg");
    const chartTabs = document.getElementById("advChartTabs");
    const timelineSeg = document.getElementById("advTimelineModeSeg");
    const filterPills = document.getElementById("advFilterPills");
    const sortSelect = document.getElementById("advSortSelect");
    const tableList = document.getElementById("comparisonTable");

    prevBtn?.addEventListener("click", () => {
      advState.userOverrodePeriod = true;
      if (advState.compareMode === "year_prev") {
        advState.year -= 1;
      } else {
        const shifted = shiftMonth(advState.year, advState.monthIndex0, -1);
        advState.year = shifted.year;
        advState.monthIndex0 = shifted.monthIndex0;
      }
      updatePeriodNavUI();
      loadAdvancedComparison();
    });

    nextBtn?.addEventListener("click", () => {
      advState.userOverrodePeriod = true;
      if (advState.compareMode === "year_prev") {
        advState.year += 1;
      } else {
        const shifted = shiftMonth(advState.year, advState.monthIndex0, 1);
        advState.year = shifted.year;
        advState.monthIndex0 = shifted.monthIndex0;
      }
      updatePeriodNavUI();
      loadAdvancedComparison();
    });

    modeSelect?.addEventListener("change", () => {
      advState.compareMode = modeSelect.value || "month_prev";
      updatePeriodNavUI();
      loadAdvancedComparison();
    });

    refreshBtn?.addEventListener("click", () => {
      loadAdvancedComparison();
    });

    metricSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adv-metric]");
      if (!btn) return;
      const nextMetric = btn.dataset.advMetric;
      if (!nextMetric || nextMetric === advState.metric) return;
      advState.metric = nextMetric;
      updateControlsActiveUI();
      recomputeMetricFromCacheOrLoad();
    });

    chartTabs?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adv-chart-tab]");
      if (!btn) return;
      const nextTab = btn.dataset.advChartTab;
      if (!nextTab || nextTab === advState.chartTab) return;
      advState.chartTab = nextTab;
      updateControlsActiveUI();
      if (advState.lastPayload) {
        renderActiveChart(advState.lastPayload);
      } else {
        loadAdvancedComparison();
      }
    });

    timelineSeg?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adv-timeline-mode]");
      if (!btn) return;
      const nextMode = btn.dataset.advTimelineMode;
      if (!nextMode || nextMode === advState.timelineMode) return;
      advState.timelineMode = nextMode;
      updateControlsActiveUI();
      if (advState.lastPayload) {
        renderTimeline(advState.lastPayload);
      }
    });

    filterPills?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adv-filter]");
      if (!btn) return;
      const nextFilter = btn.dataset.advFilter;
      if (!nextFilter || nextFilter === advState.filter) return;
      advState.filter = nextFilter;
      updateControlsActiveUI();
      if (advState.lastPayload) {
        renderCategoryBreakdown(advState.lastPayload);
      }
    });

    sortSelect?.addEventListener("change", () => {
      advState.sortBy = sortSelect.value || "impact";
      if (advState.lastPayload) {
        renderCategoryBreakdown(advState.lastPayload);
      }
    });

    tableList?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adv-cat]");
      if (!btn) return;
      openCategoryDrilldown(btn.dataset.advCat);
    });

    // Re-render charts cleanly when toggling Light/Dark theme
    const themeObserver = new MutationObserver(() => {
      if (advState.lastPayload) {
        renderActiveChart(advState.lastPayload);
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-bs-theme"],
    });
  }

  function setupLazyAutoLoad() {
    const container = document.getElementById("advancedContainer");
    if (!container) return;

    if (typeof IntersectionObserver !== "function") {
      loadAdvancedComparison();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          if (!advState.hasLoaded && !advState.inFlight) {
            loadAdvancedComparison();
          }
        }
      },
      { rootMargin: "240px 0px" }
    );
    observer.observe(container);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const container = document.getElementById("advancedContainer");
    if (!container) return;

    const initial = getMonthYearFromDashboardOrNow();
    advState.year = initial.year;
    advState.monthIndex0 = initial.monthIndex0;

    updatePeriodNavUI();
    updateControlsActiveUI();
    bindEvents();
    setupLazyAutoLoad();
  });
})();
