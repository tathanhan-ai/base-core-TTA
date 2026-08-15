const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema(
  {
    label: String,
    name: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    detailAddress: String,
    city: { type: String, required: true },
    district: { type: String, required: true },
    ward: { type: String, required: true },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: false },
);

const paymentMethodSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    label: { type: String, required: true },
    provider: String,
    last4: String,
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    phone: { type: String, trim: true },
    avatar: String,
    role: { type: String, enum: ["customer", "admin", "super_admin"], default: "customer" },
    status: { type: String, enum: ["active", "locked", "disabled"], default: "active" },
    tokenVersion: { type: Number, default: 0 },
    locale: { type: String, default: "vi" },
    timezone: String,
    addresses: [addressSchema],
    favoriteProductIds: [String],
    paymentMethods: [paymentMethodSchema],
    resetOtpHash: String,
    resetOtpExpiresAt: Date,
  },
  { timestamps: true },
);

userSchema.set("toJSON", {
  virtuals: true,
  versionKey: false,
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.passwordHash;
    delete ret.tokenVersion;
    delete ret.resetOtpHash;
    delete ret.resetOtpExpiresAt;
    return ret;
  },
});

module.exports = mongoose.model("User", userSchema);
