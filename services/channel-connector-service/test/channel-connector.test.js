const test = require("node:test");
const assert = require("node:assert/strict");
const { createServiceApp } = require("@internal/backend-core");
const { createChannelRoutes } = require("../src/routes");
const { createChannelStore } = require("../src/store");

test("channel-connector-service syncs channel health and deduplicates platform webhooks into canonical events", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.GATEWAY_APP_KEY;
  delete process.env.REQUIRE_APP_KEY;
  const events = [];
  const app = createServiceApp({
    serviceName: "channel-connector-test",
    routes: createChannelRoutes({
      store: createChannelStore(null),
      eventBus: { publish: async (e) => events.push(e) },
    }),
  });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const syncRes = await fetch(`${baseUrl}/channels/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Workspace-Id": "ws-1" },
      body: JSON.stringify({ platform: "tiktok", externalId: "tt-123", displayName: "Tạ Thanh An TikTok", status: "ACTIVE" }),
    });
    assert.equal(syncRes.status, 200);

    const w1 = await fetch(`${baseUrl}/webhooks/tiktok`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: "tt-ev-1", workspaceId: "ws-1", senderId: "u-9", text: "Giá sản phẩm bao nhiêu?" }),
    });
    assert.equal(w1.status, 200);
    assert.equal((await w1.json()).duplicate, false);

    // Duplicate webhook deduplicated
    const w2 = await fetch(`${baseUrl}/webhooks/tiktok`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: "tt-ev-1", workspaceId: "ws-1", senderId: "u-9", text: "Giá sản phẩm bao nhiêu?" }),
    });
    assert.equal((await w2.json()).duplicate, true);
    assert.equal(events.length, 1);

    const health = await (await fetch(`${baseUrl}/channels/health-summary`, { headers: { "X-Workspace-Id": "ws-1" } })).json();
    assert.equal(health.active, 1);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
