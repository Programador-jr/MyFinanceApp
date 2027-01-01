const mongoose = require("mongoose");

const BoxSchema = new mongoose.Schema({
  familyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Family",
    required: true,
  },
  name: { type: String, trim: true, required: true },
  currentValue: { type: Number, default: 0, min: 0 },
  principalValue: { type: Number, default: 0, min: 0 },
  goalAmount: { type: Number, default: 0, min: 0 },
  firstContributionAt: { type: Date, default: null },
  isEmergency: { type: Boolean, default: false },
  investmentType: {
    type: String,
    enum: [
      "none",
      "cdb_cdi",
      "lci_lca",
      "tesouro_selic",
      "poupanca",
      "prefixado",
      "ipca_plus",
      "renda_variavel",
    ],
    default: "none",
  },
  autoCdi: { type: Boolean, default: false },
  autoYieldToWallet: { type: Boolean, default: true },
  cdiAnnualRate: { type: Number, default: 0, min: 0 },
  cdiPercentage: { type: Number, default: 0, min: 0 },
  ipcaAnnualRate: { type: Number, default: 4.5, min: 0 },
  spreadAnnualRate: { type: Number, default: 0, min: -10 },
  customAnnualRate: { type: Number, default: 0, min: 0 },
  liquidityType: {
    type: String,
    enum: ["daily", "d1", "d30", "maturity"],
    default: "daily",
  },
  irExempt: { type: Boolean, default: false },
  // Legacy fields kept for backward-compatibility in old documents/payloads.
  investmentLabel: { type: String, default: "", trim: true },
  yieldMonthlyRate: { type: Number, default: 0 },
  benchmarkAnnualRate: { type: Number, default: 0 },
  yieldPercentage: { type: Number, default: 0 },
  fixedAnnualRate: { type: Number, default: 0 },
  lastYieldAppliedAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  createdAt: { type: Date, default: Date.now },
});

BoxSchema.index({ familyId: 1, createdAt: -1 });

module.exports = mongoose.model("Box", BoxSchema);
