const crypto = require("node:crypto");
const bcrypt = require("bcrypt");

const User = require("../models/User");
const Family = require("../models/Family");
const Category = require("../models/Category");
const Transaction = require("../models/Transaction");
const Budget = require("../models/Budget");
const Box = require("../models/Box");
const BoxTransaction = require("../models/BoxTransaction");
const Account = require("../models/Account");
const CreditCard = require("../models/CreditCard");
const CardPurchase = require("../models/CardPurchase");
const CardInvoicePayment = require("../models/CardInvoicePayment");
const RecurringIncome = require("../models/RecurringIncome");
const BankConnection = require("../models/BankConnection");
const OpenFinanceTransaction = require("../models/OpenFinanceTransaction");
const Notification = require("../models/Notification");

const DEV_DEMO_CREDENTIALS = {
  owner: {
    name: "Lucas Silva",
    email: "demo@myfinance.app",
    password: "DemoPass1",
  },
  member: {
    name: "Mariana Silva",
    email: "mariana@myfinance.app",
    password: "DemoPass1",
  },
};

function isDevDemoEnabled() {
  const env = String(process.env.NODE_ENV || "").trim().toLowerCase();
  if (env === "production") return false;
  return String(process.env.DEV_DEMO_MODE || "").trim() === "1";
}

function utcDate(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
}

function shiftMonth(year, month, delta) {
  const total = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12 + 1,
  };
}

async function seedDevDemoData() {
  if (!isDevDemoEnabled()) {
    throw new Error("seedDevDemoData só pode ser executado em modo development com DEV_DEMO_MODE=1");
  }

  const existingOwner = await User.findOne({ email: DEV_DEMO_CREDENTIALS.owner.email }).lean();
  if (existingOwner) {
    return { seeded: false, owner: existingOwner };
  }

  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const prev = shiftMonth(y, m, -1);

  const hashedPassword = await bcrypt.hash(DEV_DEMO_CREDENTIALS.owner.password, 10);

  const owner = await User.create({
    name: DEV_DEMO_CREDENTIALS.owner.name,
    email: DEV_DEMO_CREDENTIALS.owner.email,
    password: hashedPassword,
    familyRole: "owner",
    emailVerified: true,
    createdAt: utcDate(prev.year, prev.month, 2),
  });

  const family = await Family.create({
    name: "Família Silva",
    ownerId: owner._id,
    inviteCode: crypto.randomBytes(4).toString("hex").toUpperCase(),
    financialSettings: {
      savingsGoalPercent: 30,
      monthlySpendingLimit: 4000,
      balanceConfig: {
        includeWalletTransactions: true,
        includeCash: true,
        includeAssets: false,
        includeBoxes: false,
        includeOpenFinance: true,
        excludedOpenFinanceAccountIds: [],
        initialAdjustment: 0,
      },
    },
    patrimonyItems: [
      {
        name: "Dinheiro em espécie (carteira/cofre)",
        kind: "cash",
        amount: 450,
        includeInBalance: true,
        notes: "Reserva em notas",
      },
      {
        name: "Notebook MacBook Air",
        kind: "asset",
        amount: 6800,
        includeInBalance: true,
        notes: "Bem patrimonial (opcional no saldo)",
      },
    ],
  });

  owner.familyId = family._id;
  await owner.save();

  const member = await User.create({
    name: DEV_DEMO_CREDENTIALS.member.name,
    email: DEV_DEMO_CREDENTIALS.member.email,
    password: hashedPassword,
    familyId: family._id,
    familyRole: "admin",
    emailVerified: true,
    createdAt: utcDate(prev.year, prev.month, 3),
  });

  const categories = [
    { name: "Salário", type: "income", icon: "fa-money-bill-wave", color: "#10b981" },
    { name: "Freelance", type: "income", icon: "fa-laptop-code", color: "#06b6d4" },
    { name: "Alimentação", type: "expense", icon: "fa-utensils", color: "#f59e0b" },
    { name: "Moradia", type: "expense", icon: "fa-house", color: "#8b5cf6" },
    { name: "Transporte", type: "expense", icon: "fa-car", color: "#3b82f6" },
    { name: "Lazer", type: "expense", icon: "fa-film", color: "#ec4899" },
    { name: "Saúde", type: "expense", icon: "fa-heart-pulse", color: "#ef4444" },
    { name: "Crediário", type: "expense", icon: "fa-receipt", color: "#64748b" },
    { name: "Cartão de Crédito", type: "expense", icon: "fa-credit-card", color: "#6366f1" },
    { name: "Tecnologia", type: "expense", icon: "fa-microchip", color: "#14b8a6" },
    { name: "Viagem", type: "expense", icon: "fa-plane", color: "#0ea5e9" },
  ];
  await Category.insertMany(categories.map((c) => ({ ...c, familyId: family._id })));

  // Transactions across previous & current month for rich charts & comparisons
  await Transaction.insertMany([
    { familyId: family._id, userId: owner._id, type: "income", value: 6500, category: "Salário", group: "fixed", date: utcDate(prev.year, prev.month, 5), description: "Salário mensal" },
    { familyId: family._id, userId: member._id, type: "income", value: 1400, category: "Freelance", group: "variable", date: utcDate(prev.year, prev.month, 18), description: "Projeto identidade visual" },
    { familyId: family._id, userId: owner._id, type: "expense", value: 1850, category: "Moradia", group: "fixed", date: utcDate(prev.year, prev.month, 7), description: "Aluguel + condomínio" },
    { familyId: family._id, userId: member._id, type: "expense", value: 780, category: "Alimentação", group: "variable", date: utcDate(prev.year, prev.month, 11), description: "Supermercado do mês" },
    { familyId: family._id, userId: owner._id, type: "expense", value: 260, category: "Transporte", group: "variable", date: utcDate(prev.year, prev.month, 15), description: "Combustível e estacionamento" },
    { familyId: family._id, userId: member._id, type: "expense", value: 220, category: "Lazer", group: "planned", date: utcDate(prev.year, prev.month, 22), description: "Restaurante" },

    { familyId: family._id, userId: owner._id, type: "income", value: 6500, category: "Salário", group: "fixed", date: utcDate(y, m, 5), description: "Salário mensal" },
    { familyId: family._id, userId: owner._id, type: "expense", value: 1850, category: "Moradia", group: "fixed", date: utcDate(y, m, 7), description: "Aluguel + condomínio" },
    { familyId: family._id, userId: member._id, type: "expense", value: 890.5, category: "Alimentação", group: "variable", date: utcDate(y, m, 10), description: "Supermercado do mês" },
    { familyId: family._id, userId: owner._id, type: "expense", value: 195, category: "Transporte", group: "variable", date: utcDate(y, m, 11), description: "Combustível" },
    { familyId: family._id, userId: member._id, type: "expense", value: 340, category: "Lazer", group: "planned", date: utcDate(y, m, 12), description: "Cinema e jantar" },
    { familyId: family._id, userId: owner._id, type: "expense", value: 129.9, category: "Saúde", group: "unexpected", date: utcDate(y, m, 13), description: "Farmácia" },
  ]);

  // Budgets
  await Budget.insertMany([
    { familyId: family._id, category: "Alimentação", monthlyLimit: 1000, alertThreshold: 80 },
    { familyId: family._id, category: "Lazer", monthlyLimit: 300, alertThreshold: 80 },
    { familyId: family._id, category: "Moradia", monthlyLimit: 2200, alertThreshold: 80 },
    { familyId: family._id, category: "Transporte", monthlyLimit: 400, alertThreshold: 80 },
  ]);

  // Boxes (CDI) + detailed statement transactions
  const emergencyBox = await Box.create({
    familyId: family._id,
    name: "Reserva de Emergência",
    isEmergency: true,
    investmentType: "cdb_cdi",
    autoCdi: false,
    autoYieldToWallet: false,
    cdiAnnualRate: 13.15,
    cdiPercentage: 105,
    goalAmount: 15000,
    principalValue: 12450,
    currentValue: 12518.4,
    firstContributionAt: utcDate(prev.year, prev.month, 5),
    lastYieldAppliedAt: now,
  });

  await BoxTransaction.insertMany([
    { boxId: emergencyBox._id, familyId: family._id, userId: owner._id, type: "in", value: 11200, date: utcDate(prev.year, prev.month, 5) },
    { boxId: emergencyBox._id, familyId: family._id, userId: owner._id, type: "yield", value: 52.99, grossValue: 68.4, irRate: 0.225, irTax: 15.41, date: utcDate(y, m, 1) },
    { boxId: emergencyBox._id, familyId: family._id, userId: owner._id, type: "in", value: 1500, date: utcDate(y, m, 6) },
    { boxId: emergencyBox._id, familyId: family._id, userId: member._id, type: "out", value: 250, date: utcDate(y, m, 11) },
  ]);

  const travelBox = await Box.create({
    familyId: family._id,
    name: "Viagem Europa",
    isEmergency: false,
    investmentType: "lci_lca",
    autoCdi: false,
    autoYieldToWallet: false,
    cdiAnnualRate: 13.15,
    cdiPercentage: 93,
    irExempt: true,
    liquidityType: "d30",
    goalAmount: 15000,
    principalValue: 6800,
    currentValue: 6894.5,
    firstContributionAt: utcDate(prev.year, prev.month, 10),
    lastYieldAppliedAt: now,
  });

  await BoxTransaction.create({
    boxId: travelBox._id,
    familyId: family._id,
    userId: member._id,
    type: "in",
    value: 6800,
    date: utcDate(prev.year, prev.month, 10),
  });

  await Box.create({
    familyId: family._id,
    name: "Troca de Notebook",
    isEmergency: false,
    investmentType: "none",
    autoCdi: false,
    autoYieldToWallet: false,
    goalAmount: 7500,
    principalValue: 2400,
    currentValue: 2400,
    firstContributionAt: utcDate(y, m, 2),
    lastYieldAppliedAt: now,
  });

  // Accounts (fixed + installment)
  const inTwoDays = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  await Account.insertMany([
    {
      familyId: family._id,
      userId: owner._id,
      name: "Internet Fibra",
      accountType: "fixed",
      billingCycle: "monthly",
      isVariableAmount: false,
      subscriptionStatus: "active",
      recurringValue: 119.9,
      installmentValue: 119.9,
      installments: 1,
      firstDueDate: inTwoDays,
      nextDueDate: inTwoDays,
      category: "Moradia",
    },
    {
      familyId: family._id,
      userId: owner._id,
      name: "Energia Elétrica (CPFL)",
      accountType: "fixed",
      billingCycle: "monthly",
      isVariableAmount: true,
      subscriptionStatus: "active",
      recurringValue: 215.0,
      installmentValue: 215.0,
      installments: 1,
      firstDueDate: utcDate(prev.year, prev.month, 18),
      nextDueDate: utcDate(y, m, 18),
      lastPaymentAt: utcDate(prev.year, prev.month, 17),
      subscriptionPayments: 2,
      recurringPayments: [
        {
          periodKey: `${prev.year}-${String(prev.month).padStart(2, "0")}`,
          paidAt: utcDate(prev.year, prev.month, 17),
          expectedValue: 215,
          paidValue: 242.6,
          variation: 27.6,
          note: "Bandeira amarela",
        },
      ],
      category: "Moradia",
    },
    {
      familyId: family._id,
      userId: member._id,
      name: "Spotify Duo",
      accountType: "subscription",
      billingCycle: "monthly",
      subscriptionStatus: "active",
      recurringValue: 27.9,
      installmentValue: 27.9,
      installments: 1,
      firstDueDate: utcDate(prev.year, prev.month, 9),
      nextDueDate: utcDate(y, m, 9),
      lastPaymentAt: utcDate(prev.year, prev.month, 9),
      subscriptionPayments: 2,
      adjustmentHistory: [
        {
          changedAt: utcDate(prev.year, prev.month, 1),
          oldValue: 24.9,
          newValue: 27.9,
          note: "Reajuste anual do plano",
        },
      ],
      recurringPayments: [
        {
          periodKey: `${prev.year}-${String(prev.month).padStart(2, "0")}`,
          paidAt: utcDate(prev.year, prev.month, 9),
          expectedValue: 27.9,
          paidValue: 27.9,
          variation: 0,
        },
      ],
      category: "Lazer",
    },
    {
      familyId: family._id,
      userId: owner._id,
      name: "Gazin - Celular",
      accountType: "installment",
      billingCycle: "monthly",
      installmentValue: 218.95,
      downPayment: 222,
      installments: 11,
      paidInstallments: 4,
      paidInstallmentNumbers: [1, 2, 3, 4],
      firstDueDate: utcDate(shiftMonth(y, m, -4).year, shiftMonth(y, m, -4).month, 12),
      nextDueDate: utcDate(y, m, 12),
      category: "Crediário",
    },
  ]);

  // Credit Cards & Purchases
  const nuCard = await CreditCard.create({
    familyId: family._id,
    userId: owner._id,
    name: "Nubank Ultravioleta",
    brand: "mastercard",
    last4: "4821",
    color: "violet",
    limit: 8500,
    closingDay: 25,
    dueDay: 5,
    defaultCategory: "Cartão de Crédito",
    institutionName: "Nubank",
    institutionColor: "#820AD1",
  });

  const interCard = await CreditCard.create({
    familyId: family._id,
    userId: member._id,
    name: "Inter Black",
    brand: "mastercard",
    last4: "9104",
    color: "orange",
    limit: 12000,
    closingDay: 18,
    dueDay: 25,
    defaultCategory: "Cartão de Crédito",
    institutionName: "Inter",
    institutionColor: "#FF7A00",
  });

  await CardPurchase.insertMany([
    { familyId: family._id, userId: owner._id, cardId: nuCard._id, description: 'Monitor 27" 4K Dell', category: "Tecnologia", totalAmount: 2100, installments: 6, installmentAmount: 350, purchaseDate: utcDate(y, m, 3), firstBillingYear: y, firstBillingMonth: m },
    { familyId: family._id, userId: member._id, cardId: nuCard._id, description: "Supermercado Carrefour", category: "Alimentação", totalAmount: 486.9, installments: 1, installmentAmount: 486.9, purchaseDate: utcDate(y, m, 8), firstBillingYear: y, firstBillingMonth: m },
    { familyId: family._id, userId: owner._id, cardId: nuCard._id, description: "Passagens Aéreas LATAM", category: "Viagem", totalAmount: 1440, installments: 4, installmentAmount: 360, purchaseDate: utcDate(y, m, 4), firstBillingYear: y, firstBillingMonth: m },
    { familyId: family._id, userId: owner._id, cardId: nuCard._id, description: "Restaurante Outback", category: "Alimentação", totalAmount: 298.5, installments: 1, installmentAmount: 298.5, purchaseDate: utcDate(prev.year, prev.month, 12), firstBillingYear: prev.year, firstBillingMonth: prev.month },
    { familyId: family._id, userId: owner._id, cardId: interCard._id, description: "Amazon Prime & Cloud", category: "Tecnologia", totalAmount: 149.9, installments: 1, installmentAmount: 149.9, purchaseDate: utcDate(y, m, 2), firstBillingYear: y, firstBillingMonth: m },
  ]);

  await CardInvoicePayment.create({
    familyId: family._id,
    userId: owner._id,
    cardId: nuCard._id,
    year: prev.year,
    month: prev.month,
    amount: 298.5,
    paidAt: utcDate(prev.year, prev.month, 28),
    source: "open_finance",
    externalId: "pluggy:demo-auto-pay-prev",
  });

  // Recurring Incomes
  const inThreeDays = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  await RecurringIncome.insertMany([
    { familyId: family._id, userId: owner._id, name: "Salário CLT", amount: 6500, category: "Salário", frequency: "monthly", dayOfMonth: 5, nextReceiptDate: now, active: true, notes: "5º dia útil" },
    { familyId: family._id, userId: member._id, name: "Consultoria Design", amount: 1850, category: "Freelance", frequency: "monthly", dayOfMonth: inThreeDays.getUTCDate(), nextReceiptDate: inThreeDays, active: true, notes: "Contrato recorrente" },
  ]);

  // Sample Open Finance connections (Pluggy) with accounts, investments, balance history & ledger
  const histPoints = [];
  const sampleCurve = [5120, 5140, 5105, 5180, 5050, 5290, 5310, 5890, 5240, 4980, 4890, 4820.5];
  for (let i = -11; i <= 0; i++) {
    const ym = shiftMonth(y, m, i);
    const val = sampleCurve[i + 11];
    histPoints.push({
      monthKey: `${ym.year}-${String(ym.month).padStart(2, "0")}`,
      bankBalance: val,
      investmentBalance: 0,
      totalBalance: val,
    });
  }

  const demoConnNu = await BankConnection.create({
    familyId: family._id,
    userId: owner._id,
    provider: "pluggy",
    pluggyItemId: "demo-pluggy-item-nubank",
    connectorId: 212,
    connectorName: "Nubank",
    connectorColor: "820AD1",
    status: "UPDATED",
    executionStatus: "SUCCESS",
    lastSyncAt: now,
    accounts: [
      {
        pluggyAccountId: "demo-acc-nu-bank",
        name: "Conta Nu",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        number: "0001-984321",
        balance: 3420.5,
        syncEnabled: true,
        institutionName: "Nubank",
        institutionColor: "#820AD1",
      },
      {
        pluggyAccountId: "demo-acc-nu-credit",
        name: "Cartão Ultravioleta",
        type: "CREDIT",
        subtype: "CREDIT_CARD",
        number: "5482 **** **** 4821",
        balance: 1196.9,
        creditLimit: 8500,
        availableCreditLimit: 7303.1,
        brand: "MASTERCARD",
        syncEnabled: true,
        linkedCardId: nuCard._id,
        institutionName: "Nubank",
        institutionColor: "#820AD1",
      },
    ],
    investments: [
      {
        pluggyInvestmentId: "demo-inv-nu-cdb",
        name: "CDB LIQUIDEZ DIÁRIA — NU FINANCEIRA",
        institutionName: "Nubank",
        institutionColor: "#820AD1",
        type: "FIXED_INCOME",
        subtype: "CDB",
        balance: 4200,
        amount: 4000,
        amountProfit: 200,
        rate: 100,
        rateType: "CDI",
        annualRate: 13.15,
        status: "ACTIVE",
      },
    ],
    balanceHistory: histPoints,
    syncStats: { lastImportedCount: 14, lastSkippedCount: 2, lastCardPurchasesImported: 3, totalSyncedTransactions: 28 },
  });

  const demoConnPicPay = await BankConnection.create({
    familyId: family._id,
    userId: owner._id,
    provider: "pluggy",
    pluggyItemId: "demo-pluggy-item-picpay",
    connectorId: 245,
    connectorName: "PicPay",
    connectorColor: "21C25E",
    status: "UPDATED",
    executionStatus: "SUCCESS",
    lastSyncAt: now,
    accounts: [
      {
        pluggyAccountId: "demo-acc-picpay-bank",
        name: "PICPAY INSTITUIÇÃO DE PAGAMENTO S.A",
        type: "BANK",
        subtype: "CHECKING_ACCOUNT",
        number: "0001-331092",
        balance: 1400.0,
        syncEnabled: true,
        institutionName: "PicPay",
        institutionColor: "#21C25E",
      },
      {
        pluggyAccountId: "demo-acc-picpay-card",
        name: "PIC PAY MASTERCARD PLATINUM",
        type: "CREDIT",
        subtype: "CREDIT_CARD",
        number: "5162 **** **** 7740",
        balance: 412.8,
        creditLimit: 3200,
        availableCreditLimit: 2787.2,
        brand: "MASTERCARD",
        syncEnabled: true,
        institutionName: "PicPay",
        institutionColor: "#21C25E",
      },
    ],
    investments: [
      {
        pluggyInvestmentId: "demo-inv-picpay-cdb-1",
        name: "CDB — PICPAY BANK — BANCO MÚLTIPLO S.A.",
        institutionName: "PicPay",
        institutionColor: "#21C25E",
        type: "FIXED_INCOME",
        subtype: "CDB",
        balance: 1850.4,
        amount: 1800,
        amountProfit: 50.4,
        rate: 102,
        rateType: "CDI",
        annualRate: 13.41,
        status: "ACTIVE",
      },
    ],
    balanceHistory: [],
    syncStats: { lastImportedCount: 10, lastSkippedCount: 0, lastCardPurchasesImported: 4, totalSyncedTransactions: 14 },
  });

  const mkOfTx = (idx, conn, accId, accName, accType, instName, instColor, desc, cat, rawCat, amount, dir, dt, status = "POSTED", instNum = null, totInst = null) => ({
    familyId: family._id,
    bankConnectionId: conn._id,
    pluggyTransactionId: `demo-of-tx-${idx}`,
    pluggyAccountId: accId,
    accountName: accName,
    accountType: accType,
    institutionName: instName,
    institutionColor: instColor,
    description: desc,
    category: cat,
    rawCategory: rawCat,
    amount,
    signedAmount: dir === "CREDIT" ? amount : -amount,
    type: dir,
    status,
    date: dt,
    installmentNumber: instNum,
    totalInstallments: totInst,
  });

  const prev2 = shiftMonth(y, m, -2);
  const prev3 = shiftMonth(y, m, -3);
  const nextM = shiftMonth(y, m, 1);

  await OpenFinanceTransaction.insertMany([
    // Current month (day-grouped ledger + top categories + top expenses)
    mkOfTx(1, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "MERCADOLIVRE PARC 05/12 OSASCO BR", "Compras", "Shopping", 173.4, "DEBIT", utcDate(y, m, 14), "POSTED", 5, 12),
    mkOfTx(2, demoConnPicPay, "demo-acc-picpay-card", "PIC PAY MASTERCARD PLATINUM", "CREDIT", "PicPay", "#21C25E", "PARCELAMENTO TPARC 04/10", "Compras", "Shopping", 76.54, "DEBIT", utcDate(y, m, 10), "POSTED", 4, 10),
    mkOfTx(3, demoConnPicPay, "demo-acc-picpay-card", "PIC PAY MASTERCARD PLATINUM", "CREDIT", "PicPay", "#21C25E", "IOF DIÁRIO PARCELADO", "Impostos e Tarifas", "Tax on financial operations", 3.57, "DEBIT", utcDate(y, m, 10)),
    mkOfTx(4, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "CLAUDE SUBSCRIPTION 4152360599", "Serviços", "Digital services", 112.25, "DEBIT", utcDate(y, m, 8)),
    mkOfTx(5, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "SUPERMERCADO CARREFOUR EXPRESS", "Alimentação", "Groceries", 184.49, "DEBIT", utcDate(y, m, 8)),
    mkOfTx(6, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "POSTO PANORAMA COMBUSTÍVEIS", "Transporte", "Gas stations", 120.0, "DEBIT", utcDate(y, m, 6)),
    mkOfTx(7, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "GOOGLE ONE STORAGE BR", "Serviços", "Digital services", 43.99, "DEBIT", utcDate(y, m, 5)),
    mkOfTx(8, demoConnPicPay, "demo-acc-picpay-bank", "PICPAY INSTITUIÇÃO DE PAGAMENTO S.A", "BANK", "PicPay", "#21C25E", "Pagamento de fatura PicPay Card", "Transferências", "Transfers", 177.35, "DEBIT", utcDate(y, m, 4)),
    mkOfTx(9, demoConnPicPay, "demo-acc-picpay-bank", "PICPAY INSTITUIÇÃO DE PAGAMENTO S.A", "BANK", "PicPay", "#21C25E", "PIX recebido", "Transferências", "Same person transfer", 949.7, "CREDIT", utcDate(y, m, 4)),
    mkOfTx(10, demoConnPicPay, "demo-acc-picpay-card", "PIC PAY MASTERCARD PLATINUM", "CREDIT", "PicPay", "#21C25E", "PAGAMENTO DE FATURA", "Cartão de Crédito", "Credit card payment", 177.35, "CREDIT", utcDate(y, m, 4)),
    mkOfTx(11, demoConnNu, "demo-acc-nu-bank", "CONTA NU", "BANK", "Nubank", "#820AD1", "Pgto Mensalidade Internet Fibra", "Moradia", "Utilities", 99.9, "DEBIT", utcDate(y, m, 3)),
    mkOfTx(12, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "SPOTIFY DUO ASSINATURA", "Lazer", "Digital services", 27.9, "DEBIT", utcDate(y, m, 2)),

    // Previous month same-period entries (enables real MoM % variation badges & recurring detection!)
    mkOfTx(21, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "MERCADOLIVRE PARC 04/12 OSASCO BR", "Compras", "Shopping", 185.0, "DEBIT", utcDate(prev.year, prev.month, 10)),
    mkOfTx(22, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "CLAUDE SUBSCRIPTION 4152360599", "Serviços", "Digital services", 112.25, "DEBIT", utcDate(prev.year, prev.month, 8)),
    mkOfTx(23, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "SUPERMERCADO CARREFOUR EXPRESS", "Alimentação", "Groceries", 272.0, "DEBIT", utcDate(prev.year, prev.month, 7)),
    mkOfTx(24, demoConnPicPay, "demo-acc-picpay-bank", "PICPAY INSTITUIÇÃO DE PAGAMENTO S.A", "BANK", "PicPay", "#21C25E", "Pagamento de fatura PicPay Card", "Transferências", "Transfers", 177.35, "DEBIT", utcDate(prev.year, prev.month, 4)),
    mkOfTx(25, demoConnNu, "demo-acc-nu-bank", "CONTA NU", "BANK", "Nubank", "#820AD1", "Pgto Mensalidade Internet Fibra", "Moradia", "Utilities", 99.9, "DEBIT", utcDate(prev.year, prev.month, 3)),
    mkOfTx(26, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "SPOTIFY DUO ASSINATURA", "Lazer", "Digital services", 27.9, "DEBIT", utcDate(prev.year, prev.month, 2)),

    // Older months for recurring history depth ("há 4 meses")
    mkOfTx(31, demoConnNu, "demo-acc-nu-bank", "CONTA NU", "BANK", "Nubank", "#820AD1", "Pgto Mensalidade Internet Fibra", "Moradia", "Utilities", 99.9, "DEBIT", utcDate(prev2.year, prev2.month, 3)),
    mkOfTx(32, demoConnNu, "demo-acc-nu-bank", "CONTA NU", "BANK", "Nubank", "#820AD1", "Pgto Mensalidade Internet Fibra", "Moradia", "Utilities", 99.9, "DEBIT", utcDate(prev3.year, prev3.month, 3)),
    mkOfTx(33, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "SPOTIFY DUO ASSINATURA", "Lazer", "Digital services", 27.9, "DEBIT", utcDate(prev2.year, prev2.month, 2)),

    // Pending / Future expenses ("Despesas Futuras")
    mkOfTx(41, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "MONITOR DELL 4K PARC 02/06", "Compras", "Shopping", 983.19, "DEBIT", utcDate(nextM.year, nextM.month, 5), "PENDING", 2, 6),
    mkOfTx(42, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "CLAUDE SUBSCRIPTION PRÓX. CICLO", "Serviços", "Digital services", 156.24, "DEBIT", utcDate(nextM.year, nextM.month, 8), "PENDING"),
    mkOfTx(43, demoConnNu, "demo-acc-nu-credit", "CARTÃO ULTRAVIOLETA", "CREDIT", "Nubank", "#820AD1", "POSTO SHELL COMPRA PENDENTE", "Transporte", "Gas stations", 50.0, "DEBIT", utcDate(nextM.year, nextM.month, 2), "PENDING"),
    mkOfTx(44, demoConnPicPay, "demo-acc-picpay-card", "PIC PAY MASTERCARD PLATINUM", "CREDIT", "PicPay", "#21C25E", "MERCADO ASSAÍ PENDENTE", "Alimentação", "Groceries", 43.07, "DEBIT", utcDate(nextM.year, nextM.month, 3), "PENDING"),
  ]);

  // Synced BANK transactions inside user's Transaction collection (approved + pending category approval)
  await Transaction.insertMany([
    {
      familyId: family._id,
      userId: owner._id,
      type: "income",
      value: 949.7,
      category: "Transferências",
      group: "variable",
      date: utcDate(y, m, 4),
      description: "PIX recebido",
      externalId: "pluggy:demo-bank-tx-1",
      bankConnectionId: demoConnPicPay._id,
      pluggyAccountId: "demo-acc-picpay-bank",
      approvalStatus: "approved",
      institutionName: "PicPay",
      institutionColor: "#21C25E",
      accountName: "PICPAY INSTITUIÇÃO DE PAGAMENTO S.A",
    },
    {
      familyId: family._id,
      userId: owner._id,
      type: "expense",
      value: 99.9,
      category: "Moradia",
      group: "fixed",
      date: utcDate(y, m, 3),
      description: "Pgto Mensalidade Internet Fibra",
      externalId: "pluggy:demo-bank-tx-2",
      bankConnectionId: demoConnNu._id,
      pluggyAccountId: "demo-acc-nu-bank",
      approvalStatus: "approved",
      institutionName: "Nubank",
      institutionColor: "#820AD1",
      accountName: "Conta Nu",
    },
    {
      familyId: family._id,
      userId: owner._id,
      type: "expense",
      value: 145.0,
      category: "Sem categoria",
      group: "variable",
      date: utcDate(y, m, 11),
      description: "PIX ENVIADO CARLOS ALMEIDA",
      externalId: "pluggy:demo-bank-pending-1",
      bankConnectionId: demoConnNu._id,
      pluggyAccountId: "demo-acc-nu-bank",
      approvalStatus: "pending",
      suggestedCategory: "Outros",
      institutionName: "Nubank",
      institutionColor: "#820AD1",
      accountName: "Conta Nu",
    },
    {
      familyId: family._id,
      userId: owner._id,
      type: "income",
      value: 320.0,
      category: "Sem categoria",
      group: "variable",
      date: utcDate(y, m, 12),
      description: "TED RECEBIDA CLIENTE AVULSO",
      externalId: "pluggy:demo-bank-pending-2",
      bankConnectionId: demoConnPicPay._id,
      pluggyAccountId: "demo-acc-picpay-bank",
      approvalStatus: "pending",
      suggestedCategory: "Outras Entradas",
      institutionName: "PicPay",
      institutionColor: "#21C25E",
      accountName: "PICPAY INSTITUIÇÃO DE PAGAMENTO S.A",
    },
  ]);

  await Notification.create({
    userId: owner._id,
    familyId: family._id,
    type: "pending_transactions_approval",
    title: "2 lançamentos bancários aguardam categoria",
    message:
      "2 transações importadas do banco vieram sem categoria. Revise e aprove em Lançamentos para incluí-las no seu resumo.",
    meta: {
      count: 2,
      link: "transactions.html#pending",
    },
  });

  return { seeded: true, owner: owner.toObject(), member: member.toObject() };
}

module.exports = {
  DEV_DEMO_CREDENTIALS,
  isDevDemoEnabled,
  seedDevDemoData,
};
