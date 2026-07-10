const { randomUUID } = require("crypto");
const mongoose = require("mongoose");

const passwordResetRequestSchema = new mongoose.Schema(
  {
    id: { type: String, default: () => `password-reset-${randomUUID()}`, unique: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    otpHash: { type: String, required: true },
    status: {
      type: String,
      enum: ["requested", "used", "expired"],
      default: "requested",
      index: true,
    },
    expiresAt: { type: Date, required: true, expires: 0 },
    sentAt: { type: Date, required: true, default: Date.now, index: true },
    attempts: { type: Number, default: 0 },
    requestedIp: String,
    userAgent: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("PasswordResetRequest", passwordResetRequestSchema);
