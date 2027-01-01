// Matches a checking-account debit ("Pagamento de fatura") with a credit card invoice payment,
// so the same payment is never counted twice as an expense: once when the person taps
// "Pagar fatura" in the app and again when Open Finance imports the bank debit.

const Transaction = require("../models/Transaction");
const CardInvoicePayment = require("../models/CardInvoicePayment");

const MATCH_WINDOW_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const BILL_PAYMENT_RE =
  /(fatura|cart[aã]o\s*(de\s*)?cr[eé]d|credit\s*card|pgto\s*cart|pagto\s*cart|pag\s*cart|pagamento\s*cart)/i;
const NOT_A_PAYMENT_RE = /(estorno|reembolso|refund|cashback|devolu[çc][ãa]o|chargeback)/i;

function looksLikeBillPayment(description) {
  const text = String(description || "");
  return BILL_PAYMENT_RE.test(text) && !NOT_A_PAYMENT_RE.test(text);
}

// Banks sometimes round or add cents of interest: accept up to R$1 or 1% difference
function amountsMatch(a, b) {
  const x = Math.abs(Number(a) || 0);
  const y = Math.abs(Number(b) || 0);
  if (x <= 0 || y <= 0) return false;
  return Math.abs(x - y) <= Math.max(1, y * 0.01);
}

function dateWindow(date) {
  const t = new Date(date).getTime();
  return {
    $gte: new Date(t - MATCH_WINDOW_DAYS * DAY_MS),
    $lte: new Date(t + MATCH_WINDOW_DAYS * DAY_MS),
  };
}

function closestByDate(items, date, getDate) {
  const t = new Date(date).getTime();
  return [...items].sort(
    (a, b) => Math.abs(new Date(getDate(a)).getTime() - t) - Math.abs(new Date(getDate(b)).getTime() - t)
  )[0];
}

/**
 * Bank sync side: an imported debit looks like a bill payment. Is there an invoice payment the
 * person already registered in the app (with its own manual expense) for the same amount and date?
 * Returns that manual Transaction document (not lean) or null.
 */
async function findManualInvoicePaymentTx({ familyId, amount, date, description }) {
  if (!looksLikeBillPayment(description)) return null;

  const payments = await CardInvoicePayment.find({
    familyId,
    transactionId: { $ne: null },
    paidAt: dateWindow(date),
  }).lean();

  const candidates = payments.filter((p) => amountsMatch(p.amount, amount));
  if (!candidates.length) return null;

  const txs = await Transaction.find({
    _id: { $in: candidates.map((p) => p.transactionId) },
    familyId,
    type: "expense",
    // Only manual ones: an expense that already came from a bank is a different movement
    externalId: { $exists: false },
  });
  if (!txs.length) return null;

  return closestByDate(txs, date, (t) => t.date);
}

/**
 * Manual payment side: the person taps "Pagar fatura". Did Open Finance already import the bank
 * debit for it? Returns that imported Transaction document (not lean) or null.
 */
async function findImportedBillPaymentTx({ familyId, amount, date }) {
  const txs = await Transaction.find({
    familyId,
    type: "expense",
    externalId: /^pluggy:/,
    date: dateWindow(date),
  });

  const candidates = txs.filter((t) => amountsMatch(t.value, amount) && looksLikeBillPayment(t.description));
  if (!candidates.length) return null;

  // Skip debits already tied to another invoice payment
  const taken = await CardInvoicePayment.find({
    familyId,
    transactionId: { $in: candidates.map((t) => t._id) },
  })
    .select("transactionId")
    .lean();
  const takenIds = new Set(taken.map((p) => String(p.transactionId)));
  const free = candidates.filter((t) => !takenIds.has(String(t._id)));
  if (!free.length) return null;

  return closestByDate(free, date, (t) => t.date);
}

module.exports = {
  looksLikeBillPayment,
  amountsMatch,
  findManualInvoicePaymentTx,
  findImportedBillPaymentTx,
  MATCH_WINDOW_DAYS,
};
