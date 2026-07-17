const { randomUUID } = require("crypto");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    id: { type: String, default: () => `user-${randomUUID()}`, unique: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    avatar: { type: String, trim: true },
    password: { type: String, required: true, minlength: 6, select: false },
    role: {
      type: String,
      default: () => process.env.DEFAULT_USER_ROLE || "customer",
      trim: true,
    },
    status: {
      type: String,
      enum: ["active", "locked", "disabled"],
      default: "active",
      index: true,
    },
    projectIds: { type: [String], default: [] },
    tokenVersion: { type: Number, default: 0, min: 0, select: false },
  },
  { timestamps: true }
);

userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password")) {
    return;
  }

  const rounds = Math.min(15, Math.max(10, Number(process.env.BCRYPT_ROUNDS) || 12));
  this.password = await bcrypt.hash(this.password, rounds);
});

userSchema.methods.matchPassword = function matchPassword(password) {
  return bcrypt.compare(password, this.password);
};

module.exports = mongoose.model("AuthUser", userSchema);
