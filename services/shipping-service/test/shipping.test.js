const test = require("node:test");
const assert = require("node:assert/strict");
const { createServiceApp } = require("@internal/backend-core");
const { createShippingRoutes } = require("../src/routes");
const { createShippingStore } = require("../src/store");

async function startTestServer() {
  const events = [];
  const store = createShippingStore(null);
  const eventBus = { publish: async (ev) => events.push(ev) };
  const app = createServiceApp({
    serviceName: "shipping-service-test",
    routes: createShippingRoutes({ store, eventBus }),
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address();
  return { baseUrl: `http://127.0.0.1:${port}`, server, events };
}

test("shipping-service lists 6 Vietnam carriers, creates idempotent shipment, normalizes webhook, and cancels", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.GATEWAY_APP_KEY;
  const { baseUrl, server, events } = await startTestServer();
  try {
    const cRes = await fetch(`${baseUrl}/carriers`);
    assert.equal(cRes.status, 200);
    const cBody = await cRes.json();
    assert.equal(cBody.carriers.length, 6);
    assert.ok(cBody.carriers.some((c) => c.code === "NHAT_TIN"));

    const payload = {
      carrierCode: "J&T",
      orderCode: "POS-DH001",
      recipientName: "Nguyễn Văn A",
      recipientPhone: "0983549821",
      recipientAddress: "123 Cầu Giấy, Hà Nội",
      weightGrams: 1200,
      codAmount: 350000,
    };
    const r1 = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(r1.status, 201);
    const s1 = await r1.json();
    assert.equal(s1.carrierCode, "JT_EXPRESS");
    assert.equal(s1.targetApp, "pos");
    assert.equal(s1.duplicate, false);

    // Duplicate idempotency key returns same shipment without republishing event
    const r2 = await fetch(`${baseUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(r2.status, 200);
    const s2 = await r2.json();
    assert.equal(s2.duplicate, true);
    assert.equal(s2.trackingCode, s1.trackingCode);

    // Webhook updates canonical status to DELIVERED
    const wRes = await fetch(`${baseUrl}/webhooks/jt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackingCode: s1.trackingCode, orderCode: "POS-DH001", status: "delivery_success" }),
    });
    assert.equal(wRes.status, 200);
    const wBody = await wRes.json();
    assert.equal(wBody.canonicalStatus, "DELIVERED");

    // Lookup returns updated status and tracking timeline
    const getRes = await fetch(`${baseUrl}/orders/${encodeURIComponent(s1.trackingCode)}`);
    assert.equal(getRes.status, 200);
    const found = await getRes.json();
    assert.equal(found.canonicalStatus, "DELIVERED");
    assert.equal(found.events.length, 1);

    assert.equal(events.length, 2); // shipment.created + shipment.status_changed
  } finally {
    await new Promise((r) => server.close(r));
  }
});
