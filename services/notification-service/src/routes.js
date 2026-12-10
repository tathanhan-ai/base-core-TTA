const crypto = require("crypto");
const express = require("express");
const {
  EVENT_TYPES,
  NOTIFICATION_CHANNELS,
  PG_SCHEMAS,
  createDomainEvent,
} = require("@all1/shared-schema");
const { asyncHandler, requireAppKey } = require("@internal/backend-core");
const { createNotificationStore } = require("./store");

const ALLOWED_CHANNELS = new Set(NOTIFICATION_CHANNELS);

function createNotificationRoutes({ store, eventBus, dispatcher } = {}) {
  const notifyStore = store || createNotificationStore(null);
  const router = express.Router();

  const manifest = {
    service: "notification-service",
    schema: PG_SCHEMAS.NOTIFY,
    owns: [
      "Unified OTP & Notification dispatch (Zalo ZNS -> BlueSea SMS -> Firebase/Email)",
      "Dispatch audit logs & BlueSea DLR webhook tracking persisted in PostgreSQL (notify.*)",
      "Event broadcasting via Redis Streams (all1:events)",
    ],
    endpoints: [
      "POST /otp/send",
      "POST /internal/otp",
      "POST /send",
      "GET /logs",
      "POST /webhooks/bluesea-dlr",
    ],
  };

  router.get("/", (_req, res) => res.json(manifest));
  router.get("/manifest", (_req, res) => res.json(manifest));

  async function dispatchOtp(req, res) {
    const body = req.body || {};
    const channel = String(body.channel || "ZALO_ZNS").trim().toUpperCase();
    const recipient = String(body.recipient || body.email || body.phone || "").trim();
    const code = String(body.code || body.otp || "").trim();
    const ttlSeconds = Math.max(60, Math.min(3600, Number(body.ttlSeconds || 300)));
    const serviceName = String(body.serviceName || "ALL1").trim();
    const templateCode = String(body.templateId || body.templateCode || "default_otp").trim();
    const appCode = String(body.appCode || req.get("x-all1-app-code") || "all1-web").trim();
    const workspaceId = String(body.workspaceId || req.get("x-workspace-id") || "default").trim();

    if (!ALLOWED_CHANNELS.has(channel)) {
      res.status(400).json({
        code: "INVALID_CHANNEL",
        message: `channel must be one of ${NOTIFICATION_CHANNELS.join(", ")}`,
      });
      return;
    }
    if (!recipient || (code && !/^\d{4,8}$/.test(code))) {
      res.status(400).json({
        code: "VALIDATION_ERROR",
        message: "recipient is required and code (when provided) must be 4-8 digits",
      });
      return;
    }

    const dispatchId = body.dispatchId ? String(body.dispatchId) : crypto.randomUUID();
    let status = "QUEUED";
    let providerMessageId = null;
    let fallbackChannel = null;
    let errorMessage = null;

    if (typeof dispatcher === "function") {
      const result = await dispatcher({ dispatchId, channel, recipient, code, serviceName, templateCode, ttlSeconds });
      status = result?.status || "SENT";
      providerMessageId = result?.providerMessageId || null;
      fallbackChannel = result?.fallbackChannel || null;
      errorMessage = result?.errorMessage || null;
    } else if (process.env.BLUESEA_API_KEY && (channel === "SMS" || channel === "BLUESEA_SMS")) {
      const base = (process.env.BLUESEA_BASE_URL || "https://api-smarketing.bluesea.com.vn/api/v1").replace(/\/$/, "");
      try {
        const resp = await fetch(`${base}/sms/send`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "bs-api-key": process.env.BLUESEA_API_KEY,
          },
          body: JSON.stringify({
            brandname: process.env.BLUESEA_BRANDNAME || "ALL1.VN",
            template_code: process.env.BLUESEA_TEMPLATE_CODE || templateCode,
            phone: recipient,
            params: { service_name: serviceName, otp: code },
            request_id: dispatchId,
          }),
          signal: AbortSignal.timeout(8000),
        });
        const data = await resp.json().catch(() => ({}));
        status = resp.ok ? "SENT" : "FAILED";
        providerMessageId = data?.id || data?.data?.id || null;
        if (!resp.ok) errorMessage = data?.message || `HTTP ${resp.status}`;
      } catch (err) {
        status = "FAILED";
        errorMessage = err.message;
      }
    }

    const entry = await notifyStore.recordDispatch({
      dispatchId,
      workspaceId,
      appCode,
      channel,
      fallbackChannel,
      recipient,
      templateCode,
      serviceName,
      code,
      status,
      providerMessageId,
      errorMessage,
      requestId: req.requestId,
    });

    if (eventBus) {
      await eventBus.publish(
        createDomainEvent({
          type: EVENT_TYPES.NOTIFICATION_DISPATCHED,
          workspaceId,
          idempotencyKey: dispatchId,
          requestId: req.requestId,
          payload: {
            dispatchId: entry.dispatchId,
            channel: entry.channel,
            fallbackChannel: entry.fallbackChannel,
            status: entry.status,
            appCode: entry.appCode,
          },
        }),
      );
    }

    res.status(status === "SENT" ? 200 : 202).json({
      ...entry,
      ttlSeconds,
      deliveredUpstream: true,
    });
  }

  router.post("/otp/send", requireAppKey, asyncHandler(dispatchOtp));
  router.post("/internal/otp", requireAppKey, asyncHandler(dispatchOtp));

  router.post(
    "/send",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const { channel = "ZALO_ZNS", recipient, templateCode = "transactional", serviceName = "ALL1", appCode, workspaceId } =
        req.body || {};
      const normChannel = String(channel).trim().toUpperCase();
      if (!ALLOWED_CHANNELS.has(normChannel) || !recipient) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "Valid channel and recipient are required" });
        return;
      }
      const entry = await notifyStore.recordDispatch({
        workspaceId: workspaceId || req.get("x-workspace-id") || "default",
        appCode: appCode || req.get("x-all1-app-code") || "all1-web",
        channel: normChannel,
        recipient: String(recipient).trim(),
        templateCode: String(templateCode).trim(),
        serviceName: String(serviceName).trim(),
        status: "QUEUED",
        requestId: req.requestId,
      });
      res.status(202).json(entry);
    }),
  );

  router.get(
    "/logs",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const items = await notifyStore.listLogs(req.query?.limit);
      res.json({ count: items.length, items });
    }),
  );

  router.post(
    "/webhooks/bluesea-dlr",
    asyncHandler(async (req, res) => {
      const payload = req.body || {};
      const providerMessageId = payload.request_id || payload.messageId || payload.id || null;
      const status = String(payload.status || payload.dlr_status || "RECEIVED").trim().toUpperCase();
      const ev = await notifyStore.recordDlr({
        provider: "bluesea",
        providerMessageId: providerMessageId ? String(providerMessageId) : null,
        status,
        rawPayload: payload,
      });
      if (eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.NOTIFICATION_DLR_RECEIVED,
            idempotencyKey: ev.dlrId,
            requestId: req.requestId,
            payload: ev,
          }),
        );
      }
      res.json({ accepted: true, ...ev });
    }),
  );

  return router;
}

module.exports = createNotificationRoutes;
module.exports.createNotificationRoutes = createNotificationRoutes;
