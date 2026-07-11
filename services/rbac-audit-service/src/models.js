const { randomUUID } = require("crypto");
const mongoose = require("mongoose");

const Role = mongoose.model("Role", new mongoose.Schema({
  id: { type: String, default: () => `role-${randomUUID()}`, unique: true },
  key: { type: String, required: true, unique: true, trim: true, lowercase: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: "", trim: true },
  permissionKeys: { type: [String], default: [] },
  system: { type: Boolean, default: false },
}, { timestamps: true }));

const userRoleSchema = new mongoose.Schema({
  id: { type: String, default: () => `user-role-${randomUUID()}`, unique: true },
  userId: { type: String, required: true, unique: true, index: true },
  roleKeys: { type: [String], default: [] },
  assignedBy: String,
}, { timestamps: true });
const UserRole = mongoose.model("UserRole", userRoleSchema);

const auditSchema = new mongoose.Schema({
  id: { type: String, default: () => `audit-${randomUUID()}`, unique: true },
  actorId: { type: String, required: true, index: true },
  action: { type: String, required: true, index: true },
  resource: { type: String, required: true, index: true },
  resourceId: String,
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  requestId: { type: String, index: true },
  ip: String,
}, { timestamps: true });
auditSchema.index({ createdAt: -1 });
const AuditLog = mongoose.model("AuditLog", auditSchema);

module.exports = { AuditLog, Role, UserRole };
