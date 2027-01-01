const BankConnection = require("../models/BankConnection");
const { resolveCategoryName } = require("../utils/categories");
const OpenFinanceTransaction = require("../models/OpenFinanceTransaction");
const Transaction = require("../models/Transaction");
const CreditCard = require("../models/CreditCard");
const CardPurchase = require("../models/CardPurchase");
const CardInvoicePayment = require("../models/CardInvoicePayment");
const Family = require("../models/Family");
const Notification = require("../models/Notification");
const pluggyService = require("../services/pluggy.service");
const notificationService = require("../services/notification.service");
const pushService = require("../services/push.service");
const cardController = require("./card.controller");
const { parseDateSafe, toUtcDateKey } = require("../utils/dates");
const { round2 } = require("../utils/money");
const { findManualInvoicePaymentTx } = require("../utils/invoicePaymentMatch");

const CATEGORY_PALETTE = [
  "#f43f5e",
  "#a78bfa",
  "#38bdf8",
  "#facc15",
  "#34d399",
  "#fb7185",
  "#fb923c",
  "#60a5fa",
];

const INVESTMENT_GROUP_LABELS = {
  FIXED_INCOME: "Renda Fixa",
  EQUITY: "Renda Variável",
  MUTUAL_FUND: "Fundos",
  ETF: "ETFs",
  COE: "COE",
  SECURITY: "Previdência",
  OTHER: "Outros",
};

function toMonthKey(year, month) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function shiftYearMonth(year, month, delta) {
  const total = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(total / 12),
    month: (total % 12) + 1,
  };
}

function normalizeMerchantKey(description = "") {
  return String(description || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\bPARC(?:ELA)?\s*\d+\s*\/\s*\d+\b/g, " ")
    .replace(/\b\d{1,2}\/\d{2,4}\b/g, " ")
    .replace(/\d{4,}/g, " ")
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 48);
}

function isTransferOrBillDescription(description = "", rawCategory = "") {
  const hay = `${description} ${rawCategory}`.toLowerCase();
  return /(pix\s+(recebido|enviado)|transfer[eê]ncia|same person|pagamento de fatura|credit card payment|ted\b|doc\b|encargos|juros mora|iof)/i.test(
    hay
  );
}

function extractLast4(accountNumber) {
  const digits = String(accountNumber || "").replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : "";
}

function clampDay(day, fallback) {
  const n = Number(day);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(28, n);
}

async function ensureCategoryExists(familyId, name, type) {
  return resolveCategoryName(familyId, name, type, {
    fallback: type === "income" ? "Outras Entradas" : "Outros",
  });
}

function isMeuPluggyName(name) {
  return /meu\s*-?\s*pluggy/i.test(String(name || ""));
}

function cleanLegacyCardName(rawName) {
  return String(rawName || "")
    .replace(/^institui[çc][ãa]o\s+financeira\s*[—–-]\s*/i, "")
    .replace(/^meu\s*-?\s*pluggy\s*[—–-]\s*/i, "")
    .trim();
}

function isCardInvoicePaymentTx(tx) {
  const dir = String(tx?.type || "").toUpperCase();
  if (dir !== "CREDIT") return false;
  const rawCat = String(tx?.category || "").toLowerCase();
  const desc = String(tx?.description || tx?.descriptionRaw || "").toLowerCase();
  const hay = `${rawCat} ${desc}`;

  if (/(estorno|reembolso|refund|cashback|devolu[çc][ãa]o|chargeback|cancelamento|desconto)/i.test(hay)) {
    return false;
  }

  return /(credit\s*card\s*payment|bill\s*payment|pagamento\s*(de\s*)?fatura|pgto\s*(de\s*)?fatura|pagto\s*(de\s*)?fatura|pagamento\s*recebido|fatura\s*paga|quitar\s*fatura|quita[çc][ãa]o|deb\s*autom|pagamento\s*cart[ãa]o|payment\s*received|payment\s*thank)/i.test(
    hay
  );
}

async function upsertLinkedCreditCard(
  connection,
  pluggyAccount,
  connectorNameRaw = "",
  connectorColorRaw = "",
  itemInstitution = null
) {
  const familyId = connection.familyId;
  const userId = connection.userId;
  const cd = pluggyAccount.creditData || {};

  const limit = Math.max(round2(Number(cd.creditLimit || 0)), 100);
  const closeDate = parseDateSafe(cd.balanceCloseDate);
  const dueDate = parseDateSafe(cd.balanceDueDate);
  const closingDay = closeDate ? clampDay(closeDate.getUTCDate(), 25) : 25;
  const dueDay = dueDate ? clampDay(dueDate.getUTCDate(), 5) : 5;

  const effectiveConnector = connectorNameRaw || connection.connectorName || "";
  const effectiveColor = connectorColorRaw || connection.connectorColor || "";
  const instMeta = pluggyService.inferInstitutionMeta(
    pluggyAccount,
    effectiveConnector,
    effectiveColor,
    itemInstitution
  );
  const instName =
    instMeta.name && !/^institui[çc][ãa]o\s+financeira$/i.test(instMeta.name)
      ? instMeta.name
      : "";

  const baseName = cleanLegacyCardName(
    pluggyAccount.marketingName || pluggyAccount.name || instName || "Cartão de Crédito"
  );
  const displayName = (
    !instName || baseName.toLowerCase().includes(instName.toLowerCase())
      ? baseName
      : `${instName} · ${baseName}`
  ).slice(0, 80);

  const last4 = extractLast4(pluggyAccount.number);
  const brand = pluggyService.mapPluggyBrand(cd.brand);
  const color = pluggyService.inferCardColorFromConnector(
    `${instName} ${pluggyAccount.marketingName || ""} ${pluggyAccount.name || ""}`
  );
  const syncedBalance =
    pluggyAccount.balance !== undefined && pluggyAccount.balance !== null
      ? round2(Math.max(Number(pluggyAccount.balance), 0))
      : null;
  const syncedAvailableLimit =
    cd.availableCreditLimit !== undefined && cd.availableCreditLimit !== null
      ? round2(Math.max(Number(cd.availableCreditLimit), 0))
      : null;
  const now = new Date();

  const existing = await CreditCard.findOne({
    familyId,
    pluggyAccountId: pluggyAccount.id,
  });

  if (existing) {
    if (cd.creditLimit && Number(cd.creditLimit) > 0) {
      existing.limit = round2(Number(cd.creditLimit));
    }
    if (closeDate) existing.closingDay = closingDay;
    if (dueDate) existing.dueDay = dueDay;
    if (last4 && !existing.last4) existing.last4 = last4;
    if (/^institui[çc][ãa]o\s+financeira\s*[—–-]/i.test(String(existing.name || ""))) {
      existing.name = displayName;
    }
    // Card first saved without its bank ("Gold"): now that the bank is known, show it in the name
    const savedWithoutBank =
      !existing.institutionName ||
      String(existing.institutionName).trim().toLowerCase() === baseName.toLowerCase();
    if (
      instName &&
      savedWithoutBank &&
      existing.name === baseName &&
      !baseName.toLowerCase().includes(instName.toLowerCase())
    ) {
      existing.name = displayName;
    }
    if (instName) existing.institutionName = instName;
    if (instMeta.color) existing.institutionColor = instMeta.color;
    existing.syncedBalance = syncedBalance;
    existing.syncedAvailableLimit = syncedAvailableLimit;
    existing.lastSyncedAt = now;
    existing.bankConnectionId = connection._id;
    existing.updatedAt = now;
    await existing.save();
    return existing;
  }

  return CreditCard.create({
    familyId,
    userId,
    name: displayName,
    brand,
    last4,
    color,
    limit,
    closingDay,
    dueDay,
    defaultCategory: "Cartão de Crédito",
    bankConnectionId: connection._id,
    pluggyAccountId: pluggyAccount.id,
    institutionName: instName,
    institutionColor: instMeta.color || "",
    syncedBalance,
    syncedAvailableLimit,
    lastSyncedAt: now,
  });
}

async function reconcileAutomaticCardPayments({
  connection,
  cardDoc,
  pluggyAccount,
  paymentTxs,
  now = new Date(),
}) {
  const { buildInvoiceForMonth, invoiceKey, addCalendarMonths, getInvoiceDates } =
    cardController._helpers;

  const [purchases, existingPayments] = await Promise.all([
    CardPurchase.find({ familyId: connection.familyId, cardId: cardDoc._id }).lean(),
    CardInvoicePayment.find({ familyId: connection.familyId, cardId: cardDoc._id }).lean(),
  ]);

  const paymentsByKey = new Map();
  for (const pay of existingPayments) {
    paymentsByKey.set(invoiceKey(pay.year, pay.month), pay);
  }

  let autoPaidCount = 0;

  // Pass 1: Explicit CREDIT invoice payment transactions reported by Pluggy
  for (const ptx of paymentTxs) {
    const paidAt = parseDateSafe(ptx.date) || now;
    const payAmount = round2(Math.abs(Number(ptx.amount || 0)));
    if (payAmount <= 0) continue;

    const baseYear = paidAt.getUTCFullYear();
    const baseMonth = paidAt.getUTCMonth() + 1;
    const candidates = [-1, 0, 1].map((delta) => addCalendarMonths(baseYear, baseMonth, delta));

    let bestCandidate = null;
    let bestScore = Infinity;

    for (const cand of candidates) {
      const key = invoiceKey(cand.year, cand.month);
      if (paymentsByKey.has(key)) continue;

      const inv = buildInvoiceForMonth(cardDoc, purchases, paymentsByKey, cand.year, cand.month, now);
      const { closingDate, dueDate } = getInvoiceDates(
        cand.year,
        cand.month,
        cardDoc.closingDay,
        cardDoc.dueDay
      );
      const diffDaysFromDue = (paidAt.getTime() - dueDate.getTime()) / (24 * 60 * 60 * 1000);
      const diffDaysFromClose = (paidAt.getTime() - closingDate.getTime()) / (24 * 60 * 60 * 1000);

      // Must be reasonably near this invoice's window
      if (diffDaysFromClose < -5 || diffDaysFromDue > 25) continue;

      // Prefer invoices with actual purchases whose total matches payAmount closely
      const hasItemsBonus = inv.total > 0 ? 0 : 40;
      const amountDeltaPenalty =
        inv.total > 0 ? Math.min(20, (Math.abs(inv.total - payAmount) / Math.max(inv.total, 1)) * 20) : 0;
      const score = Math.abs(diffDaysFromDue) + hasItemsBonus + amountDeltaPenalty;

      if (score < bestScore) {
        bestScore = score;
        bestCandidate = { ...cand, inv };
      }
    }

    if (!bestCandidate) continue;

    const targetKey = invoiceKey(bestCandidate.year, bestCandidate.month);
    if (paymentsByKey.has(targetKey)) continue;

    try {
      const created = await CardInvoicePayment.create({
        familyId: connection.familyId,
        userId: connection.userId,
        cardId: cardDoc._id,
        year: bestCandidate.year,
        month: bestCandidate.month,
        amount: payAmount,
        paidAt,
        transactionId: null,
        source: "open_finance",
        externalId: ptx.id ? `pluggy:${ptx.id}` : "",
      });
      paymentsByKey.set(targetKey, created.toObject());
      autoPaidCount += 1;
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
  }

  // Pass 2: Reconcile past overdue invoices already settled according to Pluggy's live card balance
  const hasLiveBalance =
    pluggyAccount &&
    pluggyAccount.balance !== undefined &&
    pluggyAccount.balance !== null &&
    Number.isFinite(Number(pluggyAccount.balance));

  if (hasLiveBalance && purchases.length > 0) {
    const liveBalance = round2(Math.max(Number(pluggyAccount.balance), 0));
    const todayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
    );

    // Collect distinct billing months present in purchases
    const billingMonthsMap = new Map();
    for (const p of purchases) {
      for (let i = 1; i <= (p.installments || 1); i += 1) {
        const ym = addCalendarMonths(p.firstBillingYear, p.firstBillingMonth, i - 1);
        const key = invoiceKey(ym.year, ym.month);
        if (!billingMonthsMap.has(key)) billingMonthsMap.set(key, ym);
      }
    }

    const unpaidOverdue = [];
    let unpaidCurrentAndFutureTotal = 0;

    for (const [key, ym] of billingMonthsMap.entries()) {
      if (paymentsByKey.has(key)) continue;
      const inv = buildInvoiceForMonth(cardDoc, purchases, paymentsByKey, ym.year, ym.month, now);
      if (inv.total <= 0) continue;

      const dueUtc = new Date(inv.dueDate);
      if (dueUtc < todayUtc) {
        unpaidOverdue.push({ ...ym, key, inv, dueMs: dueUtc.getTime() });
      } else {
        unpaidCurrentAndFutureTotal = round2(unpaidCurrentAndFutureTotal + inv.total);
      }
    }

    // If current/future open invoices (or zero balance) already explain the full live card balance,
    // any older overdue invoice was already paid!
    if (unpaidOverdue.length > 0) {
      unpaidOverdue.sort((a, b) => a.dueMs - b.dueMs);
      let remainingLiveDebt = round2(Math.max(liveBalance - unpaidCurrentAndFutureTotal, 0));

      // Keep the most recent overdue invoice(s) unpaid ONLY if liveBalance still exceeds current/future
      // Otherwise mark settled past invoices as paid automatically.
      for (let i = unpaidOverdue.length - 1; i >= 0; i -= 1) {
        const entry = unpaidOverdue[i];
        if (remainingLiveDebt >= entry.inv.total - 1) {
          remainingLiveDebt = round2(Math.max(remainingLiveDebt - entry.inv.total, 0));
          entry.stillOwed = true;
        } else {
          entry.stillOwed = false;
        }
      }

      for (const entry of unpaidOverdue) {
        if (entry.stillOwed) continue;
        if (paymentsByKey.has(entry.key)) continue;
        try {
          const created = await CardInvoicePayment.create({
            familyId: connection.familyId,
            userId: connection.userId,
            cardId: cardDoc._id,
            year: entry.year,
            month: entry.month,
            amount: entry.inv.total,
            paidAt: parseDateSafe(entry.inv.dueDate) || now,
            transactionId: null,
            source: "open_finance_balance",
            externalId: "",
          });
          paymentsByKey.set(entry.key, created.toObject());
          autoPaidCount += 1;
        } catch (err) {
          if (err?.code !== 11000) throw err;
        }
      }
    }
  }

  return autoPaidCount;
}

async function syncConnectionByDocument(connection, { days = 90, syncCreditCards = true } = {}) {
  const item = await pluggyService.getItem(connection.pluggyItemId);
  const pluggyAccounts = await pluggyService.listAccounts(connection.pluggyItemId);
  const itemInstitution = pluggyService.inferItemInstitution(pluggyAccounts);

  const existingAccountMap = new Map(
    (connection.accounts || []).map((a) => [a.pluggyAccountId, a])
  );

  const now = new Date();
  const fromDate = new Date(now.getTime() - Math.max(7, Math.min(365, days)) * 24 * 60 * 60 * 1000);
  const fromStr = toUtcDateKey(fromDate);
  const toStr = toUtcDateKey(now);

  let importedBankTransactions = 0;
  let pendingApprovalImported = 0;
  let skippedBankTransactions = 0;
  let importedCardPurchases = 0;
  let skippedCardPurchases = 0;
  let autoPaidInvoices = 0;
  let linkedInvoicePayments = 0;

  const updatedAccounts = [];
  const ofTxBulkOps = [];
  const connectorNameRaw = item?.connector?.name || connection.connectorName || "";
  const connectorImageRaw = item?.connector?.imageUrl || connection.connectorImageUrl || "";
  const connectorColorRaw = item?.connector?.primaryColor || connection.connectorColor || "";
  const viaMeuPluggy = isMeuPluggyName(connectorNameRaw);

  const enqueueOpenFinanceTx = (tx, acc, accountType, instMeta) => {
    if (!tx?.id) return;
    const rawAmount = Number(tx.amount || 0);
    const absAmount = round2(Math.abs(rawAmount));
    if (absAmount <= 0) return;

    const txDirRaw = String(tx.type || "").toUpperCase();
    const txDir =
      txDirRaw === "CREDIT" || txDirRaw === "DEBIT"
        ? txDirRaw
        : accountType === "CREDIT"
          ? rawAmount < 0
            ? "CREDIT"
            : "DEBIT"
          : rawAmount >= 0
            ? "CREDIT"
            : "DEBIT";

    const txDate = parseDateSafe(tx.date) || now;
    const rawDesc = String(tx.description || tx.descriptionRaw || "Transação").trim().slice(0, 300);
    const rawCat = String(tx.category || "").trim().slice(0, 120);
    const mappedCat = pluggyService.mapPluggyCategory(
      rawCat,
      rawDesc,
      txDir === "CREDIT" ? "income" : "expense"
    );
    const status = String(tx.status || "POSTED").toUpperCase() === "PENDING" ? "PENDING" : "POSTED";
    const meta = tx.creditCardMetadata || {};
    const instNum = Number.isInteger(Number(meta.installmentNumber)) ? Number(meta.installmentNumber) : null;
    const totInst = Number.isInteger(Number(meta.totalInstallments)) ? Number(meta.totalInstallments) : null;

    ofTxBulkOps.push({
      updateOne: {
        filter: {
          familyId: connection.familyId,
          pluggyTransactionId: String(tx.id),
        },
        update: {
          $set: {
            bankConnectionId: connection._id,
            pluggyAccountId: String(acc.id),
            accountName: String(acc.marketingName || acc.name || "Conta").trim(),
            accountType,
            institutionName: instMeta.name,
            institutionImageUrl: viaMeuPluggy ? "" : connectorImageRaw,
            institutionColor: instMeta.color,
            description: rawDesc,
            category: mappedCat,
            rawCategory: rawCat,
            amount: absAmount,
            signedAmount: txDir === "CREDIT" ? absAmount : -absAmount,
            type: txDir,
            status,
            date: txDate,
            installmentNumber: instNum,
            totalInstallments: totInst,
            currencyCode: String(tx.currencyCode || acc.currencyCode || "BRL").trim(),
          },
        },
        upsert: true,
      },
    });
  };

  for (const acc of pluggyAccounts) {
    const prev = existingAccountMap.get(acc.id);
    const syncEnabled = prev ? Boolean(prev.syncEnabled) : true;
    const rawType = String(acc.type || "BANK").toUpperCase();
    const accountType = rawType === "CREDIT" ? "CREDIT" : rawType === "BANK" ? "BANK" : "OTHER";
    const cd = acc.creditData || {};
    const instMeta = pluggyService.inferInstitutionMeta(
      acc,
      connectorNameRaw,
      connectorColorRaw,
      itemInstitution
    );

    let linkedCardId = prev?.linkedCardId || null;

    if (syncEnabled && accountType === "CREDIT" && syncCreditCards) {
      const cardDoc = await upsertLinkedCreditCard(
        connection,
        acc,
        connectorNameRaw,
        connectorColorRaw,
        itemInstitution
      );
      linkedCardId = cardDoc._id;

      const cardTxs = await pluggyService.listTransactions(acc.id, { from: fromStr, to: toStr });
      const { resolveFirstBillingMonth } = cardController._helpers;
      const paymentTxs = [];

      for (const tx of cardTxs) {
        if (!tx?.id) continue;
        enqueueOpenFinanceTx(tx, acc, accountType, instMeta);
        // Capture credit-card bill payments (CREDIT on a credit card reduces balance & pays invoice)
        const txDir = String(tx.type || "").toUpperCase();
        if (txDir === "CREDIT") {
          if (isCardInvoicePaymentTx(tx)) {
            paymentTxs.push(tx);
          }
          continue;
        }

        const amount = round2(Math.abs(Number(tx.amount || 0)));
        if (amount <= 0) continue;

        const externalId = `pluggy:${tx.id}`;
        const already = await CardPurchase.exists({
          familyId: connection.familyId,
          externalId,
        });
        if (already) {
          skippedCardPurchases += 1;
          continue;
        }

        const purchaseDate = parseDateSafe(tx.date) || now;
        const description = String(tx.description || tx.descriptionRaw || "Compra no cartão")
          .trim()
          .slice(0, 160);
        const category = pluggyService.mapPluggyCategory(tx.category, description, "expense");
        const billingYM = resolveFirstBillingMonth(purchaseDate, cardDoc.closingDay, cardDoc.dueDay);

        try {
          await CardPurchase.create({
            familyId: connection.familyId,
            userId: connection.userId,
            cardId: cardDoc._id,
            description,
            category,
            totalAmount: amount,
            installments: 1,
            installmentAmount: amount,
            purchaseDate,
            firstBillingYear: billingYM.year,
            firstBillingMonth: billingYM.month,
            notes: tx.creditCardMetadata?.totalInstallments > 1
              ? `Parcela ${tx.creditCardMetadata.installmentNumber || 1}/${tx.creditCardMetadata.totalInstallments} (Open Finance)`
              : "Sincronizado via Open Finance",
            externalId,
          });
          importedCardPurchases += 1;
        } catch (err) {
          if (err?.code === 11000) skippedCardPurchases += 1;
          else throw err;
        }
      }

      autoPaidInvoices += await reconcileAutomaticCardPayments({
        connection,
        cardDoc,
        pluggyAccount: acc,
        paymentTxs,
        now,
      });
    } else if (syncEnabled && accountType === "BANK") {
      const bankTxs = await pluggyService.listTransactions(acc.id, { from: fromStr, to: toStr });

      for (const tx of bankTxs) {
        if (!tx?.id) continue;
        enqueueOpenFinanceTx(tx, acc, accountType, instMeta);
        const rawAmount = Number(tx.amount || 0);
        const absAmount = round2(Math.abs(rawAmount));
        if (absAmount <= 0) continue;

        const txDir = String(tx.type || "").toUpperCase();
        const type =
          txDir === "CREDIT"
            ? "income"
            : txDir === "DEBIT"
              ? "expense"
              : rawAmount >= 0
                ? "income"
                : "expense";

        const externalId = `pluggy:${tx.id}`;
        const exists = await Transaction.exists({
          familyId: connection.familyId,
          externalId,
        });
        if (exists) {
          skippedBankTransactions += 1;
          continue;
        }

        const txDate = parseDateSafe(tx.date) || now;
        const rawDesc = String(tx.description || tx.descriptionRaw || "Lançamento bancário").trim();

        // Bill payment debit already registered by hand ("Pagar fatura")? Link it instead of
        // creating a second expense for the same money.
        if (type === "expense") {
          const manualTx = await findManualInvoicePaymentTx({
            familyId: connection.familyId,
            amount: absAmount,
            date: txDate,
            description: rawDesc,
          });
          if (manualTx) {
            manualTx.externalId = externalId;
            manualTx.bankConnectionId = connection._id;
            manualTx.pluggyAccountId = acc.id;
            manualTx.institutionName = instMeta.name;
            manualTx.institutionColor = instMeta.color;
            manualTx.institutionImageUrl = viaMeuPluggy ? "" : connectorImageRaw;
            manualTx.accountName = String(acc.marketingName || acc.name || "Conta").trim();
            try {
              await manualTx.save();
              linkedInvoicePayments += 1;
              continue;
            } catch (err) {
              if (err?.code !== 11000) throw err;
              skippedBankTransactions += 1;
              continue;
            }
          }
        }

        const rawCat = String(tx.category || "").trim();
        const mappedCategory = pluggyService.mapPluggyCategory(rawCat, rawDesc, type);
        const isGenericRawCat =
          !rawCat ||
          /^(other|outros|uncategorized|unknown|none|n\/a|general|geral|sem categoria)$/i.test(rawCat);
        const needsApproval = isGenericRawCat;

        const categoryName = needsApproval
          ? "Sem categoria"
          : await ensureCategoryExists(connection.familyId, mappedCategory, type);

        try {
          await Transaction.create({
            familyId: connection.familyId,
            userId: connection.userId,
            type,
            value: absAmount,
            category: categoryName,
            group: type === "income" && categoryName === "Salário" ? "fixed" : "variable",
            date: txDate,
            description: rawDesc.slice(0, 300),
            externalId,
            bankConnectionId: connection._id,
            pluggyAccountId: acc.id,
            approvalStatus: needsApproval ? "pending" : "approved",
            suggestedCategory: needsApproval ? mappedCategory : "",
            institutionName: instMeta.name,
            institutionColor: instMeta.color,
            institutionImageUrl: viaMeuPluggy ? "" : connectorImageRaw,
            accountName: String(acc.marketingName || acc.name || "Conta").trim(),
          });
          importedBankTransactions += 1;
          if (needsApproval) pendingApprovalImported += 1;
        } catch (err) {
          if (err?.code === 11000) skippedBankTransactions += 1;
          else throw err;
        }
      }
    }

    updatedAccounts.push({
      pluggyAccountId: acc.id,
      name: acc.name || "Conta",
      marketingName: acc.marketingName || "",
      number: acc.number || "",
      type: accountType,
      subtype: acc.subtype || "",
      currencyCode: acc.currencyCode || "BRL",
      balance: round2(Number(acc.balance || 0)),
      creditLimit: cd.creditLimit !== undefined && cd.creditLimit !== null ? round2(Number(cd.creditLimit)) : null,
      availableCreditLimit:
        cd.availableCreditLimit !== undefined && cd.availableCreditLimit !== null
          ? round2(Number(cd.availableCreditLimit))
          : null,
      brand: cd.brand || "",
      balanceCloseDate: parseDateSafe(cd.balanceCloseDate),
      balanceDueDate: parseDateSafe(cd.balanceDueDate),
      syncEnabled,
      linkedCardId,
      institutionName: instMeta.name,
      institutionColor: instMeta.color,
      institutionImageUrl: viaMeuPluggy ? "" : connectorImageRaw,
    });
  }

  if (ofTxBulkOps.length > 0) {
    await OpenFinanceTransaction.bulkWrite(ofTxBulkOps, { ordered: false }).catch((err) => {
      console.warn("OPEN FINANCE TX BULK WRITE WARNING:", err?.message || err);
    });
  }

  const pluggyInvestments = await pluggyService.listInvestments(connection.pluggyItemId);
  const updatedInvestments = (Array.isArray(pluggyInvestments) ? pluggyInvestments : [])
    .filter((inv) => inv && inv.id)
    .map((inv) => {
      const invInst = pluggyService.inferInstitutionMeta(inv, connectorNameRaw, connectorColorRaw);
      return {
        pluggyInvestmentId: String(inv.id),
        name: String(inv.name || inv.code || "Investimento").trim(),
        institutionName: String(inv.institution?.name || invInst.name).trim(),
        institutionColor: invInst.color,
        type: String(inv.type || "FIXED_INCOME").trim().toUpperCase(),
        subtype: String(inv.subtype || "").trim().toUpperCase(),
        code: String(inv.code || "").trim(),
        currencyCode: String(inv.currencyCode || "BRL").trim(),
        balance: round2(Number(inv.balance ?? inv.amount ?? 0)),
        amount: round2(Number(inv.amount ?? inv.balance ?? 0)),
        amountProfit: round2(Number(inv.amountProfit ?? 0)),
        annualRate:
          inv.annualRate !== undefined && inv.annualRate !== null ? Number(inv.annualRate) : null,
        rate: inv.rate !== undefined && inv.rate !== null ? Number(inv.rate) : null,
        rateType: String(inv.rateType || "").trim(),
        dueDate: parseDateSafe(inv.dueDate),
        status: String(inv.status || "ACTIVE").trim().toUpperCase(),
      };
    });

  const bankBalSum = round2(
    updatedAccounts
      .filter((a) => a.type === "BANK")
      .reduce((acc, a) => acc + Number(a.balance || 0), 0)
  );
  const invBalSum = round2(
    updatedInvestments.reduce((acc, inv) => acc + Number(inv.balance || 0), 0)
  );
  const currentMonthKey = toMonthKey(now.getUTCFullYear(), now.getUTCMonth() + 1);
  const nextHistory = Array.isArray(connection.balanceHistory)
    ? connection.balanceHistory.filter((h) => h.monthKey !== currentMonthKey)
    : [];
  nextHistory.push({
    monthKey: currentMonthKey,
    bankBalance: bankBalSum,
    investmentBalance: invBalSum,
    totalBalance: round2(bankBalSum + invBalSum),
  });
  nextHistory.sort((a, b) => String(a.monthKey).localeCompare(String(b.monthKey)));

  const totalSyncedCount = await Transaction.countDocuments({
    familyId: connection.familyId,
    bankConnectionId: connection._id,
  });

  connection.connectorId = item?.connector?.id ?? connection.connectorId;
  connection.connectorName = item?.connector?.name || connection.connectorName;
  connection.connectorImageUrl = item?.connector?.imageUrl || connection.connectorImageUrl;
  connection.connectorColor = item?.connector?.primaryColor || connection.connectorColor;
  connection.status = item?.status || "UPDATED";
  connection.executionStatus = item?.executionStatus || "";
  connection.lastError = item?.error?.message || "";
  connection.lastPluggyUpdateAt = parseDateSafe(item?.lastUpdatedAt) || now;
  connection.lastSyncAt = now;
  connection.accounts = updatedAccounts;
  connection.investments = updatedInvestments;
  connection.balanceHistory = nextHistory.slice(-24);
  connection.syncStats = {
    lastImportedCount: importedBankTransactions,
    lastSkippedCount: skippedBankTransactions + skippedCardPurchases,
    lastCardPurchasesImported: importedCardPurchases,
    totalSyncedTransactions: totalSyncedCount,
  };
  connection.updatedAt = now;
  await connection.save();

  if (pendingApprovalImported > 0) {
    try {
      const fam = await Family.findById(connection.familyId).select("ownerId").lean();
      const recipientIds = new Set([String(connection.userId)]);
      if (fam?.ownerId) recipientIds.add(String(fam.ownerId));
      const label =
        pendingApprovalImported === 1
          ? "1 lançamento bancário aguarda categoria"
          : `${pendingApprovalImported} lançamentos bancários aguardam categoria`;
      const msg =
        pendingApprovalImported === 1
          ? "Uma transação importada do banco veio sem categoria. Revise e aprove em Lançamentos para incluí-la no seu resumo."
          : `${pendingApprovalImported} transações importadas do banco vieram sem categoria. Revise e aprove em Lançamentos para incluí-las no seu resumo.`;

      const notifDocs = Array.from(recipientIds).map((uid) => ({
        userId: uid,
        familyId: connection.familyId,
        type: "pending_transactions_approval",
        title: label,
        message: msg,
        meta: {
          count: pendingApprovalImported,
          link: "transactions.html#pending",
          bankConnectionId: String(connection._id),
        },
      }));
      await Notification.insertMany(notifDocs);
      pushService.sendToUsersInBackground(Array.from(recipientIds), {
        title: label,
        message: msg,
        link: "transactions.html#pending",
        type: "pending_transactions_approval",
      });
    } catch (err) {
      console.warn("PENDING TX NOTIFICATION WARNING:", err?.message || err);
    }
  }

  return {
    connection: connection.toObject(),
    syncSummary: {
      importedTransactions: importedBankTransactions,
      pendingApprovalTransactions: pendingApprovalImported,
      skippedTransactions: skippedBankTransactions,
      importedCardPurchases,
      skippedCardPurchases,
      autoPaidInvoices,
      linkedInvoicePayments,
      accountsCount: updatedAccounts.length,
    },
  };
}

// Free personal plan: by default every family member links their own Meu Pluggy account.
// With PLUGGY_FAMILY_LINKING=false only the family owner may link banks.
function canLinkBanks(req, cfg) {
  return !cfg.personalPlan || cfg.familyLinking || req.familyRole === "owner";
}

// Who may remove a connection or change which of its accounts sync: whoever linked it, or the family owner
function canManageConnection(req, connection) {
  return req.familyRole === "owner" || String(connection.userId) === String(req.userId);
}

const ONLY_OWNER_MESSAGE =
  "No plano gratuito, só o dono da família pode conectar bancos, e apenas as contas no nome dele.";

const NOT_CONNECTION_OWNER_MESSAGE =
  "Só quem conectou este banco (ou o dono da família) pode alterar ou remover esta conexão.";

exports.getConfig = async (req, res) => {
  const cfg = pluggyService.getConfig();
  return res.json({
    plan: cfg.plan,
    personalPlan: cfg.personalPlan,
    familyLinking: cfg.personalPlan ? cfg.familyLinking : true,
    familyRole: req.familyRole || "member",
    connectorIds: cfg.connectorIds,
    canLinkBanks: canLinkBanks(req, cfg),
    configured: cfg.configured,
    canOpenConnectWidget: cfg.canOpenConnectWidget,
    connectTokenMode: cfg.configured ? "automatic" : cfg.staticConnectToken ? "static_env" : "none",
    includeSandbox: cfg.includeSandbox,
    widgetUrl: cfg.widgetUrl,
    webhookPath: "/api/open-finance/webhook",
    webhookConfigured: Boolean(cfg.webhookSecret),
  });
};

exports.createConnectToken = async (req, res, next) => {
  try {
    const cfg = pluggyService.getConfig();
    if (!cfg.canOpenConnectWidget) {
      return res.status(503).json({
        error: "A conexão automática com bancos ainda não está disponível. Tente novamente mais tarde.",
      });
    }

    if (!canLinkBanks(req, cfg)) {
      return res.status(403).json({ error: ONLY_OWNER_MESSAGE });
    }

    const { itemId, oauthRedirectUri } = req.body || {};

    if (itemId) {
      const owned = await BankConnection.findOne({
        familyId: req.familyId,
        pluggyItemId: itemId,
      }).lean();
      if (!owned) {
        return res.status(404).json({ error: "Conexão bancária não encontrada nesta família" });
      }
    }

    const result = await pluggyService.createConnectToken({
      clientUserId: `${req.familyId}:${req.userId}`,
      itemId: itemId || null,
      oauthRedirectUri: oauthRedirectUri || null,
    });

    return res.json({
      accessToken: result.accessToken,
      connectToken: result.connectToken || result.accessToken,
      source: result.source || "dynamic",
      includeSandbox: cfg.includeSandbox,
      connectorIds: cfg.connectorIds,
    });
  } catch (err) {
    return next(err);
  }
};

exports.listConnections = async (req, res, next) => {
  try {
    const rawConnections = await BankConnection.find({ familyId: req.familyId })
      .sort({ createdAt: -1 })
      .populate("userId", "name")
      .lean();

    const connections = rawConnections.map((conn) => {
      const linkedBy = conn.userId && typeof conn.userId === "object" ? conn.userId : null;
      const userId = linkedBy ? linkedBy._id : conn.userId;
      return {
        ...conn,
        userId,
        connectedBy: {
          id: userId ? String(userId) : null,
          name: linkedBy?.name || "Membro da família",
          isMe: String(userId) === String(req.userId),
        },
        canManage: canManageConnection(req, { userId }),
        refreshing: isRefreshing(conn._id),
      };
    });

    let bankAccountsCount = 0;
    let creditCardsCount = 0;
    let totalBankBalance = 0;
    let totalCreditLimit = 0;
    let totalSyncedTransactions = 0;

    for (const conn of connections) {
      totalSyncedTransactions += Number(conn.syncStats?.totalSyncedTransactions || 0);
      for (const acc of conn.accounts || []) {
        if (acc.type === "CREDIT") {
          creditCardsCount += 1;
          totalCreditLimit = round2(totalCreditLimit + Number(acc.creditLimit || 0));
        } else {
          bankAccountsCount += 1;
          totalBankBalance = round2(totalBankBalance + Number(acc.balance || 0));
        }
      }
    }

    return res.json({
      connections,
      summary: {
        connectionsCount: connections.length,
        bankAccountsCount,
        creditCardsCount,
        totalBankBalance,
        totalCreditLimit,
        totalSyncedTransactions,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.registerConnection = async (req, res, next) => {
  try {
    const cfg = pluggyService.getConfig();
    if (!canLinkBanks(req, cfg)) {
      return res.status(403).json({ error: ONLY_OWNER_MESSAGE });
    }

    const { itemId, syncDays = 90, syncCreditCards = true } = req.body;

    let connection = await BankConnection.findOne({
      familyId: req.familyId,
      pluggyItemId: itemId,
    });

    if (!connection) {
      connection = await BankConnection.create({
        familyId: req.familyId,
        userId: req.userId,
        pluggyItemId: itemId,
        status: "UPDATING",
      });
    }

    const result = await syncConnectionByDocument(connection, {
      days: syncDays,
      syncCreditCards,
    });

    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
};

exports.syncConnection = async (req, res, next) => {
  try {
    const { days = 90, triggerRefresh = false, syncCreditCards = true } = req.body || {};

    const connection = await BankConnection.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!connection) {
      return res.status(404).json({ error: "Conexão bancária não encontrada" });
    }

    // Import what Pluggy already has right away, then fetch fresh data from the bank in the
    // background: the app polls the connection until "refreshing" turns false.
    const result = await syncConnectionByDocument(connection, { days, syncCreditCards });
    const refreshing = triggerRefresh ? refreshConnectionFromBank(connection, { reason: "manual" }) : false;
    return res.json({ ...result, refreshing: refreshing && isRefreshing(connection._id) });
  } catch (err) {
    return next(err);
  }
};

exports.toggleAccountSync = async (req, res, next) => {
  try {
    const { id, pluggyAccountId } = req.params;
    const { syncEnabled } = req.body;

    const connection = await BankConnection.findOne({
      _id: id,
      familyId: req.familyId,
    });

    if (!connection) {
      return res.status(404).json({ error: "Conexão bancária não encontrada" });
    }

    if (!canManageConnection(req, connection)) {
      return res.status(403).json({ error: NOT_CONNECTION_OWNER_MESSAGE });
    }

    const target = (connection.accounts || []).find(
      (a) => a.pluggyAccountId === pluggyAccountId
    );
    if (!target) {
      return res.status(404).json({ error: "Conta bancária não encontrada nesta conexão" });
    }

    target.syncEnabled = Boolean(syncEnabled);
    connection.updatedAt = new Date();
    await connection.save();

    return res.json({ connection: connection.toObject() });
  } catch (err) {
    return next(err);
  }
};

exports.removeConnection = async (req, res, next) => {
  try {
    const connection = await BankConnection.findOne({
      _id: req.params.id,
      familyId: req.familyId,
    });

    if (!connection) {
      return res.status(404).json({ error: "Conexão bancária não encontrada" });
    }

    if (!canManageConnection(req, connection)) {
      return res.status(403).json({ error: NOT_CONNECTION_OWNER_MESSAGE });
    }

    if (pluggyService.isConfigured()) {
      try {
        await pluggyService.deleteItem(connection.pluggyItemId);
      } catch {
        // Item may already be deleted or revoked on Pluggy; continue local cleanup
      }
    }

    await Promise.all([
      BankConnection.deleteOne({ _id: connection._id, familyId: req.familyId }),
      OpenFinanceTransaction.deleteMany({ bankConnectionId: connection._id, familyId: req.familyId }),
    ]);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
};

/* ===========================
 * Webhook Pluggy + sincronização de reserva
 * =========================== */
const SYNC_EVENTS = new Set([
  "item/created",
  "item/updated",
  "transactions/created",
  "transactions/updated",
  "transactions/deleted",
]);
const STATUS_EVENTS = {
  "item/error": "LOGIN_ERROR",
  "item/login_succeeded": "UPDATING",
  "item/waiting_user_input": "WAITING_USER_INPUT",
  "item/waiting_user_action": "WAITING_USER_ACTION",
};
// Estados em que sincronizar não adianta (a pessoa precisa agir no banco).
const NON_SYNCABLE_STATUSES = new Set(["DELETED", "LOGIN_ERROR", "WAITING_USER_INPUT", "WAITING_USER_ACTION"]);
const WEBHOOK_SYNC_DEBOUNCE_MS = Number(process.env.PLUGGY_WEBHOOK_DEBOUNCE_MS || 3000);

const seenWebhookEvents = new Map();
const connectionSyncState = new Map();
const inflightWebhookTasks = new Set();

function rememberWebhookEvent(eventId) {
  if (!eventId) return false;
  if (seenWebhookEvents.has(eventId)) return true;
  seenWebhookEvents.set(eventId, Date.now());
  if (seenWebhookEvents.size > 1000) {
    const oldest = seenWebhookEvents.keys().next().value;
    seenWebhookEvents.delete(oldest);
  }
  return false;
}

function trackTask(promise) {
  inflightWebhookTasks.add(promise);
  promise.finally(() => inflightWebhookTasks.delete(promise));
  return promise;
}

// Busca só o período desde a última sincronização (com folga), entre 7 e 90 dias.
function incrementalSyncDays(connection) {
  const last = connection?.lastSyncAt ? new Date(connection.lastSyncAt).getTime() : 0;
  if (!last) return 90;
  const days = Math.ceil((Date.now() - last) / (24 * 60 * 60 * 1000)) + 3;
  return Math.max(7, Math.min(90, days));
}

async function runConnectionSync(connectionId, reason) {
  const state = connectionSyncState.get(connectionId);
  state.running = true;
  try {
    do {
      state.rerun = false;
      const connection = await BankConnection.findById(connectionId);
      if (!connection || NON_SYNCABLE_STATUSES.has(String(connection.status || "").toUpperCase())) break;
      await syncConnectionByDocument(connection, {
        days: incrementalSyncDays(connection),
        syncCreditCards: true,
      });
      notificationService.scheduleFamilyCheck(connection.familyId, {
        only: ["budgets", "invoices", "cardLimits"],
      });
    } while (state.rerun);
  } catch (err) {
    console.warn(`[pluggy] sincronização (${reason}) falhou para ${connectionId}:`, err?.message || err);
  } finally {
    connectionSyncState.delete(connectionId);
  }
}

/**
 * Agenda a sincronização da conexão. Eventos que chegam juntos (item/updated +
 * transactions/created) viram uma sincronização só, e nunca duas ao mesmo tempo.
 */
function queueConnectionSync(connectionId, { reason = "webhook", delayMs = WEBHOOK_SYNC_DEBOUNCE_MS } = {}) {
  const key = String(connectionId);
  const state = connectionSyncState.get(key);
  if (state?.running) {
    state.rerun = true;
    return state.promise;
  }
  if (state?.timer) return state.promise;

  const next = { running: false, rerun: false, timer: null, promise: null };
  next.promise = new Promise((resolve) => {
    next.timer = setTimeout(() => {
      next.timer = null;
      runConnectionSync(key, reason).finally(resolve);
    }, delayMs);
    if (typeof next.timer.unref === "function") next.timer.unref();
  });
  connectionSyncState.set(key, next);
  return trackTask(next.promise);
}

/* --------------------------------------------------------------------------
 * Buscar dados novos no banco
 * Pedir a atualização à Pluggy (PATCH /items) só agenda a coleta: os dados novos
 * chegam segundos ou minutos depois. Ler logo em seguida trazia sempre o estado
 * antigo. Aqui pedimos, esperamos a Pluggy terminar e só então importamos.
 * ------------------------------------------------------------------------ */
const ITEM_REFRESH_POLL_MS = Math.max(200, Number(process.env.PLUGGY_REFRESH_POLL_MS || 5000));
const ITEM_REFRESH_TIMEOUT_MS = Math.max(1000, Number(process.env.PLUGGY_REFRESH_TIMEOUT_MS || 180000));
const ITEM_REFRESH_COOLDOWN_MS = 10 * 60 * 1000; // a Pluggy limita atualizações seguidas do mesmo item
const itemRefreshState = new Map(); // connectionId -> { startedAt, finishedAt, promise }

function isRefreshing(connectionId) {
  const state = itemRefreshState.get(String(connectionId));
  return Boolean(state && !state.finishedAt);
}

async function waitForItemUpdate(itemId, startedAt) {
  const deadline = startedAt + ITEM_REFRESH_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, ITEM_REFRESH_POLL_MS));
    let item;
    try {
      item = await pluggyService.getItem(itemId);
    } catch {
      continue;
    }
    const status = String(item?.status || "").toUpperCase();
    if (status === "UPDATING") continue;
    const updatedAt = item?.lastUpdatedAt ? new Date(item.lastUpdatedAt).getTime() : 0;
    // Finished this round (or the bank answered without new data after a while)
    if (updatedAt >= startedAt - 5000 || Date.now() - startedAt > 30000 || status !== "UPDATED") {
      return item;
    }
  }
  return null;
}

/**
 * Pede ao banco dados novos e importa quando chegarem. Não bloqueia quem chamou.
 * Retorna false quando uma atualização recente ainda vale (limite da Pluggy).
 */
function refreshConnectionFromBank(connection, { reason = "manual", force = false } = {}) {
  const key = String(connection._id);
  const prev = itemRefreshState.get(key);
  if (prev && !prev.finishedAt) return true;
  if (!force && prev?.finishedAt && Date.now() - prev.finishedAt < ITEM_REFRESH_COOLDOWN_MS) return false;

  const state = { startedAt: Date.now(), finishedAt: null, promise: null };
  itemRefreshState.set(key, state);
  state.promise = (async () => {
    try {
      try {
        await pluggyService.triggerItemUpdate(connection.pluggyItemId);
      } catch (err) {
        // Rate limit or a connector that refuses manual updates: still import what Pluggy has
        console.warn(`[pluggy] pedido de atualização (${reason}) recusado:`, err?.message || err);
      }
      await waitForItemUpdate(connection.pluggyItemId, state.startedAt);
      await queueConnectionSync(connection._id, { reason: `refresh:${reason}`, delayMs: 0 });
    } catch (err) {
      console.warn(`[pluggy] atualização (${reason}) falhou para ${key}:`, err?.message || err);
    } finally {
      state.finishedAt = Date.now();
    }
  })();
  trackTask(state.promise);
  return true;
}

async function processWebhookEvent(payload) {
  const event = String(payload.event || "").trim();
  const itemId = String(payload.itemId || payload.data?.id || "").trim();
  if (!itemId) return { ignored: "no_item_id" };

  const connections = await BankConnection.find({ pluggyItemId: itemId });
  if (!connections.length) return { ignored: "unknown_item" };

  const now = new Date();
  for (const connection of connections) {
    connection.lastWebhookAt = now;
    connection.lastWebhookEvent = event;

    if (event === "item/deleted") {
      connection.status = "DELETED";
      connection.updatedAt = now;
      await connection.save();
      continue;
    }

    if (STATUS_EVENTS[event]) {
      connection.status = STATUS_EVENTS[event];
      connection.lastError = String(payload.error?.message || "");
      connection.updatedAt = now;
      await connection.save();

      if (event === "item/error" || event === "item/waiting_user_action") {
        const bank = connection.connectorName || "banco";
        await notificationService
          .notifyFamily(connection.familyId, {
            type: "bank_connection_error",
            title:
              event === "item/error"
                ? `Conexão com ${bank} precisa de atenção`
                : `${bank} aguarda sua autorização`,
            message:
              event === "item/error"
                ? "Não conseguimos atualizar os dados do banco. Abra o Open Finance e reconecte a conta."
                : "Autorize o acesso no app do banco para continuar sincronizando.",
            meta: { link: "open-finance.html", connectionId: String(connection._id), code: payload.error?.code || "" },
            dedupeKey: `bank_connection_error:${connection._id}:${event}:${now.toISOString().slice(0, 10)}`,
          })
          .catch(() => {});
      }
      continue;
    }

    await connection.save();
    if (SYNC_EVENTS.has(event) && pluggyService.isConfigured()) {
      queueConnectionSync(connection._id, { reason: event });
    }
  }

  return { handled: event };
}

function authenticateWebhook(req, cfg) {
  if (!cfg.webhookSecret) return { valid: true, reason: "no_secret_configured" };

  const headerCheck = pluggyService.verifyWebhookSecretHeader(
    req.get(pluggyService.WEBHOOK_SECRET_HEADER),
    cfg.webhookSecret
  );
  if (headerCheck.valid) return headerCheck;

  // Compatibilidade: assinatura HMAC (t=...,v1=...) usada pela versão anterior.
  const signature = req.get("X-Pluggy-Signature");
  if (signature) {
    const rawBody = typeof req.rawBody === "string" ? req.rawBody : JSON.stringify(req.body || {});
    const hmacCheck = pluggyService.verifyWebhookSignature(rawBody, signature, cfg.webhookSecret);
    if (hmacCheck.valid) return hmacCheck;
  }
  return headerCheck;
}

exports.webhook = async (req, res) => {
  const cfg = pluggyService.getConfig();
  const auth = authenticateWebhook(req, cfg);
  if (!auth.valid) {
    return res.status(401).json({ error: "Webhook Pluggy não autorizado", reason: auth.reason });
  }

  const payload = req.body && typeof req.body === "object" ? req.body : {};
  const event = String(payload.event || "").trim();

  if (cfg.clientId && payload.clientId && String(payload.clientId) !== cfg.clientId) {
    return res.status(200).json({ received: true, ignored: "client_mismatch" });
  }
  if (rememberWebhookEvent(String(payload.eventId || ""))) {
    return res.status(200).json({ received: true, ignored: "duplicate_event" });
  }

  // A Pluggy exige 2xx em até 10 s: responde primeiro e processa em seguida.
  res.status(200).json({ received: true, event });

  trackTask(
    processWebhookEvent(payload).catch((err) => {
      console.warn(`[pluggy] webhook ${event} falhou:`, err?.message || err);
    })
  );
};

/**
 * Reserva para quando o webhook não chega (URL fora do ar, eventos perdidos
 * depois das 3 tentativas da Pluggy): sincroniza conexões sem atualização
 * recente. Usado pelo agendador.
 */
exports.syncStaleConnections = async ({ maxAgeHours = 12, limit = 10 } = {}) => {
  if (!pluggyService.isConfigured()) return { synced: 0, skipped: "pluggy_not_configured" };

  const cutoff = new Date(Date.now() - maxAgeHours * 60 * 60 * 1000);
  const stale = await BankConnection.find({
    status: { $nin: [...NON_SYNCABLE_STATUSES] },
    $or: [{ lastSyncAt: null }, { lastSyncAt: { $lt: cutoff } }],
  })
    .sort({ lastSyncAt: 1 })
    .limit(limit)
    .select("_id")
    .lean();

  const docs = await BankConnection.find({ _id: { $in: stale.map((c) => c._id) } });
  for (const conn of docs) {
    if (!refreshConnectionFromBank(conn, { reason: "fallback" })) {
      await queueConnectionSync(conn._id, { reason: "fallback", delayMs: 0 });
    }
  }
  return { synced: docs.length };
};

exports._webhookInternals = {
  processWebhookEvent,
  refreshConnectionFromBank,
  resetRefreshState: () => itemRefreshState.clear(),
  queueConnectionSync,
  waitForIdle: async () => {
    while (inflightWebhookTasks.size) {
      await Promise.allSettled([...inflightWebhookTasks]);
    }
  },
  reset: () => {
    seenWebhookEvents.clear();
    for (const state of connectionSyncState.values()) if (state.timer) clearTimeout(state.timer);
    connectionSyncState.clear();
  },
};

exports.getOverview = async (req, res, next) => {
  try {
    const now = new Date();
    const reqMonth = Number(req.query.month);
    const reqYear = Number(req.query.year);
    const month = Number.isInteger(reqMonth) && reqMonth >= 1 && reqMonth <= 12
      ? reqMonth
      : now.getUTCMonth() + 1;
    const year = Number.isInteger(reqYear) && reqYear >= 2000 && reqYear <= 2100
      ? reqYear
      : now.getUTCFullYear();

    const connections = await BankConnection.find({ familyId: req.familyId })
      .sort({ createdAt: -1 })
      .lean();

    const twelveMonthsAgo = shiftYearMonth(year, month, -11);
    const historyStart = new Date(Date.UTC(twelveMonthsAgo.year, twelveMonthsAgo.month - 1, 1, 0, 0, 0));
    const selectedMonthEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    let allTxs = await OpenFinanceTransaction.find({
      familyId: req.familyId,
      $or: [
        { date: { $gte: historyStart } },
        { status: "PENDING" },
      ],
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    // Fallback for legacy synced items before OpenFinanceTransaction existed
    if (allTxs.length === 0 && connections.length > 0) {
      const accountLookup = new Map();
      for (const c of connections) {
        for (const a of c.accounts || []) {
          accountLookup.set(a.pluggyAccountId, {
            accountName: a.marketingName || a.name || "Conta",
            accountType: a.type || "BANK",
            institutionName:
              a.institutionName ||
              pluggyService.inferInstitutionMeta(a, c.connectorName, c.connectorColor).name,
            institutionColor:
              a.institutionColor ||
              pluggyService.inferInstitutionMeta(a, c.connectorName, c.connectorColor).color,
            institutionImageUrl: a.institutionImageUrl || c.connectorImageUrl || "",
          });
        }
      }

      const legacyBankTxs = await Transaction.find({
        familyId: req.familyId,
        bankConnectionId: { $ne: null },
        date: { $gte: historyStart },
      })
        .sort({ date: -1 })
        .lean();

      allTxs = legacyBankTxs.map((t) => {
        const meta = accountLookup.get(t.pluggyAccountId) || {
          accountName: "Conta Bancária",
          accountType: "BANK",
          institutionName: "Banco",
          institutionColor: "#3b82f6",
          institutionImageUrl: "",
        };
        const isIncome = t.type === "income";
        return {
          _id: t._id,
          pluggyTransactionId: t.externalId || String(t._id),
          pluggyAccountId: t.pluggyAccountId || "legacy",
          accountName: meta.accountName,
          accountType: meta.accountType,
          institutionName: meta.institutionName,
          institutionColor: meta.institutionColor,
          institutionImageUrl: meta.institutionImageUrl,
          description: t.description || t.category || "Lançamento",
          category: t.category || "Outros",
          rawCategory: t.category || "",
          amount: round2(Number(t.value || 0)),
          signedAmount: isIncome ? round2(Number(t.value || 0)) : -round2(Number(t.value || 0)),
          type: isIncome ? "CREDIT" : "DEBIT",
          status: "POSTED",
          date: t.date,
          installmentNumber: null,
          totalInstallments: null,
        };
      });
    }

    // 1. Contas bancárias (somente BANK) separadas de Cartões de Crédito (CREDIT)
    const instMap = new Map();
    const creditCardsList = [];
    let totalBankBalance = 0;
    let totalCreditBalance = 0;
    let totalCreditLimit = 0;
    let totalCreditAvailable = 0;
    const accountsFilterMap = new Map();

    for (const conn of connections) {
      const viaMeu = isMeuPluggyName(conn.connectorName);
      for (const acc of conn.accounts || []) {
        const inferred = pluggyService.inferInstitutionMeta(
          acc,
          conn.connectorName,
          conn.connectorColor
        );
        const instName = acc.institutionName || inferred.name;
        const instColor = acc.institutionColor || inferred.color;
        const instImage = acc.institutionImageUrl || (viaMeu ? "" : conn.connectorImageUrl || "");
        const bal = round2(Number(acc.balance || 0));

        accountsFilterMap.set(acc.pluggyAccountId, {
          id: acc.pluggyAccountId,
          label: acc.marketingName || acc.name || "Conta",
          institutionName: instName,
          institutionColor: instColor,
          type: acc.type || "BANK",
        });

        if (acc.type === "CREDIT") {
          const invoiceAmt = round2(Math.max(bal, 0));
          const limitAmt = acc.creditLimit !== null && acc.creditLimit !== undefined ? round2(Number(acc.creditLimit)) : 0;
          const availAmt =
            acc.availableCreditLimit !== null && acc.availableCreditLimit !== undefined
              ? round2(Number(acc.availableCreditLimit))
              : round2(Math.max(limitAmt - invoiceAmt, 0));
          const utilizationPercent =
            limitAmt > 0 ? Math.min(100, round2((invoiceAmt / limitAmt) * 100)) : 0;

          totalCreditBalance = round2(totalCreditBalance + invoiceAmt);
          totalCreditLimit = round2(totalCreditLimit + limitAmt);
          totalCreditAvailable = round2(totalCreditAvailable + availAmt);

          creditCardsList.push({
            pluggyAccountId: acc.pluggyAccountId,
            connectionId: String(conn._id),
            name: acc.marketingName || acc.name || "Cartão de crédito",
            number: acc.number || "",
            brand: acc.brand || "",
            institutionName: instName,
            institutionColor: instColor,
            institutionImageUrl: instImage,
            balance: invoiceAmt,
            creditLimit: limitAmt,
            availableCreditLimit: availAmt,
            utilizationPercent,
            balanceCloseDate: acc.balanceCloseDate || null,
            balanceDueDate: acc.balanceDueDate || null,
            syncEnabled: acc.syncEnabled !== false,
            linkedCardId: acc.linkedCardId ? String(acc.linkedCardId) : null,
          });
          continue;
        }

        totalBankBalance = round2(totalBankBalance + bal);

        const group = instMap.get(instName) || {
          name: instName,
          color: instColor,
          imageUrl: instImage,
          bankAccountsCount: 0,
          creditCardsCount: 0,
          accountsCount: 0,
          totalBalance: 0,
          creditBalance: 0,
          accounts: [],
        };

        if (!group.imageUrl && instImage) group.imageUrl = instImage;
        group.accountsCount += 1;
        group.bankAccountsCount += 1;
        group.totalBalance = round2(group.totalBalance + bal);

        group.accounts.push({
          pluggyAccountId: acc.pluggyAccountId,
          connectionId: String(conn._id),
          name: acc.marketingName || acc.name || "Conta",
          number: acc.number || "",
          type: acc.type || "BANK",
          subtype: acc.subtype || "",
          balance: bal,
          syncEnabled: acc.syncEnabled !== false,
        });

        instMap.set(instName, group);
      }
    }

    creditCardsList.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));

    const pendingApprovalCount = await Transaction.countDocuments({
      familyId: req.familyId,
      approvalStatus: "pending",
    });

    const institutions = Array.from(instMap.values())
      .map((g) => ({
        ...g,
        sharePercent:
          totalBankBalance > 0
            ? round2((Math.max(g.totalBalance, 0) / totalBankBalance) * 100)
            : 0,
      }))
      .sort((a, b) => b.totalBalance - a.totalBalance || a.name.localeCompare(b.name));

    // 2. Investimentos agrupados por tipo (Renda Fixa, Renda Variável, Fundos, etc.)
    const rawInvestments = [];
    for (const conn of connections) {
      for (const inv of conn.investments || []) {
        rawInvestments.push({
          ...inv,
          institutionName:
            inv.institutionName ||
            pluggyService.inferInstitutionMeta(inv, conn.connectorName, conn.connectorColor).name,
          institutionColor:
            inv.institutionColor ||
            pluggyService.inferInstitutionMeta(inv, conn.connectorName, conn.connectorColor).color,
        });
      }
    }
    const totalInvestmentsBalance = round2(
      rawInvestments.reduce((acc, inv) => acc + Math.max(Number(inv.balance || 0), 0), 0)
    );
    const invGroupMap = new Map();
    for (const inv of rawInvestments) {
      const typeKey = INVESTMENT_GROUP_LABELS[inv.type] ? inv.type : "OTHER";
      const grp = invGroupMap.get(typeKey) || {
        type: typeKey,
        label: INVESTMENT_GROUP_LABELS[typeKey] || "Outros",
        totalBalance: 0,
        items: [],
      };
      const bal = round2(Number(inv.balance || 0));
      grp.totalBalance = round2(grp.totalBalance + bal);
      grp.items.push({
        id: inv.pluggyInvestmentId,
        name: inv.name || "Investimento",
        institutionName: inv.institutionName || "Instituição",
        institutionColor: inv.institutionColor || "#22c55e",
        type: typeKey,
        subtype: inv.subtype || typeKey,
        code: inv.code || "",
        balance: bal,
        amount: round2(Number(inv.amount || 0)),
        amountProfit: round2(Number(inv.amountProfit || 0)),
        annualRate: inv.annualRate ?? null,
        rate: inv.rate ?? null,
        rateType: inv.rateType || "",
        dueDate: inv.dueDate || null,
        sharePercent:
          totalInvestmentsBalance > 0
            ? round2((Math.max(bal, 0) / totalInvestmentsBalance) * 100)
            : 0,
      });
      invGroupMap.set(typeKey, grp);
    }
    const investmentGroups = Array.from(invGroupMap.values()).sort(
      (a, b) => b.totalBalance - a.totalBalance
    );

    // 3. Evolução do Saldo (12 meses terminando no mês selecionado)
    const snapshotMap = new Map();
    for (const conn of connections) {
      for (const snap of conn.balanceHistory || []) {
        if (!snap?.monthKey) continue;
        snapshotMap.set(
          snap.monthKey,
          round2((snapshotMap.get(snap.monthKey) || 0) + Number(snap.totalBalance || 0))
        );
      }
    }

    const monthlyNetMap = new Map();
    for (const tx of allTxs) {
      if (tx.status === "PENDING") continue;
      const dt = new Date(tx.date);
      if (Number.isNaN(dt.getTime())) continue;
      const mk = toMonthKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1);
      monthlyNetMap.set(mk, round2((monthlyNetMap.get(mk) || 0) + Number(tx.signedAmount || 0)));
    }

    const evolutionKeys = [];
    for (let i = -11; i <= 0; i++) {
      const ym = shiftYearMonth(year, month, i);
      evolutionKeys.push(toMonthKey(ym.year, ym.month));
    }

    const combinedCurrentBalance = round2(totalBankBalance + totalInvestmentsBalance);
    const evolutionPoints = Array(evolutionKeys.length).fill(null);
    let cursorBal = snapshotMap.has(evolutionKeys[evolutionKeys.length - 1])
      ? snapshotMap.get(evolutionKeys[evolutionKeys.length - 1])
      : combinedCurrentBalance;

    for (let idx = evolutionKeys.length - 1; idx >= 0; idx--) {
      const mk = evolutionKeys[idx];
      if (snapshotMap.has(mk)) {
        cursorBal = snapshotMap.get(mk);
      }
      evolutionPoints[idx] = {
        monthKey: mk,
        balance: round2(cursorBal),
      };
      const monthNet = monthlyNetMap.get(mk) || 0;
      cursorBal = round2(cursorBal - monthNet);
    }

    // 4. Transações do mês selecionado & mês anterior (mesma janela de dias)
    const isCurrentCalendarMonth =
      year === now.getUTCFullYear() && month === now.getUTCMonth() + 1;
    const comparisonCutoffDay = isCurrentCalendarMonth
      ? now.getUTCDate()
      : new Date(Date.UTC(year, month, 0)).getUTCDate();
    const prevYM = shiftYearMonth(year, month, -1);

    const monthTxs = [];
    const prevMonthSamePeriodTxs = [];

    for (const tx of allTxs) {
      const dt = new Date(tx.date);
      if (Number.isNaN(dt.getTime())) continue;
      const ty = dt.getUTCFullYear();
      const tm = dt.getUTCMonth() + 1;
      const td = dt.getUTCDate();

      if (tx.pluggyAccountId && !accountsFilterMap.has(tx.pluggyAccountId)) {
        accountsFilterMap.set(tx.pluggyAccountId, {
          id: tx.pluggyAccountId,
          label: tx.accountName || "Conta",
          institutionName: tx.institutionName || "Banco",
          type: tx.accountType || "BANK",
        });
      }

      if (ty === year && tm === month) {
        monthTxs.push(tx);
      } else if (ty === prevYM.year && tm === prevYM.month && td <= comparisonCutoffDay) {
        prevMonthSamePeriodTxs.push(tx);
      }
    }

    let monthInflow = 0;
    let monthOutflow = 0;
    const currCatMap = new Map();
    const prevCatMap = new Map();

    for (const tx of monthTxs) {
      const amt = round2(Number(tx.amount || 0));
      if (tx.type === "CREDIT") {
        monthInflow = round2(monthInflow + amt);
      } else {
        monthOutflow = round2(monthOutflow + amt);
        if (tx.status !== "PENDING") {
          const catLabel = tx.category || "Outros";
          currCatMap.set(catLabel, round2((currCatMap.get(catLabel) || 0) + amt));
        }
      }
    }

    for (const tx of prevMonthSamePeriodTxs) {
      if (tx.type !== "DEBIT" || tx.status === "PENDING") continue;
      const catLabel = tx.category || "Outros";
      prevCatMap.set(catLabel, round2((prevCatMap.get(catLabel) || 0) + Number(tx.amount || 0)));
    }

    const totalCurrCat = Array.from(currCatMap.values()).reduce((a, b) => a + b, 0);
    const topCategories = Array.from(currCatMap.entries())
      .map(([name, total]) => {
        const prevTotal = round2(prevCatMap.get(name) || 0);
        const variationPercent =
          prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
        return {
          name,
          total: round2(total),
          prevTotal,
          variationPercent,
          sharePercent: totalCurrCat > 0 ? round2((total / totalCurrCat) * 100) : 0,
        };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
      .map((item, idx) => ({
        ...item,
        color: CATEGORY_PALETTE[idx % CATEGORY_PALETTE.length],
      }));

    // 5. Maiores gastos do mês (top 5 débitos)
    const topExpenses = monthTxs
      .filter((tx) => tx.type === "DEBIT" && tx.status !== "PENDING")
      .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))
      .slice(0, 5)
      .map((tx) => ({
        id: tx.pluggyTransactionId || String(tx._id),
        description: tx.description,
        category: tx.category || "Outros",
        rawCategory: tx.rawCategory || "",
        accountName: tx.accountName || "Conta",
        institutionName: tx.institutionName || "Banco",
        date: tx.date,
        amount: round2(Number(tx.amount || 0)),
      }));

    // 6. Assinaturas e Recorrentes (auto-detectadas em >= 2 meses distintos)
    const merchantGroups = new Map();
    for (const tx of allTxs) {
      if (tx.type !== "DEBIT" || tx.status === "PENDING") continue;
      if (isTransferOrBillDescription(tx.description, tx.rawCategory)) continue;
      const key = normalizeMerchantKey(tx.description);
      if (!key || key.length < 3) continue;

      const dt = new Date(tx.date);
      if (Number.isNaN(dt.getTime())) continue;
      const mk = toMonthKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1);

      const entry = merchantGroups.get(key) || {
        key,
        description: tx.description,
        category: tx.category || "Serviços",
        accountName: tx.accountName || "Conta",
        months: new Set(),
        amounts: [],
        days: [],
        latestDate: dt,
        latestAmount: Number(tx.amount || 0),
      };
      entry.months.add(mk);
      entry.amounts.push(Number(tx.amount || 0));
      entry.days.push(dt.getUTCDate());
      if (dt > entry.latestDate) {
        entry.latestDate = dt;
        entry.latestAmount = Number(tx.amount || 0);
        entry.description = tx.description;
      }
      merchantGroups.set(key, entry);
    }

    const recurringItems = [];
    for (const entry of merchantGroups.values()) {
      if (entry.months.size < 2) continue;
      const avg = entry.amounts.reduce((a, b) => a + b, 0) / entry.amounts.length;
      if (avg <= 0) continue;
      const consistent = entry.amounts.every((v) => Math.abs(v - avg) / avg <= 0.22);
      if (!consistent) continue;

      const avgDay = Math.max(
        1,
        Math.min(28, Math.round(entry.days.reduce((a, b) => a + b, 0) / entry.days.length))
      );
      const nextMonthCandidate = new Date(Date.UTC(year, month - 1, avgDay, 12, 0, 0));
      const nextDate =
        nextMonthCandidate < now
          ? new Date(Date.UTC(year, month, avgDay, 12, 0, 0))
          : nextMonthCandidate;

      recurringItems.push({
        description: entry.description,
        category: entry.category,
        accountName: entry.accountName,
        amount: round2(entry.latestAmount),
        nextDate: nextDate.toISOString(),
        monthsActive: entry.months.size,
      });
    }
    recurringItems.sort((a, b) => b.amount - a.amount);
    const recurringMonthlyTotal = round2(
      recurringItems.reduce((acc, item) => acc + Number(item.amount || 0), 0)
    );

    // 7. Despesas Futuras (transações PENDING + futuras após hoje + parcelas futuras inferidas)
    const futureCatMap = new Map();
    let futureTotal = 0;
    let pendingCount = 0;

    for (const tx of allTxs) {
      if (tx.type !== "DEBIT") continue;
      const dt = new Date(tx.date);
      const isPendingOrFuture =
        tx.status === "PENDING" || (!Number.isNaN(dt.getTime()) && dt > selectedMonthEnd);
      if (!isPendingOrFuture) continue;

      const amt = round2(Number(tx.amount || 0));
      if (amt <= 0) continue;
      const cat = tx.category || "Outros";
      futureCatMap.set(cat, round2((futureCatMap.get(cat) || 0) + amt));
      futureTotal = round2(futureTotal + amt);
      pendingCount += 1;
    }

    const futureCategories = Array.from(futureCatMap.entries())
      .map(([name, total]) => ({
        name,
        total: round2(total),
        sharePercent: futureTotal > 0 ? round2((total / futureTotal) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
      .map((item, idx) => ({
        ...item,
        color: CATEGORY_PALETTE[(idx + 1) % CATEGORY_PALETTE.length],
      }));

    return res.json({
      period: {
        month,
        year,
        monthKey: toMonthKey(year, month),
      },
      bankAccounts: {
        totalBalance: totalBankBalance,
        totalCreditBalance,
        accountsCount: institutions.reduce((acc, g) => acc + g.bankAccountsCount, 0),
        institutions,
      },
      creditCards: {
        count: creditCardsList.length,
        totalInvoice: totalCreditBalance,
        totalLimit: totalCreditLimit,
        totalAvailable: totalCreditAvailable,
        cards: creditCardsList,
      },
      pendingApprovalCount,
      balanceEvolution: {
        currentTotal: evolutionPoints[evolutionPoints.length - 1]?.balance ?? combinedCurrentBalance,
        points: evolutionPoints,
      },
      topCategories,
      recurring: {
        monthlyTotal: recurringMonthlyTotal,
        items: recurringItems.slice(0, 8),
      },
      topExpenses,
      futureExpenses: {
        total: futureTotal,
        pendingCount,
        categories: futureCategories,
      },
      investments: {
        totalBalance: totalInvestmentsBalance,
        groups: investmentGroups,
      },
      transactions: {
        month,
        year,
        totalInflow: monthInflow,
        totalOutflow: monthOutflow,
        netBalance: round2(monthInflow - monthOutflow),
        count: monthTxs.length,
        accounts: Array.from(accountsFilterMap.values()),
        items: monthTxs.map((tx) => ({
          id: tx.pluggyTransactionId || String(tx._id),
          pluggyAccountId: tx.pluggyAccountId,
          accountName: tx.accountName || "Conta",
          accountType: tx.accountType || "BANK",
          sourceKind: tx.accountType === "CREDIT" ? "card" : "bank",
          institutionName: tx.institutionName || "Banco",
          institutionColor: tx.institutionColor || "#3b82f6",
          institutionImageUrl: tx.institutionImageUrl || "",
          description: tx.description,
          category: tx.category || "Outros",
          rawCategory: tx.rawCategory || "",
          amount: round2(Number(tx.amount || 0)),
          signedAmount: round2(Number(tx.signedAmount || 0)),
          type: tx.type,
          status: tx.status || "POSTED",
          date: tx.date,
          installmentNumber: tx.installmentNumber ?? null,
          totalInstallments: tx.totalInstallments ?? null,
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
};
