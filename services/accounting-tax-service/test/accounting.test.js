const test = require("node:test");
const assert = require("node:assert/strict");
const { createServiceApp } = require("@internal/backend-core");
const { createAccountingRoutes } = require("../src/routes");
const { createAccountingStore } = require("../src/store");

test("accounting-tax-service records idempotent revenue ledger and computes 1.5% Vietnam household tax", async () => {
  process.env.NODE_ENV = "test";
  delete process.env.GATEWAY_APP_KEY;
  delete process.env.REQUIRE_APP_KEY;
  const app = createServiceApp({
    serviceName: "accounting-tax-service-test",
    routes: createAccountingRoutes({ store: createAccountingStore(null) }),
  });
  const server = await new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const r1 = await fetch(`${baseUrl}/ledger/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Workspace-Id": "ws-1" },
      body: JSON.stringify({ orderCode: "POS-100", channel: "POS_COUNTER", paymentMethod: "CASH", totalVnd: 1000000 }),
    });
    assert.equal(r1.status, 201);
    const b1 = await r1.json();
    assert.equal(b1.vatEstimateVnd, 10000);
    assert.equal(b1.pitEstimateVnd, 5000);

    // Duplicate ignored cleanly
    const r2 = await fetch(`${baseUrl}/ledger/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Workspace-Id": "ws-1" },
      body: JSON.stringify({ orderCode: "POS-100", channel: "POS_COUNTER", paymentMethod: "CASH", totalVnd: 1000000 }),
    });
    assert.equal(r2.status, 200);
    assert.equal((await r2.json()).duplicate, true);

    const sumRes = await fetch(`${baseUrl}/tax/summary`, { headers: { "X-Workspace-Id": "ws-1" } });
    const sum = await sumRes.json();
    assert.equal(sum.totalRevenueVnd, 1000000);
    assert.equal(sum.totalTaxEstimateVnd, 15000);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
