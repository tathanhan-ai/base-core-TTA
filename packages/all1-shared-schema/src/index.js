const crypto = require("crypto");

/** Canonical PostgreSQL schema names (1 schema per microservice). */
const PG_SCHEMAS = Object.freeze({
  AUTH: "auth",
  TENANT: "tenant",
  NOTIFY: "notify",
  PAYMENT: "payment",
  SHIPPING: "shipping",
  MEDIA: "media",
  INVENTORY: "inventory",
  ORDERS: "orders",
  ACCOUNTING: "accounting",
  CHANNELS: "channels",
  INBOX: "inbox",
  CRM: "crm",
  AI: "ai",
});

/** Canonical domain event types published on Redis Streams (all1:events). */
const EVENT_TYPES = Object.freeze({
  NOTIFICATION_DISPATCHED: "notification.dispatched",
  NOTIFICATION_DLR_RECEIVED: "notification.dlr_received",
  PAYMENT_INTENT_CREATED: "payment.intent_created",
  PAYMENT_PAID: "payment.paid",
  SHIPMENT_CREATED: "shipment.created",
  SHIPMENT_CANCELLED: "shipment.cancelled",
  SHIPMENT_STATUS_CHANGED: "shipment.status_changed",
  ORDER_CREATED: "order.created",
  ORDER_UPDATED: "order.updated",
  CHANNEL_INBOUND_MESSAGE: "channel.inbound_message",
  AI_MCP_TOOL_CALLED: "ai.mcp_tool_called",
  TENANT_ENTITLEMENT_UPDATED: "tenant.entitlement_updated",
});

/** Canonical 6 Vietnam shipping carriers across all ALL1 apps. */
const CARRIERS = Object.freeze([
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

const CANONICAL_SHIPPING_STATUSES = Object.freeze([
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
  CANCELLED: ["cancel", "cancelled", "canceled", "-1", "107", "201_cancel", "lost", "damage"],
};

const PAYMENT_PROVIDERS = Object.freeze(["tingee", "vietqr", "sepay"]);
const PAYMENT_STATUSES = Object.freeze(["PENDING", "PAID", "EXPIRED", "FAILED"]);
const NOTIFICATION_CHANNELS = Object.freeze(["ZALO_ZNS", "BLUESEA_SMS", "SMS", "FIREBASE_SMS", "EMAIL"]);

function normalizeCarrierCode(raw) {
  const code = String(raw || "").trim().toUpperCase();
  if (code === "VTP" || code === "VIETTELPOST" || code === "VIETTEL-POST") return "VIETTEL_POST";
  if (code === "JT" || code === "J&T" || code === "JNT" || code === "JT-EXPRESS") return "JT_EXPRESS";
  if (code === "SHOPEE" || code === "SPX_EXPRESS" || code === "SHOPEE_EXPRESS") return "SPX";
  if (code === "NTX" || code === "NHATTIN" || code === "NHAT-TIN") return "NHAT_TIN";
  return code;
}

function getCarrier(rawCode) {
  const code = normalizeCarrierCode(rawCode);
  return CARRIERS.find((c) => c.code === code) || null;
}

function normalizeCarrierStatus(rawStatus) {
  const normalized = String(rawStatus ?? "").trim().toLowerCase();
  for (const [canonical, aliases] of Object.entries(STATUS_ALIASES)) {
    if (aliases.includes(normalized)) return canonical;
  }
  if (normalized.includes("deliver") && !normalized.includes("fail")) return "DELIVERED";
  if (normalized.includes("return") || normalized.includes("fail")) return "RETURNED";
  if (normalized.includes("cancel")) return "CANCELLED";
  if (normalized.includes("pick") || normalized.includes("pack")) return "PACKING";
  if (normalized.includes("transit") || normalized.includes("ship")) return "SHIPPING";
  return "NEW";
}

function estimateShippingQuotes({ carrierCode, weightGrams = 500, codAmount = 0, express = false }) {
  const targetCarriers = carrierCode ? [getCarrier(carrierCode)].filter(Boolean) : CARRIERS;
  const weightKg = Math.max(0.5, Number(weightGrams || 500) / 1000);
  const extraKg = Math.max(0, Math.ceil(weightKg - 1));
  const safeCod = Math.max(0, Number(codAmount || 0));

  return targetCarriers.map((carrier) => {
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

function resolveTargetApp(referenceText) {
  const text = String(referenceText || "").toUpperCase();
  if (text.includes("SHOPTTA") || text.includes("TTA-") || text.includes("STTA")) return "shoptta";
  if (text.includes("POS-") || text.includes("ALL1POS")) return "pos";
  if (text.includes("ALL1WEB") || text.includes("PORTAL-")) return "all1-portal";
  return "all1-crm";
}

function buildVietQrUrl({ bankCode, accountNumber, accountName = "", amountVnd = 0, memo = "" }) {
  const bank = encodeURIComponent(String(bankCode || "").trim());
  const acc = encodeURIComponent(String(accountNumber || "").trim());
  const params = new URLSearchParams();
  if (Number(amountVnd) > 0) params.set("amount", String(Math.round(Number(amountVnd))));
  if (memo) params.set("addInfo", String(memo).trim());
  if (accountName) params.set("accountName", String(accountName).trim());
  const qs = params.toString();
  return `https://img.vietqr.io/image/${bank}-${acc}-compact2.png${qs ? `?${qs}` : ""}`;
}

function createDomainEvent({ type, workspaceId = null, idempotencyKey = null, requestId = null, payload = {} }) {
  return {
    eventId: crypto.randomUUID(),
    type,
    workspaceId,
    idempotencyKey: idempotencyKey || crypto.randomUUID(),
    requestId: requestId || crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    payload,
  };
}

module.exports = {
  PG_SCHEMAS,
  EVENT_TYPES,
  CARRIERS,
  CANONICAL_SHIPPING_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  NOTIFICATION_CHANNELS,
  normalizeCarrierCode,
  getCarrier,
  normalizeCarrierStatus,
  estimateShippingQuotes,
  resolveTargetApp,
  buildVietQrUrl,
  createDomainEvent,
};
