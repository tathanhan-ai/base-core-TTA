/**
 * ALL1 Shared Gateway — Cloudflare Worker (gw.all1.vn)
 * Unified edge gateway for Ta Thanh An Group ecosystem:
 *   - Shipping Hub (GHN, GHTK, Viettel Post, J&T, SPX) + canonical 6-status webhooks
 *   - OTP & Notification Gateway (Zalo ZNS, Email, SMS)
 *   - Payment Webhook Router (VietQR / SePay / Tingee -> all1-crm | shoptta)
 *   - Native Cloudflare R2 Media Gateway (all1-vn, shoptta buckets)
 */

const SERVICE_NAME = "all1-shared-gateway";
const SERVICE_VERSION = "3.0.0";
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const CARRIERS = Object.freeze([
  {
    code: "GHN",
    name: "Giao Hàng Nhanh (GHN)",
    shortCode: "GHN",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: true,
    baseFeeVnd: 22000,
    perKgVnd: 5000,
    codRate: 0.005,
    estimatedHours: "24-48h",
  },
  {
    code: "GHTK",
    name: "Giao Hàng Tiết Kiệm (GHTK)",
    shortCode: "GHTK",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: true,
    baseFeeVnd: 20000,
    perKgVnd: 4500,
    codRate: 0.005,
    estimatedHours: "24-72h",
  },
  {
    code: "VIETTEL_POST",
    name: "Viettel Post",
    shortCode: "VTP",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: true,
    baseFeeVnd: 23000,
    perKgVnd: 5000,
    codRate: 0.008,
    estimatedHours: "24-72h",
  },
  {
    code: "JT_EXPRESS",
    name: "J&T Express",
    shortCode: "J&T",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: false,
    baseFeeVnd: 19500,
    perKgVnd: 4500,
    codRate: 0.006,
    estimatedHours: "24-72h",
  },
  {
    code: "SPX",
    name: "SPX Express",
    shortCode: "SPX",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: false,
    baseFeeVnd: 18500,
    perKgVnd: 4000,
    codRate: 0.005,
    estimatedHours: "24-48h",
  },
  {
    code: "NHAT_TIN",
    name: "Nhất Tín Logistics (NTX)",
    shortCode: "NTX",
    supportsMasterAccount: true,
    supportsCod: true,
    supportsWarehouseSync: false,
    baseFeeVnd: 24000,
    perKgVnd: 5500,
    codRate: 0.006,
    estimatedHours: "24-72h",
  },
]);

export const CANONICAL_SHIPPING_STATUSES = Object.freeze([
  "NEW",
  "PACKING",
  "SHIPPING",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
]);

const STATUS_ALIASES = {
  NEW: ["ready_to_pick", "created", "new", "1", "100", "pending", "order_created"],
  PACKING: ["picking", "money_collect_picking", "picked", "2", "102", "105", "pickup_done"],
  SHIPPING: [
    "storing",
    "transporting",
    "sorting",
    "delivering",
    "money_collect_delivering",
    "in_transit",
    "3",
    "4",
    "200",
    "201",
    "300",
    "on_delivery",
  ],
  DELIVERED: ["delivered", "completed", "5", "501", "signed", "delivery_success"],
  RETURNED: [
    "delivery_fail",
    "waiting_to_return",
    "return",
    "return_transporting",
    "returning",
    "returned",
    "9",
    "11",
    "502",
    "504",
    "return_signed",
  ],
  CANCELLED: ["cancel", "cancelled", "canceled", "-1", "107", "lost", "damage"],
};

const ALLOWED_OTP_CHANNELS = new Set(["ZALO_ZNS", "BLUESEA_SMS", "FIREBASE_SMS", "EMAIL", "SMS"]);
const ALLOWED_PAYMENT_PROVIDERS = new Set(["vietqr", "sepay", "tingee"]);

function securityHeaders(requestId, extra = {}) {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "X-Request-Id": requestId,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-ALL1-App-Key, X-Request-Id",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    ...extra,
  };
}

function jsonResponse(body, status = 200, requestId = crypto.randomUUID(), extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...securityHeaders(requestId, extraHeaders),
    },
  });
}

function logEvent(level, event, data = {}) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      service: SERVICE_NAME,
      level,
      event,
      ...data,
    }),
  );
}

/** Timing-safe constant-time string comparison via SHA-256 digest */
export async function timingSafeStringEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) {
    return false;
  }
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  if (typeof crypto.subtle.timingSafeEqual === "function") {
    return crypto.subtle.timingSafeEqual(bytesA, bytesB);
  }
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function extractAppKey(request) {
  const direct = request.headers.get("X-ALL1-App-Key");
  if (direct && direct.trim()) return direct.trim();
  const auth = request.headers.get("Authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

async function requireAppKey(request, env, requestId) {
  const expected = env?.GATEWAY_APP_KEY;
  if (!expected) {
    return jsonResponse(
      { code: "GATEWAY_AUTH_NOT_CONFIGURED", message: "GATEWAY_APP_KEY is not configured" },
      503,
      requestId,
    );
  }
  const provided = extractAppKey(request);
  if (!provided) {
    return jsonResponse(
      { code: "UNAUTHORIZED", message: "Missing X-ALL1-App-Key or Bearer token" },
      401,
      requestId,
    );
  }
  const valid = await timingSafeStringEqual(provided, expected);
  if (!valid) {
    return jsonResponse(
      { code: "FORBIDDEN", message: "Invalid gateway application key" },
      403,
      requestId,
    );
  }
  return null;
}

export function normalizeCarrierCode(raw) {
  const code = String(raw || "").trim().toUpperCase();
  if (code === "VTP" || code === "VIETTELPOST" || code === "VIETTEL-POST") return "VIETTEL_POST";
  if (code === "JT" || code === "J&T" || code === "JNT" || code === "JT-EXPRESS") return "JT_EXPRESS";
  if (code === "SHOPEE" || code === "SPX_EXPRESS" || code === "SHOPEE_EXPRESS") return "SPX";
  if (code === "NTX" || code === "NHATTIN" || code === "NHAT-TIN") return "NHAT_TIN";
  return code;
}

export function getCarrier(rawCode) {
  const code = normalizeCarrierCode(rawCode);
  return CARRIERS.find((c) => c.code === code) || null;
}

export function normalizeCarrierStatus(rawStatus) {
  const normalized = String(rawStatus ?? "").trim().toLowerCase();
  for (const [canonical, aliases] of Object.entries(STATUS_ALIASES)) {
    if (aliases.includes(normalized)) return canonical;
  }
  if (normalized.includes("deliver") && !normalized.includes("fail")) return "DELIVERED";
  if (normalized.includes("return") || normalized.includes("fail")) return "RETURNED";
  if (normalized.includes("cancel")) return "CANCELLED";
  if (normalized.includes("pick")) return "PACKING";
  if (normalized.includes("transit") || normalized.includes("ship")) return "SHIPPING";
  return "NEW";
}

export function estimateShippingQuotes({ carrierCode, weightGrams = 500, codAmount = 0, express = false }) {
  const list = carrierCode ? [getCarrier(carrierCode)].filter(Boolean) : CARRIERS;
  const weightKg = Math.max(0.5, Number(weightGrams || 500) / 1000);
  const extraKg = Math.max(0, Math.ceil(weightKg - 1));
  const safeCod = Math.max(0, Number(codAmount || 0));

  return list.map((carrier) => {
    const base = carrier.baseFeeVnd + extraKg * carrier.perKgVnd;
    const codFee = safeCod > 0 ? Math.round(safeCod * carrier.codRate) : 0;
    const expressSurcharge = express ? 12000 : 0;
    return {
      carrierCode: carrier.code,
      carrierName: carrier.name,
      currency: "VND",
      shippingFeeVnd: base + expressSurcharge,
      codFeeVnd: codFee,
      totalFeeVnd: base + expressSurcharge + codFee,
      estimatedHours: express ? "12-24h" : carrier.estimatedHours,
    };
  });
}

export function resolveTargetApp(referenceText = "") {
  const upper = String(referenceText || "").toUpperCase();
  if (upper.includes("SHOP") || upper.includes("TTA-") || upper.includes("SHOPTTA")) {
    return "shoptta";
  }
  if (upper.includes("POS-") || upper.includes("ALL1POS")) {
    return "pos";
  }
  if (upper.includes("ALL1WEB") || upper.includes("PORTAL-")) {
    return "all1-portal";
  }
  return "all1-crm";
}

async function proxyCoreService({ env, path, method = "GET", body, requestId, extraHeaders = {} }) {
  const origin = String(env?.CORE_SERVICES_ORIGIN || "").trim().replace(/\/+$/, "");
  if (!origin) return null;
  const headers = {
    "X-Request-Id": requestId,
    "X-Forwarded-By": SERVICE_NAME,
    ...extraHeaders,
  };
  const upstreamKey = env?.CORE_SERVICES_KEY || env?.GATEWAY_APP_KEY;
  if (upstreamKey) headers["X-ALL1-App-Key"] = upstreamKey;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const upstream = await fetch(`${origin}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await upstream.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  return jsonResponse(parsed, upstream.status, requestId, { "X-Gateway-Upstream": "core-services" });
}

function resolveR2Bucket(bucketName, env) {
  if (bucketName === "all1-vn") return env?.R2_ALL1 || null;
  if (bucketName === "shoptta") return env?.R2_SHOPTTA || null;
  return null;
}

export function sanitizeMediaKey(rawKey) {
  const decoded = decodeURIComponent(String(rawKey || "")).replace(/^\/+/, "");
  if (!decoded || decoded.length > 512) return null;
  if (decoded.includes("..") || decoded.includes("\\") || decoded.includes("\0")) return null;
  if (!/^[a-zA-Z0-9._\-/]+$/.test(decoded)) return null;
  return decoded;
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function safeForward(url, payload, requestId, appKey) {
  try {
    const headers = {
      "Content-Type": "application/json",
      "X-Request-Id": requestId,
      "X-Forwarded-By": SERVICE_NAME,
    };
    if (appKey) headers["X-ALL1-Gateway-Key"] = appKey;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    logEvent("info", "webhook_forwarded", { url, status: res.status, requestId });
  } catch (err) {
    logEvent("warn", "webhook_forward_failed", {
      url,
      error: err instanceof Error ? err.message : String(err),
      requestId,
    });
  }
}

function randomTrackingSuffix() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export default {
  async fetch(request, env, ctx) {
    const requestId = request.headers.get("X-Request-Id") || crypto.randomUUID();
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: securityHeaders(requestId) });
    }

    try {
      // 1. Health & Status (Public)
      if ((pathname === "/" || pathname === "/health" || pathname === "/v1/status") && method === "GET") {
        return jsonResponse(
          {
            status: "ok",
            service: SERVICE_NAME,
            version: SERVICE_VERSION,
            runtime: "cloudflare-workers",
            modules: ["shipping", "otp", "payments", "media", "inventory", "orders", "accounting", "auth", "channels", "ai"],
            bindings: {
              r2All1: Boolean(env?.R2_ALL1),
              r2Shoptta: Boolean(env?.R2_SHOPTTA),
              appKeyConfigured: Boolean(env?.GATEWAY_APP_KEY),
              coreServicesConfigured: Boolean(env?.CORE_SERVICES_ORIGIN),
            },
            origins: {
              all1Crm: env?.ALL1_CRM_ORIGIN || "https://chat.all1.vn",
              pos: env?.POS_ORIGIN || "https://pos.all1.vn",
              all1Portal: env?.ALL1_PORTAL_ORIGIN || "https://all1.vn",
              shoptta: env?.SHOPTTA_API_ORIGIN || "https://api.shop.all1.vn",
              coreServices: env?.CORE_SERVICES_ORIGIN || null,
            },
            carriersCount: CARRIERS.length,
            timestamp: new Date().toISOString(),
          },
          200,
          requestId,
        );
      }

      // 2. Public Shipping Carrier Catalog
      if (pathname === "/v1/shipping/carriers" && method === "GET") {
        return jsonResponse(
          {
            carriers: CARRIERS,
            canonicalStatuses: CANONICAL_SHIPPING_STATUSES,
            modes: ["ALL1_MASTER", "TENANT_OWN"],
          },
          200,
          requestId,
        );
      }

      // 3. Public Carrier Webhook Normalization & Routing
      const shippingWebhookMatch = pathname.match(/^\/webhooks\/shipping\/([^/]+)$/);
      if (shippingWebhookMatch && method === "POST") {
        const carrierCode = normalizeCarrierCode(shippingWebhookMatch[1]);
        const carrier = getCarrier(carrierCode);
        if (!carrier) {
          return jsonResponse({ code: "INVALID_CARRIER", message: `Unsupported carrier: ${shippingWebhookMatch[1]}` }, 400, requestId);
        }
        const payload = await readJsonBody(request);
        if (!payload || typeof payload !== "object") {
          return jsonResponse({ code: "INVALID_JSON", message: "Request body must be valid JSON" }, 400, requestId);
        }

        const proxied = await proxyCoreService({
          env,
          path: `/internal/shipping/webhooks/${encodeURIComponent(carrier.code)}`,
          method: "POST",
          body: payload,
          requestId,
        });
        if (proxied) return proxied;

        const rawStatus = payload.status || payload.Status || payload.status_id || payload.order_status || "new";
        const trackingCode = payload.trackingCode || payload.OrderCode || payload.label_id || payload.billcode || null;
        const orderCode = payload.orderCode || payload.ClientOrderCode || payload.partner_id || payload.txlogisticid || "";
        const canonicalStatus = normalizeCarrierStatus(rawStatus);
        const targetApp = resolveTargetApp(`${orderCode} ${payload.note || ""}`);

        const normalizedEvent = {
          eventId: crypto.randomUUID(),
          carrierCode: carrier.code,
          trackingCode,
          orderCode: orderCode || null,
          rawStatus: String(rawStatus),
          canonicalStatus,
          targetApp,
          receivedAt: new Date().toISOString(),
        };

        const forwardOrigin =
          targetApp === "shoptta"
            ? env?.SHOPTTA_API_ORIGIN || "https://api.shop.all1.vn"
            : env?.ALL1_CRM_ORIGIN || "https://chat.all1.vn";
        const forwardUrl = `${forwardOrigin}/api/v1/webhooks/gateway/shipping`;
        if (env?.FORWARD_WEBHOOKS === "true" && ctx?.waitUntil) {
          ctx.waitUntil(safeForward(forwardUrl, normalizedEvent, requestId, env?.GATEWAY_APP_KEY));
        }

        logEvent("info", "shipping_webhook_normalized", {
          carrierCode: carrier.code,
          canonicalStatus,
          targetApp,
          requestId,
        });
        return jsonResponse({ accepted: true, ...normalizedEvent }, 200, requestId);
      }

      // 4. Public Payment Webhook Router (VietQR / SePay / Tingee)
      const paymentWebhookMatch = pathname.match(/^\/webhooks\/payments\/([^/]+)$/);
      if (paymentWebhookMatch && method === "POST") {
        const provider = paymentWebhookMatch[1].trim().toLowerCase();
        if (!ALLOWED_PAYMENT_PROVIDERS.has(provider)) {
          return jsonResponse({ code: "INVALID_PROVIDER", message: `Unsupported payment provider: ${provider}` }, 400, requestId);
        }
        if (env?.PAYMENT_WEBHOOK_SECRET) {
          const incomingSecret =
            request.headers.get("X-Webhook-Secret") ||
            request.headers.get("Authorization")?.replace(/^Apikey\s+/i, "") ||
            "";
          const ok = await timingSafeStringEqual(incomingSecret, env.PAYMENT_WEBHOOK_SECRET);
          if (!ok) {
            return jsonResponse({ code: "FORBIDDEN", message: "Invalid payment webhook secret" }, 403, requestId);
          }
        }
        const payload = await readJsonBody(request);
        if (!payload || typeof payload !== "object") {
          return jsonResponse({ code: "INVALID_JSON", message: "Request body must be valid JSON" }, 400, requestId);
        }

        const proxied = await proxyCoreService({
          env,
          path: `/internal/payments/webhooks/${encodeURIComponent(provider)}`,
          method: "POST",
          body: payload,
          requestId,
        });
        if (proxied) return proxied;

        const memo = String(payload.content || payload.description || payload.transferContent || payload.reference || "");
        const amount = Number(payload.transferAmount ?? payload.amount ?? 0);
        const targetApp = resolveTargetApp(memo);

        const normalizedPayment = {
          eventId: crypto.randomUUID(),
          provider,
          memo,
          amount,
          targetApp,
          receivedAt: new Date().toISOString(),
        };

        const forwardOrigin =
          targetApp === "shoptta"
            ? env?.SHOPTTA_API_ORIGIN || "https://api.shop.all1.vn"
            : env?.ALL1_CRM_ORIGIN || "https://chat.all1.vn";
        const forwardUrl = `${forwardOrigin}/api/v1/webhooks/gateway/payments/${provider}`;
        if (env?.FORWARD_WEBHOOKS === "true" && ctx?.waitUntil) {
          ctx.waitUntil(safeForward(forwardUrl, normalizedPayment, requestId, env?.GATEWAY_APP_KEY));
        }

        logEvent("info", "payment_webhook_routed", { provider, targetApp, amount, requestId });
        return jsonResponse({ accepted: true, ...normalizedPayment }, 200, requestId);
      }

      // 4b. Public BlueSea SMS Delivery Report Webhook
      if (pathname === "/webhooks/notify/bluesea-dlr" && method === "POST") {
        const payload = (await readJsonBody(request)) || {};
        const proxied = await proxyCoreService({
          env,
          path: "/internal/notify/webhooks/bluesea-dlr",
          method: "POST",
          body: payload,
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse({ accepted: true, provider: "bluesea", receivedAt: new Date().toISOString() }, 200, requestId);
      }

      // 4c. Public JWKS Discovery (RS256 public key for offline microservice verification)
      if (pathname === "/.well-known/jwks.json" && method === "GET") {
        const proxied = await proxyCoreService({ env, path: "/internal/auth/.well-known/jwks.json", method: "GET", requestId });
        if (proxied) return proxied;
        return jsonResponse({ keys: [] }, 200, requestId);
      }

      // 4d. Public Multi-Platform Channel Webhooks -> channel-connector-service
      const channelWebhookMatch = pathname.match(/^\/webhooks\/channels\/([^/]+)$/);
      if (channelWebhookMatch && method === "POST") {
        const payload = (await readJsonBody(request)) || {};
        const proxied = await proxyCoreService({
          env,
          path: `/internal/channels/webhooks/${encodeURIComponent(channelWebhookMatch[1])}`,
          method: "POST",
          body: payload,
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse({ accepted: true, platform: channelWebhookMatch[1], receivedAt: new Date().toISOString() }, 200, requestId);
      }

      // 5. Public R2 Media Read (GET /v1/media/public/:bucket/:key+)
      const publicMediaMatch = pathname.match(/^\/v1\/media\/public\/([^/]+)\/(.+)$/);
      if (publicMediaMatch && (method === "GET" || method === "HEAD")) {
        const bucketName = publicMediaMatch[1];
        const bucket = resolveR2Bucket(bucketName, env);
        if (!bucket) {
          return jsonResponse({ code: "INVALID_BUCKET", message: `Unsupported bucket: ${bucketName}` }, 400, requestId);
        }
        const key = sanitizeMediaKey(publicMediaMatch[2]);
        if (!key) {
          return jsonResponse({ code: "INVALID_KEY", message: "Invalid media key path" }, 400, requestId);
        }
        const object = await bucket.get(key);
        if (!object) {
          return jsonResponse({ code: "NOT_FOUND", message: "Object not found" }, 404, requestId);
        }
        const headers = new Headers(
          securityHeaders(requestId, {
            "Cache-Control": "public, max-age=31536000, immutable",
            ETag: object.httpEtag || "",
            "Content-Type": object.httpMetadata?.contentType || "application/octet-stream",
          }),
        );
        return new Response(method === "HEAD" ? null : object.body, { status: 200, headers });
      }

      // ── All routes below require X-ALL1-App-Key authentication ──
      const authError = await requireAppKey(request, env, requestId);
      if (authError) return authError;

      // 6. Shipping Fee Quote
      if (pathname === "/v1/shipping/quote" && method === "POST") {
        const body = await readJsonBody(request);
        if (!body || typeof body !== "object") {
          return jsonResponse({ code: "INVALID_JSON", message: "Invalid JSON body" }, 400, requestId);
        }
        const proxied = await proxyCoreService({
          env,
          path: "/internal/shipping/quote",
          method: "POST",
          body,
          requestId,
        });
        if (proxied) return proxied;
        if (body.carrierCode && !getCarrier(body.carrierCode)) {
          return jsonResponse({ code: "INVALID_CARRIER", message: `Unsupported carrier: ${body.carrierCode}` }, 400, requestId);
        }
        const quotes = estimateShippingQuotes({
          carrierCode: body.carrierCode,
          weightGrams: body.weightGrams,
          codAmount: body.codAmount,
          express: Boolean(body.express),
        });
        return jsonResponse({ quotes }, 200, requestId);
      }

      // 7. Create Unified Shipment
      if (pathname === "/v1/shipping/orders" && method === "POST") {
        const body = await readJsonBody(request);
        if (!body || typeof body !== "object") {
          return jsonResponse({ code: "INVALID_JSON", message: "Invalid JSON body" }, 400, requestId);
        }
        const proxied = await proxyCoreService({
          env,
          path: "/internal/shipping/orders",
          method: "POST",
          body,
          requestId,
          extraHeaders: request.headers.get("X-Workspace-Id") ? { "X-Workspace-Id": request.headers.get("X-Workspace-Id") } : {},
        });
        if (proxied) return proxied;
        const carrier = getCarrier(body.carrierCode);
        if (!carrier) {
          return jsonResponse({ code: "INVALID_CARRIER", message: "carrierCode is required and must be supported" }, 400, requestId);
        }
        if (!body.orderCode || !body.recipientName || !body.recipientPhone || !body.recipientAddress) {
          return jsonResponse(
            {
              code: "VALIDATION_ERROR",
              message: "orderCode, recipientName, recipientPhone, and recipientAddress are required",
            },
            400,
            requestId,
          );
        }

        const [quote] = estimateShippingQuotes({
          carrierCode: carrier.code,
          weightGrams: body.weightGrams,
          codAmount: body.codAmount,
          express: Boolean(body.express),
        });
        const trackingCode = `${carrier.shortCode.replace(/[^A-Z0-9]/g, "")}${randomTrackingSuffix()}`;

        return jsonResponse(
          {
            shipmentId: crypto.randomUUID(),
            orderCode: String(body.orderCode).trim(),
            carrierCode: carrier.code,
            mode: body.mode === "TENANT_OWN" ? "TENANT_OWN" : "ALL1_MASTER",
            trackingCode,
            canonicalStatus: "NEW",
            estimatedFeeVnd: quote.totalFeeVnd,
            createdAt: new Date().toISOString(),
          },
          201,
          requestId,
        );
      }

      // 7b. Lookup Unified Shipment by tracking code
      const trackingLookupMatch = pathname.match(/^\/v1\/shipping\/orders\/([^/]+)$/);
      if (trackingLookupMatch && method === "GET") {
        const proxied = await proxyCoreService({
          env,
          path: `/internal/shipping/orders/${encodeURIComponent(decodeURIComponent(trackingLookupMatch[1]))}`,
          method: "GET",
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse({ code: "NOT_CONFIGURED", message: "Core shipping service upstream is not configured" }, 503, requestId);
      }

      // 8. Cancel Unified Shipment
      const cancelMatch = pathname.match(/^\/v1\/shipping\/orders\/([^/]+)\/cancel$/);
      if (cancelMatch && method === "POST") {
        const body = (await readJsonBody(request)) || {};
        const proxied = await proxyCoreService({
          env,
          path: `/internal/shipping/orders/${encodeURIComponent(decodeURIComponent(cancelMatch[1]))}/cancel`,
          method: "POST",
          body,
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse(
          {
            trackingCode: decodeURIComponent(cancelMatch[1]),
            canonicalStatus: "CANCELLED",
            reason: body.reason || "USER_REQUESTED",
            cancelledAt: new Date().toISOString(),
          },
          200,
          requestId,
        );
      }

      // 8b. Unified Payment VietQR Intent, Lookup & Transactions
      if (pathname === "/v1/payments/vietqr" && method === "POST") {
        const body = await readJsonBody(request);
        if (!body || typeof body !== "object") {
          return jsonResponse({ code: "INVALID_JSON", message: "Invalid JSON body" }, 400, requestId);
        }
        const proxied = await proxyCoreService({
          env,
          path: "/internal/payments/vietqr",
          method: "POST",
          body,
          requestId,
          extraHeaders: request.headers.get("X-Workspace-Id") ? { "X-Workspace-Id": request.headers.get("X-Workspace-Id") } : {},
        });
        if (proxied) return proxied;
        return jsonResponse({ code: "NOT_CONFIGURED", message: "Core payment service upstream is not configured" }, 503, requestId);
      }

      const paymentIntentMatch = pathname.match(/^\/v1\/payments\/intents\/([^/]+)$/);
      if (paymentIntentMatch && method === "GET") {
        const proxied = await proxyCoreService({
          env,
          path: `/internal/payments/intents/${encodeURIComponent(decodeURIComponent(paymentIntentMatch[1]))}`,
          method: "GET",
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse({ code: "NOT_CONFIGURED", message: "Core payment service upstream is not configured" }, 503, requestId);
      }

      if (pathname === "/v1/payments/transactions" && method === "GET") {
        const proxied = await proxyCoreService({
          env,
          path: `/internal/payments/transactions${url.search || ""}`,
          method: "GET",
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse({ code: "NOT_CONFIGURED", message: "Core payment service upstream is not configured" }, 503, requestId);
      }

      // 9. Unified OTP & Notification Gateway (Zalo ZNS / BlueSea SMS / Email)
      if (pathname === "/v1/otp/send" && method === "POST") {
        const body = await readJsonBody(request);
        if (!body || typeof body !== "object") {
          return jsonResponse({ code: "INVALID_JSON", message: "Invalid JSON body" }, 400, requestId);
        }
        const proxied = await proxyCoreService({
          env,
          path: "/internal/notify/otp/send",
          method: "POST",
          body,
          requestId,
          extraHeaders: request.headers.get("X-Workspace-Id") ? { "X-Workspace-Id": request.headers.get("X-Workspace-Id") } : {},
        });
        if (proxied) return proxied;
        const channel = String(body.channel || "").trim().toUpperCase();
        const recipient = String(body.recipient || "").trim();
        const code = String(body.code || "").trim();
        if (!ALLOWED_OTP_CHANNELS.has(channel)) {
          return jsonResponse(
            { code: "INVALID_CHANNEL", message: "channel must be one of ZALO_ZNS, BLUESEA_SMS, FIREBASE_SMS, EMAIL, SMS" },
            400,
            requestId,
          );
        }
        if (!recipient || !/^\d{4,8}$/.test(code)) {
          return jsonResponse(
            { code: "VALIDATION_ERROR", message: "recipient and 4-8 digit numeric code are required" },
            400,
            requestId,
          );
        }

        const dispatchId = crypto.randomUUID();
        let deliveredUpstream = false;
        if (env?.MICROSERVICES_GATEWAY_ORIGIN) {
          const upstreamUrl = `${env.MICROSERVICES_GATEWAY_ORIGIN}/api/v1/notifications/internal/otp`;
          if (ctx?.waitUntil) {
            ctx.waitUntil(
              safeForward(
                upstreamUrl,
                { dispatchId, channel, recipient, templateId: body.templateId || "default_otp", ttlSeconds: body.ttlSeconds || 300 },
                requestId,
                env.GATEWAY_APP_KEY,
              ),
            );
            deliveredUpstream = true;
          }
        }

        logEvent("info", "otp_dispatched", { dispatchId, channel, deliveredUpstream, requestId });
        return jsonResponse(
          {
            dispatchId,
            channel,
            status: "QUEUED",
            ttlSeconds: Number(body.ttlSeconds || 300),
            deliveredUpstream,
            createdAt: new Date().toISOString(),
          },
          202,
          requestId,
        );
      }

      if (pathname === "/v1/notify/send" && method === "POST") {
        const body = await readJsonBody(request);
        if (!body || typeof body !== "object") {
          return jsonResponse({ code: "INVALID_JSON", message: "Invalid JSON body" }, 400, requestId);
        }
        const proxied = await proxyCoreService({
          env,
          path: "/internal/notify/send",
          method: "POST",
          body,
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse({ code: "NOT_CONFIGURED", message: "Core notification service upstream is not configured" }, 503, requestId);
      }

      if (pathname === "/v1/notify/logs" && method === "GET") {
        const proxied = await proxyCoreService({
          env,
          path: `/internal/notify/logs${url.search || ""}`,
          method: "GET",
          requestId,
        });
        if (proxied) return proxied;
        return jsonResponse({ code: "NOT_CONFIGURED", message: "Core notification service upstream is not configured" }, 503, requestId);
      }

      // 9b. GĐ 2 POS & Inventory Canonical Routes -> catalog-inventory, order, accounting services
      const posWsHeaders = request.headers.get("X-Workspace-Id") ? { "X-Workspace-Id": request.headers.get("X-Workspace-Id") } : {};
      if (pathname === "/v1/warehouses" || pathname.startsWith("/v1/warehouses/")
          || pathname === "/v1/products" || pathname.startsWith("/v1/products/")
          || pathname === "/v1/inventory" || pathname.startsWith("/v1/inventory/")) {
        const subPath = pathname.replace(/^\/v1/, "");
        const body = method === "GET" || method === "HEAD" ? undefined : (await readJsonBody(request)) ?? undefined;
        const proxied = await proxyCoreService({
          env,
          path: `/internal/inventory${subPath}${url.search || ""}`,
          method,
          body,
          requestId,
          extraHeaders: posWsHeaders,
        });
        if (proxied) return proxied;
      }
      if (pathname === "/v1/orders" || pathname.startsWith("/v1/orders/")
          || pathname.startsWith("/v1/pos/")
          || pathname.startsWith("/v1/packing/")
          || pathname.startsWith("/v1/cod/")) {
        const subPath = pathname.replace(/^\/v1/, "");
        const body = method === "GET" || method === "HEAD" ? undefined : (await readJsonBody(request)) ?? undefined;
        const proxied = await proxyCoreService({
          env,
          path: `/internal/orders${subPath}${url.search || ""}`,
          method,
          body,
          requestId,
          extraHeaders: posWsHeaders,
        });
        if (proxied) return proxied;
      }
      if (pathname.startsWith("/v1/tax/") || pathname.startsWith("/v1/kiotviet/") || pathname.startsWith("/v1/ledger/")) {
        const subPath = pathname.replace(/^\/v1/, "");
        const body = method === "GET" || method === "HEAD" ? undefined : (await readJsonBody(request)) ?? undefined;
        const proxied = await proxyCoreService({
          env,
          path: `/internal/accounting${subPath}${url.search || ""}`,
          method,
          body,
          requestId,
          extraHeaders: posWsHeaders,
        });
        if (proxied) return proxied;
      }

      // 9c. GĐ 3 Auth/Tenant, Channels & AI/MCP Canonical Routes
      if (pathname.startsWith("/v1/auth/") || pathname.startsWith("/v1/tenants/")) {
        const subPath = pathname.replace(/^\/v1/, "");
        const body = method === "GET" || method === "HEAD" ? undefined : (await readJsonBody(request)) ?? undefined;
        const proxied = await proxyCoreService({ env, path: `/internal/auth${subPath}${url.search || ""}`, method, body, requestId, extraHeaders: posWsHeaders });
        if (proxied) return proxied;
      }
      if (pathname === "/v1/channels" || pathname.startsWith("/v1/channels/")) {
        const subPath = pathname.replace(/^\/v1/, "");
        const body = method === "GET" || method === "HEAD" ? undefined : (await readJsonBody(request)) ?? undefined;
        const proxied = await proxyCoreService({ env, path: `/internal/channels${subPath}${url.search || ""}`, method, body, requestId, extraHeaders: posWsHeaders });
        if (proxied) return proxied;
      }
      if (pathname.startsWith("/v1/ai/") || pathname.startsWith("/v1/mcp/")) {
        const subPath = pathname.replace(/^\/v1/, "");
        const body = method === "GET" || method === "HEAD" ? undefined : (await readJsonBody(request)) ?? undefined;
        const proxied = await proxyCoreService({ env, path: `/internal/ai${subPath}${url.search || ""}`, method, body, requestId, extraHeaders: posWsHeaders });
        if (proxied) return proxied;
      }

      // 10. R2 Media Upload (POST /v1/media/upload?bucket=all1-vn&key=folder/file.png)
      if (pathname === "/v1/media/upload" && method === "POST") {
        const bucketName = url.searchParams.get("bucket") || "all1-vn";
        const bucket = resolveR2Bucket(bucketName, env);
        if (!bucket) {
          return jsonResponse({ code: "INVALID_BUCKET", message: `Unsupported bucket: ${bucketName}` }, 400, requestId);
        }
        const key = sanitizeMediaKey(url.searchParams.get("key") || "");
        if (!key) {
          return jsonResponse({ code: "INVALID_KEY", message: "Valid query param key is required" }, 400, requestId);
        }
        const buffer = await request.arrayBuffer();
        if (buffer.byteLength === 0) {
          return jsonResponse({ code: "EMPTY_BODY", message: "Upload body cannot be empty" }, 400, requestId);
        }
        if (buffer.byteLength > MAX_UPLOAD_BYTES) {
          return jsonResponse({ code: "PAYLOAD_TOO_LARGE", message: "Max upload size is 10MB" }, 413, requestId);
        }

        const contentType = request.headers.get("Content-Type") || "application/octet-stream";
        const putResult = await bucket.put(key, buffer, {
          httpMetadata: { contentType },
          customMetadata: { uploadedBy: SERVICE_NAME, requestId },
        });
        const publicOrigin = env?.PUBLIC_GATEWAY_ORIGIN || "https://gw.all1.vn";
        return jsonResponse(
          {
            bucket: bucketName,
            key,
            size: buffer.byteLength,
            contentType,
            etag: putResult?.httpEtag || null,
            publicUrl: `${publicOrigin}/v1/media/public/${bucketName}/${key}`,
          },
          201,
          requestId,
        );
      }

      // 11. R2 Media Delete (DELETE /v1/media/:bucket/:key+)
      const deleteMediaMatch = pathname.match(/^\/v1\/media\/([^/]+)\/(.+)$/);
      if (deleteMediaMatch && method === "DELETE") {
        const bucketName = deleteMediaMatch[1];
        const bucket = resolveR2Bucket(bucketName, env);
        if (!bucket) {
          return jsonResponse({ code: "INVALID_BUCKET", message: `Unsupported bucket: ${bucketName}` }, 400, requestId);
        }
        const key = sanitizeMediaKey(deleteMediaMatch[2]);
        if (!key) {
          return jsonResponse({ code: "INVALID_KEY", message: "Invalid media key path" }, 400, requestId);
        }
        await bucket.delete(key);
        return jsonResponse({ deleted: true, bucket: bucketName, key }, 200, requestId);
      }

      return jsonResponse({ code: "NOT_FOUND", message: `Route ${method} ${pathname} not found` }, 404, requestId);
    } catch (err) {
      logEvent("error", "unhandled_worker_error", {
        method,
        pathname,
        error: err instanceof Error ? err.message : String(err),
        requestId,
      });
      return jsonResponse({ code: "INTERNAL_ERROR", message: "Unexpected gateway error" }, 500, requestId);
    }
  },
};
