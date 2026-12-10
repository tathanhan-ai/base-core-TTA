const crypto = require("crypto");
const express = require("express");
const {
  CARRIERS,
  CANONICAL_SHIPPING_STATUSES,
  EVENT_TYPES,
  PG_SCHEMAS,
  createDomainEvent,
  estimateShippingQuotes,
  getCarrier,
  normalizeCarrierCode,
  normalizeCarrierStatus,
  resolveTargetApp,
} = require("@all1/shared-schema");
const { asyncHandler, requireAppKey } = require("@internal/backend-core");
const { createShippingStore } = require("./store");

function createShippingRoutes({ store, eventBus } = {}) {
  const shippingStore = store || createShippingStore(null);
  const router = express.Router();

  const manifest = {
    service: "shipping-service",
    schema: PG_SCHEMAS.SHIPPING,
    owns: [
      "Unified 6 Vietnam shipping carriers (GHN, GHTK, Viettel Post, J&T, SPX, Nhất Tín)",
      "Shipping fee estimation across carriers",
      "Idempotent shipment creation, lookup & cancellation persisted in PostgreSQL (shipping.*)",
      "Canonical 6-status carrier webhook normalization + Redis Streams event publishing",
    ],
    endpoints: [
      "GET /carriers",
      "POST /quote",
      "POST /orders",
      "GET /orders/:trackingCode",
      "POST /orders/:trackingCode/cancel",
      "POST /webhooks/:carrier",
    ],
    sharedGatewayUrl: process.env.ALL1_SHARED_GATEWAY_URL || "https://gw.all1.vn",
  };

  router.get("/", (_req, res) => res.json(manifest));
  router.get("/manifest", (_req, res) => res.json(manifest));

  router.get("/carriers", (_req, res) => {
    res.json({
      carriers: CARRIERS,
      canonicalStatuses: CANONICAL_SHIPPING_STATUSES,
      modes: ["ALL1_MASTER", "TENANT_OWN"],
    });
  });

  router.post(
    "/quote",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const { carrierCode, weightGrams = 500, codAmount = 0, express = false } = req.body || {};
      if (carrierCode && !getCarrier(carrierCode)) {
        res.status(400).json({ code: "INVALID_CARRIER", message: `Unsupported carrier: ${carrierCode}` });
        return;
      }
      const quotes = estimateShippingQuotes({ carrierCode, weightGrams, codAmount, express: Boolean(express) });
      res.json({ quotes });
    }),
  );

  router.post(
    "/orders",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const {
        carrierCode,
        orderCode,
        recipientName,
        recipientPhone,
        recipientAddress,
        weightGrams = 500,
        codAmount = 0,
        express = false,
        mode = "ALL1_MASTER",
        workspaceId,
        idempotencyKey,
        metadata,
      } = req.body || {};

      const carrier = getCarrier(carrierCode);
      if (!carrier) {
        res.status(400).json({ code: "INVALID_CARRIER", message: "carrierCode is required and must be supported" });
        return;
      }
      if (!orderCode || !recipientName || !recipientPhone || !recipientAddress) {
        res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "orderCode, recipientName, recipientPhone, and recipientAddress are required",
        });
        return;
      }

      const [quote] = estimateShippingQuotes({
        carrierCode: carrier.code,
        weightGrams,
        codAmount,
        express: Boolean(express),
      });
      const trackingCode = `${carrier.shortCode.replace(/[^A-Z0-9]/g, "")}${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const resolvedWorkspace = String(workspaceId || req.get("x-workspace-id") || "default").trim();
      const targetApp = resolveTargetApp(orderCode);

      const { shipment, duplicate } = await shippingStore.createShipment({
        workspaceId: resolvedWorkspace,
        targetApp,
        idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : String(orderCode).trim(),
        orderCode: String(orderCode).trim(),
        carrierCode: carrier.code,
        mode: mode === "TENANT_OWN" ? "TENANT_OWN" : "ALL1_MASTER",
        trackingCode,
        recipientName: String(recipientName).trim(),
        recipientPhone: String(recipientPhone).trim(),
        recipientAddress: String(recipientAddress).trim(),
        weightGrams: Math.max(100, Number(weightGrams || 500)),
        codAmountVnd: Math.max(0, Number(codAmount || 0)),
        estimatedFeeVnd: quote.totalFeeVnd,
        metadata,
      });

      if (!duplicate && eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.SHIPMENT_CREATED,
            workspaceId: resolvedWorkspace,
            idempotencyKey: shipment.shipmentId,
            requestId: req.requestId,
            payload: {
              shipmentId: shipment.shipmentId,
              orderCode: shipment.orderCode,
              carrierCode: shipment.carrierCode,
              trackingCode: shipment.trackingCode,
              estimatedFeeVnd: shipment.estimatedFeeVnd,
              targetApp: shipment.targetApp,
            },
          }),
        );
      }

      res.status(duplicate ? 200 : 201).json({ ...shipment, duplicate });
    }),
  );

  router.get(
    "/orders/:trackingCode",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const trackingCode = String(req.params.trackingCode || "").trim();
      const found = await shippingStore.findByTrackingCode(trackingCode);
      if (!found) {
        res.status(404).json({ code: "NOT_FOUND", message: `Shipment ${trackingCode} not found` });
        return;
      }
      res.json(found);
    }),
  );

  router.post(
    "/orders/:trackingCode/cancel",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const trackingCode = String(req.params.trackingCode || "").trim();
      if (!trackingCode) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "trackingCode is required" });
        return;
      }
      const reason = String(req.body?.reason || "USER_REQUESTED").trim();
      const result = await shippingStore.cancelShipment(trackingCode, reason);
      if (eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.SHIPMENT_CANCELLED,
            workspaceId: req.get("x-workspace-id") || null,
            idempotencyKey: `cancel:${trackingCode}`,
            requestId: req.requestId,
            payload: result,
          }),
        );
      }
      res.json(result);
    }),
  );

  router.post(
    "/webhooks/:carrier",
    asyncHandler(async (req, res) => {
      const carrierCode = normalizeCarrierCode(req.params.carrier);
      const carrier = getCarrier(carrierCode);
      if (!carrier) {
        res.status(400).json({ code: "INVALID_CARRIER", message: `Unsupported carrier webhook: ${req.params.carrier}` });
        return;
      }

      const payload = req.body || {};
      const rawStatus = payload.status || payload.Status || payload.status_id || payload.order_status || "new";
      const trackingCode = payload.trackingCode || payload.OrderCode || payload.label_id || payload.billcode || null;
      const orderCode = payload.orderCode || payload.ClientOrderCode || payload.partner_id || payload.txlogisticid || "";
      const canonicalStatus = normalizeCarrierStatus(rawStatus);
      const targetApp = resolveTargetApp(`${orderCode} ${payload.note || ""}`);

      const event = await shippingStore.recordWebhookEvent({
        carrierCode: carrier.code,
        trackingCode: trackingCode ? String(trackingCode).trim() : null,
        orderCode: orderCode ? String(orderCode).trim() : null,
        rawStatus: String(rawStatus),
        canonicalStatus,
        targetApp,
        rawPayload: payload,
      });

      if (eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.SHIPMENT_STATUS_CHANGED,
            idempotencyKey: event.eventId,
            requestId: req.requestId,
            payload: event,
          }),
        );
      }

      res.json({ accepted: true, ...event });
    }),
  );

  return router;
}

module.exports = createShippingRoutes;
module.exports.createShippingRoutes = createShippingRoutes;
