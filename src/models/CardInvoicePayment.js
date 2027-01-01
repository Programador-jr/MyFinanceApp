const mongoose = require("mongoose");

const CardInvoicePaymentSchema = new mongoose.Schema({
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
  cardId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "CreditCard",
    required: true,
  },
  year: {
    type: Number,
    required: true,
    min: 2000,
    max: 2100,
  },
  month: {
    type: Number,
    required: true,
    min: 1,
    max: 12,
  },
  amount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  paidAt: {
    type: Date,
    required: true,
  },
  transactionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Transaction",
    default: null,
  },
  source: {
    type: String,
    enum: ["manual", "open_finance", "open_finance_balance"],
    default: "manual",
  },
  externalId: {
    type: String,
    trim: true,
    default: "",
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

CardInvoicePaymentSchema.index(
  { familyId: 1, cardId: 1, year: 1, month: 1 },
  { unique: true }
);

module.exports = mongoose.model("CardInvoicePayment", CardInvoicePaymentSchema);
