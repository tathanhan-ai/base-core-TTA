const { getCache, setCache } = require("./cache");

const timeoutMs = 2000;

const upstreamHeaders = ({ token, projectId, requestId }) => ({
  ...(token ? { authorization: `Bearer ${token}` } : {}),
  "x-project-id": projectId,
  "x-request-id": requestId,
});

const unavailable = (error) => ({
  status: "unavailable",
  errorCode: error?.name === "TimeoutError" || error?.name === "AbortError" ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR",
});

const notConfigured = () => ({ status: "unavailable", errorCode: "NOT_CONFIGURED" });

const requestJson = async (url, context) => {
  try {
    const response = await fetch(url, { headers: upstreamHeaders(context), signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(`Upstream status ${response.status}`);
    return await response.json();
  } catch (error) {
    throw Object.assign(error, { managementUnavailable: unavailable(error) });
  }
};

const getOverview = async ({ projectId, token, requestId, project, upstreams = process.env }) => {
  const cacheKey = `overview:${projectId}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const context = { projectId, token, requestId };
  const sources = [];
  if (project.features?.auth) {
    sources.push(["users", upstreams.auth
      ? requestJson(`${upstreams.auth}/admin/users?page=1&limit=1`, context).then((data) => ({ status: "ok", total: Number(data?.pagination?.total || 0) }))
      : Promise.resolve(notConfigured())]);
  }
  if (project.features?.rbac) {
    sources.push(["roles", upstreams.rbacAudit
      ? requestJson(`${upstreams.rbacAudit}/rbac/roles`, context).then((data) => ({ status: "ok", total: Array.isArray(data) ? data.length : 0 }))
      : Promise.resolve(notConfigured())]);
  }
  if (project.features?.audit) {
    sources.push(["audit", upstreams.rbacAudit
      ? requestJson(`${upstreams.rbacAudit}/audit/logs?page=1&limit=10`, context).then((data) => ({ status: "ok", items: Array.isArray(data?.items) ? data.items : [] }))
      : Promise.resolve(notConfigured())]);
  }

  const settled = await Promise.allSettled(sources.map(([, request]) => request));
  const sections = {};
  settled.forEach((result, index) => {
    const [name] = sources[index];
    sections[name] = result.status === "fulfilled" ? result.value : result.reason?.managementUnavailable || unavailable(result.reason);
  });
  const overview = { projectId, checkedAt: new Date().toISOString(), sections };
  if (Object.values(sections).every((section) => section.status === "ok")) setCache(cacheKey, overview);
  return overview;
};

module.exports = { getOverview, requestJson, unavailable, upstreamHeaders };
