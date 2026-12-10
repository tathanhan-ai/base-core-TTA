const express = require("express");
const jwt = require("jsonwebtoken");
const { PG_SCHEMAS } = require("@all1/shared-schema");
const { AppError, asyncHandler, getEnv, timingSafeEqualString } = require("@internal/backend-core");
const { createAccountingStore } = require("./store");

function requireAppKeyOrSession(req, _res, next) {
  const expectedKey = getEnv("GATEWAY_APP_KEY");
  const receivedKey = String(req.get("x-all1-app-key") || req.get("x-internal-token") || "").trim();
  if (expectedKey && timingSafeEqualString(receivedKey, expectedKey)) {
    return next();
  }

  const jwtSecret = getEnv("APP_JWT_SECRET");
  if (jwtSecret) {
    const rawCookie = String(req.get("cookie") || "");
    const match = rawCookie.match(/(?:^|;\s*)all1crm_session=([^;]+)/);
    const bearer = String(req.get("authorization") || "").startsWith("Bearer ")
      ? String(req.get("authorization")).slice(7).trim()
      : "";
    const token = match ? decodeURIComponent(match[1]) : bearer;
    if (token) {
      try {
        const claims = jwt.verify(token, jwtSecret);
        if (!claims.typ && claims.sub) return next();
      } catch {
        // invalid jwt
      }
    }
  }

  if (!expectedKey && !jwtSecret && getEnv("NODE_ENV") !== "production" && getEnv("REQUIRE_APP_KEY") !== "true") {
    return next();
  }
  return next(new AppError("Missing or invalid session or X-ALL1-App-Key", 401, "UNAUTHORIZED"));
}

function createAccountingRoutes({ store } = {}) {
  const accStore = store || createAccountingStore(null);
  const router = express.Router();

  const manifest = {
    service: "accounting-tax-service",
    schema: PG_SCHEMAS.ACCOUNTING,
    owns: [
      "Revenue & Vietnam household tax ledger (VAT 1% + PIT 0.5%) in PostgreSQL (accounting.*)",
      "KiotViet synchronization audit logs",
    ],
    endpoints: ["POST /ledger/record", "GET /tax/summary", "POST /kiotviet/sync", "GET /kiotviet/logs"],
  };

  router.get("/", (_req, res) => res.json(manifest));
  router.get("/manifest", (_req, res) => res.json(manifest));

  router.post(
    "/ledger/record",
    requireAppKeyOrSession,
    asyncHandler(async (req, res) => {
      const { orderCode, channel, paymentMethod, carrierCode, totalVnd, paidAt, workspaceId } = req.body || {};
      const safeTotal = Number(totalVnd);
      if (!orderCode || !Number.isFinite(safeTotal) || safeTotal < 0) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "orderCode and non-negative totalVnd are required" });
        return;
      }
      const ws = String(workspaceId || req.get("x-workspace-id") || "default").trim();
      const { entry, duplicate } = await accStore.recordLedgerEntry({
        workspaceId: ws,
        orderCode: String(orderCode).trim(),
        channel,
        paymentMethod,
        carrierCode,
        totalVnd: Math.round(safeTotal),
        paidAt,
      });
      res.status(duplicate ? 200 : 201).json({ ...entry, duplicate });
    }),
  );

  router.get(
    "/tax/summary",
    requireAppKeyOrSession,
    asyncHandler(async (req, res) => {
      const ws = String(req.query?.workspaceId || req.get("x-workspace-id") || "default").trim();
      res.json(await accStore.getTaxSummary(ws));
    }),
  );

  router.post(
    "/kiotviet/sync",
    requireAppKeyOrSession,
    asyncHandler(async (req, res) => {
      const { entityType = "ORDER", entityCode, status = "QUEUED", message = "", workspaceId } = req.body || {};
      if (!entityCode) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "entityCode is required" });
        return;
      }
      const ws = String(workspaceId || req.get("x-workspace-id") || "default").trim();
      const log = await accStore.recordKiotvietSync({ workspaceId: ws, entityType, entityCode, status, message });
      res.status(201).json(log);
    }),
  );

  router.get(
    "/kiotviet/logs",
    requireAppKeyOrSession,
    asyncHandler(async (req, res) => {
      const ws = String(req.query?.workspaceId || req.get("x-workspace-id") || "default").trim();
      const items = await accStore.listKiotvietLogs(ws, req.query?.limit);
      res.json({ count: items.length, items });
    }),
  );

  return router;
}

module.exports = createAccountingRoutes;
module.exports.createAccountingRoutes = createAccountingRoutes;
