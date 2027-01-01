const mongoose = require("mongoose");
const Account = require("../models/Account");
const Transaction = require("../models/Transaction");
const { toNumber, round2 } = require("../utils/money");
const { parseDateSafe, addMonthsClamped, addYearsClamped } = require("../utils/dates");

function parseInstallments(value, fallback = 1) {
  const n = Math.floor(toNumber(value, fallback));
  return Math.max(1, n);
}

function normalizeAccountType(value, fallback = "installment") {
  const raw = String(value || fallback).trim().toLowerCase();
  if (raw === "subscription") return "subscription";
  if (raw === "fixed") return "fixed";
  return "installment";
}

const ALLOWED_BILLING_CYCLES = new Set(["monthly", "quarterly", "semiannual", "annual"]);
const ALLOWED_SUB_STATUSES = new Set(["active", "paused", "cancelled"]);

function normalizeBillingCycle(value, fallback = "monthly") {
  const raw = String(value || fallback).trim().toLowerCase();
  return ALLOWED_BILLING_CYCLES.has(raw) ? raw : "monthly";
}

function normalizeSubscriptionStatus(value, fallback = "active") {
  const raw = String(value || fallback).trim().toLowerCase();
  return ALLOWED_SUB_STATUSES.has(raw) ? raw : "active";
}

function parseBoolFlag(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "sim", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "nao", "não", "off"].includes(normalized)) return false;
  return fallback;
}

function addCycle(baseDate, cycle) {
  if (cycle === "annual") return addYearsClamped(baseDate, 1);
  if (cycle === "semiannual") return addMonthsClamped(baseDate, 6);
  if (cycle === "quarterly") return addMonthsClamped(baseDate, 3);
  return addMonthsClamped(baseDate, 1);
}

function isSameBillingPeriod(dateA, dateB, cycle) {
  if (!(dateA instanceof Date) || Number.isNaN(dateA.getTime())) return false;
  if (!(dateB instanceof Date) || Number.isNaN(dateB.getTime())) return false;
  if (cycle === "annual") return isSameYear(dateA, dateB);
  if (cycle === "semiannual") {
    return (
      isSameYear(dateA, dateB) &&
      Math.floor(dateA.getUTCMonth() / 6) === Math.floor(dateB.getUTCMonth() / 6)
    );
  }
  if (cycle === "quarterly") {
    return (
      isSameYear(dateA, dateB) &&
      Math.floor(dateA.getUTCMonth() / 3) === Math.floor(dateB.getUTCMonth() / 3)
    );
  }
  return isSameYearMonth(dateA, dateB);
}

function buildPeriodKey(date, cycle) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  if (cycle === "annual") return `${y}`;
  if (cycle === "semiannual") return `${y}-S${m <= 6 ? 1 : 2}`;
  if (cycle === "quarterly") return `${y}-Q${Math.ceil(m / 3)}`;
  return `${y}-${String(m).padStart(2, "0")}`;
}

function computeAnnualMultiplier(cycle) {
  if (cycle === "annual") return 1;
  if (cycle === "semiannual") return 2;
  if (cycle === "quarterly") return 4;
  return 12;
}

function isRecurringType(accountType) {
  return accountType === "subscription" || accountType === "fixed";
}

function isSameYearMonth(dateA, dateB) {
  if (!(dateA instanceof Date) || Number.isNaN(dateA.getTime())) return false;
  if (!(dateB instanceof Date) || Number.isNaN(dateB.getTime())) return false;
  return (
    dateA.getUTCFullYear() === dateB.getUTCFullYear() &&
    dateA.getUTCMonth() === dateB.getUTCMonth()
  );
}

function isSameYear(dateA, dateB) {
  if (!(dateA instanceof Date) || Number.isNaN(dateA.getTime())) return false;
  if (!(dateB instanceof Date) || Number.isNaN(dateB.getTime())) return false;
  return dateA.getUTCFullYear() === dateB.getUTCFullYear();
}

function isSameDateTimestamp(dateA, dateB) {
  const a = parseDateSafe(dateA);
  const b = parseDateSafe(dateB);
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.getTime() === b.getTime();
}

function normalizeNote(value) {
  return String(value || "").trim();
}

function sanitizePaidInstallmentNumbers(numbers, totalInstallments) {
  const total = parseInstallments(totalInstallments, 1);
  if (!Array.isArray(numbers)) return [];
  const unique = new Set();
  for (const item of numbers) {
    const n = Math.floor(toNumber(item, 0));
    if (Number.isInteger(n) && n >= 1 && n <= total) {
      unique.add(n);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

function resolvePaidInstallmentNumbers(account) {
  const total = parseInstallments(account?.installments, 1);
  const explicit = sanitizePaidInstallmentNumbers(account?.paidInstallmentNumbers, total);
  if (explicit.length > 0) return explicit;

  const count = Math.min(
    Math.max(Math.floor(toNumber(account?.paidInstallments, 0)), 0),
    total
  );
  const fallback = [];
  for (let i = 1; i <= count; i += 1) {
    fallback.push(i);
  }
  return fallback;
}

function getOpenInstallmentNumbers(account) {
  const total = parseInstallments(account?.installments, 1);
  const paidSet = new Set(resolvePaidInstallmentNumbers(account));
  const open = [];
  for (let i = 1; i <= total; i += 1) {
    if (!paidSet.has(i)) open.push(i);
  }
  return open;
}

function computeInstallmentDueDate(firstDueDate, installmentNumber) {
  const first = parseDateSafe(firstDueDate);
  if (!first) return null;
  const idx = Math.max(Math.floor(toNumber(installmentNumber, 1)) - 1, 0);
  return addMonthsClamped(first, idx);
}

function computeInstallmentNextDueDate(firstDueDate, paidNumbersOrCount, totalInstallments) {
  if (!firstDueDate) return null;
  const total = parseInstallments(totalInstallments, 1);
  if (Array.isArray(paidNumbersOrCount)) {
    const paidSet = new Set(sanitizePaidInstallmentNumbers(paidNumbersOrCount, total));
    for (let i = 1; i <= total; i += 1) {
      if (!paidSet.has(i)) {
        return computeInstallmentDueDate(firstDueDate, i);
      }
    }
    return null;
  }

  const paidCount = Math.min(
    Math.max(Math.floor(toNumber(paidNumbersOrCount, 0)), 0),
    total
  );
  if (paidCount >= total) return null;
  return addMonthsClamped(firstDueDate, paidCount);
}

function buildInstallmentSchedule(account, now = new Date()) {
  const accountType = normalizeAccountType(account?.accountType, "installment");
  if (isRecurringType(accountType)) return [];

  const total = parseInstallments(account?.installments, 1);
  const expectedValue = round2(Math.max(toNumber(account?.installmentValue, 0), 0));
  const paidNumbers = resolvePaidInstallmentNumbers(account);
  const paidSet = new Set(paidNumbers);
  const openNumbers = [];
  for (let i = 1; i <= total; i += 1) {
    if (!paidSet.has(i)) openNumbers.push(i);
  }
  const nextOpen = openNumbers.length > 0 ? openNumbers[0] : null;
  const lastOpen = openNumbers.length > 0 ? openNumbers[openNumbers.length - 1] : null;

  const paymentMap = new Map();
  if (Array.isArray(account?.installmentPayments)) {
    for (const p of account.installmentPayments) {
      const num = Math.floor(toNumber(p?.number, 0));
      if (num >= 1 && num <= total) {
        paymentMap.set(num, p);
      }
    }
  }

  const startTodayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );

  const items = [];
  for (let number = 1; number <= total; number += 1) {
    const dueDate = computeInstallmentDueDate(account.firstDueDate, number);
    const isPaid = paidSet.has(number);
    const paymentRecord = paymentMap.get(number) || null;
    const paidValue =
      isPaid && paymentRecord && Number.isFinite(toNumber(paymentRecord.value, NaN))
        ? round2(Math.max(toNumber(paymentRecord.value, expectedValue), 0))
        : null;
    const paidAt = isPaid && paymentRecord?.paidAt ? parseDateSafe(paymentRecord.paidAt) : null;

    let status = "open";
    if (isPaid) {
      status = "paid";
    } else if (dueDate) {
      const dueDayUtc = new Date(
        Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate(), 0, 0, 0, 0)
      );
      if (dueDayUtc < startTodayUtc) {
        status = "overdue";
      } else if (number === nextOpen) {
        status = "next";
      }
    } else if (number === nextOpen) {
      status = "next";
    }

    items.push({
      number,
      total,
      dueDate: dueDate ? dueDate.toISOString() : null,
      expectedValue,
      value: paidValue !== null ? paidValue : expectedValue,
      paidValue,
      paidAt: paidAt ? paidAt.toISOString() : null,
      transactionId: paymentRecord?.transactionId ? String(paymentRecord.transactionId) : null,
      status,
      isPaid,
      isNext: !isPaid && number === nextOpen,
      isLastOpen: !isPaid && number === lastOpen,
    });
  }

  return items;
}

function serializeAccount(raw) {
  if (!raw) return raw;
  const obj = typeof raw.toObject === "function" ? raw.toObject() : { ...raw };
  const accountType = normalizeAccountType(obj.accountType, "installment");
  const recurring = isRecurringType(accountType);

  obj.billingCycle =
    accountType === "fixed" ? "monthly" : normalizeBillingCycle(obj.billingCycle, "monthly");
  obj.isVariableAmount = accountType === "fixed" ? Boolean(obj.isVariableAmount) : false;
  obj.subscriptionStatus = recurring
    ? normalizeSubscriptionStatus(obj.subscriptionStatus, "active")
    : "active";

  if (!recurring) {
    const paidNumbers = resolvePaidInstallmentNumbers(obj);
    obj.paidInstallmentNumbers = paidNumbers;
    obj.paidInstallments = paidNumbers.length;
    obj.installmentPayments = Array.isArray(obj.installmentPayments)
      ? obj.installmentPayments
      : [];
    obj.recurringPayments = [];
  } else {
    obj.paidInstallmentNumbers = [];
    obj.installmentPayments = [];
    const recPayments = Array.isArray(obj.recurringPayments)
      ? [...obj.recurringPayments].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt))
      : [];
    obj.recurringPayments = recPayments;

    const baseVal = round2(Math.max(toNumber(obj.recurringValue ?? obj.installmentValue, 0), 0));
    const mult = computeAnnualMultiplier(obj.billingCycle);
    obj.annualProjectedCost = round2(baseVal * mult);
    obj.monthlyEquivalentCost = round2(obj.annualProjectedCost / 12);

    if (recPayments.length > 0) {
      const actualSum = round2(
        recPayments.reduce((acc, item) => acc + Math.max(toNumber(item.paidValue, 0), 0), 0)
      );
      obj.actualTotalSpent = actualSum;
      obj.averagePaidValue = round2(actualSum / recPayments.length);
      obj.lastPaidValue = round2(Math.max(toNumber(recPayments[0].paidValue, baseVal), 0));
      obj.lastVariation = round2(toNumber(recPayments[0].variation, 0));
    } else {
      obj.actualTotalSpent = null;
      obj.averagePaidValue = baseVal;
      obj.lastPaidValue = null;
      obj.lastVariation = 0;
    }
  }

  return obj;
}

function pushAdjustmentHistory(account, entry) {
  if (!entry) return;

  const changedAt = parseDateSafe(entry.changedAt) || new Date();
  const oldValue = round2(Math.max(toNumber(entry.oldValue, 0), 0));
  const newValue = round2(Math.max(toNumber(entry.newValue, 0), 0));
  const note = normalizeNote(entry.note);

  if (newValue <= 0) return;

  const currentHistory = Array.isArray(account.adjustmentHistory)
    ? account.adjustmentHistory.map((item) => ({
        changedAt: parseDateSafe(item.changedAt) || new Date(),
        oldValue: round2(Math.max(toNumber(item.oldValue, 0), 0)),
        newValue: round2(Math.max(toNumber(item.newValue, 0), 0)),
        note: normalizeNote(item.note),
      }))
    : [];

  currentHistory.push({ changedAt, oldValue, newValue, note });

  account.adjustmentHistory = currentHistory
    .sort((a, b) => a.changedAt - b.changedAt)
    .slice(-120);
}

function normalizePayload(body, current = null) {
  const data = body && typeof body === "object" ? body : {};

  const nameRaw = data.name ?? current?.name ?? "";
  const name = String(nameRaw).trim();
  const accountType = normalizeAccountType(
    data.accountType ?? current?.accountType ?? "installment"
  );
  const recurringType = isRecurringType(accountType);
  const billingCycle =
    accountType === "subscription"
      ? normalizeBillingCycle(data.billingCycle ?? current?.billingCycle ?? "monthly")
      : "monthly";
  const isVariableAmount =
    accountType === "fixed"
      ? parseBoolFlag(data.isVariableAmount, Boolean(current?.isVariableAmount))
      : false;
  const subscriptionStatus = recurringType
    ? normalizeSubscriptionStatus(data.subscriptionStatus ?? current?.subscriptionStatus ?? "active")
    : "active";

  const recurringValue = round2(
    Math.max(
      toNumber(
        data.recurringValue ??
          data.installmentValue ??
          current?.recurringValue ??
          current?.installmentValue,
        -1
      ),
      -1
    )
  );

  let installmentValue = round2(
    Math.max(toNumber(data.installmentValue ?? current?.installmentValue, -1), -1)
  );

  let downPayment = round2(
    Math.max(toNumber(data.downPayment ?? current?.downPayment, 0), 0)
  );

  let installments = parseInstallments(
    data.installments ?? current?.installments ?? 1,
    current?.installments ?? 1
  );

  const paidInstallmentsRaw = data.paidInstallments ?? current?.paidInstallments ?? 0;
  let paidInstallments = Math.min(
    Math.max(Math.floor(toNumber(paidInstallmentsRaw, 0)), 0),
    installments
  );

  const firstDueDateRaw = data.firstDueDate ?? data.firstPaymentDate ?? current?.firstDueDate;
  const firstDueDate = parseDateSafe(firstDueDateRaw);
  const hasExplicitNextDueDate =
    data.nextDueDate !== undefined || data.nextPaymentDate !== undefined;
  const nextDueDateRaw = hasExplicitNextDueDate
    ? data.nextDueDate ?? data.nextPaymentDate
    : current?.nextDueDate;
  const nextDueDate = parseDateSafe(nextDueDateRaw) || null;
  const lastPaymentAtRaw = data.lastPaymentAt ?? current?.lastPaymentAt;
  const lastPaymentAt = parseDateSafe(lastPaymentAtRaw) || null;
  const subscriptionPayments = Math.max(
    Math.floor(toNumber(data.subscriptionPayments ?? current?.subscriptionPayments, 0)),
    0
  );

  const categoryRaw = data.category ?? current?.category ?? "";
  const category = String(categoryRaw).trim();

  if (recurringType) {
    installmentValue = recurringValue;
    downPayment = 0;
    installments = 1;
    paidInstallments = 0;
  }

  return {
    name,
    accountType,
    billingCycle,
    recurringValue,
    installmentValue,
    downPayment,
    installments,
    paidInstallments,
    firstDueDate,
    nextDueDate,
    hasExplicitNextDueDate,
    lastPaymentAt,
    subscriptionPayments,
    isVariableAmount,
    subscriptionStatus,
    category,
  };
}

function validatePayload(payload) {
  if (!payload.name) return "Nome da conta é obrigatório";

  if (isRecurringType(payload.accountType)) {
    if (!Number.isFinite(payload.recurringValue) || payload.recurringValue <= 0) {
      return payload.accountType === "fixed"
        ? "Valor estimado/fixo deve ser maior que zero"
        : "Valor da assinatura deve ser maior que zero";
    }
    if (
      payload.accountType === "subscription" &&
      !ALLOWED_BILLING_CYCLES.has(payload.billingCycle)
    ) {
      return "Ciclo da assinatura inválido";
    }
    if (!payload.firstDueDate) {
      return payload.accountType === "fixed"
        ? "Próximo vencimento inválido"
        : "Data da primeira cobrança inválida";
    }
    return null;
  }

  if (!Number.isFinite(payload.installmentValue) || payload.installmentValue <= 0) {
    return "Valor da parcela deve ser maior que zero";
  }
  if (!Number.isFinite(payload.downPayment) || payload.downPayment < 0) {
    return "Entrada deve ser zero ou maior";
  }
  if (!Number.isFinite(payload.installments) || payload.installments < 1) {
    return "Parcelas deve ser no mínimo 1";
  }
  if (!payload.firstDueDate) return "Data do primeiro vencimento inválida";
  return null;
}

function resolveNextPaymentValue(account) {
  const accountType = normalizeAccountType(account?.accountType, "installment");

  if (isRecurringType(accountType)) {
    return round2(
      Math.max(toNumber(account?.recurringValue ?? account?.installmentValue, 0), 0)
    );
  }

  const installments = parseInstallments(account.installments, 1);
  const paidInstallments = Math.min(
    Math.max(Math.floor(toNumber(account.paidInstallments, 0)), 0),
    installments
  );
  const installmentValue = round2(Math.max(toNumber(account.installmentValue, 0), 0));

  const financedTotal = round2(installmentValue * installments);
  const paidAmount = round2(installmentValue * paidInstallments);
  const remainingInstallments = Math.max(installments - paidInstallments, 0);
  const remainingAmount = round2(Math.max(financedTotal - paidAmount, 0));

  return remainingInstallments <= 1 ? remainingAmount : installmentValue;
}

async function runWithOptionalTransaction(work) {
  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || "");
    const origMsg = String(err?.originalError?.message || "");
    const isUnsupportedTx =
      err?.code === 20 ||
      err?.originalError?.code === 20 ||
      msg.includes("Transaction numbers are only allowed on a replica set") ||
      origMsg.includes("Transaction numbers are only allowed on a replica set") ||
      msg.includes("does not support transactions") ||
      msg.includes("does not support retryable writes");

    if (isUnsupportedTx) {
      return work(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}

exports.create = async (req, res, next) => {
  try {
    const payload = normalizePayload(req.body, null);
    const error = validatePayload(payload);

    if (error) {
      return res.status(400).json({ error });
    }

    const recurring = isRecurringType(payload.accountType);
    const initialPaidNumbers = recurring
      ? []
      : Array.isArray(req.body?.paidInstallmentNumbers)
        ? sanitizePaidInstallmentNumbers(req.body.paidInstallmentNumbers, payload.installments)
        : Array.from({ length: payload.paidInstallments }, (_, i) => i + 1);
    const paidInstallments = recurring ? 0 : initialPaidNumbers.length;
    const nextDueDate = recurring
      ? payload.nextDueDate || payload.firstDueDate
      : computeInstallmentNextDueDate(
          payload.firstDueDate,
          initialPaidNumbers,
          payload.installments
        );

    const account = await Account.create({
      familyId: req.familyId,
      userId: req.userId,
      name: payload.name,
      accountType: payload.accountType,
      billingCycle: payload.billingCycle,
      recurringValue: recurring ? payload.recurringValue : 0,
      installmentValue: payload.installmentValue,
      downPayment: payload.downPayment,
      installments: payload.installments,
      paidInstallments,
      paidInstallmentNumbers: initialPaidNumbers,
      installmentPayments: [],
      firstDueDate: payload.firstDueDate,
      nextDueDate,
      lastPaymentAt: payload.lastPaymentAt,
      subscriptionPayments: payload.subscriptionPayments,
      isVariableAmount: payload.isVariableAmount,
      subscriptionStatus: payload.subscriptionStatus,
      category: payload.category,
    });

    return res.status(201).json(serializeAccount(account));
  } catch (err) {
    return next(err);
  }
};

exports.list = async (req, res, next) => {
  try {
    const accounts = await Account.find({
      familyId: req.familyId,
    })
      .sort({ createdAt: -1 })
      .lean();

    return res.json(accounts.map(serializeAccount));
  } catch (err) {
    return next(err);
  }
};

exports.getById = async (req, res, next) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    return res.json(serializeAccount(account));
  } catch (err) {
    return next(err);
  }
};

exports.listInstallments = async (req, res, next) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    const serialized = serializeAccount(account);
    const installments = buildInstallmentSchedule(serialized);

    return res.json({ account: serialized, installments });
  } catch (err) {
    return next(err);
  }
};

exports.listPayments = async (req, res, next) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    }).lean();

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    const payments = await Transaction.find({
      familyId: req.familyId,
      accountId: account._id,
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    return res.json({ account, payments });
  } catch (err) {
    return next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    const payload = normalizePayload(req.body, account);
    const error = validatePayload(payload);

    if (error) {
      return res.status(400).json({ error });
    }

    const previousType = normalizeAccountType(account.accountType, "installment");
    const nextType = normalizeAccountType(payload.accountType, "installment");
    const nextRecurring = isRecurringType(nextType);
    const previousRecurringValue = round2(
      Math.max(toNumber(account.recurringValue ?? account.installmentValue, 0), 0)
    );

    const userChangedNextDueDate =
      payload.hasExplicitNextDueDate &&
      payload.nextDueDate &&
      !isSameDateTimestamp(payload.nextDueDate, account.nextDueDate);

    account.name = payload.name;
    account.accountType = nextType;
    account.billingCycle = payload.billingCycle;
    account.recurringValue = nextRecurring ? payload.recurringValue : 0;
    account.installmentValue = payload.installmentValue;
    account.downPayment = payload.downPayment;
    account.installments = payload.installments;
    account.firstDueDate = payload.firstDueDate;

    if (!nextRecurring) {
      const currentPaidNumbers = resolvePaidInstallmentNumbers(account);
      let nextPaidNumbers;
      if (Array.isArray(req.body?.paidInstallmentNumbers)) {
        nextPaidNumbers = sanitizePaidInstallmentNumbers(
          req.body.paidInstallmentNumbers,
          payload.installments
        );
      } else {
        nextPaidNumbers = sanitizePaidInstallmentNumbers(currentPaidNumbers, payload.installments);
      }

      account.paidInstallmentNumbers = nextPaidNumbers;
      account.paidInstallments = nextPaidNumbers.length;
      account.installmentPayments = (account.installmentPayments || []).filter(
        (p) => p.number >= 1 && p.number <= payload.installments && nextPaidNumbers.includes(p.number)
      );
      account.nextDueDate = userChangedNextDueDate
        ? payload.nextDueDate
        : computeInstallmentNextDueDate(
            payload.firstDueDate,
            nextPaidNumbers,
            payload.installments
          );
    } else {
      account.paidInstallmentNumbers = [];
      account.paidInstallments = 0;
      account.installmentPayments = [];
      account.nextDueDate =
        payload.nextDueDate || account.nextDueDate || payload.firstDueDate;
    }

    account.lastPaymentAt = nextRecurring
      ? payload.lastPaymentAt || account.lastPaymentAt || null
      : null;
    account.subscriptionPayments = nextRecurring
      ? Math.max(toNumber(payload.subscriptionPayments ?? account.subscriptionPayments, 0), 0)
      : 0;
    account.isVariableAmount = nextType === "fixed" ? payload.isVariableAmount : false;
    account.subscriptionStatus = nextRecurring ? payload.subscriptionStatus : "active";
    account.category = payload.category;
    account.adjustmentHistory = account.adjustmentHistory || [];

    if (nextType === "subscription") {
      const nextRecurringValue = round2(Math.max(toNumber(payload.recurringValue, 0), 0));
      const hasChangedValue = Math.abs(nextRecurringValue - previousRecurringValue) >= 0.01;

      if (previousType === "subscription" && hasChangedValue) {
        pushAdjustmentHistory(account, {
          changedAt: req.body?.adjustmentDate || new Date(),
          oldValue: previousRecurringValue,
          newValue: nextRecurringValue,
          note: req.body?.adjustmentNote || "Reajuste manual",
        });
      }
    }

    account.updatedAt = new Date();

    await account.save();
    return res.json(serializeAccount(account));
  } catch (err) {
    return next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const account = await Account.findOneAndDelete({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
};

exports.pay = async (req, res, next) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    const accountType = normalizeAccountType(account.accountType, "installment");
    const recurring = isRecurringType(accountType);
    const currentSubStatus = normalizeSubscriptionStatus(account.subscriptionStatus, "active");

    if (recurring && currentSubStatus !== "active") {
      return res.status(400).json({
        error: "Conta pausada ou cancelada não pode ser paga. Reative-a primeiro.",
      });
    }

    let paidNumbers = [];
    let targetInstallment = null;

    if (!recurring) {
      paidNumbers = resolvePaidInstallmentNumbers(account);
      const openNumbers = getOpenInstallmentNumbers(account);
      if (openNumbers.length === 0) {
        return res.status(400).json({ error: "Conta já está concluída" });
      }

      const rawTarget = req.body?.installmentNumber;
      const hasExplicitTarget =
        rawTarget !== undefined && rawTarget !== null && String(rawTarget).trim() !== "";

      if (hasExplicitTarget) {
        const parsedTarget = Number(rawTarget);
        if (
          !Number.isInteger(parsedTarget) ||
          parsedTarget < 1 ||
          parsedTarget > account.installments
        ) {
          return res.status(400).json({ error: "Número de parcela inválido" });
        }
        if (paidNumbers.includes(parsedTarget)) {
          return res
            .status(400)
            .json({ error: `Parcela ${parsedTarget}/${account.installments} já foi paga` });
        }
        targetInstallment = parsedTarget;
      } else {
        const order = String(req.body?.order || "asc").trim().toLowerCase();
        targetInstallment =
          order === "desc" ? openNumbers[openNumbers.length - 1] : openNumbers[0];
      }
    }

    const categoryFromBody = String(req.body?.category || "").trim();
    const category = account.category || categoryFromBody;

    if (!category) {
      return res.status(400).json({ error: "Categoria é obrigatória no primeiro pagamento" });
    }

    const hasCustomValue =
      req.body?.value !== undefined &&
      req.body?.value !== null &&
      String(req.body.value).trim() !== "";

    const expectedValue = resolveNextPaymentValue(account);
    const paymentValue = hasCustomValue
      ? round2(toNumber(req.body.value, -1))
      : expectedValue;
    const updateRecurringValue = parseBoolFlag(req.body?.updateRecurringValue, false);
    const payNote = normalizeNote(req.body?.note || "");

    if (!Number.isFinite(paymentValue) || paymentValue <= 0) {
      return res.status(400).json({ error: "Valor de pagamento inválido" });
    }

    const parsedDate = req.body?.date ? parseDateSafe(req.body.date) : new Date();
    if (req.body?.date && !parsedDate) {
      return res.status(400).json({ error: "Data de pagamento inválida" });
    }
    const date = parsedDate || new Date();

    if (recurring) {
      const cycle =
        accountType === "fixed"
          ? "monthly"
          : normalizeBillingCycle(account.billingCycle, "monthly");
      const lastPaymentAt = parseDateSafe(account.lastPaymentAt);

      if (lastPaymentAt && isSameBillingPeriod(lastPaymentAt, date, cycle)) {
        const cycleLabel =
          cycle === "annual"
            ? "neste ano"
            : cycle === "semiannual"
              ? "neste semestre"
              : cycle === "quarterly"
                ? "neste trimestre"
                : "neste mês";
        return res.status(400).json({ error: `Conta recorrente já foi paga ${cycleLabel}` });
      }
    }

    const txDescription = recurring
      ? payNote
        ? `Pagamento: ${account.name} (${payNote})`
        : `Pagamento: ${account.name}`
      : `Pagamento: ${account.name} (Parcela ${targetInstallment}/${account.installments})`;

    const result = await runWithOptionalTransaction(async (session) => {
      const sessionOpt = session ? { session } : undefined;

      const [transaction] = await Transaction.create(
        [
          {
            familyId: req.familyId,
            userId: req.userId,
            type: "expense",
            value: paymentValue,
            category,
            group: "fixed",
            date,
            accountId: account._id,
            description: txDescription,
          },
        ],
        sessionOpt
      );

      account.category = category;

      if (recurring) {
        const cycle =
          accountType === "fixed"
            ? "monthly"
            : normalizeBillingCycle(account.billingCycle, "monthly");
        const baseDueDate = parseDateSafe(account.nextDueDate || account.firstDueDate) || date;

        let nextDueDate = addCycle(baseDueDate, cycle);
        if (nextDueDate && nextDueDate <= date) {
          nextDueDate = addCycle(date, cycle);
        }

        const baseRecurring = round2(
          Math.max(toNumber(account.recurringValue ?? account.installmentValue, 0), 0)
        );
        const variation = round2(paymentValue - expectedValue);

        const recPayments = Array.isArray(account.recurringPayments)
          ? [...account.recurringPayments]
          : [];
        recPayments.push({
          periodKey: buildPeriodKey(date, cycle),
          paidAt: date,
          expectedValue,
          paidValue: paymentValue,
          variation,
          note: payNote,
          transactionId: transaction._id,
        });
        account.recurringPayments = recPayments.slice(-120);

        if (updateRecurringValue && Math.abs(paymentValue - baseRecurring) >= 0.01) {
          if (accountType === "subscription") {
            pushAdjustmentHistory(account, {
              changedAt: date,
              oldValue: baseRecurring,
              newValue: paymentValue,
              note: payNote || "Atualizado no pagamento",
            });
          }
          account.recurringValue = paymentValue;
          account.installmentValue = paymentValue;
        } else {
          account.recurringValue = baseRecurring;
          account.installmentValue = baseRecurring;
        }

        account.downPayment = 0;
        account.installments = 1;
        account.paidInstallments = 0;
        account.paidInstallmentNumbers = [];
        account.subscriptionPayments =
          Math.max(Math.floor(toNumber(account.subscriptionPayments, 0)), 0) + 1;
        account.lastPaymentAt = date;
        account.nextDueDate = nextDueDate || account.nextDueDate || account.firstDueDate || date;
      } else {
        const nextPaidNumbers = Array.from(new Set([...paidNumbers, targetInstallment])).sort(
          (a, b) => a - b
        );
        account.paidInstallmentNumbers = nextPaidNumbers;
        account.paidInstallments = nextPaidNumbers.length;

        const existingRecords = Array.isArray(account.installmentPayments)
          ? account.installmentPayments.filter((p) => p.number !== targetInstallment)
          : [];
        existingRecords.push({
          number: targetInstallment,
          paidAt: date,
          value: paymentValue,
          transactionId: transaction._id,
        });
        existingRecords.sort((a, b) => a.number - b.number);
        account.installmentPayments = existingRecords;

        account.nextDueDate = computeInstallmentNextDueDate(
          account.firstDueDate,
          nextPaidNumbers,
          account.installments
        );
      }

      account.updatedAt = new Date();
      await account.save(sessionOpt);

      return { account, transaction };
    });

    return res.json({
      account: serializeAccount(result.account),
      transaction: result.transaction,
      paymentValue,
      paidInstallmentNumber: targetInstallment,
    });
  } catch (err) {
    return next(err);
  }
};

exports.adjustSubscription = async (req, res, next) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    const accountType = normalizeAccountType(account.accountType, "installment");
    if (accountType !== "subscription") {
      return res.status(400).json({ error: "Apenas assinaturas podem ser reajustadas" });
    }

    const oldValue = round2(
      Math.max(toNumber(account.recurringValue ?? account.installmentValue, 0), 0)
    );
    const newValue = round2(Math.max(toNumber(req.body?.newValue, -1), -1));
    if (!Number.isFinite(newValue) || newValue <= 0) {
      return res.status(400).json({ error: "Novo valor deve ser maior que zero" });
    }

    if (Math.abs(newValue - oldValue) < 0.01) {
      return res.status(400).json({ error: "Novo valor deve ser diferente do valor atual" });
    }

    const changedAt = parseDateSafe(
      req.body?.changedAt || req.body?.effectiveDate || new Date()
    );
    if (!changedAt) {
      return res.status(400).json({ error: "Data do reajuste inválida" });
    }

    pushAdjustmentHistory(account, {
      changedAt,
      oldValue,
      newValue,
      note: req.body?.note || "",
    });

    account.recurringValue = newValue;
    account.installmentValue = newValue;
    account.updatedAt = new Date();
    await account.save();

    return res.json(serializeAccount(account));
  } catch (err) {
    return next(err);
  }
};

exports.updateStatus = async (req, res, next) => {
  try {
    const account = await Account.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!account) {
      return res.status(404).json({ error: "Conta não encontrada" });
    }

    const accountType = normalizeAccountType(account.accountType, "installment");
    if (!isRecurringType(accountType)) {
      return res.status(400).json({ error: "Apenas contas fixas ou assinaturas possuem status de recorrência" });
    }

    const nextStatusRaw = String(req.body?.status || "").trim().toLowerCase();
    if (!ALLOWED_SUB_STATUSES.has(nextStatusRaw)) {
      return res.status(400).json({ error: "Status inválido. Use active, paused ou cancelled." });
    }

    account.subscriptionStatus = nextStatusRaw;
    if (nextStatusRaw === "paused") {
      account.pausedAt = new Date();
    } else if (nextStatusRaw === "cancelled") {
      account.cancelledAt = new Date();
    } else {
      account.pausedAt = null;
      account.cancelledAt = null;
      if (req.body?.nextDueDate) {
        const parsedNext = parseDateSafe(req.body.nextDueDate);
        if (parsedNext) account.nextDueDate = parsedNext;
      }
    }

    account.updatedAt = new Date();
    await account.save();
    return res.json(serializeAccount(account));
  } catch (err) {
    return next(err);
  }
};
