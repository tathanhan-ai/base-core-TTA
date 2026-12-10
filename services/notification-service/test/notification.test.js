const test = require("node:test");
const assert = require("node:assert/strict");
const { createServiceApp } = require("@internal/backend-core");
const { createNotificationRoutes } = require("../src/routes");
const { createNotificationStore } = require("../src/store");

async function startTestServer() {
  const events = [];
  const store = createNotificationStore(null);
  const eventBus = { publish: async (ev) => events.push(ev) };
  const dispatcher = async ({ channel }) => ({
    status: "SENT",
    providerMessageId: `bs-msg-${channel}-1`,
  });
  const app = createServiceApp({
    serviceName: "notification-service-test",
    routes: createNotificationRoutes({ store, eventBus, dispatcher }),
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address();
  return { baseUrl: `http://127.0.0.1:${port}`, server, events };
}

test("notification-service dispatches OTP without storing plaintext code, masks recipient, and processes BlueSea DLR", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.GATEWAY_APP_KEY;
  const { baseUrl, server, events } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/otp/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel: "BLUESEA_SMS",
        recipient: "0983549821",
        code: "123456",
        serviceName: "ALL1 Chat",
      }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "SENT");
    assert.equal(body.recipientMasked, "098****821");
    assert.equal(body.code, undefined);

    // BlueSea DLR updates delivery status
    const dlrRes = await fetch(`${baseUrl}/webhooks/bluesea-dlr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request_id: body.providerMessageId, status: "DELIVERED" }),
    });
    assert.equal(dlrRes.status, 200);

    const logsRes = await fetch(`${baseUrl}/logs?limit=5`);
    const logs = await logsRes.json();
    assert.equal(logs.count, 1);
    assert.equal(logs.items[0].deliveryStatus, "DELIVERED");
    assert.equal(events.length, 2);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
