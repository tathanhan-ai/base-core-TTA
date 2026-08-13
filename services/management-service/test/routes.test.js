const assert = require("node:assert/strict");
const test = require("node:test");
const jwt = require("jsonwebtoken");

const { createServiceApp } = require("@internal/backend-core");
const { createManagementRoutes } = require("../src/routes");

const registry = new Map([
  ["northwind", {
    schemaVersion: "1.0",
    projectId: "northwind",
    name: "Northwind",
    type: "admin-dashboard",
    features: {},
  }],
  ["inaccessible", {
    schemaVersion: "1.0",
    projectId: "inaccessible",
    name: "Inaccessible",
    type: "admin-dashboard",
    features: {},
  }],
]);

const startApp = async () => {
  process.env.JWT_SECRET = "management-route-test-secret";
  process.env.NODE_ENV = "test";
  delete process.env.AUTH_INTROSPECTION_ENABLED;
  const app = createServiceApp({
    serviceName: "management-service-test",
    routes: createManagementRoutes({ registry, upstreams: {} }),
  });
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

const token = (claims) => jwt.sign({ sub: "user-1", ...claims }, process.env.JWT_SECRET);
const request = (app, pathname, options = {}) => fetch(`${app.url}${pathname}`, options);

test("management routes enforce authentication, admin role, and project access", async (t) => {
  const app = await startApp();
  t.after(async () => app.close());

  const missingToken = await request(app, "/projects");
  assert.equal(missingToken.status, 401);
  assert.equal((await missingToken.json()).code, "AUTH_TOKEN_MISSING");

  const nonAdmin = await request(app, "/projects", {
    headers: { authorization: `Bearer ${token({ role: "viewer", projectIds: ["northwind"] })}` },
  });
  assert.equal(nonAdmin.status, 403);
  assert.equal((await nonAdmin.json()).code, "FORBIDDEN");

  const adminToken = token({ role: "admin", projectIds: ["northwind"] });
  const allowed = await request(app, "/projects/northwind/overview", {
    headers: { authorization: `Bearer ${adminToken}`, "x-project-id": "northwind" },
  });
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).projectId, "northwind");

  const inaccessible = await request(app, "/projects/inaccessible/overview", {
    headers: { authorization: `Bearer ${adminToken}`, "x-project-id": "inaccessible" },
  });
  assert.equal(inaccessible.status, 403);
  assert.equal((await inaccessible.json()).code, "PROJECT_FORBIDDEN");
});

test("global services require an admin role but no project membership or header", async (t) => {
  const app = await startApp();
  t.after(async () => app.close());

  const missingToken = await request(app, "/services");
  assert.equal(missingToken.status, 401);

  const viewer = await request(app, "/services", {
    headers: { authorization: `Bearer ${token({ role: "viewer", projectIds: [] })}` },
  });
  assert.equal(viewer.status, 403);

  const admin = await request(app, "/services", {
    headers: { authorization: `Bearer ${token({ role: "admin", projectIds: [] })}` },
  });
  assert.equal(admin.status, 200);
  const services = await admin.json();
  assert.equal(Array.isArray(services), true);
  assert.equal(services.length > 0, true);
  assert.equal(services.every((service) => service.state === "not_configured"), true);
});

test("project-specific routes require an exactly matching project header", async (t) => {
  const app = await startApp();
  t.after(async () => app.close());
  const authorization = `Bearer ${token({ role: "admin", projectIds: ["northwind"] })}`;

  for (const suffix of ["overview", "services"]) {
    const missing = await request(app, `/projects/northwind/${suffix}`, { headers: { authorization } });
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).code, "PROJECT_ID_REQUIRED");

    const mismatch = await request(app, `/projects/northwind/${suffix}`, {
      headers: { authorization, "x-project-id": "other" },
    });
    assert.equal(mismatch.status, 400);
    assert.equal((await mismatch.json()).code, "PROJECT_ID_MISMATCH");
  }
});

test("route failures use the shared request error envelope and request id", async (t) => {
  const app = await startApp();
  t.after(async () => app.close());
  const response = await request(app, "/projects/northwind/overview", {
    headers: { "x-request-id": "management-request-123" },
  });

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    message: "Authentication token is required",
    code: "AUTH_TOKEN_MISSING",
    requestId: "management-request-123",
  });
});
