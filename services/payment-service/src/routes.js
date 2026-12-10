const crypto = require("crypto");
const express = require("express");
const {
  EVENT_TYPES,
  PAYMENT_PROVIDERS,
  PG_SCHEMAS,
  buildVietQrUrl,
  createDomainEvent,
  resolveTargetApp,
} = require("@all1/shared-schema");
const { asyncHandler, requireAppKey, timingSafeEqualString } = require("@internal/backend-core");
const { createPaymentStore } = require("./store");

const ALLOWED_PROVIDERS = new Set(PAYMENT_PROVIDERS);

function createPaymentRoutes({ store, eventBus } = {}) {
  const paymentStore = store || createPaymentStore(null);
  const router = express.Router();

  const manifest = {
    service: "payment-service",
    schema: PG_SCHEMAS.PAYMENT,
    owns: [
      "Unified VietQR / Tingee / SePay payment intents persisted in PostgreSQL (payment.*)",
      "Idempotent bank webhook reconciliation (UNIQUE provider + provider_tx_id)",
      "Real-time payment.paid event broadcasting via Redis Streams (all1:events)",
    ],
    endpoints: [
      "POST /vietqr",
      "GET /intents/:code",
      "GET /transactions",
      "POST /webhooks/:provider",
    ],
  };

  router.get("/", (_req, res) => res.json(manifest));
  router.get("/manifest", (_req, res) => res.json(manifest));

  router.post(
    "/vietqr",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const {
        orderCode,
        paymentCode,
        amountVnd,
        bankCode = process.env.DEFAULT_VIETQR_BANK_CODE || "MB",
        accountNumber = process.env.DEFAULT_VIETQR_ACCOUNT_NUMBER || "",
        accountName = process.env.DEFAULT_VIETQR_ACCOUNT_NAME || "",
        provider = "tingee",
        workspaceId,
        targetApp,
        ttlSeconds = 900,
      } = req.body || {};

      const safeOrder = String(orderCode || "").trim();
      const safeAmount = Math.round(Number(amountVnd || 0));
      const safeAccount = String(accountNumber || "").trim();
      if (!safeOrder || safeAmount <= 0 || !safeAccount) {
        res.status(400).json({
          code: "VALIDATION_ERROR",
          message: "orderCode, positive amountVnd, and accountNumber are required",
        });
        return;
      }

      const safeProvider = String(provider || "tingee").trim().toLowerCase();
      if (!ALLOWED_PROVIDERS.has(safeProvider)) {
        res.status(400).json({ code: "INVALID_PROVIDER", message: `Unsupported provider: ${provider}` });
        return;
      }

      const resolvedCode = String(paymentCode || safeOrder).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      const memo = `ALL1 ${resolvedCode}`;
      const qrUrl = buildVietQrUrl({
        bankCode,
        accountNumber: safeAccount,
        accountName,
        amountVnd: safeAmount,
        memo,
      });

      const resolvedWorkspace = String(workspaceId || req.get("x-workspace-id") || "default").trim();
      const resolvedTarget = targetApp ? String(targetApp).trim() : resolveTargetApp(resolvedCode);

      const { intent, duplicate } = await paymentStore.createIntent({
        workspaceId: resolvedWorkspace,
        targetApp: resolvedTarget,
        paymentCode: resolvedCode,
        orderCode: safeOrder,
        provider: safeProvider,
        bankCode: String(bankCode).trim().toUpperCase(),
        accountNumber: safeAccount,
        accountName: String(accountName || "").trim(),
        amountVnd: safeAmount,
        memo,
        qrUrl,
        ttlSeconds: Math.max(60, Math.min(86400, Number(ttlSeconds) || 900)),
      });

      if (!duplicate && eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.PAYMENT_INTENT_CREATED,
            workspaceId: resolvedWorkspace,
            idempotencyKey: intent.intentId,
            requestId: req.requestId,
            payload: {
              intentId: intent.intentId,
              paymentCode: intent.paymentCode,
              orderCode: intent.orderCode,
              amountVnd: intent.amountVnd,
              targetApp: intent.targetApp,
            },
          }),
        );
      }

      res.status(duplicate ? 200 : 201).json({ ...intent, duplicate });
    }),
  );

  router.get(
    "/intents/:code",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const code = String(req.params.code || "").trim();
      const intent = await paymentStore.findIntent(code);
      if (!intent) {
        res.status(404).json({ code: "NOT_FOUND", message: `Payment intent ${code} not found` });
        return;
      }
      res.json(intent);
    }),
  );

  router.get(
    "/transactions",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const items = await paymentStore.listRecentTransactions(req.query?.limit);
      res.json({ count: items.length, items });
    }),
  );

  router.post(
    "/webhooks/:provider",
    asyncHandler(async (req, res) => {
      const provider = String(req.params.provider || "").trim().toLowerCase();
      if (!ALLOWED_PROVIDERS.has(provider)) {
        res.status(400).json({ code: "INVALID_PROVIDER", message: `Unsupported payment provider: ${provider}` });
        return;
      }

      const secret = process.env.PAYMENT_WEBHOOK_SECRET || "";
      if (secret) {
        const incoming =
          req.get("x-webhook-secret") ||
          req.get("x-all1-app-key") ||
          String(req.get("authorization") || "").replace(/^Apikey\s+/i, "").trim();
        const isAppKey = process.env.GATEWAY_APP_KEY && timingSafeEqualString(incoming, process.env.GATEWAY_APP_KEY);
        if (!isAppKey && !timingSafeEqualString(incoming, secret)) {
          res.status(403).json({ code: "FORBIDDEN", message: "Invalid payment webhook secret" });
          return;
        }
      }

      const payload = req.body || {};
      const memo = String(payload.content || payload.description || payload.transferContent || payload.memo || payload.reference || "").trim();
      const amountVnd = Math.round(Number(payload.transferAmount ?? payload.amount ?? payload.amountVnd ?? 0));
      const rawTxId = payload.transactionId || payload.txId || payload.referenceCode || payload.id || payload.eventId;
      const providerTxId = rawTxId
        ? String(rawTxId).trim()
        : crypto.createHash("sha256").update(`${provider}|${amountVnd}|${memo}`).digest("hex").slice(0, 32);
      const targetApp = payload.targetApp ? String(payload.targetApp) : resolveTargetApp(memo);

      const { transaction, duplicate, matchedIntent } = await paymentStore.recordWebhookTransaction({
        provider,
        providerTxId,
        amountVnd,
        memo,
        targetApp,
        rawPayload: payload,
      });

      if (!duplicate && eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.PAYMENT_PAID,
            workspaceId: matchedIntent?.workspaceId || null,
            idempotencyKey: `${provider}:${providerTxId}`,
            requestId: req.requestId,
            payload: {
              ...transaction,
              paymentCode: matchedIntent?.paymentCode || null,
              orderCode: matchedIntent?.orderCode || null,
              matched: Boolean(matchedIntent),
            },
          }),
        );
      }

      res.json({
        accepted: true,
        duplicate,
        matched: Boolean(matchedIntent),
        paymentCode: matchedIntent?.paymentCode || null,
        ...transaction,
      });
    }),
  );

  return router;
}

module.exports = createPaymentRoutes;
module.exports.createPaymentRoutes = createPaymentRoutes;
