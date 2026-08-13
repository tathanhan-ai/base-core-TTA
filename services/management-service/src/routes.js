const express = require("express");
const { AppError, asyncHandler, authenticateJwt, requireRoles } = require("@internal/backend-core");
const { getAuthorizedProjects, loadProjectRegistry } = require("./project-registry");
const { getOverview } = require("./overview");
const { checkAllServices, checkServices } = require("./service-health");

const resolveServiceRegistry = (env = process.env) => ({
  apiGateway: env.API_GATEWAY_URL,
  auth: env.AUTH_SERVICE_URL,
  user: env.USER_SERVICE_URL,
  rbacAudit: env.RBAC_AUDIT_SERVICE_URL,
  settings: env.SETTINGS_SERVICE_URL,
  content: env.CONTENT_SERVICE_URL,
  media: env.MEDIA_SERVICE_URL,
  notification: env.NOTIFICATION_SERVICE_URL,
  payment: env.PAYMENT_SERVICE_URL,
  catalog: env.CATALOG_SERVICE_URL,
  inventory: env.INVENTORY_SERVICE_URL,
  order: env.ORDER_SERVICE_URL,
  promotion: env.PROMOTION_SERVICE_URL,
  loyalty: env.LOYALTY_SERVICE_URL,
  booking: env.BOOKING_SERVICE_URL,
  management: env.MANAGEMENT_SERVICE_URL,
});

const requireProject = (registry) => (req, _res, next) => {
  const projectId = String(req.params.projectId || "");
  const headerProjectId = req.get("x-project-id");
  if (!headerProjectId) return next(new AppError("Project id header is required", 400, "PROJECT_ID_REQUIRED"));
  if (headerProjectId !== projectId) return next(new AppError("Project id header must match the route", 400, "PROJECT_ID_MISMATCH"));
  const project = registry.get(projectId);
  if (!project) return next(new AppError("Project not found", 404, "PROJECT_NOT_FOUND"));
  if (!req.auth.projectIds.includes(projectId)) return next(new AppError("You do not have access to this project", 403, "PROJECT_FORBIDDEN"));
  req.project = project;
  next();
};

const createManagementRoutes = ({ projectsDir = process.env.PROJECTS_DIR, registry, upstreams } = {}) => {
  const router = express.Router();
  const projectRegistry = registry || loadProjectRegistry(projectsDir);
  const services = upstreams || resolveServiceRegistry();
  const admin = [authenticateJwt, requireRoles("admin", "super_admin")];

  router.get("/services", ...admin, asyncHandler(async (req, res) => {
    res.json(await checkAllServices({
      token: String(req.get("authorization") || "").replace(/^Bearer\s+/i, ""),
      requestId: req.requestId,
      registry: services,
    }));
  }));
  router.get("/projects", ...admin, (req, res) => res.json(getAuthorizedProjects(projectRegistry, req.auth.projectIds)));
  router.get("/projects/:projectId/overview", ...admin, requireProject(projectRegistry), asyncHandler(async (req, res) => {
    res.json(await getOverview({
      projectId: req.project.projectId,
      project: req.project,
      token: String(req.get("authorization") || "").replace(/^Bearer\s+/i, ""),
      requestId: req.requestId,
      upstreams: { auth: services.auth, rbacAudit: services.rbacAudit },
    }));
  }));
  router.get("/projects/:projectId/services", ...admin, requireProject(projectRegistry), asyncHandler(async (req, res) => {
    res.json(await checkServices({
      project: req.project,
      token: String(req.get("authorization") || "").replace(/^Bearer\s+/i, ""),
      requestId: req.requestId,
      registry: services,
    }));
  }));
  return router;
};

module.exports = { createManagementRoutes, resolveServiceRegistry };
