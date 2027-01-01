document.addEventListener("DOMContentLoaded", async () => {
  if (typeof checkAuth === "function") checkAuth();
  if (typeof initTheme === "function") initTheme();

  const tableBody = document.getElementById("accountsTable");
  const tableWrap = document.getElementById("accountsTableWrap");
  const cardsView = document.getElementById("accountsCardsView");
  const emptyState = document.getElementById("accountsEmpty");
  const searchInput = document.getElementById("accountsSearchInput");
  const statusFilter = document.getElementById("accountsStatusFilter");
  const clearFiltersBtn = document.getElementById("clearAccountsFiltersBtn");
  const viewTableBtn = document.getElementById("accountsViewTableBtn");
  const viewCardsBtn = document.getElementById("accountsViewCardsBtn");

  const summaryTotalValue = document.getElementById("summaryTotalValue");
  const summaryOpenValue = document.getElementById("summaryOpenValue");
  const summaryActiveCount = document.getElementById("summaryActiveCount");

  const openCreateBtn = document.getElementById("openCreateAccountBtn");
  const openCreateSubscriptionBtn = document.getElementById("openCreateSubscriptionBtn");
  const saveAccountBtn = document.getElementById("saveAccountBtn");
  const confirmPayBtn = document.getElementById("confirmPayBtn");
  const confirmDeleteBtn = document.getElementById("confirmDeleteAccountBtn");
  const confirmAdjustSubscriptionBtn = document.getElementById("confirmAdjustSubscriptionBtn");

  const editorTitle = document.getElementById("accountEditorTitle");
  const accountNameInput = document.getElementById("accountNameInput");
  const accountTypeSelect = document.getElementById("accountTypeSelect");
  const accountBillingCycleWrap = document.getElementById("accountBillingCycleWrap");
  const accountBillingCycleSelect = document.getElementById("accountBillingCycleSelect");
  const accountInstallmentValueWrap = document.getElementById("accountInstallmentValueWrap");
  const accountInstallmentValueLabel = document.getElementById("accountInstallmentValueLabel");
  const accountInstallmentValueInput = document.getElementById("accountInstallmentValueInput");
  const accountDownWrap = document.getElementById("accountDownWrap");
  const accountDownInput = document.getElementById("accountDownInput");
  const accountInstallmentsWrap = document.getElementById("accountInstallmentsWrap");
  const accountInstallmentsInput = document.getElementById("accountInstallmentsInput");
  const accountFirstDueLabel = document.getElementById("accountFirstDueLabel");
  const accountFirstDueInput = document.getElementById("accountFirstDueInput");
  const accountNextDueLabel = document.getElementById("accountNextDueLabel");
  const accountNextDueInput = document.getElementById("accountNextDueInput");
  const accountCategorySelect = document.getElementById("accountCategorySelect");
  const accountTotalPreviewLabel = document.getElementById("accountTotalPreviewLabel");
  const accountTotalPreview = document.getElementById("accountTotalPreview");
  const accountInstallmentPreviewLabel = document.getElementById("accountInstallmentPreviewLabel");
  const accountInstallmentPreview = document.getElementById("accountInstallmentPreview");

  const payAccountName = document.getElementById("payAccountName");
  const payCycleInfoLabel = document.getElementById("payCycleInfoLabel");
  const payInstallmentInfo = document.getElementById("payInstallmentInfo");
  const payInstallmentValue = document.getElementById("payInstallmentValue");
  const payNextDueLabel = document.getElementById("payNextDueLabel");
  const payNextDueDate = document.getElementById("payNextDueDate");
  const payCategorySelectWrap = document.getElementById("payCategorySelectWrap");
  const payCategorySelect = document.getElementById("payCategorySelect");
  const payCategoryFixedWrap = document.getElementById("payCategoryFixedWrap");
  const payCategoryFixedText = document.getElementById("payCategoryFixedText");
  const payInstallmentPickerWrap = document.getElementById("payInstallmentPickerWrap");
  const payInstallmentSelect = document.getElementById("payInstallmentSelect");
  const payQuickNextBtn = document.getElementById("payQuickNextBtn");
  const payQuickLastBtn = document.getElementById("payQuickLastBtn");
  const payInstallmentExtraWrap = document.getElementById("payInstallmentExtraWrap");
  const payValueInput = document.getElementById("payValueInput");
  const payDateInput = document.getElementById("payDateInput");

  const installmentsModalEl = document.getElementById("installmentsModal");
  const installmentsModalTitle = document.getElementById("installmentsModalTitle");
  const installmentsModalSubtitle = document.getElementById("installmentsModalSubtitle");
  const instSummaryPaidCount = document.getElementById("instSummaryPaidCount");
  const instSummaryPaidValue = document.getElementById("instSummaryPaidValue");
  const instSummaryOpenCount = document.getElementById("instSummaryOpenCount");
  const instSummaryOpenValue = document.getElementById("instSummaryOpenValue");
  const instSummaryNextDue = document.getElementById("instSummaryNextDue");
  const instSummaryNextLabel = document.getElementById("instSummaryNextLabel");
  const instSummaryProgressBar = document.getElementById("instSummaryProgressBar");
  const instCountAll = document.getElementById("instCountAll");
  const instCountOpen = document.getElementById("instCountOpen");
  const instCountPaid = document.getElementById("instCountPaid");
  const instOrderAscBtn = document.getElementById("instOrderAscBtn");
  const instOrderDescBtn = document.getElementById("instOrderDescBtn");
  const installmentsList = document.getElementById("installmentsList");
  const instQuickActionBtn = document.getElementById("instQuickActionBtn");
  const instQuickActionText = document.getElementById("instQuickActionText");

  const adjustAccountName = document.getElementById("adjustAccountName");
  const adjustCurrentValue = document.getElementById("adjustCurrentValue");
  const adjustNewValueInput = document.getElementById("adjustNewValueInput");
  const adjustDateInput = document.getElementById("adjustDateInput");
  const adjustNoteInput = document.getElementById("adjustNoteInput");

  const accountVariableWrap = document.getElementById("accountVariableWrap");
  const accountVariableAmountCheck = document.getElementById("accountVariableAmountCheck");
  const accountsTypePills = document.getElementById("accountsTypePills");
  const payRecurringExtraWrap = document.getElementById("payRecurringExtraWrap");
  const payVariationHint = document.getElementById("payVariationHint");
  const payNoteInput = document.getElementById("payNoteInput");
  const payUpdateBaseValueCheck = document.getElementById("payUpdateBaseValueCheck");
  const payValueInputLabel = document.getElementById("payValueInputLabel");

  const recurringHistoryModalEl = document.getElementById("recurringHistoryModal");
  const recurringHistoryModal =
    typeof bootstrap !== "undefined" && recurringHistoryModalEl
      ? new bootstrap.Modal(recurringHistoryModalEl)
      : null;

  const editorModalEl = document.getElementById("accountEditorModal");
  const payModalEl = document.getElementById("payAccountModal");
  const deleteModalEl = document.getElementById("deleteAccountModal");
  const adjustSubscriptionModalEl = document.getElementById("adjustSubscriptionModal");

  const editorModal =
    typeof bootstrap !== "undefined" && editorModalEl
      ? new bootstrap.Modal(editorModalEl)
      : null;
  const payModal =
    typeof bootstrap !== "undefined" && payModalEl
      ? new bootstrap.Modal(payModalEl)
      : null;
  const deleteModal =
    typeof bootstrap !== "undefined" && deleteModalEl
      ? new bootstrap.Modal(deleteModalEl)
      : null;
  const adjustSubscriptionModal =
    typeof bootstrap !== "undefined" && adjustSubscriptionModalEl
      ? new bootstrap.Modal(adjustSubscriptionModalEl)
      : null;
  const installmentsModal =
    typeof bootstrap !== "undefined" && installmentsModalEl
      ? new bootstrap.Modal(installmentsModalEl)
      : null;

  let accounts = [];
  let expenseCategories = [];
  let categoriesMap = new Map();
  let editingAccountId = null;
  let payingAccountId = null;
  let deletingAccountId = null;
  let adjustingSubscriptionId = null;
  let viewingInstallmentsAccountId = null;
  let reopenInstallmentsAfterPay = false;
  let installmentsFilter = "all";
  let accountsTypeFilter = "all";
  const INSTALLMENTS_ORDER_STORAGE_KEY = "contas:installments-order";
  let installmentsOrder = "asc";
  try {
    const savedOrder = localStorage.getItem(INSTALLMENTS_ORDER_STORAGE_KEY);
    if (savedOrder === "desc" || savedOrder === "asc") installmentsOrder = savedOrder;
  } catch {
    // ignore storage errors
  }
  const ACCOUNT_TYPE_INSTALLMENT = "installment";
  const ACCOUNT_TYPE_SUBSCRIPTION = "subscription";
  const ACCOUNT_TYPE_FIXED = "fixed";
  const VIEW_MODE_TABLE = "table";
  const VIEW_MODE_CARDS = "cards";
  const VIEW_MODE_STORAGE_KEY = "contas:view-mode";
  const VIEW_MODE_MOBILE_STORAGE_KEY = "contas:view-mode:mobile";
  const BILLING_MONTHLY = "monthly";
  const BILLING_QUARTERLY = "quarterly";
  const BILLING_SEMIANNUAL = "semiannual";
  const BILLING_ANNUAL = "annual";
  const CYCLE_LABELS = {
    monthly: "Mensal",
    quarterly: "Trimestral",
    semiannual: "Semestral",
    annual: "Anual",
  };
  let accountsViewMode = VIEW_MODE_TABLE;

  function toNumber(value, fallback = 0) {
    if (typeof toNumericValue === "function") return toNumericValue(value, fallback);
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function round2(value) {
    const n = toNumber(value, 0);
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function formatBRL(value) {
    return Number(value || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  function todayISO() {
    if (typeof toLocalISODate === "function") return toLocalISODate(new Date());
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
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

  function parseDateSafe(value) {
    if (typeof parseDateLikeLocal === "function") {
      return parseDateLikeLocal(value, { middayHour: 12 });
    }
    const date = new Date(String(value || ""));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function isSameYearMonth(dateA, dateB) {
    if (!(dateA instanceof Date) || Number.isNaN(dateA.getTime())) return false;
    if (!(dateB instanceof Date) || Number.isNaN(dateB.getTime())) return false;
    return (
      dateA.getFullYear() === dateB.getFullYear() &&
      dateA.getMonth() === dateB.getMonth()
    );
  }

  function countElapsedCycles(firstDueDate, cycle, referenceDate = new Date()) {
    const first = parseDateSafe(firstDueDate);
    if (!first) return 0;

    const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
    if (Number.isNaN(ref.getTime()) || first > ref) return 0;

    if (cycle === BILLING_ANNUAL) {
      let yearsDiff = ref.getFullYear() - first.getFullYear();
      const anchor = new Date(first);
      anchor.setFullYear(anchor.getFullYear() + yearsDiff);
      if (anchor > ref) yearsDiff -= 1;
      return Math.max(yearsDiff + 1, 0);
    }

    const stepMonths = cycle === BILLING_SEMIANNUAL ? 6 : cycle === BILLING_QUARTERLY ? 3 : 1;
    let monthsDiff =
      (ref.getFullYear() - first.getFullYear()) * 12 +
      (ref.getMonth() - first.getMonth());
    const anchor = new Date(first);
    anchor.setMonth(anchor.getMonth() + monthsDiff);
    if (anchor > ref) monthsDiff -= 1;
    return Math.max(Math.floor(monthsDiff / stepMonths) + 1, 0);
  }

  function normalizeText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  }

  function addMonthsISO(baseIsoDate, monthsToAdd) {
    const base = parseDateSafe(baseIsoDate);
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
    const first = parseDateSafe(firstDueDate);
    const next = parseDateSafe(nextDueDate);
    if (!first || !next) return 0;
    if (first > next) return 0;

    let monthsDiff = (next.getFullYear() - first.getFullYear()) * 12 +
                  (next.getMonth() - first.getMonth());
    return Math.max(monthsDiff, 0);
  }

  function normalizeAccountType(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (raw === ACCOUNT_TYPE_SUBSCRIPTION) return ACCOUNT_TYPE_SUBSCRIPTION;
    if (raw === ACCOUNT_TYPE_FIXED) return ACCOUNT_TYPE_FIXED;
    return ACCOUNT_TYPE_INSTALLMENT;
  }

  function normalizeBillingCycle(value) {
    const raw = String(value || "").trim().toLowerCase();
    return CYCLE_LABELS[raw] ? raw : BILLING_MONTHLY;
  }

  function getCycleLabel(cycle) {
    return CYCLE_LABELS[normalizeBillingCycle(cycle)] || "Mensal";
  }

  function getAnnualMultiplier(cycle) {
    const c = normalizeBillingCycle(cycle);
    if (c === BILLING_ANNUAL) return 1;
    if (c === BILLING_SEMIANNUAL) return 2;
    if (c === BILLING_QUARTERLY) return 4;
    return 12;
  }

  function isSameCyclePeriod(dateA, dateB, cycle) {
    if (!(dateA instanceof Date) || Number.isNaN(dateA.getTime())) return false;
    if (!(dateB instanceof Date) || Number.isNaN(dateB.getTime())) return false;
    if (cycle === BILLING_ANNUAL) return dateA.getFullYear() === dateB.getFullYear();
    if (cycle === BILLING_SEMIANNUAL) {
      return (
        dateA.getFullYear() === dateB.getFullYear() &&
        Math.floor(dateA.getMonth() / 6) === Math.floor(dateB.getMonth() / 6)
      );
    }
    if (cycle === BILLING_QUARTERLY) {
      return (
        dateA.getFullYear() === dateB.getFullYear() &&
        Math.floor(dateA.getMonth() / 3) === Math.floor(dateB.getMonth() / 3)
      );
    }
    return isSameYearMonth(dateA, dateB);
  }

  function isRecurringType(accountType) {
    return accountType === ACCOUNT_TYPE_SUBSCRIPTION || accountType === ACCOUNT_TYPE_FIXED;
  }

  function getNamePlaceholderByType(accountType) {
    if (accountType === ACCOUNT_TYPE_SUBSCRIPTION) {
      return "Ex: Netflix, Spotify, iCloud+";
    }
    if (accountType === ACCOUNT_TYPE_FIXED) {
      return "Ex: Aluguel, Condominio, Internet";
    }
    return "Ex: Cartao principal";
  }

  function applyNamePlaceholderByType(accountType) {
    if (!accountNameInput) return;
    accountNameInput.placeholder = getNamePlaceholderByType(accountType);
  }

  function normalizeViewMode(value) {
    return value === VIEW_MODE_CARDS ? VIEW_MODE_CARDS : VIEW_MODE_TABLE;
  }

  function isMobileViewport() {
    return window.matchMedia("(max-width: 767.98px)").matches;
  }

  function loadSavedViewMode() {
    const mobile = isMobileViewport();
    const key = mobile ? VIEW_MODE_MOBILE_STORAGE_KEY : VIEW_MODE_STORAGE_KEY;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return mobile ? VIEW_MODE_CARDS : VIEW_MODE_TABLE;
      return normalizeViewMode(raw);
    } catch {
      return mobile ? VIEW_MODE_CARDS : VIEW_MODE_TABLE;
    }
  }

  function applyViewModeUi() {
    const isCards = accountsViewMode === VIEW_MODE_CARDS;
    tableWrap?.classList.toggle("d-none", isCards);
    cardsView?.classList.toggle("d-none", !isCards);
    viewTableBtn?.classList.toggle("active", !isCards);
    viewCardsBtn?.classList.toggle("active", isCards);
  }

  function setViewMode(mode) {
    accountsViewMode = normalizeViewMode(mode);
    applyViewModeUi();
    try {
      const key = isMobileViewport() ? VIEW_MODE_MOBILE_STORAGE_KEY : VIEW_MODE_STORAGE_KEY;
      localStorage.setItem(key, accountsViewMode);
    } catch {
      // ignore storage errors
    }
  }

  function addBillingCycleISO(baseIsoDate, cycle) {
    const base = parseDateSafe(baseIsoDate);
    if (!(base instanceof Date) || Number.isNaN(base.getTime())) return "";
    const copy = new Date(base);
    const norm = normalizeBillingCycle(cycle);
    if (norm === BILLING_ANNUAL) {
      copy.setFullYear(copy.getFullYear() + 1);
    } else if (norm === BILLING_SEMIANNUAL) {
      copy.setMonth(copy.getMonth() + 6);
    } else if (norm === BILLING_QUARTERLY) {
      copy.setMonth(copy.getMonth() + 3);
    } else {
      copy.setMonth(copy.getMonth() + 1);
    }
    if (typeof toLocalISODate === "function") return toLocalISODate(copy);
    const y = copy.getFullYear();
    const m = String(copy.getMonth() + 1).padStart(2, "0");
    const d = String(copy.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function normalizeDateInput(value, fallback = "") {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      if (typeof toLocalISODate === "function") return toLocalISODate(value);
      const y = value.getFullYear();
      const m = String(value.getMonth() + 1).padStart(2, "0");
      const d = String(value.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    const raw = String(value || "").trim();
    if (!raw) return fallback;
    const date = parseDateSafe(raw);
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return fallback;
    if (typeof toLocalISODate === "function") return toLocalISODate(date);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getRecurringCyclesPaidBySchedule(firstPaymentDate, nextDueDate, billingCycle) {
    const first = normalizeDateInput(firstPaymentDate, "");
    const next = normalizeDateInput(nextDueDate, "");
    if (!first || !next) return 0;

    const firstDate = parseDateSafe(first);
    const nextDate = parseDateSafe(next);
    if (
      !(firstDate instanceof Date) ||
      Number.isNaN(firstDate.getTime()) ||
      !(nextDate instanceof Date) ||
      Number.isNaN(nextDate.getTime())
    ) return 0;

    if (firstDate > new Date()) return 0;

    // nextDueDate representa a próxima cobrança pendente:
    // pagamentos realizados = ciclos entre primeiro pagamento e próxima cobrança.
    return Math.max(countElapsedCycles(first, billingCycle, nextDate) - 1, 0);
  }

  function resolveRecurringValueOnDate(account, atDate) {
    const currentValue = Math.max(
      toNumber(account?.recurringValue ?? account?.installmentValue, 0),
      0
    );
    const history = Array.isArray(account?.adjustmentHistory)
      ? [...account.adjustmentHistory].sort((a, b) => {
        const da = parseDateSafe(a?.changedAt)?.getTime() || 0;
        const db = parseDateSafe(b?.changedAt)?.getTime() || 0;
        return da - db;
      })
      : [];

    if (!history.length) return round2(currentValue);

    let value = currentValue;
    const firstOldValue = Math.max(toNumber(history[0]?.oldValue, 0), 0);
    if (firstOldValue > 0) value = firstOldValue;

    history.forEach((item) => {
      const changedAtDate = parseDateSafe(item?.changedAt);
      if (!(changedAtDate instanceof Date) || Number.isNaN(changedAtDate.getTime())) return;
      if (changedAtDate <= atDate) {
        const nextValue = Math.max(toNumber(item?.newValue, value), 0);
        value = round2(nextValue);
      }
    });

    return round2(value);
  }

  function calculateRecurringTotalSpent(account, paidCycles, billingCycle) {
    const cycles = Math.max(Math.floor(toNumber(paidCycles, 0)), 0);
    if (cycles <= 0) return 0;

    const firstPaymentDate = normalizeDateInput(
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

    let cursorDate = parseDateSafe(firstPaymentDate);
    if (!(cursorDate instanceof Date) || Number.isNaN(cursorDate.getTime())) return 0;

    let total = 0;
    for (let i = 0; i < cycles; i++) {
      total += resolveRecurringValueOnDate(account, cursorDate);

      const nextCycleDate = addBillingCycleISO(
        normalizeDateInput(cursorDate, firstPaymentDate),
        billingCycle
      );
      if (!nextCycleDate) break;
      const parsedNext = parseDateSafe(nextCycleDate);
      if (!(parsedNext instanceof Date) || Number.isNaN(parsedNext.getTime())) break;
      cursorDate = parsedNext;
    }

    return round2(total);
  }

  function normalizeInstallments(value) {
    const n = Math.floor(toNumber(value, 1));
    return Math.max(1, n);
  }

  function normalizeAccount(raw) {
    const accountType = normalizeAccountType(raw.accountType);
    const recurring = isRecurringType(accountType);
    const billingCycle = accountType === ACCOUNT_TYPE_FIXED
      ? BILLING_MONTHLY
      : normalizeBillingCycle(raw.billingCycle);

    const recurringValue = Math.max(
      round2(toNumber(raw.recurringValue ?? raw.installmentValue, 0)),
      0
    );
    const installmentValue = Math.max(round2(toNumber(raw.installmentValue, recurringValue)), 0);
    const downPayment = Math.max(round2(toNumber(raw.downPayment, 0)), 0);
    const installments = recurring
      ? 1
      : normalizeInstallments(raw.installments);

    const paidInstallments = recurring
      ? 0
      : Math.min(
        Math.max(Math.floor(toNumber(raw.paidInstallments, 0)), 0),
        installments
      );

    const paidInstallmentNumbers = recurring
      ? []
      : Array.isArray(raw.paidInstallmentNumbers) && raw.paidInstallmentNumbers.length > 0
        ? Array.from(
            new Set(
              raw.paidInstallmentNumbers
                .map((n) => Math.floor(toNumber(n, 0)))
                .filter((n) => Number.isInteger(n) && n >= 1 && n <= installments)
            )
          ).sort((a, b) => a - b)
        : Array.from({ length: paidInstallments }, (_, idx) => idx + 1);

    const installmentPayments = recurring || !Array.isArray(raw.installmentPayments)
      ? []
      : raw.installmentPayments
          .map((item) => ({
            number: Math.floor(toNumber(item?.number, 0)),
            paidAt: String(item?.paidAt || "").trim(),
            value: round2(Math.max(toNumber(item?.value, 0), 0)),
            transactionId: item?.transactionId ? String(item.transactionId) : "",
          }))
          .filter((item) => item.number >= 1 && item.number <= installments)
          .sort((a, b) => a.number - b.number);

    const nextDueDateRaw = String(raw.nextDueDate || "").trim();
    const firstPaymentDateRaw = String(raw.firstPaymentDate || raw.firstDueDate || "").trim();
    const fallbackFirstPaymentDate = normalizeDateInput(nextDueDateRaw, todayISO());
    const firstPaymentDate = normalizeDateInput(firstPaymentDateRaw, fallbackFirstPaymentDate);
    const nextDueDate = normalizeDateInput(nextDueDateRaw, firstPaymentDate);
    const lastPaymentAt = String(raw.lastPaymentAt || "").trim();
    const subscriptionPayments = Math.max(
      Math.floor(toNumber(raw.subscriptionPayments, 0)),
      0
    );
    const adjustmentHistory = Array.isArray(raw.adjustmentHistory)
      ? raw.adjustmentHistory
        .map((item) => ({
          changedAt: String(item?.changedAt || "").trim(),
          oldValue: round2(Math.max(toNumber(item?.oldValue, 0), 0)),
          newValue: round2(Math.max(toNumber(item?.newValue, 0), 0)),
          note: String(item?.note || "").trim()
        }))
        .filter((item) => item.changedAt && item.newValue > 0)
        .sort((a, b) => new Date(a.changedAt) - new Date(b.changedAt))
      : [];

    const subscriptionStatus = recurring
      ? (["active", "paused", "cancelled"].includes(String(raw.subscriptionStatus || "").toLowerCase())
          ? String(raw.subscriptionStatus).toLowerCase()
          : "active")
      : "active";
    const isVariableAmount = accountType === ACCOUNT_TYPE_FIXED ? Boolean(raw.isVariableAmount) : false;
    const recurringPayments = recurring && Array.isArray(raw.recurringPayments)
      ? raw.recurringPayments
          .map((item) => ({
            periodKey: String(item?.periodKey || "").trim(),
            paidAt: String(item?.paidAt || "").trim(),
            expectedValue: round2(Math.max(toNumber(item?.expectedValue, 0), 0)),
            paidValue: round2(Math.max(toNumber(item?.paidValue, 0), 0)),
            variation: round2(toNumber(item?.variation, 0)),
            note: String(item?.note || "").trim(),
          }))
          .sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt))
      : [];

    return {
      id: String(raw._id || raw.id || "").trim(),
      name: String(raw.name || "").trim(),
      accountType,
      billingCycle,
      isVariableAmount,
      subscriptionStatus,
      recurringValue,
      downPayment,
      installmentValue,
      installments,
      firstPaymentDate,
      firstDueDate: firstPaymentDate,
      nextDueDate,
      lastPaymentAt,
      category: String(raw.category || "").trim(),
      paidInstallments: recurring ? 0 : paidInstallmentNumbers.length,
      paidInstallmentNumbers,
      installmentPayments,
      recurringPayments,
      actualTotalSpent:
        raw.actualTotalSpent !== undefined && raw.actualTotalSpent !== null
          ? round2(toNumber(raw.actualTotalSpent, 0))
          : null,
      averagePaidValue: round2(toNumber(raw.averagePaidValue, recurringValue)),
      lastPaidValue:
        raw.lastPaidValue !== undefined && raw.lastPaidValue !== null
          ? round2(toNumber(raw.lastPaidValue, recurringValue))
          : null,
      lastVariation: round2(toNumber(raw.lastVariation, 0)),
      annualProjectedCost: round2(
        toNumber(raw.annualProjectedCost, recurringValue * getAnnualMultiplier(billingCycle))
      ),
      monthlyEquivalentCost: round2(
        toNumber(raw.monthlyEquivalentCost, (recurringValue * getAnnualMultiplier(billingCycle)) / 12)
      ),
      subscriptionPayments,
      adjustmentHistory,
      createdAt: raw.createdAt || new Date().toISOString(),
      updatedAt: raw.updatedAt || new Date().toISOString(),
    };
  }

  function calculateAccount(account) {
    const accountType = normalizeAccountType(account.accountType);
    const recurring = isRecurringType(accountType);

    if (recurring) {
      const recurringValue = Math.max(
        toNumber(account.recurringValue ?? account.installmentValue, 0),
        0
      );
      const billingCycle = accountType === ACCOUNT_TYPE_FIXED
        ? BILLING_MONTHLY
        : normalizeBillingCycle(account.billingCycle);
      const firstPaymentDate = normalizeDateInput(
        account.firstPaymentDate || account.firstDueDate,
        todayISO()
      );
      const nextDueDate = normalizeDateInput(
        account.nextDueDate || account.firstPaymentDate || account.firstDueDate,
        firstPaymentDate
      );
      const nowDate = new Date();
      const nextDueDateObj = parseDateSafe(nextDueDate);
      const elapsedCycles = getRecurringCyclesPaidBySchedule(
        firstPaymentDate,
        nextDueDate,
        billingCycle
      );
      const paidCycles = Math.max(
        Math.floor(toNumber(account.subscriptionPayments, 0)),
        (account.recurringPayments || []).length,
        elapsedCycles
      );
      const calculatedTotal = calculateRecurringTotalSpent(account, paidCycles, billingCycle);
      const totalSpent =
        account.actualTotalSpent !== null && account.actualTotalSpent !== undefined
          ? account.actualTotalSpent
          : calculatedTotal;
      const lastPaymentObj = parseDateSafe(account.lastPaymentAt);
      const paidThisCycle = Boolean(
        lastPaymentObj && isSameCyclePeriod(lastPaymentObj, nowDate, billingCycle)
      );
      const subStatus = account.subscriptionStatus || "active";
      const canPayNow = subStatus === "active" && !paidThisCycle;
      const annualProjectedCost = round2(recurringValue * getAnnualMultiplier(billingCycle));
      const monthlyEquivalentCost = round2(annualProjectedCost / 12);

      return {
        accountType,
        billingCycle,
        isVariableAmount: Boolean(account.isVariableAmount),
        subscriptionStatus: subStatus,
        recurringValue: round2(recurringValue),
        downPayment: 0,
        installmentValue: round2(recurringValue),
        installments: 1,
        financedAmount: round2(recurringValue),
        totalAccountValue: round2(recurringValue),
        paidInstallments: 0,
        paidAmount: 0,
        remainingInstallments: 1,
        remainingAmount: round2(recurringValue),
        nextPaymentValue: round2(recurringValue),
        firstPaymentDate,
        firstDueDate: firstPaymentDate,
        nextDueDate: nextDueDate || todayISO(),
        status: subStatus,
        canPayNow,
        paidThisMonth: paidThisCycle,
        elapsedCycles,
        paidCycles,
        totalSpent,
        annualProjectedCost,
        monthlyEquivalentCost,
        averagePaidValue: account.averagePaidValue || round2(recurringValue),
        lastPaidValue: account.lastPaidValue,
        lastVariation: round2(toNumber(account.lastVariation, 0)),
        subscriptionPayments: Math.max(Math.floor(toNumber(account.subscriptionPayments, 0)), 0),
      };
    }

    const downPayment = Math.max(toNumber(account.downPayment, 0), 0);
    const installmentValue = Math.max(toNumber(account.installmentValue, 0), 0);
    const installments = normalizeInstallments(account.installments);

    const financedAmount = installmentValue * installments;
    const totalAccountValue = downPayment + financedAmount;

    const calculatedPaidFromDates = calculatePaidInstallmentsFromDates(
      account.firstPaymentDate || account.firstDueDate,
      account.nextDueDate
    );

    let paidInstallmentNumbers = [];
    if (Array.isArray(account.paidInstallmentNumbers) && account.paidInstallmentNumbers.length > 0) {
      paidInstallmentNumbers = Array.from(
        new Set(
          account.paidInstallmentNumbers
            .map((n) => Math.floor(toNumber(n, 0)))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= installments)
        )
      ).sort((a, b) => a - b);
    } else {
      const legacyCount = Math.min(
        Math.max(
          toNumber(account.paidInstallments) > 0
            ? Math.floor(toNumber(account.paidInstallments))
            : calculatedPaidFromDates,
          0
        ),
        installments
      );
      paidInstallmentNumbers = Array.from({ length: legacyCount }, (_, idx) => idx + 1);
    }

    const paidSet = new Set(paidInstallmentNumbers);
    const openInstallmentNumbers = [];
    for (let i = 1; i <= installments; i += 1) {
      if (!paidSet.has(i)) openInstallmentNumbers.push(i);
    }

    const paidInstallments = paidInstallmentNumbers.length;
    const recordedPayments = Array.isArray(account.installmentPayments)
      ? account.installmentPayments.filter((p) => paidSet.has(p.number))
      : [];
    const recordedNumbers = new Set(recordedPayments.map((p) => p.number));
    const recordedSum = recordedPayments.reduce((sum, p) => sum + toNumber(p.value, installmentValue), 0);
    const unrecordedPaidCount = Math.max(paidInstallments - recordedNumbers.size, 0);
    const paidAmount = round2(recordedSum + unrecordedPaidCount * installmentValue);

    const remainingInstallments = openInstallmentNumbers.length;
    const remainingAmount = round2(Math.max(installmentValue * remainingInstallments, 0));
    const nextPaymentValue = remainingInstallments <= 0 ? 0 : installmentValue;
    const status = remainingInstallments === 0 ? "paid" : "active";
    const totalSpent = round2(downPayment + paidAmount);
    const progressPercent = installments > 0
      ? Math.min(100, Math.max(0, round2((paidInstallments / installments) * 100)))
      : 0;
    const firstPaymentDateNorm = normalizeDateInput(
      account.firstPaymentDate || account.firstDueDate,
      todayISO()
    );
    const nextOpenNumber = openInstallmentNumbers.length > 0 ? openInstallmentNumbers[0] : null;
    const lastOpenNumber =
      openInstallmentNumbers.length > 0
        ? openInstallmentNumbers[openInstallmentNumbers.length - 1]
        : null;
    const nextDueDate =
      status === "active" && nextOpenNumber
        ? addMonthsISO(firstPaymentDateNorm, nextOpenNumber - 1)
        : "";

    return {
      accountType,
      billingCycle: BILLING_MONTHLY,
      recurringValue: 0,
      downPayment: round2(downPayment),
      installmentValue: round2(installmentValue),
      installments,
      firstPaymentDate: firstPaymentDateNorm,
      financedAmount: round2(financedAmount),
      totalAccountValue: round2(totalAccountValue),
      paidInstallments,
      paidInstallmentNumbers,
      openInstallmentNumbers,
      nextOpenNumber,
      lastOpenNumber,
      paidAmount,
      remainingInstallments,
      remainingAmount,
      totalSpent,
      progressPercent,
      nextPaymentValue: round2(nextPaymentValue),
      nextDueDate,
      status,
      canPayNow: status === "active",
      paidThisMonth: false,
      subscriptionPayments: 0,
    };
  }

  async function refreshAccounts({ silent = false } = {}) {
    const skel = window.MFSkeleton;
    const showSkeleton = skel && (!silent || accounts.length === 0);
    if (showSkeleton) {
      skel.setTextLoading([summaryTotalValue, summaryOpenValue, summaryActiveCount], true);
      emptyState?.classList.add("d-none");
      if (tableBody) skel.tableRows(tableBody, { rows: 4, cols: 10 });
      if (cardsView) skel.cards(cardsView, { count: 3, colClass: "col-12 col-md-6 col-xl-4", lines: 3 });
    }

    try {
      const data = await apiFetch("/accounts");
      const list = Array.isArray(data) ? data : data?.accounts || [];
      accounts = list.map((raw) => normalizeAccount(raw));
      renderSummary();
      renderTable();
    } catch (err) {
      accounts = [];
      renderSummary();
      renderTable();
      if (!silent) {
        showAlert(err.message || "Não foi possível carregar contas", "danger", "triangle-exclamation");
      }
    } finally {
      if (skel) {
        skel.setTextLoading([summaryTotalValue, summaryOpenValue, summaryActiveCount], false);
        skel.clearBusy([tableBody, cardsView]);
      }
    }
  }

  async function loadExpenseCategories({ silent = false } = {}) {
    try {
      const data = await apiFetch("/categories");
      const list = Array.isArray(data) ? data : data?.categories || [];
      categoriesMap = window.MFCategoryIcons ? window.MFCategoryIcons.buildCategoryMap(list) : new Map();
      const names = list
        .filter((c) => c.type === "expense")
        .map((c) => String(c.name || "").trim())
        .filter(Boolean);
      expenseCategories = Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
    } catch (err) {
      expenseCategories = [];
      if (!silent) {
        showAlert(err.message || "Não foi possível carregar categorias", "warning", "triangle-exclamation");
      }
    }
  }

  function fillCategorySelect(selectEl, selected = "", allowBlank = true, blankLabel = "Selecione...") {
    if (!selectEl) return;

    const current = String(selected || "").trim();
    const options = [...expenseCategories];

    if (current && !options.includes(current)) options.push(current);

    options.sort((a, b) => a.localeCompare(b));
    const optionHtml = [];
    if (allowBlank) {
      optionHtml.push(`<option value="">${escapeHtml(blankLabel)}</option>`);
    }

    options.forEach((name) => {
      const safeName = escapeHtml(name);
      optionHtml.push(`<option value="${safeName}">${safeName}</option>`);
    });

    selectEl.innerHTML = optionHtml.join("");

    selectEl.value = current;
  }

  function getSubscriptionCategorySuggestion() {
    return (
      expenseCategories.find((name) => {
        const normalized = normalizeText(name);
        return (
          normalized === "assinatura" ||
          normalized === "assinaturas" ||
          normalized.includes("assinatura")
        );
      }) || ""
    );
  }

  function getEditorPayload() {
    const accountType = normalizeAccountType(accountTypeSelect?.value);
    const recurring = isRecurringType(accountType);
    const billingCycle = accountType === ACCOUNT_TYPE_SUBSCRIPTION
      ? normalizeBillingCycle(accountBillingCycleSelect?.value)
      : BILLING_MONTHLY;
    const isVariableAmount =
      accountType === ACCOUNT_TYPE_FIXED ? Boolean(accountVariableAmountCheck?.checked) : false;
    const inputValue = toNumber(accountInstallmentValueInput.value);
    const recurringValue = recurring ? inputValue : 0;

    const firstPaymentDateRaw = accountFirstDueInput.value;
    const nextDueDateRaw = accountNextDueInput?.value;
    const firstPaymentDate = normalizeDateInput(firstPaymentDateRaw, "");
    let nextDueDate = normalizeDateInput(nextDueDateRaw, firstPaymentDate);

    const existingAccount = editingAccountId
      ? accounts.find((x) => x.id === editingAccountId)
      : null;

    let paidInstallments = recurring ? 0 : 0;
    let subscriptionPayments = 0;
    let lastPaymentAt = "";
    let downPayment = recurring ? 0 : toNumber(accountDownInput.value);
    let adjustmentHistory = [];

    if (existingAccount) {
      paidInstallments = recurring ? 0 : existingAccount.paidInstallments;
      subscriptionPayments = existingAccount.subscriptionPayments;
      lastPaymentAt = existingAccount.lastPaymentAt;
      downPayment = recurring ? 0 : (toNumber(accountDownInput.value) || existingAccount.downPayment);
      adjustmentHistory = existingAccount.adjustmentHistory || [];
    } else if (!recurring && firstPaymentDate && nextDueDate) {
      paidInstallments = calculatePaidInstallmentsFromDates(firstPaymentDate, nextDueDate);
    }

    const finalFirstPaymentDate = firstPaymentDate;

    return {
      name: String(accountNameInput.value || "").trim(),
      accountType,
      billingCycle,
      isVariableAmount,
      subscriptionStatus: existingAccount?.subscriptionStatus || "active",
      recurringValue,
      installmentValue: inputValue,
      downPayment,
      installments: recurring
        ? 1
        : normalizeInstallments(accountInstallmentsInput.value),
      paidInstallments,
      firstPaymentDate: finalFirstPaymentDate,
      firstDueDate: finalFirstPaymentDate,
      nextDueDate,
      subscriptionPayments,
      lastPaymentAt,
      category: String(accountCategorySelect.value || "").trim(),
      adjustmentHistory,
    };
  }

  function validateEditorPayload(payload) {
    if (!payload.name) return "Informe o nome da conta.";

    const firstPaymentDate = normalizeDateInput(payload.firstPaymentDate, "");
    const nextDueDate = normalizeDateInput(payload.nextDueDate, "");

    if (!firstPaymentDate) return "Informe a data do primeiro pagamento.";
    if (!nextDueDate) return "Informe a data da próxima cobrança.";

    const firstDateObj = parseDateSafe(firstPaymentDate);
    const nextDateObj = parseDateSafe(nextDueDate);
    if (
      firstDateObj instanceof Date &&
      nextDateObj instanceof Date &&
      !Number.isNaN(firstDateObj.getTime()) &&
      !Number.isNaN(nextDateObj.getTime()) &&
      nextDateObj < firstDateObj
    ) {
      return "A próxima cobrança deve ser igual ou posterior ao primeiro pagamento.";
    }

    if (payload.accountType === ACCOUNT_TYPE_SUBSCRIPTION) {
      if (!Number.isFinite(payload.recurringValue) || payload.recurringValue <= 0) {
        return "Informe um valor da assinatura maior que zero.";
      }
      if (!CYCLE_LABELS[payload.billingCycle]) {
        return "Escolha a periodicidade da assinatura.";
      }
      return null;
    }

    if (payload.accountType === ACCOUNT_TYPE_FIXED) {
      if (!Number.isFinite(payload.recurringValue) || payload.recurringValue <= 0) {
        return "Informe um valor fixo maior que zero.";
      }
      return null;
    }

    if (!Number.isFinite(payload.installmentValue) || payload.installmentValue <= 0) {
      return "Informe um valor da parcela maior que zero.";
    }
    if (!Number.isFinite(payload.installments) || payload.installments < 1) {
      return "Parcelas deve ser no minimo 1.";
    }
    if (payload.downPayment < 0) return "Entrada não pode ser negativa.";
    return null;
  }

  function syncEditorByType() {
    const accountType = normalizeAccountType(accountTypeSelect?.value);
    const isSubscription = accountType === ACCOUNT_TYPE_SUBSCRIPTION;
    const isFixed = accountType === ACCOUNT_TYPE_FIXED;
    const recurring = isSubscription || isFixed;

    if (accountBillingCycleWrap) {
      accountBillingCycleWrap.classList.toggle("d-none", !isSubscription);
    }
    if (accountVariableWrap) {
      accountVariableWrap.classList.toggle("d-none", !isFixed);
    }
    if (accountDownWrap) {
      accountDownWrap.classList.toggle("d-none", recurring);
    }
    if (accountInstallmentsWrap) {
      accountInstallmentsWrap.classList.toggle("d-none", recurring);
    }
    if (accountInstallmentValueWrap) {
      accountInstallmentValueWrap.classList.remove("col-md-6", "col-md-4");
      accountInstallmentValueWrap.classList.add(recurring ? "col-md-6" : "col-md-4");
    }

    if (accountInstallmentValueLabel) {
      const isVariable = isFixed && Boolean(accountVariableAmountCheck?.checked);
      accountInstallmentValueLabel.textContent = isSubscription
        ? "Valor da assinatura"
        : (isFixed ? (isVariable ? "Valor médio estimado" : "Valor mensal fixo") : "Valor da parcela");
    }
    if (accountFirstDueLabel) {
      accountFirstDueLabel.textContent = "Data do primeiro pagamento";
    }
    if (accountNextDueLabel) {
      accountNextDueLabel.textContent = isSubscription
        ? "Data da próxima cobrança"
        : (isFixed ? "Próximo vencimento" : "Data do próximo vencimento");
    }
    if (accountTotalPreviewLabel) {
      accountTotalPreviewLabel.textContent = isSubscription
        ? "Projeção anual"
        : (isFixed ? "Estimativa mensal" : "Total contabilizado");
    }
    if (accountInstallmentPreviewLabel) {
      accountInstallmentPreviewLabel.textContent = isSubscription
        ? "Equivalente mensal"
        : (isFixed ? "Valor mensal" : "Valor da parcela");
    }

    if (recurring) {
      if (typeof setMoneyInputValue === "function") {
        setMoneyInputValue(accountDownInput, 0, { allowEmpty: false });
      } else {
        accountDownInput.value = "0";
      }
      accountInstallmentsInput.value = "1";
      if (isFixed) {
        accountBillingCycleSelect.value = BILLING_MONTHLY;
      }
      if (!accountBillingCycleSelect.value) {
        accountBillingCycleSelect.value = BILLING_MONTHLY;
      }
    }

    if (accountFirstDueInput && !accountFirstDueInput.value) {
      accountFirstDueInput.value = todayISO();
    }
    if (accountNextDueInput && !accountNextDueInput.value) {
      const firstPayment = accountFirstDueInput?.value || todayISO();
      accountNextDueInput.value = firstPayment;
    }
    window.MFDatePicker?.sync(accountFirstDueInput);
    window.MFDatePicker?.sync(accountNextDueInput);

    applyNamePlaceholderByType(accountType);
  }

  function updateEditorPreview() {
    const payload = getEditorPayload();
    const simulated = calculateAccount({
      accountType: payload.accountType,
      billingCycle: payload.billingCycle,
      isVariableAmount: payload.isVariableAmount,
      recurringValue: payload.recurringValue,
      installmentValue: payload.installmentValue,
      downPayment: payload.downPayment,
      installments: payload.installments,
      paidInstallments: 0,
      firstPaymentDate: payload.firstPaymentDate || todayISO(),
      firstDueDate: payload.firstPaymentDate || todayISO(),
      nextDueDate: payload.nextDueDate || payload.firstPaymentDate || todayISO(),
      adjustmentHistory: [],
    });

    if (payload.accountType === ACCOUNT_TYPE_SUBSCRIPTION) {
      accountTotalPreview.textContent = `${formatBRL(simulated.annualProjectedCost)} / ano`;
      accountInstallmentPreview.textContent = `${formatBRL(simulated.monthlyEquivalentCost)} / mês`;
    } else if (payload.accountType === ACCOUNT_TYPE_FIXED) {
      accountTotalPreview.textContent = formatBRL(simulated.recurringValue);
      accountInstallmentPreview.textContent = payload.isVariableAmount
        ? `${formatBRL(simulated.recurringValue)} (estimado)`
        : `${formatBRL(simulated.recurringValue)} / mês`;
    } else {
      accountTotalPreview.textContent = formatBRL(simulated.totalAccountValue);
      accountInstallmentPreview.textContent = formatBRL(simulated.installmentValue);
    }
  }

  function renderSummary() {
    const states = accounts.map((acc) => calculateAccount(acc));
    const total = states.reduce((sum, st) => {
      return sum + toNumber(st.totalSpent, 0);
    }, 0);
    const open = states.reduce((sum, st) => {
      if (st.status !== "active") return sum;
      if (isRecurringType(st.accountType)) {
        return sum + st.recurringValue;
      }
      return sum + st.remainingAmount;
    }, 0);
    const activeCount = states.filter((st) => st.status === "active").length;

    summaryTotalValue.textContent = formatBRL(total);
    summaryOpenValue.textContent = formatBRL(open);
    summaryActiveCount.textContent = String(activeCount);
  }

  function statusBadge(status, accountType = ACCOUNT_TYPE_INSTALLMENT, isVariable = false) {
    const badges = [];
    if (accountType === ACCOUNT_TYPE_SUBSCRIPTION) {
      badges.push(`<span class="status-chip subscription">Assinatura</span>`);
      if (status === "paused") badges.push(`<span class="status-chip paused">Pausada</span>`);
      else if (status === "cancelled") badges.push(`<span class="status-chip cancelled">Cancelada</span>`);
      return `<div class="d-inline-flex flex-wrap gap-1">${badges.join("")}</div>`;
    }
    if (accountType === ACCOUNT_TYPE_FIXED) {
      badges.push(`<span class="status-chip fixed">Fixa</span>`);
      if (isVariable) badges.push(`<span class="status-chip variable">Variável</span>`);
      if (status === "paused") badges.push(`<span class="status-chip paused">Pausada</span>`);
      else if (status === "cancelled") badges.push(`<span class="status-chip cancelled">Cancelada</span>`);
      return `<div class="d-inline-flex flex-wrap gap-1">${badges.join("")}</div>`;
    }
    if (status === "paid") return `<span class="status-chip paid">Concluída</span>`;
    return `<span class="status-chip active">Ativa</span>`;
  }

  function buildFilteredRows() {
    const term = String(searchInput.value || "").trim().toLowerCase();
    const status = statusFilter.value || "all";

    return accounts
      .map((account) => ({ account, calc: calculateAccount(account) }))
      .filter(({ account, calc }) => {
        if (accountsTypeFilter !== "all" && calc.accountType !== accountsTypeFilter) return false;
        if (status !== "all" && calc.status !== status) return false;
        if (!term) return true;
        const haystack = `${account.name} ${account.category}`.toLowerCase();
        return haystack.includes(term);
      })
      .sort((a, b) => {
        if (a.calc.status !== b.calc.status) return a.calc.status === "active" ? -1 : 1;
        if (!a.calc.nextDueDate && !b.calc.nextDueDate) return 0;
        if (!a.calc.nextDueDate) return 1;
        if (!b.calc.nextDueDate) return -1;
        return a.calc.nextDueDate.localeCompare(b.calc.nextDueDate);
      });
  }

  function buildAccountDisplayState(account, calc) {
    const isSubscription = calc.accountType === ACCOUNT_TYPE_SUBSCRIPTION;
    const isFixed = calc.accountType === ACCOUNT_TYPE_FIXED;
    const recurring = isSubscription || isFixed;
    const showDownPayment = !recurring;
    const showRemaining = isFixed && calc.status === "active";
    const safeId = escapeHtml(account.id || "");
    const cycleLabel = getCycleLabel(calc.billingCycle);

    const installmentsTextBase = isSubscription
      ? `<span class="status-chip subscription">${escapeHtml(cycleLabel)}</span>`
      : (isFixed
        ? `<span class="status-chip fixed">Mensal</span>`
        : `<button type="button" class="contas-installments-trigger" data-action="installments" data-id="${safeId}" title="Ver todas as parcelas">
            <span>${calc.paidInstallments}/${calc.installments}</span>
            <span class="contas-installments-link">Ver todas</span>
          </button>`);
    const progressMarkup = !recurring
      ? `
        <div class="contas-progress mt-1">
          <div class="progress" role="progressbar" aria-label="Progresso da conta" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(calc.progressPercent || 0)}">
            <div class="progress-bar" style="width: ${Math.max(0, Math.min(100, calc.progressPercent || 0))}%"></div>
          </div>
          <span class="contas-progress-label">${Math.round(calc.progressPercent || 0)}%</span>
        </div>
      `
      : "";
    const installmentsText = installmentsTextBase;
    let installmentValueText = formatBRL(calc.installmentValue);
    if (isSubscription) {
      const shortCycle = calc.billingCycle === BILLING_ANNUAL
        ? "ano"
        : calc.billingCycle === BILLING_SEMIANNUAL
          ? "sem."
          : calc.billingCycle === BILLING_QUARTERLY
            ? "trim."
            : "mês";
      installmentValueText = `${formatBRL(calc.recurringValue)} / ${shortCycle}`;
      if (calc.billingCycle !== BILLING_MONTHLY) {
        installmentValueText += `<div class="contas-muted small">${formatBRL(calc.monthlyEquivalentCost)}/mês · ${formatBRL(calc.annualProjectedCost)}/ano</div>`;
      } else {
        installmentValueText += `<div class="contas-muted small">${formatBRL(calc.annualProjectedCost)}/ano</div>`;
      }
    } else if (isFixed) {
      installmentValueText = `${formatBRL(calc.recurringValue)} / mês`;
      if (calc.isVariableAmount || calc.lastPaidValue !== null) {
        const subParts = [];
        if (calc.isVariableAmount) subParts.push(`Est. · Média ${formatBRL(calc.averagePaidValue)}`);
        if (calc.lastPaidValue !== null) subParts.push(`Último: ${formatBRL(calc.lastPaidValue)}`);
        installmentValueText += `<div class="contas-muted small">${subParts.join(" · ")}</div>`;
      }
    }

    // Card hero pieces: one main number, its period, and one quiet note line
    let amountMain = formatBRL(calc.installmentValue);
    let amountPeriod = "";
    let amountNote = "";
    if (isSubscription) {
      const periodWord = calc.billingCycle === BILLING_ANNUAL
        ? "ano"
        : calc.billingCycle === BILLING_SEMIANNUAL
          ? "semestre"
          : calc.billingCycle === BILLING_QUARTERLY
            ? "trimestre"
            : "mês";
      amountMain = formatBRL(calc.recurringValue);
      amountPeriod = `/${periodWord}`;
      amountNote = calc.billingCycle !== BILLING_MONTHLY
        ? `${formatBRL(calc.monthlyEquivalentCost)} por mês · ${formatBRL(calc.annualProjectedCost)} por ano`
        : `${formatBRL(calc.annualProjectedCost)} por ano`;
    } else if (isFixed) {
      amountMain = formatBRL(calc.recurringValue);
      amountPeriod = "/mês";
      const notes = [];
      if (calc.isVariableAmount) notes.push(`Estimado · média ${formatBRL(calc.averagePaidValue)}`);
      if (calc.lastPaidValue !== null) notes.push(`Último ${formatBRL(calc.lastPaidValue)}`);
      amountNote = notes.join(" · ");
    }

    const downPaymentText = showDownPayment ? formatBRL(calc.downPayment) : "";
    const totalSpentText = formatBRL(calc.totalSpent);
    const remainingValueText = showRemaining ? formatBRL(calc.remainingAmount) : "";
    const payButtonText = isSubscription ? "Pagar ciclo" : (isFixed ? "Pagar mês" : "Pagar");
    const canPay = calc.status === "active" && (!recurring || calc.canPayNow);
    const payButtonLabel =
      calc.status === "paused"
        ? "Pausada"
        : calc.status === "cancelled"
          ? "Cancelada"
          : canPay
            ? payButtonText
            : recurring
              ? "Pago no ciclo"
              : "Pago";

    const lastAdjustment = isSubscription && account.adjustmentHistory?.length
      ? account.adjustmentHistory[account.adjustmentHistory.length - 1]
      : null;
    const adjustmentNote = lastAdjustment
      ? `Reajustado para ${formatBRL(lastAdjustment.newValue)} em ${formatDateBR(lastAdjustment.changedAt)}`
      : "";
    const adjustmentInfo = lastAdjustment
      ? `<div class="contas-muted small mt-1">Reajuste: ${formatBRL(lastAdjustment.newValue)} (${formatDateBR(lastAdjustment.changedAt)})</div>`
      : "";
    const installmentsButton = !recurring
      ? `<button class="btn btn-sm btn-outline-secondary" type="button" data-action="installments" data-id="${safeId}" title="Ver todas as parcelas"><i class="fa-solid fa-list-ol me-1"></i>Parcelas</button>`
      : "";
    const recHistoryButton = recurring
      ? `<button class="btn btn-sm btn-outline-secondary" type="button" data-action="rec-history" data-id="${safeId}" title="Histórico de pagamentos e variações"><i class="fa-solid fa-clock-rotate-left"></i></button>`
      : "";
    const adjustButton = isSubscription
      ? `<button class="btn btn-sm btn-outline-warning" type="button" data-action="adjust" data-id="${safeId}" title="Reajustar valor"><i class="fa-solid fa-arrow-trend-up"></i></button>`
      : "";
    let lifecycleButtons = "";
    if (isSubscription || isFixed) {
      if (calc.status === "active") {
        lifecycleButtons = `<button class="btn btn-sm btn-outline-secondary" type="button" data-action="pause" data-id="${safeId}" title="Pausar cobrança"><i class="fa-solid fa-pause"></i></button>`;
      } else {
        lifecycleButtons = `<button class="btn btn-sm btn-outline-success" type="button" data-action="resume" data-id="${safeId}" title="Reativar cobrança"><i class="fa-solid fa-play"></i></button>`;
      }
      if (isSubscription && calc.status !== "cancelled") {
        lifecycleButtons += `<button class="btn btn-sm btn-outline-secondary" type="button" data-action="cancel-sub" data-id="${safeId}" title="Cancelar assinatura"><i class="fa-solid fa-ban"></i></button>`;
      }
    }

    return {
      recurring,
      showDownPayment,
      showRemaining,
      installmentsText,
      progressMarkup,
      installmentValueText,
      amountMain,
      amountPeriod,
      amountNote,
      adjustmentNote,
      downPaymentText,
      totalSpentText,
      remainingValueText,
      canPay,
      payButtonLabel,
      adjustmentInfo,
      installmentsButton,
      recHistoryButton,
      adjustButton,
      lifecycleButtons,
    };
  }

  function renderCategoryCell(categoryName) {
    if (!categoryName) return '<span class="contas-muted">Não definida</span>';
    if (window.MFCategoryIcons) {
      return window.MFCategoryIcons.renderBadgeHtml(categoryName, categoriesMap, { size: "sm" });
    }
    return escapeHtml(categoryName);
  }

  function renderTableRows(rows) {
    if (!tableBody) return;

    tableBody.innerHTML = rows
      .map(({ account, calc }) => {
        const state = buildAccountDisplayState(account, calc);
        const safeId = escapeHtml(account.id || "");
        const safeName = escapeHtml(account.name || "");
        const safeCategory = renderCategoryCell(account.category);

        return `
          <tr>
            <td>
              <div class="contas-name">${safeName}</div>
              ${state.adjustmentInfo}
            </td>
            <td>${state.installmentsText}${state.progressMarkup}</td>
            <td class="contas-money">${state.installmentValueText}</td>
            <td>${formatDateBR(calc.nextDueDate)}</td>
            <td class="contas-money d-none d-xxl-table-cell">${state.showDownPayment ? state.downPaymentText : ""}</td>
            <td class="contas-money">${state.totalSpentText}</td>
            <td class="contas-money">${state.showRemaining ? state.remainingValueText : ""}</td>
            <td>${safeCategory}</td>
            <td>${statusBadge(calc.status, calc.accountType, calc.isVariableAmount)}</td>
            <td class="text-end">
              <div class="contas-actions">
                ${state.installmentsButton}
                ${state.recHistoryButton}
                ${
                  state.canPay
                    ? `<button class="btn btn-sm btn-success" type="button" data-action="pay" data-id="${safeId}" title="${escapeHtml(state.payButtonLabel)}">Pagar</button>`
                    : `<button class="btn btn-sm btn-success" type="button" disabled>${state.payButtonLabel}</button>`
                }
                ${state.lifecycleButtons}
                <button class="btn btn-sm btn-outline-primary" type="button" data-action="edit" data-id="${safeId}" aria-label="Editar conta" title="Editar conta">
                  <i class="fa-solid fa-pen"></i>
                </button>
                ${state.adjustButton}
                <button class="btn btn-sm btn-outline-danger" type="button" data-action="delete" data-id="${safeId}" aria-label="Excluir conta" title="Excluir conta">
                  <i class="fa-solid fa-trash"></i>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  function renderCards(rows) {
    if (!cardsView) return;

    cardsView.innerHTML = rows
      .map(({ account, calc }) => {
        const state = buildAccountDisplayState(account, calc);
        const safeId = escapeHtml(account.id || "");
        const safeName = escapeHtml(account.name || "");
        const categoryIcon = window.MFCategoryIcons
          ? window.MFCategoryIcons.renderBadgeHtml(account.category || "Sem categoria", categoriesMap, { showName: false })
          : '<i class="fa-solid fa-file-invoice"></i>';

        return `
          <div class="col-12 col-md-6 col-xl-4">
            <article class="contas-card-item">
              <div class="contas-card-header">
                <span class="contas-card-icon">${categoryIcon}</span>
                <div class="contas-card-titles">
                  <div class="contas-name" title="${safeName}">${safeName}</div>
                  <div class="contas-card-cat">${escapeHtml(account.category || "Sem categoria")}</div>
                </div>
                ${statusBadge(calc.status, calc.accountType, calc.isVariableAmount)}
              </div>

              <div class="contas-card-hero">
                <div class="contas-card-amount mf-money-blur">
                  <span class="contas-card-amount-num">${state.amountMain}</span>${state.amountPeriod ? `<span class="contas-card-amount-per">${state.amountPeriod}</span>` : ""}
                </div>
                ${state.amountNote ? `<div class="contas-card-amount-note mf-money-blur">${state.amountNote}</div>` : ""}
              </div>

              <div class="contas-card-meta">
                <span><i class="fa-regular fa-calendar" aria-hidden="true"></i>${calc.nextDueDate ? `Vence ${formatDateBR(calc.nextDueDate)}` : "Sem vencimento"}</span>
                ${state.installmentsText ? `<span class="contas-card-cycle">${state.installmentsText}</span>` : ""}
              </div>
              ${state.progressMarkup}
              ${state.adjustmentNote ? `<div class="contas-card-adjust"><i class="fa-solid fa-arrow-trend-up" aria-hidden="true"></i>${state.adjustmentNote}</div>` : ""}

              <dl class="contas-card-facts">
                <div><dt>Pago</dt><dd class="mf-money-blur">${state.totalSpentText}</dd></div>
                ${state.showRemaining ? `<div><dt>Restante</dt><dd class="mf-money-blur">${state.remainingValueText}</dd></div>` : ""}
                ${state.showDownPayment ? `<div><dt>Entrada</dt><dd class="mf-money-blur">${state.downPaymentText}</dd></div>` : ""}
              </dl>

              <div class="contas-card-footer">
                ${
                  state.canPay
                    ? `<button class="btn btn-sm contas-pay-btn" type="button" data-action="pay" data-id="${safeId}"><i class="fa-solid fa-check" aria-hidden="true"></i> ${state.payButtonLabel}</button>`
                    : `<button class="btn btn-sm contas-pay-btn" type="button" disabled>${state.payButtonLabel}</button>`
                }
                <div class="contas-actions contas-card-tools">
                  ${state.installmentsButton}
                  ${state.recHistoryButton}
                  ${state.lifecycleButtons}
                  ${state.adjustButton}
                  <button class="btn btn-sm btn-outline-primary" type="button" data-action="edit" data-id="${safeId}" aria-label="Editar conta" title="Editar conta">
                    <i class="fa-solid fa-pen"></i>
                  </button>
                  <button class="btn btn-sm btn-outline-danger" type="button" data-action="delete" data-id="${safeId}" aria-label="Excluir conta" title="Excluir conta">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </div>
              </div>
            </article>
          </div>
        `;
      })
      .join("");
  }

  function renderTable() {
    const rows = buildFilteredRows();
    renderTableRows(rows);
    renderCards(rows);
    applyViewModeUi();

    const hasRows = rows.length > 0;
    emptyState.classList.toggle("d-none", hasRows);
  }

  function resetEditor() {
    editingAccountId = null;
    editorTitle.textContent = "Nova conta";

    accountTypeSelect.value = ACCOUNT_TYPE_INSTALLMENT;
    accountBillingCycleSelect.value = BILLING_MONTHLY;
    if (accountVariableAmountCheck) accountVariableAmountCheck.checked = false;
    accountNameInput.value = "";
    if (typeof setMoneyInputValue === "function") {
      setMoneyInputValue(accountInstallmentValueInput, "", { allowEmpty: true });
      setMoneyInputValue(accountDownInput, 0, { allowEmpty: false });
    } else {
      accountInstallmentValueInput.value = "";
      accountDownInput.value = "0";
    }
    accountInstallmentsInput.value = "1";
    accountFirstDueInput.value = todayISO();
    accountNextDueInput.value = todayISO();
    fillCategorySelect(
      accountCategorySelect,
      "",
      true,
      "Definir na primeira vez que pagar"
    );
    syncEditorByType();
    updateEditorPreview();
  }

  function openCreateEditor() {
    resetEditor();
    editorModal?.show();
    accountNameInput.focus();
  }

  async function openCreateSubscriptionEditor() {
    if (!expenseCategories.length) {
      await loadExpenseCategories({ silent: true });
    }

    resetEditor();
    editorTitle.textContent = "Novo servico por assinatura";
    accountTypeSelect.value = ACCOUNT_TYPE_SUBSCRIPTION;
    accountBillingCycleSelect.value = BILLING_MONTHLY;
    syncEditorByType();
    if (typeof setMoneyInputValue === "function") {
      setMoneyInputValue(accountDownInput, 0, { allowEmpty: false });
    } else {
      accountDownInput.value = "0";
    }
    accountInstallmentsInput.value = "1";
    accountFirstDueInput.value = todayISO();
    accountNextDueInput.value = todayISO();

    const suggestion = getSubscriptionCategorySuggestion();
    if (suggestion) {
      accountCategorySelect.value = suggestion;
    }

    updateEditorPreview();
    editorModal?.show();
    accountNameInput.focus();
  }

  function openEditEditor(accountId) {
    const account = accounts.find((x) => x.id === accountId);
    if (!account) return;

    const calc = calculateAccount(account);
    editingAccountId = account.id;
    editorTitle.textContent = account.accountType === ACCOUNT_TYPE_SUBSCRIPTION
      ? "Editar assinatura"
      : (account.accountType === ACCOUNT_TYPE_FIXED ? "Editar conta fixa" : "Editar conta");

    accountNameInput.value = account.name;
    accountTypeSelect.value = normalizeAccountType(account.accountType);
    accountBillingCycleSelect.value = normalizeBillingCycle(account.billingCycle);
    if (accountVariableAmountCheck) accountVariableAmountCheck.checked = Boolean(account.isVariableAmount);
    const installmentValue = isRecurringType(calc.accountType)
      ? calc.recurringValue
      : calc.installmentValue;
    if (typeof setMoneyInputValue === "function") {
      setMoneyInputValue(accountInstallmentValueInput, installmentValue, { allowEmpty: false });
      setMoneyInputValue(accountDownInput, calc.downPayment, { allowEmpty: false });
    } else {
      accountInstallmentValueInput.value = String(installmentValue);
      accountDownInput.value = String(calc.downPayment);
    }
    accountInstallmentsInput.value = String(calc.installments);
    accountFirstDueInput.value = account.firstPaymentDate || account.firstDueDate || todayISO();
    accountNextDueInput.value = account.nextDueDate || accountFirstDueInput.value;
    fillCategorySelect(
      accountCategorySelect,
      account.category || "",
      true,
      "Definir na primeira vez que pagar"
    );
    syncEditorByType();
    updateEditorPreview();
    editorModal?.show();
  }

  async function saveEditor() {
    const payload = getEditorPayload();
    const validationError = validateEditorPayload(payload);

    if (validationError) {
      showAlert(validationError, "warning", "triangle-exclamation");
      return;
    }

    setLoading(saveAccountBtn, true);

    try {
      if (!editingAccountId) {
        await apiFetch("/accounts", "POST", {
          ...payload,
paidInstallments: payload.paidInstallments,
        });
        showAlert("Conta criada com sucesso", "success", "check-circle");
      } else {
        await apiFetch(`/accounts/${editingAccountId}`, "PUT", payload);
        showAlert("Conta atualizada com sucesso", "success", "check-circle");
      }

      editorModal?.hide();
      await refreshAccounts({ silent: true });
    } catch {
      // apiFetch already handles alert
    } finally {
      setLoading(saveAccountBtn, false);
    }
  }

  function buildInstallmentItemsForAccount(account) {
    const calc = calculateAccount(account);
    if (isRecurringType(calc.accountType)) return [];

    const total = calc.installments;
    const paidSet = new Set(calc.paidInstallmentNumbers || []);
    const paymentMap = new Map();
    (account.installmentPayments || []).forEach((item) => {
      paymentMap.set(item.number, item);
    });

    const todayStr = todayISO();
    const items = [];
    for (let number = 1; number <= total; number += 1) {
      const dueDate = addMonthsISO(calc.firstPaymentDate, number - 1);
      const isPaid = paidSet.has(number);
      const record = paymentMap.get(number) || null;
      const paidValue = isPaid && record && record.value > 0 ? round2(record.value) : null;
      const paidAt = isPaid && record?.paidAt ? record.paidAt : "";
      const isNext = !isPaid && number === calc.nextOpenNumber;
      const isLastOpen = !isPaid && number === calc.lastOpenNumber;

      let status = "open";
      if (isPaid) {
        status = "paid";
      } else if (dueDate && dueDate < todayStr) {
        status = "overdue";
      } else if (isNext) {
        status = "next";
      }

      items.push({
        number,
        total,
        dueDate,
        expectedValue: calc.installmentValue,
        value: paidValue !== null ? paidValue : calc.installmentValue,
        paidValue,
        paidAt,
        status,
        isPaid,
        isNext,
        isLastOpen,
      });
    }
    return items;
  }

  function renderInstallmentsModalContent(accountId) {
    const account = accounts.find((x) => x.id === accountId);
    if (!account) return;

    const calc = calculateAccount(account);
    const allItems = buildInstallmentItemsForAccount(account);
    const openItems = allItems.filter((item) => !item.isPaid);
    const paidItems = allItems.filter((item) => item.isPaid);

    if (installmentsModalTitle) {
      installmentsModalTitle.textContent = `${account.name} — Parcelas`;
    }
    if (installmentsModalSubtitle) {
      installmentsModalSubtitle.textContent =
        openItems.length > 0
          ? `${calc.paidInstallments} de ${calc.installments} pagas (${Math.round(calc.progressPercent || 0)}%) • Pague em qualquer ordem`
          : `Todas as ${calc.installments} parcelas foram quitadas`;
    }

    if (instSummaryPaidCount) {
      instSummaryPaidCount.textContent = `${calc.paidInstallments}/${calc.installments}`;
    }
    if (instSummaryPaidValue) {
      instSummaryPaidValue.textContent =
        calc.downPayment > 0
          ? `${formatBRL(calc.paidAmount)} (+ ${formatBRL(calc.downPayment)} entrada)`
          : formatBRL(calc.paidAmount);
    }
    if (instSummaryOpenCount) {
      instSummaryOpenCount.textContent =
        openItems.length === 1 ? "1 parcela" : `${openItems.length} parcelas`;
    }
    if (instSummaryOpenValue) {
      instSummaryOpenValue.textContent = formatBRL(calc.remainingAmount);
    }
    if (instSummaryNextDue) {
      instSummaryNextDue.textContent = calc.nextDueDate ? formatDateBR(calc.nextDueDate) : "Quitada";
    }
    if (instSummaryNextLabel) {
      instSummaryNextLabel.textContent = calc.nextOpenNumber
        ? `Parcela ${calc.nextOpenNumber}/${calc.installments}`
        : "Nenhuma parcela em aberto";
    }
    if (instSummaryProgressBar) {
      const pct = Math.max(0, Math.min(100, calc.progressPercent || 0));
      instSummaryProgressBar.style.width = `${pct}%`;
      instSummaryProgressBar.parentElement?.setAttribute("aria-valuenow", String(Math.round(pct)));
    }

    if (instCountAll) instCountAll.textContent = String(allItems.length);
    if (instCountOpen) instCountOpen.textContent = String(openItems.length);
    if (instCountPaid) instCountPaid.textContent = String(paidItems.length);

    document.querySelectorAll("[data-inst-filter]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.instFilter === installmentsFilter);
    });
    instOrderAscBtn?.classList.toggle("is-active", installmentsOrder === "asc");
    instOrderDescBtn?.classList.toggle("is-active", installmentsOrder === "desc");

    if (instQuickActionBtn && instQuickActionText) {
      if (openItems.length > 0) {
        const targetNum =
          installmentsOrder === "desc" ? calc.lastOpenNumber : calc.nextOpenNumber;
        instQuickActionBtn.classList.remove("d-none");
        instQuickActionBtn.dataset.installment = String(targetNum);
        instQuickActionText.textContent =
          installmentsOrder === "desc"
            ? `Pagar última (${targetNum}/${calc.installments})`
            : `Pagar próxima (${targetNum}/${calc.installments})`;
      } else {
        instQuickActionBtn.classList.add("d-none");
      }
    }

    let visible = allItems;
    if (installmentsFilter === "open") visible = openItems;
    else if (installmentsFilter === "paid") visible = paidItems;

    const ordered = [...visible].sort((a, b) =>
      installmentsOrder === "desc" ? b.number - a.number : a.number - b.number
    );

    if (!installmentsList) return;

    if (ordered.length === 0) {
      installmentsList.innerHTML = `<div class="mf-inst-empty">Nenhuma parcela neste filtro.</div>`;
      return;
    }

    installmentsList.innerHTML = ordered
      .map((item) => {
        const rowClass = item.isPaid
          ? "is-paid"
          : item.status === "overdue"
            ? "is-overdue"
            : item.isNext
              ? "is-next"
              : "";
        const numLabel = String(item.number).padStart(2, "0");

        const tags = [];
        if (item.isPaid) {
          tags.push(`<span class="mf-inst-tag paid">Paga</span>`);
        } else if (item.status === "overdue") {
          tags.push(`<span class="mf-inst-tag overdue">Vencida</span>`);
        } else if (item.isNext) {
          tags.push(`<span class="mf-inst-tag next">Próxima</span>`);
        } else {
          tags.push(`<span class="mf-inst-tag open">Em aberto</span>`);
        }

        if (!item.isPaid && item.isLastOpen && openItems.length > 1) {
          tags.push(`<span class="mf-inst-tag last-open">Última em aberto</span>`);
        }

        const paidDateNote =
          item.isPaid && item.paidAt
            ? `<span><i class="fa-regular fa-circle-check me-1"></i>Paga em ${formatDateBR(item.paidAt)}</span>`
            : "";

        const hasDiscountDiff =
          item.isPaid &&
          item.paidValue !== null &&
          Math.abs(item.paidValue - item.expectedValue) >= 0.01;

        const amountHtml = hasDiscountDiff
          ? `${formatBRL(item.paidValue)}<span class="mf-inst-amount-orig">${formatBRL(item.expectedValue)}</span>`
          : formatBRL(item.value);

        const actionHtml = item.isPaid
          ? `<span class="mf-inst-paid-check"><i class="fa-solid fa-check"></i>Quitada</span>`
          : `<button type="button" class="btn btn-sm btn-success" data-action="pay-installment" data-installment="${item.number}">Pagar</button>`;

        return `
          <div class="mf-inst-row ${rowClass}">
            <div class="mf-inst-num" aria-hidden="true">${numLabel}</div>
            <div class="mf-inst-info">
              <div class="mf-inst-title-row">
                <span class="mf-inst-title">Parcela ${item.number} de ${item.total}</span>
                ${tags.join("")}
              </div>
              <div class="mf-inst-meta">
                <span><i class="fa-regular fa-calendar me-1"></i>Venc. ${formatDateBR(item.dueDate)}</span>
                ${paidDateNote}
              </div>
            </div>
            <div class="mf-inst-amount">${amountHtml}</div>
            <div class="mf-inst-action">${actionHtml}</div>
          </div>
        `;
      })
      .join("");
  }

  async function openInstallmentsModal(accountId) {
    const account = accounts.find((x) => x.id === accountId);
    if (!account) return;

    const calc = calculateAccount(account);
    if (isRecurringType(calc.accountType)) return;

    viewingInstallmentsAccountId = accountId;
    installmentsFilter = "all";
    renderInstallmentsModalContent(accountId);
    installmentsModal?.show();

    try {
      const fresh = await apiFetch(`/accounts/${accountId}/installments`);
      if (fresh?.account) {
        const normalized = normalizeAccount(fresh.account);
        const idx = accounts.findIndex((x) => x.id === accountId);
        if (idx >= 0) accounts[idx] = normalized;
        if (viewingInstallmentsAccountId === accountId) {
          renderInstallmentsModalContent(accountId);
        }
      }
    } catch {
      // keep local schedule if network refresh fails
    }
  }

  function updatePayVariationHint(account, calc) {
    if (!payVariationHint || !isRecurringType(calc.accountType)) return;
    const expected = round2(calc.nextPaymentValue);
    const actual = round2(toNumber(payValueInput?.value, expected));
    payInstallmentValue.textContent = formatBRL(Number.isFinite(actual) && actual > 0 ? actual : expected);

    const diff = round2((Number.isFinite(actual) && actual > 0 ? actual : expected) - expected);
    if (Math.abs(diff) < 0.01) {
      payVariationHint.innerHTML = `<span class="mf-var-badge-eq">Dentro do valor estimado (${formatBRL(expected)})</span>`;
    } else if (diff > 0) {
      payVariationHint.innerHTML = `<span class="mf-var-badge-up">+ ${formatBRL(diff)} acima do estimado (${formatBRL(expected)})</span>`;
    } else {
      payVariationHint.innerHTML = `<span class="mf-var-badge-down">- ${formatBRL(Math.abs(diff))} abaixo do estimado (${formatBRL(expected)})</span>`;
    }
  }

  function syncPayInstallmentSummary(account, calc) {
    if (!account) return;
    if (isRecurringType(calc.accountType)) {
      updatePayVariationHint(account, calc);
      return;
    }
    const selectedNum = Math.floor(toNumber(payInstallmentSelect?.value, calc.nextOpenNumber || 1));
    const dueIso = addMonthsISO(calc.firstPaymentDate, Math.max(selectedNum - 1, 0));
    const customVal = toNumber(payValueInput?.value, calc.installmentValue);
    const displayVal = Number.isFinite(customVal) && customVal > 0 ? round2(customVal) : calc.installmentValue;

    payInstallmentInfo.textContent = `${selectedNum}/${calc.installments}`;
    payNextDueDate.textContent = formatDateBR(dueIso);
    payInstallmentValue.textContent = formatBRL(displayVal);

    payQuickNextBtn?.classList.toggle("is-active", selectedNum === calc.nextOpenNumber);
    payQuickLastBtn?.classList.toggle("is-active", selectedNum === calc.lastOpenNumber);
  }

  async function openPayModal(accountId, preferredInstallmentNumber = null, { fromInstallmentsModal = false } = {}) {
    const account = accounts.find((x) => x.id === accountId);
    if (!account) return;

    await loadExpenseCategories({ silent: true });

    const calc = calculateAccount(account);
    if (calc.status !== "active") {
      showAlert("Essa conta não está ativa para pagamento", "warning", "triangle-exclamation");
      return;
    }
    if (isRecurringType(calc.accountType) && !calc.canPayNow) {
      showAlert("Essa conta recorrente já foi paga no ciclo atual", "warning", "triangle-exclamation");
      return;
    }

    reopenInstallmentsAfterPay = Boolean(fromInstallmentsModal);
    if (fromInstallmentsModal) {
      installmentsModal?.hide();
    }

    payingAccountId = accountId;
    payAccountName.textContent = account.name;
    const recurring = isRecurringType(calc.accountType);

    if (recurring) {
      payCycleInfoLabel.textContent = "Ciclo";
      payNextDueLabel.textContent = calc.accountType === ACCOUNT_TYPE_SUBSCRIPTION ? "Próxima cobrança" : "Próximo vencimento";
      payInstallmentInfo.textContent = getCycleLabel(calc.billingCycle);
      payInstallmentValue.textContent = formatBRL(calc.nextPaymentValue);
      payNextDueDate.textContent = formatDateBR(calc.nextDueDate);
      payInstallmentPickerWrap?.classList.add("d-none");
      payInstallmentExtraWrap?.classList.remove("d-none");
      payRecurringExtraWrap?.classList.remove("d-none");
      if (payValueInputLabel) {
        payValueInputLabel.textContent = calc.accountType === ACCOUNT_TYPE_FIXED
          ? (calc.isVariableAmount ? "Valor real desta fatura" : "Valor pago no mês")
          : "Valor cobrado neste ciclo";
      }
      if (payValueInput) {
        if (typeof setMoneyInputValue === "function") {
          setMoneyInputValue(payValueInput, calc.nextPaymentValue, { allowEmpty: false });
        } else {
          payValueInput.value = String(calc.nextPaymentValue);
        }
      }
      if (payDateInput) {
        payDateInput.value = todayISO();
        window.MFDatePicker?.sync(payDateInput);
      }
      if (payNoteInput) payNoteInput.value = "";
      if (payUpdateBaseValueCheck) payUpdateBaseValueCheck.checked = false;
      updatePayVariationHint(account, calc);
    } else {
      payCycleInfoLabel.textContent = "Parcela";
      payNextDueLabel.textContent = "Vencimento";
      payInstallmentPickerWrap?.classList.remove("d-none");
      payInstallmentExtraWrap?.classList.remove("d-none");
      payRecurringExtraWrap?.classList.add("d-none");
      if (payValueInputLabel) {
        payValueInputLabel.textContent = "Valor pago (editável p/ desconto)";
      }

      const openNumbers = calc.openInstallmentNumbers || [];
      if (payInstallmentSelect) {
        payInstallmentSelect.innerHTML = openNumbers
          .map((num) => {
            const due = formatDateBR(addMonthsISO(calc.firstPaymentDate, num - 1));
            const suffix =
              num === calc.nextOpenNumber && num === calc.lastOpenNumber
                ? " (Última restante)"
                : num === calc.nextOpenNumber
                  ? " (Próxima)"
                  : num === calc.lastOpenNumber
                    ? " (Última)"
                    : "";
            return `<option value="${num}">Parcela ${num}/${calc.installments} — Venc. ${due}${suffix}</option>`;
          })
          .join("");

        const target =
          preferredInstallmentNumber && openNumbers.includes(Number(preferredInstallmentNumber))
            ? Number(preferredInstallmentNumber)
            : calc.nextOpenNumber || openNumbers[0];
        payInstallmentSelect.value = String(target);
      }

      if (payQuickNextBtn) {
        payQuickNextBtn.textContent = `Próxima (${calc.nextOpenNumber}/${calc.installments})`;
        payQuickNextBtn.classList.toggle("d-none", openNumbers.length <= 1);
      }
      if (payQuickLastBtn) {
        payQuickLastBtn.textContent = `Última (${calc.lastOpenNumber}/${calc.installments})`;
        payQuickLastBtn.classList.toggle("d-none", openNumbers.length <= 1);
      }

      if (payValueInput) {
        if (typeof setMoneyInputValue === "function") {
          setMoneyInputValue(payValueInput, calc.installmentValue, { allowEmpty: false });
        } else {
          payValueInput.value = String(calc.installmentValue);
        }
      }
      if (payDateInput) {
        payDateInput.value = todayISO();
        window.MFDatePicker?.sync(payDateInput);
      }

      syncPayInstallmentSummary(account, calc);
    }

    if (account.category) {
      payCategorySelectWrap.classList.add("d-none");
      payCategoryFixedWrap.classList.remove("d-none");
      payCategoryFixedText.textContent = account.category;
    } else {
      fillCategorySelect(payCategorySelect, "", true, "Selecione a categoria");
      payCategorySelectWrap.classList.remove("d-none");
      payCategoryFixedWrap.classList.add("d-none");
      payCategoryFixedText.textContent = "-";
    }

    payModal?.show();
  }

  async function confirmPay() {
    if (!payingAccountId) return;

    const account = accounts.find((x) => x.id === payingAccountId);
    if (!account) return;

    const calc = calculateAccount(account);
    if (calc.status !== "active") return;
    const recurring = isRecurringType(calc.accountType);
    if (recurring && !calc.canPayNow) return;

    let category = account.category;
    if (!category) {
      category = String(payCategorySelect.value || "").trim();
      if (!category) {
        showAlert("Escolha uma categoria para vincular a conta", "warning", "triangle-exclamation");
        return;
      }
    }

    let selectedInstallment = null;
    let customValue = null;
    let payDateLocal = todayISO();

    const parsedVal = round2(
      toNumber(payValueInput?.value, recurring ? calc.nextPaymentValue : calc.installmentValue)
    );
    if (!Number.isFinite(parsedVal) || parsedVal <= 0) {
      showAlert("Informe um valor de pagamento maior que zero", "warning", "triangle-exclamation");
      return;
    }
    customValue = parsedVal;

    if (payDateInput?.value) {
      payDateLocal = String(payDateInput.value).trim();
    }

    if (!recurring) {
      selectedInstallment = Math.floor(toNumber(payInstallmentSelect?.value, calc.nextOpenNumber || 1));
      if (!(calc.openInstallmentNumbers || []).includes(selectedInstallment)) {
        showAlert("Selecione uma parcela em aberto válida", "warning", "triangle-exclamation");
        return;
      }
    }

    setLoading(confirmPayBtn, true);

    try {
      const payDateIso = typeof toApiIsoFromLocalDateInput === "function"
        ? toApiIsoFromLocalDateInput(payDateLocal, { hour: 12 })
        : `${payDateLocal}T12:00:00`;
      const body = {
        date: payDateIso,
        value: customValue,
      };

      if (!recurring) {
        body.installmentNumber = selectedInstallment;
      } else {
        body.note = String(payNoteInput?.value || "").trim();
        body.updateRecurringValue = Boolean(payUpdateBaseValueCheck?.checked);
      }

      if (!account.category) {
        body.category = category;
      }

      const paidAccountId = payingAccountId;
      await apiFetch(`/accounts/${paidAccountId}/pay`, "POST", body);

      const shouldReopen = reopenInstallmentsAfterPay;
      reopenInstallmentsAfterPay = false;
      payModal?.hide();
      await refreshAccounts({ silent: true });

      const msg = !recurring
        ? `Parcela ${selectedInstallment}/${calc.installments} paga e descontada do saldo`
        : "Pagamento registrado e descontado do saldo";
      showAlert(msg, "success", "check-circle");

      if (shouldReopen && viewingInstallmentsAccountId === paidAccountId) {
        renderInstallmentsModalContent(paidAccountId);
        installmentsModal?.show();
      }
    } catch {
      // apiFetch already handles alert
    } finally {
      setLoading(confirmPayBtn, false);
    }
  }

  function openAdjustSubscriptionModal(accountId) {
    const account = accounts.find((x) => x.id === accountId);
    if (!account) return;

    const calc = calculateAccount(account);
    if (calc.accountType !== ACCOUNT_TYPE_SUBSCRIPTION) {
      showAlert("Somente assinaturas podem ser reajustadas", "warning", "triangle-exclamation");
      return;
    }

    adjustingSubscriptionId = accountId;
    adjustAccountName.textContent = account.name;
    adjustCurrentValue.textContent = formatBRL(calc.recurringValue);
    if (typeof setMoneyInputValue === "function") {
      setMoneyInputValue(adjustNewValueInput, calc.recurringValue, { allowEmpty: false });
    } else {
      adjustNewValueInput.value = String(calc.recurringValue);
    }
    adjustDateInput.value = todayISO();
    window.MFDatePicker?.sync(adjustDateInput);
    adjustNoteInput.value = "";

    adjustSubscriptionModal?.show();
    adjustNewValueInput.focus();
  }

  async function confirmAdjustSubscription() {
    if (!adjustingSubscriptionId) return;

    const account = accounts.find((x) => x.id === adjustingSubscriptionId);
    if (!account) return;

    const calc = calculateAccount(account);
    if (calc.accountType !== ACCOUNT_TYPE_SUBSCRIPTION) return;

    const newValue = round2(toNumber(adjustNewValueInput.value, -1));
    if (!Number.isFinite(newValue) || newValue <= 0) {
      showAlert("Informe um novo valor maior que zero", "warning", "triangle-exclamation");
      return;
    }

    if (Math.abs(newValue - calc.recurringValue) < 0.01) {
      showAlert("Informe um valor diferente do atual", "warning", "triangle-exclamation");
      return;
    }

    const changedAt = String(adjustDateInput.value || "").trim();
    if (!changedAt) {
      showAlert("Informe a data do reajuste", "warning", "triangle-exclamation");
      return;
    }

    const note = String(adjustNoteInput.value || "").trim();

    setLoading(confirmAdjustSubscriptionBtn, true);

    try {
      const changedAtIso = typeof toApiIsoFromLocalDateInput === "function"
        ? toApiIsoFromLocalDateInput(changedAt, { hour: 12 })
        : `${changedAt}T12:00:00`;
      await apiFetch(`/accounts/${adjustingSubscriptionId}/adjust-subscription`, "POST", {
        newValue,
        changedAt: changedAtIso,
        note
      });

      adjustSubscriptionModal?.hide();
      await refreshAccounts({ silent: true });
      showAlert("Reajuste aplicado com sucesso", "success", "check-circle");
    } catch {
      // apiFetch already handles alert
    } finally {
      setLoading(confirmAdjustSubscriptionBtn, false);
    }
  }

  function openDeleteModal(accountId) {
    deletingAccountId = accountId;
    deleteModal?.show();
  }

  async function deleteAccount() {
    if (!deletingAccountId) return;

    try {
      await apiFetch(`/accounts/${deletingAccountId}`, "DELETE");
      deletingAccountId = null;
      deleteModal?.hide();
      await refreshAccounts({ silent: true });
      showAlert("Conta excluída", "success", "check-circle");
    } catch {
      // apiFetch already handles alert
    }
  }

  async function toggleRecurringStatus(accountId, nextStatus) {
    try {
      await apiFetch(`/accounts/${accountId}/status`, "PATCH", { status: nextStatus });
      await refreshAccounts({ silent: true });
      const msgMap = {
        active: "Conta reativada",
        paused: "Conta pausada",
        cancelled: "Assinatura marcada como cancelada",
      };
      showAlert(msgMap[nextStatus] || "Status atualizado", "success", "check-circle");
    } catch {
      // apiFetch already alerts
    }
  }

  function openRecurringHistoryModal(accountId) {
    const account = accounts.find((x) => x.id === accountId);
    if (!account) return;
    const calc = calculateAccount(account);

    const titleEl = document.getElementById("recHistModalTitle");
    const subEl = document.getElementById("recHistModalSub");
    const totalEl = document.getElementById("recHistTotalPaid");
    const avgEl = document.getElementById("recHistAvgPaid");
    const annualEl = document.getElementById("recHistAnnual");
    const listEl = document.getElementById("recHistPaymentsList");
    const adjWrap = document.getElementById("recHistAdjustmentsWrap");
    const adjList = document.getElementById("recHistAdjustmentsList");

    if (titleEl) titleEl.textContent = `${account.name} — Histórico`;
    if (subEl) {
      subEl.textContent =
        calc.accountType === ACCOUNT_TYPE_SUBSCRIPTION
          ? `Assinatura ${getCycleLabel(calc.billingCycle)} · Valor atual ${formatBRL(calc.recurringValue)}`
          : `Conta fixa mensal · Estimado ${formatBRL(calc.recurringValue)}`;
    }
    if (totalEl) totalEl.textContent = formatBRL(calc.totalSpent || 0);
    if (avgEl) avgEl.textContent = formatBRL(calc.averagePaidValue || calc.recurringValue);
    if (annualEl) annualEl.textContent = formatBRL(calc.annualProjectedCost || calc.recurringValue * 12);

    const recPayments = Array.isArray(account.recurringPayments) ? account.recurringPayments : [];
    if (listEl) {
      if (!recPayments.length) {
        listEl.innerHTML = '<div class="mf-inst-empty">Nenhum pagamento variável/ciclo registrado ainda.</div>';
      } else {
        listEl.innerHTML = recPayments
          .map((item) => {
            const variation = round2(toNumber(item.variation, 0));
            const varBadge =
              Math.abs(variation) < 0.01
                ? `<span class="mf-inst-tag open">No estimado</span>`
                : variation > 0
                  ? `<span class="mf-inst-tag overdue">+${formatBRL(variation)}</span>`
                  : `<span class="mf-inst-tag paid">-${formatBRL(Math.abs(variation))}</span>`;
            const noteHtml = item.note ? ` · ${escapeHtml(item.note)}` : "";

            return `
              <div class="mf-inst-row">
                <div class="mf-inst-num"><i class="fa-solid fa-receipt"></i></div>
                <div class="mf-inst-info">
                  <div class="mf-inst-title-row">
                    <span class="mf-inst-title">${escapeHtml(formatDateBR(item.paidAt))}</span>
                    ${varBadge}
                  </div>
                  <div class="mf-inst-meta">
                    <span>Estimado: ${formatBRL(item.expectedValue)}${noteHtml}</span>
                  </div>
                </div>
                <div class="mf-inst-amount mf-money-blur">${formatBRL(item.paidValue)}</div>
                <div></div>
              </div>
            `;
          })
          .join("");
      }
    }

    const adjustments = Array.isArray(account.adjustmentHistory) ? account.adjustmentHistory : [];
    if (adjWrap && adjList) {
      adjWrap.classList.toggle("d-none", adjustments.length === 0);
      if (adjustments.length) {
        adjList.innerHTML = [...adjustments]
          .reverse()
          .map((adj) => {
            const diff = round2(adj.newValue - adj.oldValue);
            return `
              <div class="mf-inst-row">
                <div class="mf-inst-num"><i class="fa-solid fa-arrow-trend-up"></i></div>
                <div class="mf-inst-info">
                  <div class="mf-inst-title-row">
                    <span class="mf-inst-title">${formatBRL(adj.oldValue)} → ${formatBRL(adj.newValue)}</span>
                    <span class="mf-inst-tag ${diff > 0 ? "overdue" : "paid"}">${diff > 0 ? "+" : ""}${formatBRL(diff)}</span>
                  </div>
                  <div class="mf-inst-meta">
                    <span>${escapeHtml(formatDateBR(adj.changedAt))}${adj.note ? ` · ${escapeHtml(adj.note)}` : ""}</span>
                  </div>
                </div>
                <div></div>
                <div></div>
              </div>
            `;
          })
          .join("");
      }
    }

    recurringHistoryModal?.show();
  }

  function handleActionClick(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "installments") {
      void openInstallmentsModal(id);
      return;
    }
    if (action === "rec-history") {
      openRecurringHistoryModal(id);
      return;
    }
    if (action === "pause") {
      void toggleRecurringStatus(id, "paused");
      return;
    }
    if (action === "resume") {
      void toggleRecurringStatus(id, "active");
      return;
    }
    if (action === "cancel-sub") {
      void toggleRecurringStatus(id, "cancelled");
      return;
    }
    if (action === "pay") {
      void openPayModal(id);
      return;
    }
    if (action === "edit") {
      openEditEditor(id);
      return;
    }
    if (action === "adjust") {
      openAdjustSubscriptionModal(id);
      return;
    }
    if (action === "delete") {
      openDeleteModal(id);
    }
  }

  tableBody?.addEventListener("click", handleActionClick);
  cardsView?.addEventListener("click", handleActionClick);

  document.querySelectorAll("[data-inst-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      installmentsFilter = btn.dataset.instFilter || "all";
      if (viewingInstallmentsAccountId) {
        renderInstallmentsModalContent(viewingInstallmentsAccountId);
      }
    });
  });

  [instOrderAscBtn, instOrderDescBtn].forEach((btn) => {
    btn?.addEventListener("click", () => {
      const nextOrder = btn.dataset.instOrder === "desc" ? "desc" : "asc";
      installmentsOrder = nextOrder;
      try {
        localStorage.setItem(INSTALLMENTS_ORDER_STORAGE_KEY, nextOrder);
      } catch {
        // ignore storage errors
      }
      if (viewingInstallmentsAccountId) {
        renderInstallmentsModalContent(viewingInstallmentsAccountId);
      }
    });
  });

  installmentsList?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action='pay-installment']");
    if (!btn || !viewingInstallmentsAccountId) return;
    const installmentNum = Number(btn.dataset.installment);
    if (!Number.isInteger(installmentNum)) return;
    void openPayModal(viewingInstallmentsAccountId, installmentNum, {
      fromInstallmentsModal: true,
    });
  });

  instQuickActionBtn?.addEventListener("click", () => {
    if (!viewingInstallmentsAccountId) return;
    const installmentNum = Number(instQuickActionBtn.dataset.installment);
    if (!Number.isInteger(installmentNum)) return;
    void openPayModal(viewingInstallmentsAccountId, installmentNum, {
      fromInstallmentsModal: true,
    });
  });

  payInstallmentSelect?.addEventListener("change", () => {
    const account = accounts.find((x) => x.id === payingAccountId);
    if (!account) return;
    syncPayInstallmentSummary(account, calculateAccount(account));
  });

  payValueInput?.addEventListener("input", () => {
    const account = accounts.find((x) => x.id === payingAccountId);
    if (!account) return;
    syncPayInstallmentSummary(account, calculateAccount(account));
  });

  payQuickNextBtn?.addEventListener("click", () => {
    const account = accounts.find((x) => x.id === payingAccountId);
    if (!account || !payInstallmentSelect) return;
    const calc = calculateAccount(account);
    if (calc.nextOpenNumber) {
      payInstallmentSelect.value = String(calc.nextOpenNumber);
      syncPayInstallmentSummary(account, calc);
    }
  });

  payQuickLastBtn?.addEventListener("click", () => {
    const account = accounts.find((x) => x.id === payingAccountId);
    if (!account || !payInstallmentSelect) return;
    const calc = calculateAccount(account);
    if (calc.lastOpenNumber) {
      payInstallmentSelect.value = String(calc.lastOpenNumber);
      syncPayInstallmentSummary(account, calc);
    }
  });

  payModalEl?.addEventListener("hidden.bs.modal", () => {
    if (reopenInstallmentsAfterPay && viewingInstallmentsAccountId) {
      reopenInstallmentsAfterPay = false;
      renderInstallmentsModalContent(viewingInstallmentsAccountId);
      installmentsModal?.show();
    }
  });

  openCreateBtn.addEventListener("click", openCreateEditor);
  if (openCreateSubscriptionBtn) {
    openCreateSubscriptionBtn.addEventListener("click", () => {
      void openCreateSubscriptionEditor();
    });
  }
  saveAccountBtn.addEventListener("click", saveEditor);
  confirmPayBtn.addEventListener("click", confirmPay);
  confirmDeleteBtn.addEventListener("click", deleteAccount);
  if (confirmAdjustSubscriptionBtn) {
    confirmAdjustSubscriptionBtn.addEventListener("click", confirmAdjustSubscription);
  }
  if (adjustSubscriptionModalEl) {
    adjustSubscriptionModalEl.addEventListener("hidden.bs.modal", () => {
      adjustingSubscriptionId = null;
    });
  }

  [accountInstallmentValueInput, accountDownInput, accountInstallmentsInput].forEach((input) => {
    if (!input) return;
    input.addEventListener("input", updateEditorPreview);
    input.addEventListener("change", updateEditorPreview);
  });
  [accountFirstDueInput, accountNextDueInput, accountBillingCycleSelect].forEach((input) => {
    if (!input) return;
    input.addEventListener("change", updateEditorPreview);
  });

  accountFirstDueInput?.addEventListener("change", () => {
    if (!accountNextDueInput) return;
    if (String(accountNextDueInput.value || "").trim()) return;

    const firstPayment = accountFirstDueInput.value || todayISO();
    accountNextDueInput.value = firstPayment;
    window.MFDatePicker?.sync(accountNextDueInput);
  });

  if (accountTypeSelect) {
    accountTypeSelect.addEventListener("change", () => {
      syncEditorByType();
      updateEditorPreview();
    });
  }

  accountVariableAmountCheck?.addEventListener("change", () => {
    syncEditorByType();
    updateEditorPreview();
  });

  accountsTypePills?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-acc-type]");
    if (!btn) return;
    accountsTypeFilter = btn.dataset.accType || "all";
    accountsTypePills.querySelectorAll("[data-acc-type]").forEach((p) => {
      p.classList.toggle("is-active", p === btn);
    });
    renderTable();
  });

  searchInput.addEventListener("input", renderTable);
  statusFilter.addEventListener("change", renderTable);
  clearFiltersBtn.addEventListener("click", () => {
    searchInput.value = "";
    statusFilter.value = "all";
    accountsTypeFilter = "all";
    accountsTypePills?.querySelectorAll("[data-acc-type]").forEach((p) => {
      p.classList.toggle("is-active", p.dataset.accType === "all");
    });
    renderTable();
  });

  viewTableBtn?.addEventListener("click", () => {
    setViewMode(VIEW_MODE_TABLE);
  });
  viewCardsBtn?.addEventListener("click", () => {
    setViewMode(VIEW_MODE_CARDS);
  });

  accountsViewMode = loadSavedViewMode();
  applyViewModeUi();
  const mobileMq = window.matchMedia("(max-width: 767.98px)");
  mobileMq.addEventListener?.("change", () => {
    accountsViewMode = loadSavedViewMode();
    applyViewModeUi();
  });
  await loadExpenseCategories({ silent: true });
  resetEditor();
  await refreshAccounts({ silent: true });
});
