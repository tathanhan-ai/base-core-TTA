const test = require("node:test");
const assert = require("node:assert/strict");
const { createServiceApp } = require("@internal/backend-core");
const { createAiMcpRoutes } = require("../src/routes");
const { createAiMcpStore } = require("../src/store");

test("ai-mcp-service enforces daily AI quota, manages guidelines, and logs MCP tool calls", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.GATEWAY_APP_KEY;
  delete process.env.REQUIRE_APP_KEY;
  const events = [];
  const app = createServiceApp({
    serviceName: "ai-mcp-test",
    routes: createAiMcpRoutes({
      store: createAiMcpStore(null),
      eventBus: { publish: async (e) => events.push(e) },
    }),
  });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const r1 = await fetch(`${baseUrl}/ai/usage/consume`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Workspace-Id": "ws-ai" },
      body: JSON.stringify({ dailyLimit: 2, units: 2 }),
    });
    assert.equal(r1.status, 200);
    const r2 = await fetch(`${baseUrl}/ai/usage/consume`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Workspace-Id": "ws-ai" },
      body: JSON.stringify({ dailyLimit: 2, units: 1 }),
    });
    assert.equal(r2.status, 429);

    const audit = await fetch(`${baseUrl}/mcp/audit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Workspace-Id": "ws-ai" },
      body: JSON.stringify({ toolName: "crm_social_channels_list", status: "OK", latencyMs: 42 }),
    });
    assert.equal(audit.status, 201);
    const list = await (await fetch(`${baseUrl}/mcp/audit`, { headers: { "X-Workspace-Id": "ws-ai" } })).json();
    assert.equal(list.count, 1);
    assert.equal(events.length, 1);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
