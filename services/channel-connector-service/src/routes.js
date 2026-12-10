const crypto = require("crypto");
const express = require("express");
const { EVENT_TYPES, PG_SCHEMAS, createDomainEvent } = require("@all1/shared-schema");
const { asyncHandler, requireAppKey } = require("@internal/backend-core");
const { createChannelStore } = require("./store");

const PLATFORMS = new Set([
  "FACEBOOK",
  "ZALO_OA",
  "ZALO_PERSONAL",
  "TIKTOK",
  "YOUTUBE",
  "INSTAGRAM",
  "TELEGRAM",
  "SHOPEE",
  "THREADS",
  "WEBCHAT",
]);

function normalizePlatform(raw) {
  const p = String(raw || "").trim().toUpperCase().replace(/-/g, "_");
  if (p === "FB" || p === "FACEBOOK_PAGE") return "FACEBOOK";
  if (p === "ZALO") return "ZALO_OA";
  if (p === "IG") return "INSTAGRAM";
  if (p === "YT") return "YOUTUBE";
  if (p === "TG") return "TELEGRAM";
  return p;
}

function normalizeInboundPayload(platform, body = {}) {
  const externalEventId =
    body.eventId ||
    body.message_id ||
    body.mid ||
    body.update_id ||
    body.msg_id ||
    crypto.createHash("sha256").update(`${platform}|${JSON.stringify(body)}`).digest("hex").slice(0, 32);
  const senderId = body.senderId || body.sender?.id || body.from?.id || body.user_id || "unknown";
  const senderName = body.senderName || body.sender?.name || body.from?.first_name || "";
  const messageText = body.text || body.message?.text || body.content || "";
  const mediaUrl = body.mediaUrl || body.attachmentUrl || null;
  const workspaceId = body.workspaceId || "default";
  return {
    externalEventId: String(externalEventId),
    workspaceId: String(workspaceId),
    senderId: String(senderId),
    senderName: String(senderName),
    messageText: String(messageText),
    mediaUrl: mediaUrl ? String(mediaUrl) : null,
  };
}

function createChannelRoutes({ store, eventBus } = {}) {
  const channelStore = store || createChannelStore(null);
  const router = express.Router();

  const manifest = {
    service: "channel-connector-service",
    schema: PG_SCHEMAS.CHANNELS,
    owns: [
      "Unified multi-platform webhook ingestion & normalization (Facebook, Zalo, TikTok, YouTube, Instagram, Telegram, Shopee, Threads)",
      "Idempotent webhook deduplication persisted in PostgreSQL (channels.*)",
      "Decoupled Redis Streams fan-out (channel.inbound_message) protecting Socket.IO inbox uptime",
    ],
    endpoints: [
      "GET /channels",
      "POST /channels/sync",
      "GET /channels/health-summary",
      "POST /webhooks/:platform",
    ],
  };

  router.get("/", (_req, res) => res.json(manifest));
  router.get("/manifest", (_req, res) => res.json(manifest));

  router.get(
    "/channels",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const ws = String(req.query?.workspaceId || req.get("x-workspace-id") || "default").trim();
      const items = await channelStore.listConnections(ws);
      res.json({ count: items.length, items });
    }),
  );

  router.post(
    "/channels/sync",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const { platform, externalId, displayName, status = "ACTIVE", tokenExpiresAt, workspaceId } = req.body || {};
      const norm = normalizePlatform(platform);
      if (!PLATFORMS.has(norm) || !externalId) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "Supported platform and externalId are required" });
        return;
      }
      const ws = String(workspaceId || req.get("x-workspace-id") || "default").trim();
      const rec = await channelStore.upsertConnection({
        workspaceId: ws,
        platform: norm,
        externalId: String(externalId).trim(),
        displayName: String(displayName || externalId).trim(),
        status: String(status).toUpperCase(),
        tokenExpiresAt: tokenExpiresAt || null,
      });
      res.json(rec);
    }),
  );

  router.get(
    "/channels/health-summary",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const ws = String(req.query?.workspaceId || req.get("x-workspace-id") || "default").trim();
      const items = await channelStore.listConnections(ws);
      const active = items.filter((c) => c.status === "ACTIVE").length;
      const needsReconnect = items.length - active;
      res.json({ workspaceId: ws, total: items.length, active, needsReconnect, channels: items });
    }),
  );

  router.post(
    "/webhooks/:platform",
    asyncHandler(async (req, res) => {
      const platform = normalizePlatform(req.params.platform);
      if (!PLATFORMS.has(platform)) {
        res.status(400).json({ code: "INVALID_PLATFORM", message: `Unsupported platform: ${req.params.platform}` });
        return;
      }
      const normalized = normalizeInboundPayload(platform, req.body || {});
      const { event, duplicate } = await channelStore.recordInboundWebhook({
        platform,
        ...normalized,
        rawPayload: req.body || {},
      });

      if (!duplicate && eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.CHANNEL_INBOUND_MESSAGE,
            workspaceId: event.workspaceId,
            idempotencyKey: `${platform}:${event.externalEventId}`,
            requestId: req.requestId,
            payload: event,
          }),
        );
      }
      res.json({ accepted: true, duplicate, ...event });
    }),
  );

  return router;
}

module.exports = createChannelRoutes;
module.exports.createChannelRoutes = createChannelRoutes;
