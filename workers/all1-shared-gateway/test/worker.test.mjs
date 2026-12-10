import assert from "node:assert/strict";
import { describe, it } from "node:test";
import worker, {
  CANONICAL_SHIPPING_STATUSES,
  CARRIERS,
  estimateShippingQuotes,
  normalizeCarrierCode,
  normalizeCarrierStatus,
  resolveTargetApp,
  sanitizeMediaKey,
  timingSafeStringEqual,
} from "../src/worker.mjs";

function createMockR2() {
  const store = new Map();
  return {
    store,
    async put(key, body, opts = {}) {
      const buf = body instanceof ArrayBuffer ? new Uint8Array(body) : new TextEncoder().encode(String(body));
      const etag = `"etag-${key}-${buf.byteLength}"`;
      store.set(key, {
        body: buf,
        httpEtag: etag,
        httpMetadata: opts.httpMetadata || {},
        customMetadata: opts.customMetadata || {},
      });
      return { httpEtag: etag };
    },
    async get(key) {
      return store.get(key) || null;
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function createEnv(overrides = {}) {
  return {
    GATEWAY_APP_KEY: "test-secret-app-key-all1",
    ALL1_CRM_ORIGIN: "https://chat.all1.vn",
    SHOPTTA_API_ORIGIN: "https://api.shop.all1.vn",
    PUBLIC_GATEWAY_ORIGIN: "https://gw.all1.vn",
    R2_ALL1: createMockR2(),
    R2_SHOPTTA: createMockR2(),
    ...overrides,
  };
}

function createCtx() {
  const promises = [];
  return {
    promises,
    waitUntil(p) {
      promises.push(p);
    },
  };
}

describe("ALL1 Shared Gateway Worker", () => {
  it("exposes health status with security headers and R2 bindings", async () => {
    const env = createEnv();
    const res = await worker.fetch(new Request("https://gw.all1.vn/health"), env, createCtx());
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(res.headers.get("X-Frame-Options"), "DENY");
    assert.equal(res.headers.get("Referrer-Policy"), "no-referrer");
    assert.ok(res.headers.get("X-Request-Id"));

    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.service, "all1-shared-gateway");
    assert.equal(body.bindings.r2All1, true);
    assert.equal(body.bindings.r2Shoptta, true);
    assert.equal(body.bindings.appKeyConfigured, true);
    assert.deepEqual(body.modules, ["shipping", "otp", "payments", "media", "inventory", "orders", "accounting", "auth", "channels", "ai"]);
  });

  it("handles CORS preflight OPTIONS", async () => {
    const res = await worker.fetch(new Request("https://gw.all1.vn/v1/shipping/quote", { method: "OPTIONS" }), createEnv(), createCtx());
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  });

  it("enforces timing-safe API key authentication on protected routes", async () => {
    const env = createEnv();
    assert.equal(await timingSafeStringEqual("abc", "abc"), true);
    assert.equal(await timingSafeStringEqual("abc", "abd"), false);
    assert.equal(await timingSafeStringEqual("", "abc"), false);

    // Missing key -> 401
    const res401 = await worker.fetch(
      new Request("https://gw.all1.vn/v1/shipping/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weightGrams: 500 }),
      }),
      env,
      createCtx(),
    );
    assert.equal(res401.status, 401);

    // Wrong key -> 403
    const res403 = await worker.fetch(
      new Request("https://gw.all1.vn/v1/shipping/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-ALL1-App-Key": "wrong-key" },
        body: JSON.stringify({ weightGrams: 500 }),
      }),
      env,
      createCtx(),
    );
    assert.equal(res403.status, 403);

    // Unconfigured key -> 503
    const res503 = await worker.fetch(
      new Request("https://gw.all1.vn/v1/shipping/quote", { method: "POST" }),
      createEnv({ GATEWAY_APP_KEY: "" }),
      createCtx(),
    );
    assert.equal(res503.status, 503);
  });

  it("lists all 5 VN shipping carriers and quotes fees accurately", async () => {
    const env = createEnv();
    const listRes = await worker.fetch(new Request("https://gw.all1.vn/v1/shipping/carriers"), env, createCtx());
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.carriers.length, CARRIERS.length);
    assert.deepEqual(listBody.canonicalStatuses, CANONICAL_SHIPPING_STATUSES);

    // Multi-carrier quote via Bearer token
    const quoteRes = await worker.fetch(
      new Request("https://gw.all1.vn/v1/shipping/quote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.GATEWAY_APP_KEY}`,
        },
        body: JSON.stringify({ weightGrams: 1800, codAmount: 200000 }),
      }),
      env,
      createCtx(),
    );
    assert.equal(quoteRes.status, 200);
    const { quotes } = await quoteRes.json();
    assert.equal(quotes.length, CARRIERS.length);
    assert.equal(CARRIERS.length, 6);
    assert.ok(quotes.every((q) => q.totalFeeVnd > 0 && q.currency === "VND"));

    // Create + cancel shipment
    const orderRes = await worker.fetch(
      new Request("https://gw.all1.vn/v1/shipping/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-ALL1-App-Key": env.GATEWAY_APP_KEY },
        body: JSON.stringify({
          carrierCode: "VTP",
          orderCode: "ALL1-1001",
          recipientName: "Nguyen Van A",
          recipientPhone: "0896625888",
          recipientAddress: "123 Nguyen Hue, Q1, HCM",
          weightGrams: 800,
          codAmount: 150000,
        }),
      }),
      env,
      createCtx(),
    );
    assert.equal(orderRes.status, 201);
    const created = await orderRes.json();
    assert.equal(created.carrierCode, "VIETTEL_POST");
    assert.equal(created.canonicalStatus, "NEW");
    assert.match(created.trackingCode, /^VTP[A-F0-9]{8}$/);

    const cancelRes = await worker.fetch(
      new Request(`https://gw.all1.vn/v1/shipping/orders/${created.trackingCode}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-ALL1-App-Key": env.GATEWAY_APP_KEY },
        body: JSON.stringify({ reason: "CUSTOMER_CHANGED_MIND" }),
      }),
      env,
      createCtx(),
    );
    assert.equal(cancelRes.status, 200);
    const cancelled = await cancelRes.json();
    assert.equal(cancelled.canonicalStatus, "CANCELLED");
  });

  it("normalizes carrier webhooks across all 5 carriers into 6 canonical statuses and routes by order prefix", async () => {
    assert.equal(normalizeCarrierCode("vtp"), "VIETTEL_POST");
    assert.equal(normalizeCarrierCode("jt"), "JT_EXPRESS");
    assert.equal(normalizeCarrierStatus("ready_to_pick"), "NEW");
    assert.equal(normalizeCarrierStatus("picking"), "PACKING");
    assert.equal(normalizeCarrierStatus("delivering"), "SHIPPING");
    assert.equal(normalizeCarrierStatus("delivered"), "DELIVERED");
    assert.equal(normalizeCarrierStatus("return_transporting"), "RETURNED");
    assert.equal(normalizeCarrierStatus("cancel"), "CANCELLED");
    assert.equal(resolveTargetApp("SHOPTTA-9988"), "shoptta");
    assert.equal(resolveTargetApp("ALL1-2026"), "all1-crm");
    assert.equal(estimateShippingQuotes({ carrierCode: "GHN", weightGrams: 500, express: true })[0].estimatedHours, "12-24h");

    const env = createEnv();
    const res = await worker.fetch(
      new Request("https://gw.all1.vn/webhooks/shipping/ghn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          OrderCode: "GHN12345",
          ClientOrderCode: "SHOPTTA-001",
          Status: "delivered",
        }),
      }),
      env,
      createCtx(),
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.accepted, true);
    assert.equal(body.carrierCode, "GHN");
    assert.equal(body.canonicalStatus, "DELIVERED");
    assert.equal(body.targetApp, "shoptta");
  });

  it("routes payment webhooks (VietQR/SePay/Tingee) and enforces optional secret", async () => {
    const env = createEnv({ PAYMENT_WEBHOOK_SECRET: "pay-sec-123" });
    const badRes = await worker.fetch(
      new Request("https://gw.all1.vn/webhooks/payments/sepay", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Webhook-Secret": "wrong" },
        body: JSON.stringify({ content: "ALL1UPG-99", transferAmount: 299000 }),
      }),
      env,
      createCtx(),
    );
    assert.equal(badRes.status, 403);

    const okRes = await worker.fetch(
      new Request("https://gw.all1.vn/webhooks/payments/sepay", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Webhook-Secret": "pay-sec-123" },
        body: JSON.stringify({ content: "TTA-ORDER-88", transferAmount: 450000 }),
      }),
      env,
      createCtx(),
    );
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.targetApp, "shoptta");
    assert.equal(body.amount, 450000);
  });

  it("validates and queues OTP dispatches cleanly", async () => {
    const env = createEnv();
    const bad = await worker.fetch(
      new Request("https://gw.all1.vn/v1/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-ALL1-App-Key": env.GATEWAY_APP_KEY },
        body: JSON.stringify({ channel: "FAX", recipient: "0896625888", code: "123456" }),
      }),
      env,
      createCtx(),
    );
    assert.equal(bad.status, 400);

    const ok = await worker.fetch(
      new Request("https://gw.all1.vn/v1/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-ALL1-App-Key": env.GATEWAY_APP_KEY },
        body: JSON.stringify({ channel: "ZALO_ZNS", recipient: "0896625888", code: "482910" }),
      }),
      env,
      createCtx(),
    );
    assert.equal(ok.status, 202);
    const body = await ok.json();
    assert.equal(body.status, "QUEUED");
    assert.equal(body.channel, "ZALO_ZNS");
  });

  it("uploads, reads, deletes R2 media and blocks path traversal", async () => {
    assert.equal(sanitizeMediaKey("../secret.txt"), null);
    assert.equal(sanitizeMediaKey("products/img-01.png"), "products/img-01.png");

    const env = createEnv();
    const uploadRes = await worker.fetch(
      new Request("https://gw.all1.vn/v1/media/upload?bucket=shoptta&key=banners/hero.txt", {
        method: "POST",
        headers: { "Content-Type": "text/plain", "X-ALL1-App-Key": env.GATEWAY_APP_KEY },
        body: "hello-shoptta-r2",
      }),
      env,
      createCtx(),
    );
    assert.equal(uploadRes.status, 201);
    const uploaded = await uploadRes.json();
    assert.equal(uploaded.bucket, "shoptta");
    assert.equal(uploaded.publicUrl, "https://gw.all1.vn/v1/media/public/shoptta/banners/hero.txt");

    const readRes = await worker.fetch(
      new Request("https://gw.all1.vn/v1/media/public/shoptta/banners/hero.txt"),
      env,
      createCtx(),
    );
    assert.equal(readRes.status, 200);
    assert.equal(await readRes.text(), "hello-shoptta-r2");
    assert.equal(readRes.headers.get("Content-Type"), "text/plain");

    const delRes = await worker.fetch(
      new Request("https://gw.all1.vn/v1/media/shoptta/banners/hero.txt", {
        method: "DELETE",
        headers: { "X-ALL1-App-Key": env.GATEWAY_APP_KEY },
      }),
      env,
      createCtx(),
    );
    assert.equal(delRes.status, 200);

    const notFoundRes = await worker.fetch(
      new Request("https://gw.all1.vn/v1/media/public/shoptta/banners/hero.txt"),
      env,
      createCtx(),
    );
    assert.equal(notFoundRes.status, 404);
  });
});
