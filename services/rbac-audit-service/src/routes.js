const express = require("express");

const router = express.Router();

const manifest = {
  service: "rbac-audit-service",
  owns: ["Role", "UserRole", "RolePermission", "AuditLog"],
  plannedEndpoints: [
    "GET /roles",
    "POST /roles",
    "PUT /roles/:id",
    "GET /user-roles",
    "POST /user-roles",
    "PUT /user-roles/:id",
    "GET /role-permissions",
    "POST /role-permissions",
    "PUT /role-permissions/:id",
    "GET /audit-logs",
    "POST /audit-logs/internal",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/rbacController.js",
    "angiagreen_backend/controllers/auditController.js",
    "angiagreen_backend/routes/rbacRoutes.js",
    "angiagreen_backend/routes/auditRoutes.js",
    "angiagreen_backend/models/Role.js",
    "angiagreen_backend/models/UserRole.js",
    "angiagreen_backend/models/RolePermission.js",
    "angiagreen_backend/models/AuditLog.js",
    "angiagreen_backend/middlewares/auditMiddleware.js",
    "angiagreen_backend/utils/audit.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
