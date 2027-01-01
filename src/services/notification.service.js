const mongoose = require("mongoose");
const User = require("../models/User");
const Family = require("../models/Family");
const Notification = require("../models/Notification");
const Account = require("../models/Account");
const Budget = require("../models/Budget");
const Transaction = require("../models/Transaction");
const CreditCard = require("../models/CreditCard");
const CardPurchase = require("../models/CardPurchase");
const CardInvoicePayment = require("../models/CardInvoicePayment");
const pushService = require("./push.service");
const { buildDueAlerts } = require("../utils/dueAlerts");
const { getMonthRange } = require("../utils/dates");
const { round2 } = require("../utils/money");

// Dias de antecedência para o aviso "vence em breve".
const DUE_SOON_DAYS = Math.max(1, Number(process.env.NOTIFY_DUE_SOON_DAYS || 3));
// Contas vencidas há mais tempo que isso não geram aviso novo (evita avalanche
// de alertas antigos na primeira execução).
const OVERDUE_LOOKBACK_DAYS = 30;
const CARD_LIMIT_ALERT_PERCENT = 90;
// Fuso usado para decidir "hoje" e o mês corrente (minutos, como getTimezoneOffset;
// 180 = horário de Brasília).
const TZ_OFFSET_MINUTES = Number.isFinite(Number(process.env.NOTIFY_TZ_OFFSET_MINUTES))
  ? Number(process.env.NOTIFY_TZ_OFFSET_MINUTES)
  : 180;
// Intervalo mínimo entre verificações automáticas da mesma família.
const CHECK_THROTTLE_MS = 15 * 60 * 1000;

const ALL_CHECKS = ["bills", "invoices", "budgets", "cardLimits"];

const brl = (value) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function localNow(now = new Date()) {
  // Desloca o relógio para o fuso configurado; as funções abaixo leem getUTC*.
  return new Date(now.getTime() - TZ_OFFSET_MINUTES * 60 * 1000);
}

function formatDay(dateIso) {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
}

function dayKey(dateIso) {
  const d = new Date(dateIso);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function relativeDays(days) {
  if (days === 1) return "amanhã";
  return `em ${days} dias`;
}

/**
 * Cria a notificação para todos os membros da família. Com `dedupeKey`, cada
 * pessoa recebe o aviso uma única vez (índice único userId + dedupeKey).
 */
async function notifyFamily(familyId, { type, title, message, meta = null, dedupeKey }) {
  const members = await User.find({ familyId }).select("_id").lean();
  if (!members.length) return 0;

  const base = { familyId, type, title, message, meta, read: false };
  const pushNew = (userIds) => {
    if (userIds.length) {
      pushService.sendToUsersInBackground(userIds, { title, message, link: meta?.link, tag: dedupeKey, type });
    }
  };

  if (!dedupeKey) {
    const docs = await Notification.insertMany(members.map((m) => ({ ...base, userId: m._id })));
    pushNew(members.map((m) => m._id));
    return docs.length;
  }

  const ops = members.map((m) => ({
    updateOne: {
      filter: { userId: m._id, dedupeKey },
      update: { $setOnInsert: { ...base, userId: m._id, dedupeKey } },
      upsert: true,
    },
  }));

  // Só quem recebeu o aviso agora (upsert novo) ganha o push.
  const newlyNotified = (result) =>
    Object.keys(result?.upsertedIds || {}).map((index) => members[Number(index)]._id);

  try {
    const result = await Notification.bulkWrite(ops, { ordered: false });
    pushNew(newlyNotified(result));
    return result.upsertedCount || 0;
  } catch (err) {
    // Duas verificações simultâneas podem disputar o mesmo aviso; o índice
    // único garante que só um fica.
    if (err?.code === 11000 || err?.writeErrors?.every?.((e) => e.code === 11000)) {
      pushNew(newlyNotified(err?.result));
      return err?.result?.upsertedCount || 0;
    }
    throw err;
  }
}

/* ===========================
 * Contas a pagar
 * =========================== */
async function checkBills(familyId, now) {
  const accounts = await Account.find({ familyId }).lean();
  if (!accounts.length) return 0;

  const { overdue, upcoming } = buildDueAlerts(accounts, localNow(now), DUE_SOON_DAYS);
  let created = 0;

  for (const item of upcoming) {
    const day = dayKey(item.dueDate);
    const dueToday = item.daysUntilDue === 0;
    created += await notifyFamily(familyId, {
      type: dueToday ? "bill_due_today" : "bill_due_soon",
      title: dueToday ? `${item.name} vence hoje` : `${item.name} vence ${relativeDays(item.daysUntilDue)}`,
      message: `Valor de ${brl(item.amount)}, vencimento em ${formatDay(item.dueDate)}.`,
      meta: { link: "contas.html", accountId: String(item.id), dueDate: item.dueDate, amount: item.amount },
      dedupeKey: `${dueToday ? "bill_due_today" : "bill_due_soon"}:${item.id}:${day}`,
    });
  }

  for (const item of overdue) {
    if (item.daysUntilDue < -OVERDUE_LOOKBACK_DAYS) continue;
    const late = Math.abs(item.daysUntilDue);
    created += await notifyFamily(familyId, {
      type: "bill_overdue",
      title: `${item.name} está vencida`,
      message: `Venceu em ${formatDay(item.dueDate)} (${late} ${late === 1 ? "dia" : "dias"} atrás). Valor de ${brl(item.amount)}.`,
      meta: { link: "contas.html", accountId: String(item.id), dueDate: item.dueDate, amount: item.amount },
      dedupeKey: `bill_overdue:${item.id}:${dayKey(item.dueDate)}`,
    });
  }

  return created;
}

/* ===========================
 * Cartões: faturas e limite
 * =========================== */
async function loadCardsData(familyId) {
  const [cards, purchases, payments] = await Promise.all([
    CreditCard.find({ familyId }).lean(),
    CardPurchase.find({ familyId }).lean(),
    CardInvoicePayment.find({ familyId }).lean(),
  ]);
  if (!cards.length) return [];

  // Carregado aqui para evitar dependência circular no boot.
  const { invoiceKey } = require("../controllers/card.controller")._helpers;

  const purchasesByCard = new Map();
  for (const p of purchases) {
    const key = String(p.cardId);
    if (!purchasesByCard.has(key)) purchasesByCard.set(key, []);
    purchasesByCard.get(key).push(p);
  }
  const paymentsByCard = new Map();
  for (const pay of payments) {
    const key = String(pay.cardId);
    if (!paymentsByCard.has(key)) paymentsByCard.set(key, new Map());
    paymentsByCard.get(key).set(invoiceKey(pay.year, pay.month), pay);
  }

  return cards.map((card) => ({
    card,
    purchases: purchasesByCard.get(String(card._id)) || [],
    payments: paymentsByCard.get(String(card._id)) || new Map(),
  }));
}

async function checkInvoices(familyId, now, cardsData) {
  if (!cardsData.length) return 0;
  const { buildInvoiceForMonth, addCalendarMonths } = require("../controllers/card.controller")._helpers;
  const today = localNow(now);
  const baseYear = today.getUTCFullYear();
  const baseMonth = today.getUTCMonth() + 1;
  let created = 0;

  for (const { card, purchases, payments } of cardsData) {
    for (const delta of [-1, 0, 1]) {
      const { year, month } = addCalendarMonths(baseYear, baseMonth, delta);
      const invoice = buildInvoiceForMonth(card, purchases, payments, year, month, today);
      if (invoice.status === "paid" || invoice.status === "empty" || invoice.remaining <= 0) continue;

      const days = invoice.daysUntilDue;
      const cardName = card.name || "Cartão";
      const meta = {
        link: `card-detail.html?id=${card._id}`,
        cardId: String(card._id),
        year,
        month,
        dueDate: invoice.dueDate,
        amount: invoice.remaining,
      };

      if (days < 0 && days >= -OVERDUE_LOOKBACK_DAYS) {
        created += await notifyFamily(familyId, {
          type: "invoice_overdue",
          title: `Fatura do ${cardName} está vencida`,
          message: `Venceu em ${formatDay(invoice.dueDate)}. Em aberto: ${brl(invoice.remaining)}.`,
          meta,
          dedupeKey: `invoice_overdue:${card._id}:${monthKey(year, month)}`,
        });
      } else if (days === 0) {
        created += await notifyFamily(familyId, {
          type: "invoice_due_today",
          title: `Fatura do ${cardName} vence hoje`,
          message: `Valor em aberto: ${brl(invoice.remaining)}.`,
          meta,
          dedupeKey: `invoice_due_today:${card._id}:${monthKey(year, month)}`,
        });
      } else if (days > 0 && days <= DUE_SOON_DAYS) {
        created += await notifyFamily(familyId, {
          type: "invoice_due_soon",
          title: `Fatura do ${cardName} vence ${relativeDays(days)}`,
          message: `Vencimento em ${formatDay(invoice.dueDate)}. Valor: ${brl(invoice.remaining)}.`,
          meta,
          dedupeKey: `invoice_due_soon:${card._id}:${monthKey(year, month)}`,
        });
      }
    }
  }

  return created;
}

async function checkCardLimits(familyId, now, cardsData) {
  if (!cardsData.length) return 0;
  const { resolveCardLimits } = require("../controllers/card.controller")._helpers;
  const today = localNow(now);
  const ym = monthKey(today.getUTCFullYear(), today.getUTCMonth() + 1);
  let created = 0;

  for (const { card, purchases, payments } of cardsData) {
    if (!(Number(card.limit) > 0)) continue;
    const limits = resolveCardLimits(card, purchases, payments);
    if (limits.utilizationPercent < CARD_LIMIT_ALERT_PERCENT) continue;

    created += await notifyFamily(familyId, {
      type: "card_limit_high",
      title: `${card.name || "Cartão"} usou ${Math.round(limits.utilizationPercent)}% do limite`,
      message: `Disponível: ${brl(limits.availableLimit)} de ${brl(limits.limit)}.`,
      meta: { link: `card-detail.html?id=${card._id}`, cardId: String(card._id) },
      dedupeKey: `card_limit_high:${card._id}:${ym}`,
    });
  }

  return created;
}

/* ===========================
 * Orçamento por categoria e limite mensal
 * =========================== */
async function checkBudgets(familyId, now) {
  const today = localNow(now);
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth() + 1;
  const ym = monthKey(year, month);
  const range = getMonthRange(year, month, TZ_OFFSET_MINUTES);
  const familyObjectId = new mongoose.Types.ObjectId(String(familyId));

  const [budgets, family, spentAgg] = await Promise.all([
    Budget.find({ familyId: familyObjectId }).lean(),
    Family.findById(familyObjectId).select("financialSettings").lean(),
    Transaction.aggregate([
      {
        $match: {
          familyId: familyObjectId,
          type: "expense",
          date: { $gte: range.start, $lt: range.endExclusive },
        },
      },
      { $group: { _id: { $toLower: { $trim: { input: "$category" } } }, spent: { $sum: "$value" } } },
    ]),
  ]);

  const spentByCategory = new Map(spentAgg.map((row) => [String(row._id || ""), round2(row.spent)]));
  let created = 0;

  for (const budget of budgets) {
    const limit = round2(budget.monthlyLimit);
    if (!(limit > 0)) continue;
    const spent = spentByCategory.get(String(budget.category || "").trim().toLowerCase()) || 0;
    const percent = round2((spent / limit) * 100);
    const threshold = Number(budget.alertThreshold || 80);
    const meta = { link: "budgets.html", budgetId: String(budget._id), category: budget.category, spent, limit };

    if (percent >= 100) {
      created += await notifyFamily(familyId, {
        type: "budget_exceeded",
        title: `Orçamento de ${budget.category} estourado`,
        message: `Gasto de ${brl(spent)} para um limite de ${brl(limit)} (${Math.round(percent)}%). Passou ${brl(spent - limit)}.`,
        meta,
        dedupeKey: `budget_exceeded:${budget._id}:${ym}`,
      });
    } else if (percent >= threshold) {
      created += await notifyFamily(familyId, {
        type: "budget_warning",
        title: `${budget.category}: ${Math.round(percent)}% do orçamento`,
        message: `Gasto de ${brl(spent)} de ${brl(limit)}. Restam ${brl(limit - spent)} neste mês.`,
        meta,
        dedupeKey: `budget_warning:${budget._id}:${ym}`,
      });
    }
  }

  const monthlyLimit = round2(family?.financialSettings?.monthlySpendingLimit || 0);
  if (monthlyLimit > 0) {
    const totalSpent = round2([...spentByCategory.values()].reduce((sum, v) => sum + v, 0));
    if (totalSpent > monthlyLimit) {
      created += await notifyFamily(familyId, {
        type: "monthly_limit_exceeded",
        title: "Limite de gastos do mês ultrapassado",
        message: `Gastos de ${brl(totalSpent)} para um limite de ${brl(monthlyLimit)}.`,
        meta: { link: "dashboard.html", spent: totalSpent, limit: monthlyLimit },
        dedupeKey: `monthly_limit_exceeded:${familyId}:${ym}`,
      });
    }
  }

  return created;
}

/* ===========================
 * Orquestração
 * =========================== */
const lastCheckAt = new Map();
const pendingTimers = new Map();

/**
 * Roda as verificações da família e devolve quantas notificações foram criadas.
 * `only` limita às verificações pedidas; `force` ignora o intervalo mínimo.
 */
async function runFamilyChecks(familyId, { only = ALL_CHECKS, force = true, now = new Date() } = {}) {
  if (!familyId) return { created: 0, skipped: true };
  const key = String(familyId);
  const fullRun = ALL_CHECKS.every((c) => only.includes(c));

  if (!force && fullRun && Date.now() - (lastCheckAt.get(key) || 0) < CHECK_THROTTLE_MS) {
    return { created: 0, skipped: true };
  }
  if (fullRun) lastCheckAt.set(key, Date.now());

  const result = { created: 0, skipped: false, errors: [] };
  const run = async (name, fn) => {
    try {
      result.created += await fn();
    } catch (err) {
      result.errors.push(name);
      console.warn(`[notifications] check "${name}" falhou para família ${key}:`, err?.message || err);
    }
  };

  if (only.includes("bills")) await run("bills", () => checkBills(familyId, now));
  if (only.includes("budgets")) await run("budgets", () => checkBudgets(familyId, now));
  if (only.includes("invoices") || only.includes("cardLimits")) {
    let cardsData = [];
    await run("cards", async () => {
      cardsData = await loadCardsData(familyId);
      return 0;
    });
    if (only.includes("invoices")) await run("invoices", () => checkInvoices(familyId, now, cardsData));
    if (only.includes("cardLimits")) await run("cardLimits", () => checkCardLimits(familyId, now, cardsData));
  }

  return result;
}

/**
 * Agenda uma verificação logo depois da resposta HTTP (sem atrasar o usuário).
 * Chamadas seguidas para a mesma família são agrupadas.
 */
function scheduleFamilyCheck(familyId, { only = ALL_CHECKS, delayMs = 1500 } = {}) {
  if (!familyId) return;
  const key = String(familyId);
  const pending = pendingTimers.get(key);
  const merged = new Set([...(pending?.only || []), ...only]);
  if (pending) clearTimeout(pending.timer);

  const timer = setTimeout(() => {
    pendingTimers.delete(key);
    runFamilyChecks(familyId, { only: [...merged] }).catch(() => {});
  }, delayMs);
  if (typeof timer.unref === "function") timer.unref();
  pendingTimers.set(key, { timer, only: [...merged] });
}

/** Percorre todas as famílias (usado pelo agendador). */
async function runAllFamiliesChecks({ now = new Date() } = {}) {
  const cursor = Family.find({}).select("_id").lean().cursor();
  let families = 0;
  let created = 0;
  for await (const family of cursor) {
    const res = await runFamilyChecks(family._id, { force: false, now });
    families += 1;
    created += res.created || 0;
  }
  return { families, created };
}

function _resetForTests() {
  lastCheckAt.clear();
  for (const { timer } of pendingTimers.values()) clearTimeout(timer);
  pendingTimers.clear();
}

module.exports = {
  ALL_CHECKS,
  notifyFamily,
  runFamilyChecks,
  scheduleFamilyCheck,
  runAllFamiliesChecks,
  _resetForTests,
};
