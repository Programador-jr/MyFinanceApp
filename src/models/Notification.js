const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Family",
      required: true,
    },
    type: {
      type: String,
      enum: [
        "family_ownership_transferred",
        "family_owner_deleted",
        "pending_transactions_approval",
        "bill_due_soon",
        "bill_due_today",
        "bill_overdue",
        "invoice_due_soon",
        "invoice_due_today",
        "invoice_overdue",
        "budget_warning",
        "budget_exceeded",
        "monthly_limit_exceeded",
        "card_limit_high",
        "bank_connection_error",
        "system",
      ],
      default: "system",
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    read: {
      type: Boolean,
      default: false,
    },
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    // Identifica o alerta (ex.: "bill_overdue:<conta>:<data>") para que o mesmo
    // aviso não seja enviado duas vezes à mesma pessoa.
    dedupeKey: {
      type: String,
      trim: true,
      default: undefined,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });
notificationSchema.index(
  { userId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } }
);

module.exports = mongoose.model("Notification", notificationSchema);
