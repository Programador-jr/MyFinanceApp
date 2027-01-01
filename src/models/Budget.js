const mongoose = require("mongoose");

const BudgetSchema = new mongoose.Schema({
  familyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Family",
    required: true,
  },
  category: {
    type: String,
    required: true,
    trim: true,
  },
  monthlyLimit: {
    type: Number,
    required: true,
    min: 0.01,
  },
  alertThreshold: {
    type: Number,
    default: 80,
    min: 10,
    max: 100,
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

BudgetSchema.index({ familyId: 1, category: 1 }, { unique: true });

module.exports = mongoose.model("Budget", BudgetSchema);
