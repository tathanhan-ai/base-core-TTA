const test = require("node:test");
const assert = require("node:assert/strict");
const { createServiceApp } = require("@internal/backend-core");
const { createPaymentRoutes } = require("../src/routes");
const { createPaymentStore } = require("../src/store");

async function startTestServer() {
  const events = [];
  const store = createPaymentStore(null);
  const eventBus = { publish: async (ev) => events.push(ev) };
  const app = createServiceApp({
    serviceName: "payment-service-test",
    routes: createPaymentRoutes({ store, eventBus }),
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address();
  return { baseUrl: `http://127.0.0.1:${port}`, server, events };
}

test("payment-service creates VietQR intent, reconciles Tingee webhook idempotently, and emits single payment.paid event", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.GATEWAY_APP_KEY;
  delete process.env.PAYMENT_WEBHOOK_SECRET;
  const { baseUrl, server, events } = await startTestServer();
  try {
    const createRes = await fetch(`${baseUrl}/vietqr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderCode: "POS-DH0099",
        amountVnd: 250000,
        bankCode: "MB",
        accountNumber: "0896625888",
        accountName: "TA THANH AN GROUP",
      }),
    });
    assert.equal(createRes.status, 201);
    const intent = await createRes.json();
    assert.equal(intent.status, "PENDING");
    assert.ok(intent.qrUrl.includes("img.vietqr.io/image/MB-0896625888"));

    // First Tingee webhook matches intent and marks PAID
    const webhookPayload = {
      transactionId: "TINGEE-TX-9001",
      transferAmount: 250000,
      content: `Chuyen khoan ALL1 ${intent.paymentCode}`,
    };
    const w1 = await fetch(`${baseUrl}/webhooks/tingee`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookPayload),
    });
    assert.equal(w1.status, 200);
    const wb1 = await w1.json();
    assert.equal(wb1.duplicate, false);
    assert.equal(wb1.matched, true);
    assert.equal(wb1.paymentCode, intent.paymentCode);

    // Duplicate Tingee webhook MUST be deduplicated and NOT re-emit payment.paid
    const w2 = await fetch(`${baseUrl}/webhooks/tingee`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookPayload),
    });
    assert.equal(w2.status, 200);
    const wb2 = await w2.json();
    assert.equal(wb2.duplicate, true);

    // Intent lookup now shows PAID
    const checkRes = await fetch(`${baseUrl}/intents/${intent.paymentCode}`);
    assert.equal(checkRes.status, 200);
    const checked = await checkRes.json();
    assert.equal(checked.status, "PAID");

    assert.equal(events.filter((e) => e.type === "payment.paid").length, 1);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
