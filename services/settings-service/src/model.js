const mongoose = require("mongoose");

const projectSettingsSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, unique: true, index: true },
    siteName: { type: String, required: true, trim: true },
    logoUrl: { type: String, default: "", trim: true },
    faviconUrl: { type: String, default: "", trim: true },
    locales: { type: [String], default: ["vi", "en"] },
    defaultLocale: { type: String, default: "vi", trim: true },
    seo: {
      title: { type: String, default: "", trim: true },
      description: { type: String, default: "", trim: true },
      keywords: { type: [String], default: [] },
    },
    contact: {
      email: { type: String, default: "", trim: true },
      phone: { type: String, default: "", trim: true },
      address: { type: String, default: "", trim: true },
    },
    socialLinks: { type: Map, of: String, default: {} },
    features: { type: Map, of: Boolean, default: {} },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model("ProjectSettings", projectSettingsSchema);
