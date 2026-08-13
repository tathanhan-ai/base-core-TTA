const { getCache, setCache } = require("./cache");

const SERVICE_DEFINITIONS = Object.freeze({
  apiGateway: Object.freeze({ name: "API Gateway", port: 4100, globalOnly: true }),
  auth: Object.freeze({ name: "Authentication", port: 4101, feature: "auth" }),
  user: Object.freeze({ name: "Users", port: 4102, globalOnly: true }),
  rbacAudit: Object.freeze({ name: "Roles and audit", port: 4103, features: ["rbac", "audit"] }),
  notification: Object.freeze({ name: "Notifications", port: 4104, feature: "notification" }),
  payment: Object.freeze({ name: "Payments", port: 4105, feature: "commerce" }),
  media: Object.freeze({ name: "Media", port: 4106, feature: "media" }),
  settings: Object.freeze({ name: "Settings", port: 4107, feature: "settings" }),
  management: Object.freeze({ name: "Management", port: 4108, globalOnly: true }),
  catalog: Object.freeze({ name: "Catalog", port: 4110, feature: "commerce" }),
  inventory: Object.freeze({ name: "Inventory", port: 4111, feature: "commerce" }),
  order: Object.freeze({ name: "Orders", port: 4112, feature: "commerce" }),
  promotion: Object.freeze({ name: "Promotions", port: 4113, feature: "commerce" }),
  loyalty: Object.freeze({ name: "Loyalty", port: 4114, feature: "commerce" }),
  booking: Object.freeze({ name: "Booking", port: 4115, feature: "booking" }),
  content: Object.freeze({ name: "Content", port: 4116, feature: "content" }),
});

const isEnabled = (definition, features = {}) =>
  !definition.globalOnly && (definition.feature
    ? Boolean(features[definition.feature])
    : definition.features?.some((feature) => features[feature]) ?? false);

const headers = ({ token, projectId, requestId }) => ({
  ...(token ? { authorization: `Bearer ${token}` } : {}),
  ...(projectId ? { "x-project-id": projectId } : {}),
  "x-request-id": requestId,
});

const endpoint = async (baseUrl, pathname, context, acceptedStatuses = []) => {
  const response = await fetch(`${baseUrl}${pathname}`, { headers: headers(context), signal: AbortSignal.timeout(2000) });
  if (!response.ok && !acceptedStatuses.includes(response.status)) throw new Error(`Upstream status ${response.status}`);
  return { statusCode: response.status, value: await response.json() };
};

const errorCode = (error) => error?.name === "TimeoutError" || error?.name === "AbortError" ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR";

const validHealth = (value) => value && typeof value === "object" && value.status === "ok";
const validReadiness = (value) => value && typeof value === "object" && ["ready", "not_ready"].includes(value.status);
const validManifest = (value) => value && typeof value === "object"
  && (value.version === undefined || typeof value.version === "string")
  && Array.isArray(value.responsibilities || value.owns || [])
  && (value.responsibilities || value.owns || []).every((item) => typeof item === "string");

const checkOne = async ({ key, definition, url, context }) => {
  const checkedAt = new Date().toISOString();
  if (!url) return { key, name: definition.name, port: definition.port, state: "not_configured", checkedAt, errorCode: "NOT_CONFIGURED" };
  const startedAt = Date.now();
  const result = await Promise.allSettled([
    endpoint(url, "/health", context),
    endpoint(url, "/ready", context, [503]),
    endpoint(url, "/manifest", context),
  ]);
  const [health, readiness, manifest] = result;
  const failed = result.find((item) => item.status === "rejected");
  const partial = Boolean(failed);
  const healthValue = health.status === "fulfilled" ? health.value.value : undefined;
  const readinessValue = readiness.status === "fulfilled" ? readiness.value.value : undefined;
  const manifestValue = manifest.status === "fulfilled" ? manifest.value.value : undefined;
  const invalidPayload = (health.status === "fulfilled" && !validHealth(healthValue))
    || (readiness.status === "fulfilled" && (!validReadiness(readinessValue)
      || (readiness.value.statusCode === 503 && readinessValue.status !== "not_ready")
      || (readiness.value.statusCode === 200 && readinessValue.status !== "ready")))
    || (manifest.status === "fulfilled" && !validManifest(manifestValue));
  const notReady = validReadiness(readinessValue) && readinessValue.status === "not_ready";
  return {
    key,
    name: definition.name,
    port: definition.port,
    state: partial ? (health.status === "rejected" ? "unreachable" : "degraded") : (invalidPayload || notReady ? "degraded" : "healthy"),
    ...(validHealth(healthValue) ? { health: "ok" } : {}),
    ...(validReadiness(readinessValue) && !invalidPayload ? { readiness: readinessValue.status } : {}),
    latencyMs: Date.now() - startedAt,
    checkedAt,
    ...(validManifest(manifestValue) ? { manifest: { version: manifestValue.version, responsibilities: manifestValue.responsibilities || manifestValue.owns || [] } } : {}),
    ...(failed ? { errorCode: errorCode(failed.reason) } : invalidPayload ? { errorCode: "UPSTREAM_INVALID_RESPONSE" } : {}),
  };
};

const checkAllServices = async ({ requestId, token, registry = {}, now = Date.now() }) => {
  const cached = getCache("health:global", now);
  if (cached) return cached;
  const services = await Promise.all(Object.entries(SERVICE_DEFINITIONS)
    .map(([key, definition]) => checkOne({ key, definition, url: registry[key], context: { requestId, token } })));
  return setCache("health:global", services, 30_000, now);
};

const checkServices = async ({ project, requestId, token, registry = {}, now = Date.now() }) => {
  const cacheKey = `health:${project.projectId}`;
  const cached = getCache(cacheKey, now);
  if (cached) return cached;
  const context = { projectId: project.projectId, requestId, token };
  const services = await Promise.all(Object.entries(SERVICE_DEFINITIONS)
    .filter(([, definition]) => isEnabled(definition, project.features))
    .map(([key, definition]) => checkOne({ key, definition, url: registry[key], context })));
  return setCache(cacheKey, services, 30_000, now);
};

module.exports = { SERVICE_DEFINITIONS, checkAllServices, checkServices };
