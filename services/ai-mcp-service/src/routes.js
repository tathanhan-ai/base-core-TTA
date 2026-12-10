const express = require("express");
const { EVENT_TYPES, PG_SCHEMAS, createDomainEvent } = require("@all1/shared-schema");
const { asyncHandler, requireAppKey } = require("@internal/backend-core");
const { createAiMcpStore } = require("./store");

function createAiMcpRoutes({ store, eventBus } = {}) {
  const aiStore = store || createAiMcpStore(null);
  const router = express.Router();

  const manifest = {
    service: "ai-mcp-service",
    schema: PG_SCHEMAS.AI,
    owns: [
      "Per-workspace AI reply guidelines & daily quota metering (ai.*)",
      "Claude Desktop / AI Agent MCP tool call audit trail",
      "Decoupled AI reply suggestion gateway (zero impact on inbox Socket.IO or POS orders)",
    ],
    endpoints: [
      "GET /ai/guidelines",
      "PUT /ai/guidelines",
      "POST /ai/usage/consume",
      "POST /ai/suggest-reply",
      "POST /mcp/audit",
      "GET /mcp/audit",
    ],
  };

  router.get("/", (_req, res) => res.json(manifest));
  router.get("/manifest", (_req, res) => res.json(manifest));

  router.get(
    "/ai/guidelines",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const ws = String(req.query?.workspaceId || req.get("x-workspace-id") || "default").trim();
      res.json(await aiStore.getGuideline(ws));
    }),
  );

  router.put(
    "/ai/guidelines",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const ws = String(req.body?.workspaceId || req.get("x-workspace-id") || "default").trim();
      res.json(await aiStore.upsertGuideline({ workspaceId: ws, ...(req.body || {}) }));
    }),
  );

  router.post(
    "/ai/usage/consume",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const ws = String(req.body?.workspaceId || req.get("x-workspace-id") || "default").trim();
      const result = await aiStore.consumeQuota(ws, req.body?.dailyLimit, req.body?.units);
      res.status(result.allowed ? 200 : 429).json(result);
    }),
  );

  router.post(
    "/ai/suggest-reply",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const ws = String(req.body?.workspaceId || req.get("x-workspace-id") || "default").trim();
      const customerMessage = String(req.body?.customerMessage || "").trim();
      if (!customerMessage) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "customerMessage is required" });
        return;
      }
      const quota = await aiStore.consumeQuota(ws, req.body?.dailyLimit || 500, 1);
      if (!quota.allowed) {
        res.status(429).json({ code: "QUOTA_EXCEEDED", message: "Đã đạt hạn mức AI trong ngày.", ...quota });
        return;
      }
      const guide = await aiStore.getGuideline(ws);
      const reply = `Chào bạn, cảm ơn bạn đã nhắn tin! Mình đã ghi nhận nội dung "${customerMessage.slice(0, 80)}" và sẽ hỗ trợ báo giá/lên đơn ngay cho bạn nhé.`;
      res.json({
        workspaceId: ws,
        tone: guide.tone,
        suggestion: reply,
        usage: quota,
      });
    }),
  );

  router.post(
    "/mcp/audit",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const { workspaceId, actorId, toolName, status = "OK", latencyMs = 0, summary = "" } = req.body || {};
      if (!toolName) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "toolName is required" });
        return;
      }
      const ws = String(workspaceId || req.get("x-workspace-id") || "default").trim();
      const entry = await aiStore.recordMcpAudit({
        workspaceId: ws,
        actorId: actorId || req.get("x-user-id") || "claude-desktop",
        toolName: String(toolName),
        status,
        latencyMs,
        summary,
        requestId: req.requestId,
      });
      if (eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.AI_MCP_TOOL_CALLED,
            workspaceId: ws,
            idempotencyKey: entry.id,
            requestId: req.requestId,
            payload: entry,
          }),
        );
      }
      res.status(201).json(entry);
    }),
  );

  router.get(
    "/mcp/audit",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const ws = String(req.query?.workspaceId || req.get("x-workspace-id") || "default").trim();
      const items = await aiStore.listMcpAudit(ws, req.query?.limit);
      res.json({ count: items.length, items });
    }),
  );

  return router;
}

module.exports = createAiMcpRoutes;
module.exports.createAiMcpRoutes = createAiMcpRoutes;
