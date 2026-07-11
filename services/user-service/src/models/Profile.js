const { randomUUID } = require("crypto");
const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema(
  {
    id: { type: String, default: () => randomUUID() },
    label: { type: String, trim: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    district: { type: String, trim: true },
    ward: { type: String, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: false }
);

const paymentMethodSchema = new mongoose.Schema(
  {
    id: { type: String, default: () => randomUUID() },
    type: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    provider: { type: String, trim: true },
    last4: { type: String, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: false }
);

const profileSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    email: { type: String, trim: true, lowercase: true },
    name: { type: String, trim: true },
    role: { type: String, trim: true },
    phone: { type: String, trim: true },
    avatar: { type: String, trim: true },
    locale: { type: String, trim: true },
    timezone: { type: String, trim: true },
    addresses: [addressSchema],
    favorites: [{ type: String, trim: true }],
    paymentMethods: [paymentMethodSchema],
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("Profile", profileSchema);
