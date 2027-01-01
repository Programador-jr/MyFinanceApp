const mongoose = require("mongoose");

const TransactionSchema = new mongoose.Schema({
  familyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Family",
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  type: {
    type: String,
    enum: ["income", "expense"],
    required: true,
  },
  value: {
    type: Number,
    required: true,
    min: 0.01,
  },
  category: {
    type: String,
    required: true,
    trim: true,
  },
  group: {
    type: String,
    enum: ["fixed", "variable", "planned", "unexpected"],
    default: "variable",
  },
  date: {
    type: Date,
    required: true,
  },
  description: {
    type: String,
    trim: true,
    default: "",
  },
  accountId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Account",
    default: null,
  },
  boxId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Box",
    default: null,
  },
  cardId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "CreditCard",
    default: null,
  },
  recurringIncomeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "RecurringIncome",
    default: null,
  },
  externalId: {
    type: String,
    trim: true,
    default: undefined,
  },
  bankConnectionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BankConnection",
    default: null,
  },
  pluggyAccountId: {
    type: String,
    trim: true,
    default: null,
  },
  approvalStatus: {
    type: String,
    enum: ["approved", "pending"],
    default: "approved",
  },
  suggestedCategory: {
    type: String,
    trim: true,
    default: "",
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
  accountName: {
    type: String,
    trim: true,
    default: "",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

TransactionSchema.index({ familyId: 1, date: -1 });
TransactionSchema.index({ familyId: 1, approvalStatus: 1, date: -1 });
TransactionSchema.index({ familyId: 1, type: 1, date: -1 });
TransactionSchema.index({ familyId: 1, category: 1 });
TransactionSchema.index({ familyId: 1, accountId: 1 }, { sparse: true });
TransactionSchema.index({ familyId: 1, cardId: 1 }, { sparse: true });
TransactionSchema.index({ familyId: 1, recurringIncomeId: 1 }, { sparse: true });
TransactionSchema.index(
  { familyId: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: "string" } } }
);

module.exports = mongoose.model("Transaction", TransactionSchema);
