const mongoose = require("mongoose");

const CardPurchaseSchema = new mongoose.Schema({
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
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 160,
  },
  category: {
    type: String,
    trim: true,
    default: "Cartão de Crédito",
    maxlength: 80,
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  installments: {
    type: Number,
    required: true,
    min: 1,
    max: 48,
    default: 1,
  },
  installmentAmount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  purchaseDate: {
    type: Date,
    required: true,
  },
  firstBillingYear: {
    type: Number,
    required: true,
    min: 2000,
    max: 2100,
  },
  firstBillingMonth: {
    type: Number,
    required: true,
    min: 1,
    max: 12,
  },
  notes: {
    type: String,
    trim: true,
    default: "",
    maxlength: 300,
  },
  externalId: {
    type: String,
    trim: true,
    default: undefined,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

CardPurchaseSchema.index({ familyId: 1, cardId: 1, purchaseDate: -1 });
CardPurchaseSchema.index({ familyId: 1, firstBillingYear: 1, firstBillingMonth: 1 });
CardPurchaseSchema.index(
  { familyId: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: "string" } } }
);

module.exports = mongoose.model("CardPurchase", CardPurchaseSchema);
