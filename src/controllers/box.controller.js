const Box = require("../models/Box");
const { resolveCategoryName } = require("../utils/categories");
const BoxTransaction = require("../models/BoxTransaction");
const Transaction = require("../models/Transaction");
const { getLatestCdiRate } = require("../services/cdi.service");
const { toNumber, round2 } = require("../utils/money");
const { toUtcDateKey } = require("../utils/dates");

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
const ALLOWED_LIQUIDITY_TYPES = new Set(["daily", "d1", "d30", "maturity"]);
const YIELD_CATEGORY_NAME = "Rendimentos";
const BOX_CATEGORY_NAME = "Caixinhas";

function parseBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || value === "") return defaultValue;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;

  const normalized = String(value).trim().toLowerCase();
  if (["false", "0", "no", "off", "nao", "não"].includes(normalized)) return false;
  if (["true", "1", "yes", "on", "sim"].includes(normalized)) return true;
  return defaultValue;
}

function parseGoalAmount(value, fallback = 0) {
  return Math.max(round2(toNumber(value, fallback)), 0);
}

function startOfDay(dateLike) {
  const d = new Date(dateLike);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function parseDateInput(value) {
  if (value === undefined || value === null) return null;

  const raw = String(value).trim();
  if (!raw) return null;

  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]) - 1;
    const day = Number(ymd[3]);
    const parsed = new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : startOfDay(parsed);
}

function businessDaysBetween(startDate, endDate) {
  const start = startOfDay(startDate);
  const end = startOfDay(endDate);

  if (end <= start) return 0;

  let count = 0;
  const cursor = new Date(start.getTime());
  cursor.setUTCDate(cursor.getUTCDate() + 1);

  while (cursor <= end) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return count;
}

function calcCalendarDaysSince(dateLike, refDate = new Date()) {
  if (!dateLike) return 0;
  const start = startOfDay(dateLike);
  const end = startOfDay(refDate);

  if (end < start) return 0;

  const diffMs = end.getTime() - start.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function getIrRate(holdingDays) {
  if (holdingDays <= 180) return 0.225;
  if (holdingDays <= 360) return 0.2;
  if (holdingDays <= 720) return 0.175;
  return 0.15;
}

function applyRegressiveIrOverGrossYield(grossYield, holdingDays, taxExempt = false) {
  const gross = Math.max(round2(toNumber(grossYield, 0)), 0);
  if (taxExempt) {
    return {
      grossYield: gross,
      irRate: 0,
      irTax: 0,
      netYield: gross,
    };
  }
  const irRate = getIrRate(holdingDays);
  const irTax = round2(gross * irRate);
  const net = Math.max(round2(gross - irTax), 0);

  return {
    grossYield: gross,
    irRate,
    irTax,
    netYield: net,
  };
}

/**
 * BCB/ANBIMA convention: daily CDI factor multiplied by the % of CDI.
 */
function calcEffectiveDailyRate(cdiAnnualRatePercent, cdiPercentage) {
  const annual = Math.max(toNumber(cdiAnnualRatePercent, 0), 0);
  const pct = Math.max(toNumber(cdiPercentage, 0), 0);
  if (annual <= 0 || pct <= 0) return 0;

  const dailyCdi = Math.pow(1 + annual / 100, 1 / 252) - 1;
  return dailyCdi * (pct / 100);
}

function annualPercentToDailyRate(annualPercent) {
  const annual = Math.max(toNumber(annualPercent, 0), 0);
  if (annual <= 0) return 0;
  return Math.pow(1 + annual / 100, 1 / 252) - 1;
}

function dailyToAnnualPercent(dailyRate) {
  const d = Math.max(toNumber(dailyRate, 0), 0);
  if (d <= 0) return 0;
  return round2((Math.pow(1 + d, 252) - 1) * 100);
}

function mapLegacyInvestmentType(type) {
  const value = String(type || "").trim().toLowerCase();
  if (!value || value === "none") return "none";
  if (ALLOWED_INVESTMENT_TYPES.has(value)) return value;
  if (value === "cdi") return "cdb_cdi";
  if (value === "selic") return "tesouro_selic";
  if (value === "ipca") return "ipca_plus";
  if (value === "fixed") return "prefixado";
  if (value === "custom") return "renda_variavel";
  return "none";
}

function normalizeLiquidityType(value, fallback = "daily") {
  const normalized = String(value || fallback).trim().toLowerCase();
  return ALLOWED_LIQUIDITY_TYPES.has(normalized) ? normalized : "daily";
}

function isTaxExemptInvestment(investment) {
  if (!investment || investment.investmentType === "none") return false;
  if (ALWAYS_IR_EXEMPT_TYPES.has(investment.investmentType)) return true;
  if (["cdb_cdi", "tesouro_selic"].includes(investment.investmentType)) return false;
  return Boolean(investment.irExempt);
}

function toPlainObject(value) {
  if (!value) return {};
  if (typeof value.toObject === "function") return value.toObject();
  if (typeof value === "object") return value;
  return {};
}

function normalizeInvestment(raw = {}, current = null) {
  const source = {
    ...toPlainObject(current),
    ...toPlainObject(raw),
  };

  const mappedType = mapLegacyInvestmentType(source.investmentType);
  let investmentType = ALLOWED_INVESTMENT_TYPES.has(mappedType) ? mappedType : "none";
  const autoCdi = parseBoolean(source.autoCdi, true);

  const hasCdiSignal =
    parseBoolean(source.autoCdi, false) ||
    toNumber(source.cdiAnnualRate ?? source.benchmarkAnnualRate, 0) > 0 ||
    toNumber(source.cdiPercentage ?? source.yieldPercentage, 0) > 0 ||
    toNumber(source.yieldMonthlyRate, 0) > 0;

  if (investmentType === "none" && hasCdiSignal && raw.investmentType === undefined) {
    investmentType = "cdb_cdi";
  }

  let cdiPercentage = Math.max(
    round2(toNumber(source.cdiPercentage ?? source.yieldPercentage, 100)),
    0
  );
  if (cdiPercentage <= 0 && (investmentType === "cdb_cdi" || investmentType === "lci_lca")) {
    cdiPercentage = 100;
  }

  let cdiAnnualRate = Math.max(
    round2(toNumber(source.cdiAnnualRate ?? source.benchmarkAnnualRate, 0)),
    0
  );

  if (cdiAnnualRate <= 0 && (investmentType === "cdb_cdi" || investmentType === "lci_lca")) {
    const monthlyFromLegacy = Math.max(round2(toNumber(source.yieldMonthlyRate, 0)), 0);
    if (monthlyFromLegacy > 0) {
      const annualFromMonthly = dailyToAnnualPercent(
        Math.pow(1 + monthlyFromLegacy / 100, 1 / 21) - 1
      );
      cdiAnnualRate = round2(annualFromMonthly / (cdiPercentage / 100));
    }
  }

  const fixedAnnualRate = Math.max(round2(toNumber(source.fixedAnnualRate, 0)), 0);
  const ipcaAnnualRate = Math.max(round2(toNumber(source.ipcaAnnualRate, 4.5)), 0);
  const spreadAnnualRate = round2(toNumber(source.spreadAnnualRate, 0));
  const customAnnualRate = Math.max(round2(toNumber(source.customAnnualRate, 0)), 0);
  const liquidityType = normalizeLiquidityType(source.liquidityType, "daily");
  const irExempt = ALWAYS_IR_EXEMPT_TYPES.has(investmentType)
    ? true
    : ["cdb_cdi", "tesouro_selic"].includes(investmentType)
      ? false
      : parseBoolean(source.irExempt, false);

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
    cdiAnnualRate: BENCHMARK_LINKED_TYPES.has(investmentType) ? cdiAnnualRate : 0,
    cdiPercentage: ["cdb_cdi", "lci_lca"].includes(investmentType) ? cdiPercentage : 0,
    fixedAnnualRate: ["prefixado", "ipca_plus"].includes(investmentType) ? fixedAnnualRate : 0,
    ipcaAnnualRate: investmentType === "ipca_plus" ? ipcaAnnualRate : 0,
    spreadAnnualRate: investmentType === "tesouro_selic" ? spreadAnnualRate : 0,
    customAnnualRate: investmentType === "renda_variavel" ? customAnnualRate : 0,
    liquidityType,
    irExempt,
    autoCdi: BENCHMARK_LINKED_TYPES.has(investmentType) ? autoCdi : false,
  };
}

function validateInvestment(investment) {
  if (investment.investmentType === "none") return null;

  if (["cdb_cdi", "lci_lca"].includes(investment.investmentType)) {
    if (!investment.cdiPercentage || investment.cdiPercentage <= 0) {
      return "Informe o percentual do CDI";
    }
    if (!investment.autoCdi && (!investment.cdiAnnualRate || investment.cdiAnnualRate <= 0)) {
      return "Informe a taxa CDI anual (%) ou ative o CDI automático";
    }
    return null;
  }

  if (["tesouro_selic", "poupanca"].includes(investment.investmentType)) {
    if (!investment.autoCdi && (!investment.cdiAnnualRate || investment.cdiAnnualRate <= 0)) {
      return "Informe a taxa Selic/CDI anual (%) ou ative a taxa automática";
    }
    return null;
  }

  if (investment.investmentType === "prefixado") {
    if (!investment.fixedAnnualRate || investment.fixedAnnualRate <= 0) {
      return "Informe a taxa prefixada anual (%)";
    }
    return null;
  }

  if (investment.investmentType === "ipca_plus") {
    if (!investment.fixedAnnualRate || investment.fixedAnnualRate <= 0) {
      return "Informe a taxa real acima do IPCA (% a.a.)";
    }
    return null;
  }

  return null;
}

async function resolveMarketCdiAnnualRate(options = {}) {
  const forceRefresh = !!options.forceRefresh;
  const allowStale = options.allowStale !== false;

  try {
    const market = await getLatestCdiRate({ forceRefresh, allowStale });
    const annualRate = Math.max(round2(toNumber(market?.annualRatePercent, 0)), 0);

    return {
      annualRate,
      market,
      error: null,
    };
  } catch (err) {
    return {
      annualRate: 0,
      market: null,
      error: err,
    };
  }
}

async function applyMarketCdiToInvestment(investment, options = {}) {
  if (!BENCHMARK_LINKED_TYPES.has(investment.investmentType) || !investment.autoCdi) {
    return { market: null };
  }

  const presetRate = Math.max(round2(toNumber(options.marketCdiAnnualRate, 0)), 0);
  if (presetRate > 0) {
    investment.cdiAnnualRate = presetRate;
    return { market: null };
  }

  const { annualRate, market, error } = await resolveMarketCdiAnnualRate({
    forceRefresh: !!options.forceRefresh,
    allowStale: options.allowStale !== false,
  });

  if (annualRate > 0) {
    investment.cdiAnnualRate = annualRate;
    return { market };
  }

  if (options.strict && (!investment.cdiAnnualRate || investment.cdiAnnualRate <= 0)) {
    const cause = error?.message ? ` (${error.message})` : "";
    throw new Error(`Não foi possível obter o CDI oficial${cause}`);
  }

  return { market: null };
}

function getEffectiveDailyRate(boxLike) {
  const investment = normalizeInvestment(boxLike, boxLike);
  const type = investment.investmentType;
  if (type === "none") return 0;

  if (type === "cdb_cdi" || type === "lci_lca") {
    return calcEffectiveDailyRate(investment.cdiAnnualRate, investment.cdiPercentage);
  }

  if (type === "tesouro_selic") {
    const annual = Math.max(toNumber(investment.cdiAnnualRate, 0) + toNumber(investment.spreadAnnualRate, 0), 0);
    return annualPercentToDailyRate(annual);
  }

  if (type === "poupanca") {
    const refRate = Math.max(toNumber(investment.cdiAnnualRate, 0), 0);
    if (refRate <= 0) return 0;
    const poupancaAnnual = refRate > 8.5
      ? (Math.pow(1 + 0.005, 12) - 1) * 100
      : refRate * 0.7;
    return annualPercentToDailyRate(poupancaAnnual);
  }

  if (type === "prefixado") {
    return annualPercentToDailyRate(investment.fixedAnnualRate);
  }

  if (type === "ipca_plus") {
    const annualFisher =
      ((1 + Math.max(investment.ipcaAnnualRate, 0) / 100) *
        (1 + Math.max(investment.fixedAnnualRate, 0) / 100) -
        1) *
      100;
    return annualPercentToDailyRate(annualFisher);
  }

  if (type === "renda_variavel") {
    return annualPercentToDailyRate(investment.customAnnualRate);
  }

  return 0;
}

function getEffectiveAnnualRate(boxLike) {
  const dailyRate = getEffectiveDailyRate(boxLike);
  return dailyToAnnualPercent(dailyRate);
}

function buildTaxProjection(currentValue, principalValue, holdingDays, taxExempt = false) {
  const current = Math.max(round2(toNumber(currentValue, 0)), 0);
  const principal = Math.max(round2(toNumber(principalValue, 0)), 0);
  const grossProfit = Math.max(round2(current - principal), 0);

  const irData = applyRegressiveIrOverGrossYield(grossProfit, holdingDays, taxExempt);
  const iofRate = 0;
  const iofTax = 0;
  const irRate = irData.irRate;
  const irTax = irData.irTax;
  const totalTax = irTax;

  const netCurrentValue = round2(current - totalTax);
  const netProfit = Math.max(round2(netCurrentValue - principal), 0);

  return {
    principalValue: principal,
    grossProfit,
    netProfit,
    netCurrentValue,
    tax: {
      iofRate,
      irRate,
      iofTax,
      irTax,
      totalTax,
    },
  };
}

function formatInvestmentDisplayName(investment) {
  const pct = (v) => Number(v || 0).toFixed(2).replace(".", ",");
  switch (investment.investmentType) {
    case "cdb_cdi":
      return `CDB (${pct(investment.cdiPercentage)}% do CDI)`;
    case "lci_lca":
      return `LCI/LCA (${pct(investment.cdiPercentage)}% do CDI)`;
    case "tesouro_selic": {
      const sp = round2(investment.spreadAnnualRate);
      return sp !== 0
        ? `Tesouro Selic (${sp > 0 ? "+" : ""}${pct(sp)}% a.a.)`
        : "Tesouro Selic (100% Selic)";
    }
    case "poupanca":
      return "Poupança";
    case "prefixado":
      return `Prefixado (${pct(investment.fixedAnnualRate)}% a.a.)`;
    case "ipca_plus":
      return `IPCA + ${pct(investment.fixedAnnualRate)}% a.a.`;
    case "renda_variavel":
      return investment.customAnnualRate > 0
        ? `Renda Variável (~${pct(investment.customAnnualRate)}% a.a.)`
        : "Renda Variável";
    default:
      return "Sem rendimento";
  }
}

function serializeBox(boxDoc) {
  const raw = typeof boxDoc.toObject === "function" ? boxDoc.toObject() : boxDoc;
  const investment = normalizeInvestment(raw, raw);
  const isTaxExempt = isTaxExemptInvestment(investment);

  const currentValue = Math.max(round2(toNumber(raw.currentValue, 0)), 0);
  const principalValue = Math.max(round2(toNumber(raw.principalValue, 0)), 0);
  const goalAmount = parseGoalAmount(raw.goalAmount, 0);
  const goalProgressPercent =
    goalAmount > 0 ? Math.min(round2((currentValue / goalAmount) * 100), 100) : 0;
  const goalRemainingValue =
    goalAmount > 0 ? Math.max(round2(goalAmount - currentValue), 0) : 0;

  const dailyRate = getEffectiveDailyRate(investment);
  const effectiveAnnualRate = dailyToAnnualPercent(dailyRate);

  const holdingDays = calcCalendarDaysSince(
    raw.firstContributionAt || raw.createdAt || new Date()
  );
  const taxes = buildTaxProjection(currentValue, principalValue, holdingDays, isTaxExempt);

  const estimatedDailyGrossYield = round2(currentValue * dailyRate);
  const dailyIrData = applyRegressiveIrOverGrossYield(
    estimatedDailyGrossYield,
    holdingDays,
    isTaxExempt
  );
  const estimatedDailyNetYield = dailyIrData.netYield;

  const displayName = formatInvestmentDisplayName(investment);

  return {
    ...raw,
    currentValue,
    principalValue,
    goalAmount,
    goalProgressPercent,
    goalRemainingValue,
    investmentType: investment.investmentType,
    autoCdi: !!investment.autoCdi,
    autoYieldToWallet:
      investment.investmentType === "none" ? false : parseBoolean(raw.autoYieldToWallet, true),
    cdiAnnualRate: round2(investment.cdiAnnualRate),
    cdiPercentage: round2(investment.cdiPercentage),
    fixedAnnualRate: round2(investment.fixedAnnualRate),
    ipcaAnnualRate: round2(investment.ipcaAnnualRate),
    spreadAnnualRate: round2(investment.spreadAnnualRate),
    customAnnualRate: round2(investment.customAnnualRate),
    liquidityType: investment.liquidityType,
    irExempt: isTaxExempt,
    isTaxExempt,
    effectiveAnnualRate: round2(effectiveAnnualRate),
    effectiveDailyRate: dailyRate,
    investmentDisplayName: displayName,
    holdingDays,
    estimatedDailyGrossYield,
    estimatedDailyNetYield,
    dailyGrossYield: estimatedDailyGrossYield,
    dailyLiquidity: estimatedDailyNetYield,
    ...taxes,
  };
}

async function ensureCategoryName(familyId, name, type) {
  if (!familyId) return null;
  return (await resolveCategoryName(familyId, name, type)) || null;
}

async function registerYieldIncomeTransaction(req, box, yieldValue, date) {
  const value = Math.max(round2(toNumber(yieldValue, 0)), 0);
  if (!value || !req?.familyId || !req?.userId) return;

  const category = await ensureCategoryName(req.familyId, YIELD_CATEGORY_NAME, "income");
  if (!category) return;

  await Transaction.create({
    familyId: req.familyId,
    userId: req.userId,
    type: "income",
    value,
    category,
    group: "variable",
    date,
    boxId: box._id,
    description: `Rendimento: ${box.name}`,
  });
}

/**
 * Applies pending business-day yield using optimistic concurrency control on lastYieldAppliedAt
 * and a unique yieldDateKey on BoxTransaction to prevent duplicate yields under concurrent requests.
 */
async function applyAutomaticYield(box, req, options = {}) {
  const investment = normalizeInvestment(box, box);

  const autoYieldToWallet =
    investment.investmentType === "none" ? false : parseBoolean(box.autoYieldToWallet, true);
  const taxExempt = isTaxExemptInvestment(investment);
  let resolvedCdiAnnualRate = investment.cdiAnnualRate;

  if (BENCHMARK_LINKED_TYPES.has(investment.investmentType) && investment.autoCdi && !options.disableMarketFetch) {
    try {
      await applyMarketCdiToInvestment(investment, {
        marketCdiAnnualRate: options.marketCdiAnnualRate,
        allowStale: true,
      });
      resolvedCdiAnnualRate = investment.cdiAnnualRate;
    } catch (err) {
      console.warn("BOX CDI FETCH WARNING:", err.message);
    }
  }

  const currentValue = Math.max(round2(toNumber(box.currentValue, 0)), 0);
  const principalValue = Math.max(round2(toNumber(box.principalValue, 0)), 0);

  const patch = {};
  if (currentValue > 0 && principalValue <= 0 && !box.firstContributionAt) {
    patch.principalValue = currentValue;
    patch.firstContributionAt = box.createdAt || new Date();
  }

  if (box.cdiAnnualRate !== resolvedCdiAnnualRate) {
    patch.cdiAnnualRate = resolvedCdiAnnualRate;
  }

  const dailyRate = getEffectiveDailyRate({ ...investment, cdiAnnualRate: resolvedCdiAnnualRate });
  if (investment.investmentType === "none" || dailyRate <= 0) {
    if (Object.keys(patch).length > 0) {
      await Box.updateOne({ _id: box._id, familyId: box.familyId }, { $set: patch });
      Object.assign(box, patch);
    }
    return box;
  }

  const now = new Date();
  const prevLastAppliedAt = box.lastYieldAppliedAt || null;
  const effectiveLastAppliedAt = prevLastAppliedAt
    ? new Date(prevLastAppliedAt)
    : new Date(box.createdAt || now);
  const businessDays = businessDaysBetween(effectiveLastAppliedAt, now);

  if (businessDays <= 0) {
    if (Object.keys(patch).length > 0) {
      await Box.updateOne({ _id: box._id, familyId: box.familyId }, { $set: patch });
      Object.assign(box, patch);
    }
    return box;
  }

  const growthFactor = Math.pow(1 + dailyRate, businessDays) - 1;
  const yieldValue = round2(currentValue * growthFactor);
  const holdingDays = calcCalendarDaysSince(
    patch.firstContributionAt || box.firstContributionAt || box.createdAt || now,
    now
  );
  const yieldIrData = applyRegressiveIrOverGrossYield(yieldValue, holdingDays, taxExempt);
  const netYieldValue = yieldIrData.netYield;
  const nextCurrentValue = yieldValue > 0 ? round2(currentValue + yieldValue) : currentValue;

  // Optimistic lock: only one concurrent request can advance lastYieldAppliedAt from its previous value.
  const lockFilter = {
    _id: box._id,
    familyId: box.familyId,
    ...(prevLastAppliedAt ? { lastYieldAppliedAt: prevLastAppliedAt } : { lastYieldAppliedAt: null }),
  };

  const updated = await Box.findOneAndUpdate(
    lockFilter,
    {
      $set: {
        ...patch,
        investmentType: investment.investmentType,
        autoCdi: !!investment.autoCdi,
        autoYieldToWallet,
        cdiAnnualRate: resolvedCdiAnnualRate,
        cdiPercentage: investment.cdiPercentage,
        fixedAnnualRate: investment.fixedAnnualRate,
        ipcaAnnualRate: investment.ipcaAnnualRate,
        spreadAnnualRate: investment.spreadAnnualRate,
        customAnnualRate: investment.customAnnualRate,
        liquidityType: investment.liquidityType,
        irExempt: taxExempt,
        currentValue: nextCurrentValue,
        lastYieldAppliedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    // Another request already applied today's yield; return the fresh document without duplicating.
    const fresh = await Box.findById(box._id);
    if (fresh) {
      Object.assign(box, fresh.toObject());
      return fresh;
    }
    return box;
  }

  Object.assign(box, updated.toObject());

  if (yieldValue > 0) {
    const launchValue = Math.max(round2(netYieldValue), 0);
    const yieldDateKey = toUtcDateKey(now);

    try {
      await BoxTransaction.create({
        boxId: box._id,
        familyId: req.familyId,
        userId: req.userId,
        type: "yield",
        value: launchValue,
        grossValue: round2(yieldValue),
        netValue: launchValue,
        irRate: yieldIrData.irRate,
        irTax: yieldIrData.irTax,
        yieldDateKey,
        date: now,
      });

      if (autoYieldToWallet && launchValue > 0) {
        try {
          await registerYieldIncomeTransaction(req, updated, launchValue, now);
        } catch (err) {
          console.error("BOX YIELD TRANSACTION ERROR:", err);
        }
      }
    } catch (err) {
      if (err?.code !== 11000) {
        console.error("BOX TRANSACTION CREATE ERROR:", err);
      }
    }
  }

  return updated;
}

exports.list = async (req, res, next) => {
  try {
    const boxes = await Box.find({ familyId: req.familyId }).sort({ createdAt: 1 });
    const hasAutoCdiBoxes = boxes.some((box) => {
      const investment = normalizeInvestment(box, box);
      return BENCHMARK_LINKED_TYPES.has(investment.investmentType) && investment.autoCdi;
    });

    let marketCdiAnnualRate = 0;
    let disableMarketFetch = false;
    if (hasAutoCdiBoxes) {
      const market = await resolveMarketCdiAnnualRate({ allowStale: true });
      marketCdiAnnualRate = market.annualRate > 0 ? market.annualRate : 0;
      disableMarketFetch = marketCdiAnnualRate <= 0;
    }

    const updatedBoxes = [];
    for (const box of boxes) {
      const refreshed = await applyAutomaticYield(box, req, {
        marketCdiAnnualRate,
        disableMarketFetch,
      });
      updatedBoxes.push(serializeBox(refreshed || box));
    }

    return res.json(updatedBoxes);
  } catch (err) {
    return next(err);
  }
};

exports.listTransactions = async (req, res, next) => {
  try {
    const box = await Box.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!box) {
      return res.status(404).json({ error: "Caixinha não encontrada" });
    }

    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit || "100"), 10) || 100));
    const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
    const typeFilter = String(req.query.type || "").trim().toLowerCase();
    const validTypeFilter = ["in", "out", "yield"].includes(typeFilter) ? typeFilter : "";

    // Load chronological ledger to compute exact running balanceAfter and summary totals
    const allAsc = await BoxTransaction.find({ boxId: box._id, familyId: req.familyId })
      .sort({ date: 1, createdAt: 1 })
      .lean();

    let runningBalance = 0;
    let totalDeposited = 0;
    let totalWithdrawn = 0;
    let totalYieldNet = 0;
    let totalYieldGross = 0;
    let totalIrTax = 0;
    const counts = { all: allAsc.length, in: 0, out: 0, yield: 0 };

    const enrichedAsc = allAsc.map((tx) => {
      const val = round2(toNumber(tx.value, 0));
      if (tx.type === "in") {
        runningBalance = round2(runningBalance + val);
        totalDeposited = round2(totalDeposited + val);
        counts.in += 1;
      } else if (tx.type === "out") {
        runningBalance = Math.max(round2(runningBalance - val), 0);
        totalWithdrawn = round2(totalWithdrawn + val);
        counts.out += 1;
      } else if (tx.type === "yield") {
        const gross = tx.grossValue !== null && tx.grossValue !== undefined ? round2(tx.grossValue) : val;
        runningBalance = round2(runningBalance + gross);
        totalYieldNet = round2(totalYieldNet + val);
        totalYieldGross = round2(totalYieldGross + gross);
        totalIrTax = round2(totalIrTax + round2(toNumber(tx.irTax, 0)));
        counts.yield += 1;
      }

      return {
        ...tx,
        value: val,
        balanceAfter: runningBalance,
      };
    });

    const filteredDesc = enrichedAsc
      .reverse()
      .filter((tx) => (!validTypeFilter ? true : tx.type === validTypeFilter));

    const total = filteredDesc.length;
    const skip = (page - 1) * limit;
    const transactions = filteredDesc.slice(skip, skip + limit);

    return res.json({
      box: serializeBox(box),
      transactions,
      summary: {
        totalDeposited,
        totalWithdrawn,
        totalYieldNet,
        totalYieldGross,
        totalIrTax,
        netInvested: round2(totalDeposited - totalWithdrawn),
        counts,
      },
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.move = async (req, res, next) => {
  try {
    const value = Math.max(round2(toNumber(req.body?.value, 0)), 0);
    const type = String(req.body?.type || "").trim().toLowerCase();
    const syncWallet = parseBoolean(req.body?.syncWallet, false);

    if (!value) {
      return res.status(400).json({ error: "Valor deve ser maior que zero" });
    }

    if (type !== "in" && type !== "out") {
      return res.status(400).json({ error: "Tipo de movimentação inválido" });
    }

    let box = await Box.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!box) {
      return res.status(404).json({ error: "Caixinha não encontrada" });
    }

    box = await applyAutomaticYield(box, req);

    const beforeValue = Math.max(round2(toNumber(box.currentValue, 0)), 0);
    const beforePrincipal = Math.max(round2(toNumber(box.principalValue, 0)), 0);
    const now = new Date();

    let updatedBox;
    if (type === "in") {
      const nextCurrentValue = round2(beforeValue + value);
      const nextPrincipalValue = round2(beforePrincipal + value);
      const firstContributionAt = box.firstContributionAt || now;

      updatedBox = await Box.findOneAndUpdate(
        { _id: box._id, familyId: req.familyId },
        {
          $set: {
            currentValue: nextCurrentValue,
            principalValue: nextPrincipalValue,
            firstContributionAt,
            updatedAt: now,
          },
        },
        { returnDocument: "after" }
      );
    } else {
      if (beforeValue < value) {
        return res.status(400).json({ error: "Saldo insuficiente na caixinha" });
      }

      const nextCurrentValue = Math.max(round2(beforeValue - value), 0);
      const proportionalPrincipalReduction =
        beforeValue > 0 ? round2(beforePrincipal * (value / beforeValue)) : 0;
      const nextPrincipalValue =
        nextCurrentValue <= 0
          ? 0
          : Math.max(round2(beforePrincipal - proportionalPrincipalReduction), 0);

      // Atomic guard: ensures concurrent withdrawals cannot overdraw the box.
      updatedBox = await Box.findOneAndUpdate(
        {
          _id: box._id,
          familyId: req.familyId,
          currentValue: { $gte: value },
        },
        {
          $set: {
            currentValue: nextCurrentValue,
            principalValue: nextPrincipalValue,
            updatedAt: now,
          },
        },
        { returnDocument: "after" }
      );

      if (!updatedBox) {
        return res.status(400).json({ error: "Saldo insuficiente na caixinha" });
      }
    }

    await BoxTransaction.create({
      boxId: updatedBox._id,
      familyId: req.familyId,
      userId: req.userId,
      type,
      value,
      date: now,
    });

    if (syncWallet) {
      const txType = type === "in" ? "expense" : "income";
      const category = await ensureCategoryName(req.familyId, BOX_CATEGORY_NAME, txType);
      if (category) {
        await Transaction.create({
          familyId: req.familyId,
          userId: req.userId,
          type: txType,
          value,
          category,
          group: "planned",
          date: now,
          boxId: updatedBox._id,
          description: `${type === "in" ? "Depósito na caixinha" : "Resgate da caixinha"}: ${updatedBox.name}`,
        });
      }
    }

    return res.json(serializeBox(updatedBox));
  } catch (err) {
    return next(err);
  }
};

exports.create = async (req, res, next) => {
  try {
    const name = String(req.body?.name || "").trim();
    const isEmergency = !!req.body?.isEmergency;
    const autoYieldToWallet = parseBoolean(req.body?.autoYieldToWallet, true);
    const goalAmount = parseGoalAmount(req.body?.goalAmount, 0);
    const investment = normalizeInvestment(req.body);
    const initialValue = Math.max(round2(toNumber(req.body?.initialValue, 0)), 0);
    const providedApplicationDate = parseDateInput(req.body?.applicationDate);

    if (!name) {
      return res.status(400).json({ error: "Nome é obrigatório" });
    }

    if (req.body?.applicationDate && !providedApplicationDate) {
      return res.status(400).json({ error: "Data da aplicação inválida" });
    }

    const today = startOfDay(new Date());
    if (providedApplicationDate && providedApplicationDate > today) {
      return res.status(400).json({ error: "Data da aplicação não pode ser futura" });
    }

    try {
      await applyMarketCdiToInvestment(investment, {
        strict: true,
        allowStale: true,
      });
    } catch {
      return res.status(503).json({
        error: "Não foi possível carregar o CDI oficial no momento. Tente novamente.",
      });
    }

    const investmentError = validateInvestment(investment);
    if (investmentError) {
      return res.status(400).json({ error: investmentError });
    }

    const now = new Date();
    const firstContributionAt =
      initialValue > 0 ? providedApplicationDate || startOfDay(now) : null;

    let box = await Box.create({
      familyId: req.familyId,
      name,
      isEmergency,
      currentValue: initialValue,
      principalValue: initialValue,
      goalAmount,
      firstContributionAt,
      investmentType: investment.investmentType,
      autoCdi: !!investment.autoCdi,
      autoYieldToWallet: investment.investmentType === "none" ? false : autoYieldToWallet,
      cdiAnnualRate: investment.cdiAnnualRate,
      cdiPercentage: investment.cdiPercentage,
      fixedAnnualRate: investment.fixedAnnualRate,
      ipcaAnnualRate: investment.ipcaAnnualRate,
      spreadAnnualRate: investment.spreadAnnualRate,
      customAnnualRate: investment.customAnnualRate,
      liquidityType: investment.liquidityType,
      irExempt: isTaxExemptInvestment(investment),
      lastYieldAppliedAt: firstContributionAt || now,
      updatedAt: now,
    });

    if (initialValue > 0) {
      await BoxTransaction.create({
        boxId: box._id,
        familyId: req.familyId,
        userId: req.userId,
        type: "in",
        value: initialValue,
        date: firstContributionAt || now,
      });

      box = await applyAutomaticYield(box, req, {
        marketCdiAnnualRate: investment.cdiAnnualRate,
      });
    }

    return res.status(201).json(serializeBox(box));
  } catch (err) {
    return next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    let box = await Box.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!box) {
      return res.status(404).json({ error: "Caixinha não encontrada" });
    }

    box = await applyAutomaticYield(box, req);

    const name = String(req.body?.name || "").trim();
    const isEmergency = !!req.body?.isEmergency;
    const goalAmount = parseGoalAmount(req.body?.goalAmount, box.goalAmount);
    const autoYieldToWallet = parseBoolean(
      req.body?.autoYieldToWallet,
      parseBoolean(box.autoYieldToWallet, true)
    );
    const investment = normalizeInvestment(req.body, box);

    if (!name) {
      return res.status(400).json({ error: "Nome é obrigatório" });
    }

    try {
      await applyMarketCdiToInvestment(investment, {
        strict: false,
        allowStale: true,
      });
    } catch {
      return res.status(503).json({
        error: "Não foi possível atualizar o CDI oficial no momento. Tente novamente.",
      });
    }

    const investmentError = validateInvestment(investment);
    if (investmentError) {
      return res.status(400).json({ error: investmentError });
    }

    const prevType = String(box.investmentType || "none");
    const prevAutoCdi = !!box.autoCdi;
    const prevCdiAnnual = round2(toNumber(box.cdiAnnualRate, 0));
    const prevPct = round2(toNumber(box.cdiPercentage, 0));
    const prevFixed = round2(toNumber(box.fixedAnnualRate, 0));
    const prevIpca = round2(toNumber(box.ipcaAnnualRate, 0));
    const prevSpread = round2(toNumber(box.spreadAnnualRate, 0));
    const prevCustom = round2(toNumber(box.customAnnualRate, 0));

    box.name = name;
    box.isEmergency = isEmergency;
    box.goalAmount = goalAmount;
    box.investmentType = investment.investmentType;
    box.autoCdi = !!investment.autoCdi;
    box.autoYieldToWallet = investment.investmentType === "none" ? false : autoYieldToWallet;
    box.cdiAnnualRate = investment.cdiAnnualRate;
    box.cdiPercentage = investment.cdiPercentage;
    box.fixedAnnualRate = investment.fixedAnnualRate;
    box.ipcaAnnualRate = investment.ipcaAnnualRate;
    box.spreadAnnualRate = investment.spreadAnnualRate;
    box.customAnnualRate = investment.customAnnualRate;
    box.liquidityType = investment.liquidityType;
    box.irExempt = isTaxExemptInvestment(investment);
    box.updatedAt = new Date();

    if (
      prevType !== investment.investmentType ||
      prevAutoCdi !== !!investment.autoCdi ||
      prevCdiAnnual !== investment.cdiAnnualRate ||
      prevPct !== investment.cdiPercentage ||
      prevFixed !== investment.fixedAnnualRate ||
      prevIpca !== investment.ipcaAnnualRate ||
      prevSpread !== investment.spreadAnnualRate ||
      prevCustom !== investment.customAnnualRate
    ) {
      box.lastYieldAppliedAt = new Date();
    }

    await box.save();
    return res.json(serializeBox(box));
  } catch (err) {
    return next(err);
  }
};

exports.marketCdi = async (req, res) => {
  try {
    const forceRefresh = parseBoolean(req.query?.refresh, false);
    const market = await getLatestCdiRate({
      forceRefresh,
      allowStale: true,
    });

    return res.json({
      provider: market.provider || "bcb_sgs",
      seriesCode: market.seriesCode || String(process.env.BCB_CDI_SERIES_CODE || "12"),
      referenceDate: market.referenceDate || null,
      dailyRatePercent: round2(toNumber(market.dailyRatePercent, 0)),
      annualRatePercent: round2(toNumber(market.annualRatePercent, 0)),
      fetchedAt: market.fetchedAt || new Date().toISOString(),
      stale: !!market.stale,
      fallback: !!market.fallback,
      fromCache: !!market.fromCache,
      warning: market.warning || null,
    });
  } catch (err) {
    console.error("BOX MARKET CDI ERROR:", err);
    return res.status(503).json({
      error: "Não foi possível carregar o CDI oficial",
    });
  }
};

exports.remove = async (req, res, next) => {
  try {
    const box = await Box.findOneAndDelete({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!box) {
      return res.status(404).json({ error: "Caixinha não encontrada" });
    }

    await BoxTransaction.deleteMany({
      boxId: box._id,
      familyId: req.familyId,
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
};

exports._helpers = {
  serializeBox,
  applyAutomaticYield,
  resolveMarketCdiAnnualRate,
  normalizeInvestment,
  calcEffectiveDailyRate,
  getEffectiveDailyRate,
  getEffectiveAnnualRate,
  isTaxExemptInvestment,
  applyRegressiveIrOverGrossYield,
  businessDaysBetween,
};
