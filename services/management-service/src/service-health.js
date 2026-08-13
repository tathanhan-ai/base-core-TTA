const { getCache, setCache } = require("./cache");

const SERVICE_DEFINITIONS = Object.freeze({
  auth: Object.freeze({ name: "Authentication", feature: "auth" }),
  rbacAudit: Object.freeze({ name: "Roles and audit", features: ["rbac", "audit"] }),
  settings: Object.freeze({ name: "Settings", feature: "settings" }),
  content: Object.freeze({ name: "Content", feature: "content" }),
  media: Object.freeze({ name: "Media", feature: "media" }),
  notification: Object.freeze({ name: "Notifications", feature: "notification" }),
  payment: Object.freeze({ name: "Payments", feature: "commerce" }),
  catalog: Object.freeze({ name: "Catalog", feature: "commerce" }),
  inventory: Object.freeze({ name: "Inventory", feature: "commerce" }),
  order: Object.freeze({ name: "Orders", feature: "commerce" }),
  promotion: Object.freeze({ name: "Promotions", feature: "commerce" }),
  loyalty: Object.freeze({ name: "Loyalty", feature: "commerce" }),
  booking: Object.freeze({ name: "Booking", feature: "booking" }),
});

const isEnabled = (definition, features = {}) =>
  definition.feature ? Boolean(features[definition.feature]) : definition.features.some((feature) => features[feature]);

const headers = ({ token, projectId, requestId }) => ({
  ...(token ? { authorization: `Bearer ${token}` } : {}),
  "x-project-id": projectId,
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

const checkOne = async ({ key, definition, url, context }) => {
  const checkedAt = new Date().toISOString();
  if (!url) return { key, name: definition.name, state: "not_configured", checkedAt, errorCode: "NOT_CONFIGURED" };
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
      || (readiness.value.statusCode === 200 && readinessValue.status !== "ready")));
  const notReady = validReadiness(readinessValue) && readinessValue.status === "not_ready";
  return {
    key,
    name: definition.name,
    state: partial ? (health.status === "rejected" ? "unreachable" : "degraded") : (invalidPayload || notReady ? "degraded" : "healthy"),
    ...(validHealth(healthValue) ? { health: "ok" } : {}),
    ...(validReadiness(readinessValue) && !invalidPayload ? { readiness: readinessValue.status } : {}),
    latencyMs: Date.now() - startedAt,
    checkedAt,
    ...(manifestValue ? { manifest: { version: manifestValue.version, responsibilities: manifestValue.responsibilities || manifestValue.owns || [] } } : {}),
    ...(failed ? { errorCode: errorCode(failed.reason) } : invalidPayload ? { errorCode: "UPSTREAM_INVALID_RESPONSE" } : {}),
  };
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

module.exports = { SERVICE_DEFINITIONS, checkServices };
