const mongoose = require("mongoose");

const CreditCardSchema = new mongoose.Schema({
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
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
  },
  brand: {
    type: String,
    enum: ["visa", "mastercard", "elo", "amex", "hipercard", "outro"],
    default: "mastercard",
  },
  last4: {
    type: String,
    trim: true,
    default: "",
    maxlength: 4,
  },
  color: {
    type: String,
    enum: ["graphite", "indigo", "emerald", "amber", "crimson", "violet", "purple", "orange", "orange-blue", "black", "platinum", "gold", "carbon", "red", "yellow", "blue", "green", "sky"],
    default: "graphite",
  },
  limit: {
    type: Number,
    required: true,
    min: 0.01,
  },
  closingDay: {
    type: Number,
    required: true,
    min: 1,
    max: 28,
  },
  dueDay: {
    type: Number,
    required: true,
    min: 1,
    max: 28,
  },
  defaultCategory: {
    type: String,
    trim: true,
    default: "Cartão de Crédito",
    maxlength: 80,
  },
  bankConnectionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "BankConnection",
    default: null,
  },
  pluggyAccountId: {
    type: String,
    trim: true,
    default: undefined,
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
  syncedBalance: {
    type: Number,
    default: null,
  },
  syncedAvailableLimit: {
    type: Number,
    default: null,
  },
  lastSyncedAt: {
    type: Date,
    default: null,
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

CreditCardSchema.index({ familyId: 1, createdAt: -1 });
CreditCardSchema.index(
  { familyId: 1, pluggyAccountId: 1 },
  { unique: true, partialFilterExpression: { pluggyAccountId: { $type: "string" } } }
);

module.exports = mongoose.model("CreditCard", CreditCardSchema);
