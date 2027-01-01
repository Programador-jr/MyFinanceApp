const mongoose = require("mongoose");

const BoxTransactionSchema = new mongoose.Schema({
  boxId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Box",
    required: true,
  },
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
  type: { type: String, enum: ["in", "out", "yield"], required: true },
  value: { type: Number, required: true, min: 0 },
  grossValue: { type: Number, default: null },
  netValue: { type: Number, default: null },
  irRate: { type: Number, default: null },
  irTax: { type: Number, default: null },
  yieldDateKey: { type: String, default: null },
  date: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});

BoxTransactionSchema.index({ boxId: 1, date: -1 });
BoxTransactionSchema.index({ familyId: 1, date: -1 });
BoxTransactionSchema.index(
  { boxId: 1, type: 1, yieldDateKey: 1 },
  {
    unique: true,
    partialFilterExpression: { type: "yield", yieldDateKey: { $type: "string" } },
  }
);

module.exports = mongoose.model("BoxTransaction", BoxTransactionSchema);
