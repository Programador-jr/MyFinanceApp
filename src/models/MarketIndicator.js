const mongoose = require("mongoose");

const MarketIndicatorSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  provider: {
    type: String,
    default: "bcb_sgs",
  },
  seriesCode: {
    type: String,
    default: "12",
  },
  referenceDate: {
    type: String,
    default: null,
  },
  dailyRatePercent: {
    type: Number,
    required: true,
  },
  annualRatePercent: {
    type: Number,
    required: true,
  },
  fetchedAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("MarketIndicator", MarketIndicatorSchema);
