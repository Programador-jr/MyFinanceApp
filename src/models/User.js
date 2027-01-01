const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    trim: true,
    required: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required() {
      return !this.googleId;
    },
    default: null,
    select: false,
  },
  googleId: {
    type: String,
    default: undefined,
  },
  tokenVersion: {
    type: Number,
    default: 0,
  },
  familyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Family",
    default: null,
  },
  familyRole: {
    type: String,
    enum: ["owner", "admin", "member"],
    default: "member",
  },
  avatarUrl: {
    type: String,
    default: null,
  },
  emailVerified: {
    type: Boolean,
    default: false,
  },
  emailVerificationToken: {
    type: String,
    default: null,
    select: false,
  },
  emailVerificationExpires: {
    type: Date,
    default: null,
  },
  resetPasswordToken: {
    type: String,
    default: null,
    select: false,
  },
  resetPasswordExpires: {
    type: Date,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

UserSchema.index({ familyId: 1 });
UserSchema.index(
  { googleId: 1 },
  { unique: true, partialFilterExpression: { googleId: { $type: "string" } } }
);
UserSchema.index({ emailVerificationToken: 1 }, { sparse: true });
UserSchema.index({ resetPasswordToken: 1 }, { sparse: true });

module.exports = mongoose.model("User", UserSchema);
