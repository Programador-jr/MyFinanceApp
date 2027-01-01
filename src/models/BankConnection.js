const mongoose = require("mongoose");

const LinkedAccountSchema = new mongoose.Schema(
  {
    pluggyAccountId: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      trim: true,
      default: "Conta",
    },
    marketingName: {
      type: String,
      trim: true,
      default: "",
    },
    number: {
      type: String,
      trim: true,
      default: "",
    },
    type: {
      type: String,
      enum: ["BANK", "CREDIT", "OTHER"],
      default: "BANK",
    },
    subtype: {
      type: String,
      trim: true,
      default: "",
    },
    currencyCode: {
      type: String,
      trim: true,
      default: "BRL",
    },
    balance: {
      type: Number,
      default: 0,
    },
    creditLimit: {
      type: Number,
      default: null,
    },
    availableCreditLimit: {
      type: Number,
      default: null,
    },
    brand: {
      type: String,
      trim: true,
      default: "",
    },
    balanceCloseDate: {
      type: Date,
      default: null,
    },
    balanceDueDate: {
      type: Date,
      default: null,
    },
    syncEnabled: {
      type: Boolean,
      default: true,
    },
    linkedCardId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CreditCard",
      default: null,
    },
    institutionName: {
      type: String,
      trim: true,
      default: "",
    },
    institutionColor: {
      type: String,
      trim: true,
      default: "",
    },
    institutionImageUrl: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const LinkedInvestmentSchema = new mongoose.Schema(
  {
    pluggyInvestmentId: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      trim: true,
      default: "Investimento",
    },
    institutionName: {
      type: String,
      trim: true,
      default: "",
    },
    institutionColor: {
      type: String,
      trim: true,
      default: "",
    },
    type: {
      type: String,
      trim: true,
      default: "FIXED_INCOME",
    },
    subtype: {
      type: String,
      trim: true,
      default: "",
    },
    code: {
      type: String,
      trim: true,
      default: "",
    },
    currencyCode: {
      type: String,
      trim: true,
      default: "BRL",
    },
    balance: {
      type: Number,
      default: 0,
    },
    amount: {
      type: Number,
      default: 0,
    },
    amountProfit: {
      type: Number,
      default: 0,
    },
    annualRate: {
      type: Number,
      default: null,
    },
    rate: {
      type: Number,
      default: null,
    },
    rateType: {
      type: String,
      trim: true,
      default: "",
    },
    dueDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      trim: true,
      default: "ACTIVE",
    },
  },
  { _id: false }
);

const BalanceSnapshotSchema = new mongoose.Schema(
  {
    monthKey: {
      type: String,
      required: true,
      trim: true,
    },
    bankBalance: {
      type: Number,
      default: 0,
    },
    investmentBalance: {
      type: Number,
      default: 0,
    },
    totalBalance: {
      type: Number,
      default: 0,
    },
  },
  { _id: false }
);

const BankConnectionSchema = new mongoose.Schema({
  familyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Family",
    required: true,
    index: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  provider: {
    type: String,
    enum: ["pluggy"],
    default: "pluggy",
  },
  pluggyItemId: {
    type: String,
    required: true,
    trim: true,
  },
  connectorId: {
    type: Number,
    default: null,
  },
  connectorName: {
    type: String,
    trim: true,
    default: "Instituição Financeira",
  },
  connectorImageUrl: {
    type: String,
    trim: true,
    default: "",
  },
  connectorColor: {
    type: String,
    trim: true,
    default: "",
  },
  status: {
    type: String,
    trim: true,
    default: "UPDATING",
  },
  executionStatus: {
    type: String,
    trim: true,
    default: "",
  },
  lastError: {
    type: String,
    trim: true,
    default: "",
  },
  lastSyncAt: {
    type: Date,
    default: null,
  },
  lastPluggyUpdateAt: {
    type: Date,
    default: null,
  },
  lastWebhookAt: {
    type: Date,
    default: null,
  },
  lastWebhookEvent: {
    type: String,
    trim: true,
    default: "",
  },
  accounts: {
    type: [LinkedAccountSchema],
    default: [],
  },
  investments: {
    type: [LinkedInvestmentSchema],
    default: [],
  },
  balanceHistory: {
    type: [BalanceSnapshotSchema],
    default: [],
  },
  syncStats: {
    lastImportedCount: { type: Number, default: 0 },
    lastSkippedCount: { type: Number, default: 0 },
    lastCardPurchasesImported: { type: Number, default: 0 },
    totalSyncedTransactions: { type: Number, default: 0 },
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

BankConnectionSchema.index({ familyId: 1, pluggyItemId: 1 }, { unique: true });
BankConnectionSchema.index({ pluggyItemId: 1 });

module.exports = mongoose.model("BankConnection", BankConnectionSchema);
