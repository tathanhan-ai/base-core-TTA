const test = require("node:test");
const assert = require("node:assert/strict");
const { createServiceApp } = require("@internal/backend-core");
const { createAuthTenantRoutes } = require("../src/routes");
const { createAuthTenantStore } = require("../src/store");

test("auth-tenant-service exposes RS256 JWKS, issues & introspects service tokens, and manages tenant entitlements", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.GATEWAY_APP_KEY;
  delete process.env.REQUIRE_APP_KEY;
  const app = createServiceApp({
    serviceName: "auth-tenant-test",
    routes: createAuthTenantRoutes({ store: createAuthTenantStore(null) }),
  });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const jwksRes = await fetch(`${baseUrl}/.well-known/jwks.json`);
    assert.equal(jwksRes.status, 200);
    const jwks = await jwksRes.json();
    assert.equal(jwks.keys.length, 1);
    assert.equal(jwks.keys[0].alg, "RS256");

    const tokRes = await fetch(`${baseUrl}/auth/service-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject: "order-service", workspaceId: "ws-1", role: "SERVICE" }),
    });
    const tok = await tokRes.json();
    assert.ok(tok.token);

    const introRes = await fetch(`${baseUrl}/auth/introspect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: tok.token }),
    });
    const intro = await introRes.json();
    assert.equal(intro.active, true);
    assert.equal(intro.sub, "order-service");

    const putEnt = await fetch(`${baseUrl}/tenants/ws-1/entitlements`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planCode: "ENTERPRISE", maxWarehouses: 20, aiDailyLimit: 5000 }),
    });
    assert.equal(putEnt.status, 200);
    const ent = await (await fetch(`${baseUrl}/tenants/ws-1/entitlements`)).json();
    assert.equal(ent.planCode, "ENTERPRISE");
    assert.equal(ent.maxWarehouses, 20);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
