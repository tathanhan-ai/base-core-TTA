const { randomUUID } = require("crypto");
const mongoose = require("mongoose");

const refreshTokenSchema = new mongoose.Schema(
  {
    id: { type: String, default: () => `refresh-${randomUUID()}`, unique: true },
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, expires: 0 },
    revokedAt: Date,
    replacedByTokenHash: String,
    userAgent: String,
    ip: String,
  },
  { timestamps: true }
);

module.exports = mongoose.model("RefreshToken", refreshTokenSchema);
