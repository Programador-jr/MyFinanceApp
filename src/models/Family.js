const mongoose = require("mongoose");

const PatrimonyItemSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  kind: {
    type: String,
    enum: ["cash", "asset", "adjustment"],
    default: "cash",
  },
  amount: {
    type: Number,
    required: true,
    default: 0,
  },
  includeInBalance: {
    type: Boolean,
    default: true,
  },
  notes: {
    type: String,
    trim: true,
    default: "",
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

const FamilySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },

  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  inviteCode: {
    type: String,
    required: true,
    unique: true,
    index: true,
  },

  financialSettings: {
    savingsGoalPercent: { type: Number, default: 20, min: 0, max: 100 },
    monthlySpendingLimit: { type: Number, default: 0, min: 0 },
    balanceConfig: {
      includeWalletTransactions: { type: Boolean, default: true },
      includeCash: { type: Boolean, default: true },
      includeAssets: { type: Boolean, default: false },
      includeBoxes: { type: Boolean, default: false },
      includeOpenFinance: { type: Boolean, default: false },
      excludedOpenFinanceAccountIds: { type: [String], default: [] },
      initialAdjustment: { type: Number, default: 0 },
    },
  },

  patrimonyItems: {
    type: [PatrimonyItemSchema],
    default: [],
  },

  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Family", FamilySchema);
