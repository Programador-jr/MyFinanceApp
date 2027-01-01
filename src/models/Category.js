const mongoose = require("mongoose");

const CategorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  type: {
    type: String,
    enum: ["income", "expense"],
    required: true,
  },
  icon: {
    type: String,
    trim: true,
    default: "fa-tag",
  },
  color: {
    type: String,
    trim: true,
    default: "#3b82f6",
  },
  isFixed: {
    type: Boolean,
    default: false,
  },
  familyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Family",
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

CategorySchema.index({ familyId: 1, type: 1, name: 1 });
CategorySchema.index({ isFixed: 1, name: 1 });

module.exports = mongoose.model("Category", CategorySchema);
