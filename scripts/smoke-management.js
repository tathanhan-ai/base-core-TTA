const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");

const apiUrl = process.env.API_URL || "http://localhost:4100";
const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = "ManagementSmoke123!";
const primaryProjectId = "anti-scam";
const secondaryProjectId = "projectos";

const request = async (
  path,
  { method = "GET", body, token, headers = {}, status = 200 } = {}
) => {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  assert.equal(response.status, status, `${method} ${path}: ${text}`);
  return data;
};

const promoteToSuperAdmin = (email) => {
  const result = spawnSync("docker", [
    "compose", "exec", "-T",
    "-e", `SUPER_ADMIN_EMAIL=${email}`,
    "-e", `SUPER_ADMIN_PASSWORD=${password}`,
    "-e", "SUPER_ADMIN_NAME=Management Super Admin",
    "-e", `SUPER_ADMIN_PROJECT_IDS=${primaryProjectId},${secondaryProjectId}`,
    "auth-service", "npm", "run", "bootstrap:super-admin",
  ], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
};

const register = (email, name) => request("/api/v1/auth/register", {
  method: "POST",
  body: { email, name, password },
  status: 201,
});

const projectIds = (response) => (Array.isArray(response) ? response : response.projects || [])
  .map((project) => project.projectId)
  .sort();

const run = async () => {
  await request("/health");

  const superAdminEmail = `management-super-${suffix}@example.test`;
  const scopedAdminEmail = `management-scoped-${suffix}@example.test`;
  const superAdmin = await register(superAdminEmail, "Management Super Admin");
  const scopedAdmin = await register(scopedAdminEmail, "Management Scoped Admin");

  promoteToSuperAdmin(superAdminEmail);
  const superSession = await request("/api/v1/auth/admin/login", {
    method: "POST",
    body: { email: superAdminEmail, password },
  });
  const superToken = superSession.accessToken;

  await request(`/api/v1/auth/admin/users/${scopedAdmin.user.id}/access`, {
    method: "PATCH",
    token: superToken,
    body: { role: "admin", projectIds: [primaryProjectId] },
  });
  const scopedSession = await request("/api/v1/auth/admin/login", {
    method: "POST",
    body: { email: scopedAdminEmail, password },
  });
  const scopedToken = scopedSession.accessToken;

  const globalServices = await request("/api/v1/management/services", { token: scopedToken });
  assert.ok(Array.isArray(globalServices));
  assert.ok(globalServices.length >= 16, "global inventory returns every canonical service");
  assert.ok(globalServices.some((service) => service.key === "apiGateway"));
  assert.ok(globalServices.every((service) => ["healthy", "degraded", "unreachable", "not_configured"].includes(service.state)));

  const superProjects = await request("/api/v1/management/projects", { token: superToken });
  assert.deepEqual(projectIds(superProjects), [primaryProjectId, secondaryProjectId]);

  const scopedProjects = await request("/api/v1/management/projects", { token: scopedToken });
  assert.deepEqual(projectIds(scopedProjects), [primaryProjectId]);

  const projectHeaders = { "x-project-id": primaryProjectId };
  const overview = await request(`/api/v1/management/projects/${primaryProjectId}/overview`, {
    token: scopedToken,
    headers: projectHeaders,
  });
  assert.equal(overview.projectId, primaryProjectId);

  const services = await request(`/api/v1/management/projects/${primaryProjectId}/services`, {
    token: scopedToken,
    headers: projectHeaders,
  });
  const serviceList = Array.isArray(services) ? services : services.services;
  assert.ok(Array.isArray(serviceList));
  const unavailable = serviceList.find((service) => service.state === "unreachable");
  assert.ok(unavailable, "one stopped optional service is reported as unreachable");

  await request(`/api/v1/management/projects/${secondaryProjectId}/overview`, {
    token: scopedToken,
    headers: { "x-project-id": secondaryProjectId },
    status: 403,
  });
  await request(`/api/v1/management/projects/${secondaryProjectId}/services`, {
    token: scopedToken,
    headers: { "x-project-id": secondaryProjectId },
    status: 403,
  });
  await request("/api/v1/management/internal/health", { token: superToken, status: 404 });

  console.log(JSON.stringify({
    status: "passed",
    superAdminId: superAdmin.user.id,
    scopedAdminId: scopedAdmin.user.id,
    primaryProjectId,
    secondaryProjectId,
    unreachableService: unavailable.key,
    globalServiceCount: globalServices.length,
  }));
};

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
