const crypto = require("crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const { EVENT_TYPES, PG_SCHEMAS, createDomainEvent } = require("@all1/shared-schema");
const { asyncHandler, getEnv, requireAppKey } = require("@internal/backend-core");
const { createAuthTenantStore } = require("./store");

function createKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  const kid = crypto.createHash("sha256").update(JSON.stringify(jwk)).digest("hex").slice(0, 16);
  return {
    kid,
    privateKey,
    publicKey,
    jwks: {
      keys: [{ ...jwk, kid, alg: "RS256", use: "sig" }],
    },
  };
}

function createAuthTenantRoutes({ store, eventBus } = {}) {
  const authStore = store || createAuthTenantStore(null);
  const keyPair = createKeyPair();
  const router = express.Router();

  const manifest = {
    service: "auth-tenant-service",
    schemas: [PG_SCHEMAS.AUTH, PG_SCHEMAS.TENANT],
    owns: [
      "RS256 JWKS public key discovery (/.well-known/jwks.json) for offline microservice verification",
      "Unified session introspection (.all1.vn HS256 + RS256 service tokens)",
      "Workspace plan entitlements & feature flags (tenant.*)",
    ],
    endpoints: [
      "GET /.well-known/jwks.json",
      "POST /auth/introspect",
      "POST /auth/service-token",
      "GET /tenants/:workspaceId/entitlements",
      "PUT /tenants/:workspaceId/entitlements",
      "POST /tenants/audit",
    ],
  };

  router.get("/", (_req, res) => res.json(manifest));
  router.get("/manifest", (_req, res) => res.json(manifest));
  router.get("/.well-known/jwks.json", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(keyPair.jwks);
  });

  router.post(
    "/auth/service-token",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const { subject = "all1-service", workspaceId = "default", role = "SERVICE", ttlSeconds = 900 } = req.body || {};
      const safeTtl = Math.max(60, Math.min(3600, Number(ttlSeconds) || 900));
      const token = jwt.sign(
        { sub: String(subject), workspaceId: String(workspaceId), role: String(role), iss: "https://gw.all1.vn" },
        keyPair.privateKey,
        { algorithm: "RS256", keyid: keyPair.kid, expiresIn: safeTtl },
      );
      res.json({ token, tokenType: "Bearer", alg: "RS256", kid: keyPair.kid, expiresIn: safeTtl });
    }),
  );

  router.post(
    "/auth/introspect",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const token = String(req.body?.token || "").trim();
      if (!token) {
        res.json({ active: false });
        return;
      }
      // 1) Try RS256 service token
      try {
        const decoded = jwt.verify(token, keyPair.publicKey, { algorithms: ["RS256"] });
        res.json({ active: true, alg: "RS256", sub: decoded.sub, workspaceId: decoded.workspaceId, role: decoded.role });
        return;
      } catch {
        // try HS256 session cookie token
      }
      const hsSecret = getEnv("APP_JWT_SECRET");
      if (hsSecret) {
        try {
          const decoded = jwt.verify(token, hsSecret, { algorithms: ["HS256"] });
          if (decoded.typ) {
            res.json({ active: false, reason: "pending_2fa" });
            return;
          }
          res.json({ active: true, alg: "HS256", sub: decoded.sub, email: decoded.email, ver: decoded.ver });
          return;
        } catch {
          // invalid
        }
      }
      res.json({ active: false });
    }),
  );

  router.get(
    "/tenants/:workspaceId/entitlements",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const wsId = String(req.params.workspaceId || "default").trim();
      res.json(await authStore.getEntitlements(wsId));
    }),
  );

  router.put(
    "/tenants/:workspaceId/entitlements",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const wsId = String(req.params.workspaceId || "default").trim();
      const updated = await authStore.upsertEntitlements({ workspaceId: wsId, ...(req.body || {}) });
      if (eventBus) {
        await eventBus.publish(
          createDomainEvent({
            type: EVENT_TYPES.TENANT_ENTITLEMENT_UPDATED,
            workspaceId: wsId,
            requestId: req.requestId,
            payload: updated,
          }),
        );
      }
      res.json(updated);
    }),
  );

  router.post(
    "/tenants/audit",
    requireAppKey,
    asyncHandler(async (req, res) => {
      const { workspaceId, actorId, action, targetId, detail } = req.body || {};
      if (!action) {
        res.status(400).json({ code: "VALIDATION_ERROR", message: "action is required" });
        return;
      }
      const entry = await authStore.recordAudit({
        workspaceId: workspaceId || req.get("x-workspace-id") || "default",
        actorId: actorId || req.get("x-user-id") || "system",
        action: String(action),
        targetId: targetId ? String(targetId) : null,
        detail: detail || {},
        requestId: req.requestId,
      });
      res.status(201).json(entry);
    }),
  );

  return router;
}

module.exports = createAuthTenantRoutes;
module.exports.createAuthTenantRoutes = createAuthTenantRoutes;
