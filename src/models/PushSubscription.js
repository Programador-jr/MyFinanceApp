const mongoose = require("mongoose");

// Assinatura Web Push de um aparelho/navegador. Uma pessoa pode ter várias.
const pushSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    endpoint: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    keys: {
      p256dh: { type: String, required: true, trim: true, maxlength: 200 },
      auth: { type: String, required: true, trim: true, maxlength: 100 },
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    lastSuccessAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true });

module.exports = mongoose.model("PushSubscription", pushSubscriptionSchema);
