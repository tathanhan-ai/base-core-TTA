const express = require("express");
const mongoose = require("mongoose");
const { z } = require("zod");
const {
  AppError,
  asyncHandler,
  authenticateJwt,
  getPagination,
  paginationQuerySchema,
  requireInternalService,
  requireRoles,
  toPaginatedResponse,
  validateRequest,
} = require("@internal/backend-core");
const { AuditLog, Role, UserRole } = require("./models");

const router = express.Router();
const admin = [authenticateJwt, requireRoles("admin", "super_admin")];
const key = z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/).toLowerCase();
const id = z.string().trim().min(1).max(160);
const keyParams = z.object({ key }).strict();
const userParams = z.object({ userId: id }).strict();
const roleBody = z.object({
  key,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  permissionKeys: z.array(id).max(500).default([]),
  system: z.boolean().optional(),
}).strict();
const roleUpdate = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    permissionKeys: z.array(id).max(500).optional(),
    system: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field is required");
const assignmentBody = z.object({ roles: z.array(key).max(100) }).strict();
const checkBody = z.object({ permission: id }).strict();
const auditBody = z.object({
  actorId: id,
  action: id,
  resource: id,
  resourceId: id.optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  requestId: id.optional(),
  ip: z.string().trim().max(120).optional(),
}).strict();
const auditQuery = paginationQuerySchema.extend({
  actorId: id.optional(), action: id.optional(), resource: id.optional(),
  resourceId: id.optional(), requestId: id.optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
}).strict();

const actorId = (req) => String(req.auth?.id || "");
const serializeRole = (role) => ({
  id: role.id,
  key: role.key,
  name: role.name,
  description: role.description,
  permissionKeys: role.permissionKeys || [],
  system: Boolean(role.system),
});
const serializeAudit = (log) => ({
  id: log.id,
  actorId: log.actorId,
  action: log.action,
  resource: log.resource,
  resourceId: log.resourceId,
  metadata: log.metadata,
  requestId: log.requestId,
  ip: log.ip,
  createdAt: log.createdAt,
});
const findAccess = async (userId) => {
  const assignment = await UserRole.findOne({ userId }).lean();
  const roles = assignment?.roleKeys?.length
    ? await Role.find({ key: { $in: assignment.roleKeys } }).lean()
    : [];
  return { roles, permissionKeys: [...new Set(roles.flatMap((role) => role.permissionKeys))] };
};
const auditRecord = (req, action, resource, resourceId, metadata = {}) => ({
  actorId: actorId(req), action, resource, resourceId, metadata,
  requestId: req.get("x-request-id") || undefined, ip: req.ip,
});
const withTransaction = async (work) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } finally {
    await session.endSession();
  }
};
const preventSystemRoleChange = (req, _res, next) => {
  const explicitlySetSystem = Object.prototype.hasOwnProperty.call(req.body, "system");
  if (explicitlySetSystem && req.auth.role !== "super_admin") {
    return next(new AppError("Only super admins can manage system roles", 403, "SYSTEM_ROLE_FORBIDDEN"));
  }
  next();
};

router.get("/", (_req, res) => res.json({ service: "rbac-audit-service", namespaces: ["/rbac", "/audit", "/internal/audit"] }));
router.get("/manifest", (_req, res) => res.json({
  service: "rbac-audit-service",
  owns: ["Role", "UserRole", "AuditLog"],
  model: "Role.permissionKeys",
  namespaces: ["/rbac", "/audit", "/internal/audit"],
}));

router.get("/rbac/roles", ...admin, asyncHandler(async (_req, res) => res.json((await Role.find().sort({ key: 1 }).lean()).map(serializeRole))));
router.get("/rbac/roles/:key", ...admin, validateRequest({ params: keyParams }), asyncHandler(async (req, res) => {
  const role = await Role.findOne({ key: req.validated.params.key }).lean();
  if (!role) throw new AppError("Role not found", 404);
  res.json(serializeRole(role));
}));
router.post("/rbac/roles", ...admin, validateRequest({ body: roleBody }), preventSystemRoleChange, asyncHandler(async (req, res) => {
  const role = await withTransaction(async (session) => {
    if (await Role.exists({ key: req.body.key }).session(session)) {
      throw new AppError("Role key already exists", 409, "ROLE_EXISTS");
    }
    const [created] = await Role.create([req.validated.body], { session });
    await AuditLog.create([auditRecord(req, "role.create", "role", created.key, { role: created.toObject() })], { session });
    return created;
  });
  res.status(201).json(serializeRole(role));
}));
router.put("/rbac/roles/:key", ...admin, validateRequest({ params: keyParams, body: roleUpdate }), preventSystemRoleChange, asyncHandler(async (req, res) => {
  const role = await withTransaction(async (session) => {
    const updated = await Role.findOneAndUpdate(
      { key: req.validated.params.key }, req.validated.body,
      { returnDocument: "after", runValidators: true, session }
    ).lean();
    if (!updated) throw new AppError("Role not found", 404);
    await AuditLog.create([auditRecord(req, "role.update", "role", updated.key, req.validated.body)], { session });
    return updated;
  });
  res.json(serializeRole(role));
}));
router.delete("/rbac/roles/:key", ...admin, validateRequest({ params: keyParams }), asyncHandler(async (req, res) => {
  await withTransaction(async (session) => {
    const role = await Role.findOne({ key: req.validated.params.key }).session(session);
    if (!role) throw new AppError("Role not found", 404);
    if (role.system) throw new AppError("System roles cannot be deleted", 409);
    await UserRole.updateMany({ roleKeys: role.key }, { $pull: { roleKeys: role.key } }, { session });
    await role.deleteOne({ session });
    await AuditLog.create([auditRecord(req, "role.delete", "role", role.key)], { session });
  });
  res.status(204).end();
}));

router.get("/rbac/me/roles", authenticateJwt, asyncHandler(async (req, res) => res.json((await findAccess(actorId(req))).roles.map(serializeRole))));
router.get("/rbac/me/permissions", authenticateJwt, asyncHandler(async (req, res) => {
  const access = await findAccess(actorId(req));
  res.json({ userId: actorId(req), roles: access.roles.map((role) => role.key), permissionKeys: access.permissionKeys });
}));
router.post("/rbac/me/check", authenticateJwt, validateRequest({ body: checkBody }), asyncHandler(async (req, res) => {
  const access = await findAccess(actorId(req));
  res.json({
    userId: actorId(req),
    roles: access.roles.map((role) => role.key),
    permissionKeys: access.permissionKeys,
    permission: req.body.permission,
    allowed: access.permissionKeys.includes(req.body.permission),
  });
}));
router.get("/rbac/users/:userId/roles", ...admin, validateRequest({ params: userParams }), asyncHandler(async (req, res) => {
  const access = await findAccess(req.validated.params.userId);
  res.json({ userId: req.validated.params.userId, roles: access.roles.map((role) => role.key), permissionKeys: access.permissionKeys });
}));
router.put("/rbac/users/:userId/roles", ...admin, validateRequest({ params: userParams, body: assignmentBody }), asyncHandler(async (req, res) => {
  const { userId } = req.validated.params;
  const roleKeys = [...new Set(req.validated.body.roles)];
  const assignment = await withTransaction(async (session) => {
    const count = await Role.countDocuments({ key: { $in: roleKeys } }).session(session);
    if (count !== roleKeys.length) throw new AppError("One or more roles do not exist", 400);
    const updated = await UserRole.findOneAndUpdate(
      { userId }, { roleKeys, assignedBy: actorId(req) },
      { upsert: true, returnDocument: "after", runValidators: true, session }
    ).lean();
    await AuditLog.create([auditRecord(req, "user_roles.set", "user", userId, { roleKeys: updated.roleKeys })], { session });
    return updated;
  });
  const access = await findAccess(userId);
  res.json({ userId, roles: access.roles.map((role) => role.key), permissionKeys: access.permissionKeys });
}));

router.post("/internal/audit", requireInternalService, validateRequest({ body: auditBody }), asyncHandler(async (req, res) => {
  res.status(201).json(await AuditLog.create(req.validated.body));
}));
router.get("/audit/logs", ...admin, validateRequest({ query: auditQuery }), asyncHandler(async (req, res) => {
  const query = req.validated.query;
  const filter = Object.fromEntries(["actorId", "action", "resource", "resourceId", "requestId"].flatMap((field) => query[field] ? [[field, query[field]]] : []));
  if (query.from || query.to) filter.createdAt = { ...(query.from && { $gte: query.from }), ...(query.to && { $lte: query.to }) };
  const { page, limit, skip } = getPagination(query);
  const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), AuditLog.countDocuments(filter)]);
  res.json(toPaginatedResponse(items.map(serializeAudit), { page, limit }, total));
}));

module.exports = router;
