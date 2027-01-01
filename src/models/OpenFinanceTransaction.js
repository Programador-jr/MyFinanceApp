const mongoose = require("mongoose");

const OpenFinanceTransactionSchema = new mongoose.Schema(
  {
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Family",
      required: true,
      index: true,
    },
    bankConnectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "BankConnection",
      required: true,
      index: true,
    },
    pluggyTransactionId: {
      type: String,
      required: true,
      trim: true,
    },
    pluggyAccountId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    accountName: {
      type: String,
      trim: true,
      default: "Conta",
    },
    accountType: {
      type: String,
      enum: ["BANK", "CREDIT", "OTHER"],
      default: "BANK",
    },
    institutionName: {
      type: String,
      trim: true,
      default: "Banco",
    },
    institutionImageUrl: {
      type: String,
      trim: true,
      default: "",
    },
    institutionColor: {
      type: String,
      trim: true,
      default: "",
    },
    description: {
      type: String,
      trim: true,
      default: "Transação",
      maxlength: 300,
    },
    category: {
      type: String,
      trim: true,
      default: "Outros",
      maxlength: 80,
    },
    rawCategory: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    signedAmount: {
      type: Number,
      required: true,
    },
    type: {
      type: String,
      enum: ["CREDIT", "DEBIT"],
      required: true,
    },
    status: {
      type: String,
      enum: ["POSTED", "PENDING"],
      default: "POSTED",
    },
    date: {
      type: Date,
      required: true,
    },
    installmentNumber: {
      type: Number,
      default: null,
    },
    totalInstallments: {
      type: Number,
      default: null,
    },
    currencyCode: {
      type: String,
      trim: true,
      default: "BRL",
    },
  },
  { timestamps: true }
);

OpenFinanceTransactionSchema.index(
  { familyId: 1, pluggyTransactionId: 1 },
  { unique: true }
);
OpenFinanceTransactionSchema.index({ familyId: 1, date: -1 });
OpenFinanceTransactionSchema.index({ familyId: 1, status: 1, date: -1 });

module.exports = mongoose.model("OpenFinanceTransaction", OpenFinanceTransactionSchema);
