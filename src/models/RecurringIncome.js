const mongoose = require("mongoose");

const RecurringIncomeSchema = new mongoose.Schema({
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
    maxlength: 100,
  },
  amount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  category: {
    type: String,
    trim: true,
    default: "Salário",
    maxlength: 80,
  },
  frequency: {
    type: String,
    enum: ["monthly", "biweekly", "weekly", "annual"],
    default: "monthly",
  },
  dayOfMonth: {
    type: Number,
    min: 1,
    max: 31,
    default: 5,
  },
  nextReceiptDate: {
    type: Date,
    required: true,
  },
  lastReceivedAt: {
    type: Date,
    default: null,
  },
  receivedCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  active: {
    type: Boolean,
    default: true,
  },
  notes: {
    type: String,
    trim: true,
    default: "",
    maxlength: 300,
  },
  receiptHistory: [
    {
      receivedAt: {
        type: Date,
        required: true,
      },
      amount: {
        type: Number,
        required: true,
        min: 0.01,
      },
      transactionId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Transaction",
        default: null,
      },
      note: {
        type: String,
        trim: true,
        default: "",
      },
    },
  ],
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

RecurringIncomeSchema.index({ familyId: 1, active: 1, nextReceiptDate: 1 });

module.exports = mongoose.model("RecurringIncome", RecurringIncomeSchema);
