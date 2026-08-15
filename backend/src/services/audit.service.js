const AuditLog = require("../models/audit-log.model");

const record = async ({ actor, action, resource, resourceId, metadata }) => {
  await AuditLog.create({
    actorId: actor?.id,
    actorName: actor?.name,
    action,
    resource,
    resourceId,
    metadata,
  });
};

const list = async ({ page = 1, limit = 20 } = {}) => {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
    AuditLog.countDocuments(),
  ]);
  return {
    items: items.map((item) => item.toJSON()),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

module.exports = { record, list };
