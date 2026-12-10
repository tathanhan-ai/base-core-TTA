const crypto = require("crypto");

const AUTH_TENANT_DDL = [
  `CREATE SCHEMA IF NOT EXISTS auth`,
  `CREATE SCHEMA IF NOT EXISTS tenant`,
  `CREATE TABLE IF NOT EXISTS tenant.entitlements (
    workspace_id VARCHAR(64) PRIMARY KEY,
    plan_code VARCHAR(32) NOT NULL DEFAULT 'PRO',
    max_channels INTEGER NOT NULL DEFAULT 10,
    max_warehouses INTEGER NOT NULL DEFAULT 5,
    ai_daily_limit INTEGER NOT NULL DEFAULT 500,
    features_json JSONB NOT NULL DEFAULT '{"posCounter":true,"multiWarehouse":true,"bulkPacking":true,"codReconcile":true,"claudeMcp":true}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS auth.service_audit_logs (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    actor_id VARCHAR(64) NOT NULL DEFAULT 'system',
    action VARCHAR(80) NOT NULL,
    target_id VARCHAR(80),
    detail JSONB NOT NULL DEFAULT '{}'::jsonb,
    request_id VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

function createAuthTenantStore(pg) {
  const memEnt = new Map();
  const memAudit = [];

  async function getEntitlements(workspaceId = "default") {
    const fallback = {
      workspaceId,
      planCode: "PRO",
      maxChannels: 10,
      maxWarehouses: 5,
      aiDailyLimit: 500,
      features: { posCounter: true, multiWarehouse: true, bulkPacking: true, codReconcile: true, claudeMcp: true },
    };
    if (!pg || !pg.isConfigured()) {
      return memEnt.get(workspaceId) || fallback;
    }
    const res = await pg.query(`SELECT * FROM tenant.entitlements WHERE workspace_id = $1 LIMIT 1`, [workspaceId]);
    if (res.rows.length === 0) return fallback;
    const r = res.rows[0];
    return {
      workspaceId: r.workspace_id,
      planCode: r.plan_code,
      maxChannels: Number(r.max_channels),
      maxWarehouses: Number(r.max_warehouses),
      aiDailyLimit: Number(r.ai_daily_limit),
      features: r.features_json || fallback.features,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async function upsertEntitlements({ workspaceId, planCode = "PRO", maxChannels = 10, maxWarehouses = 5, aiDailyLimit = 500, features = {} }) {
    const mergedFeatures = {
      posCounter: true,
      multiWarehouse: true,
      bulkPacking: true,
      codReconcile: true,
      claudeMcp: true,
      ...features,
    };
    const record = {
      workspaceId,
      planCode: String(planCode).toUpperCase(),
      maxChannels: Number(maxChannels),
      maxWarehouses: Number(maxWarehouses),
      aiDailyLimit: Number(aiDailyLimit),
      features: mergedFeatures,
      updatedAt: new Date().toISOString(),
    };
    if (!pg || !pg.isConfigured()) {
      memEnt.set(workspaceId, record);
      return record;
    }
    await pg.query(
      `INSERT INTO tenant.entitlements (workspace_id, plan_code, max_channels, max_warehouses, ai_daily_limit, features_json, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,NOW())
       ON CONFLICT (workspace_id) DO UPDATE SET
         plan_code = EXCLUDED.plan_code,
         max_channels = EXCLUDED.max_channels,
         max_warehouses = EXCLUDED.max_warehouses,
         ai_daily_limit = EXCLUDED.ai_daily_limit,
         features_json = EXCLUDED.features_json,
         updated_at = NOW()`,
      [workspaceId, record.planCode, record.maxChannels, record.maxWarehouses, record.aiDailyLimit, JSON.stringify(mergedFeatures)],
    );
    return record;
  }

  async function recordAudit({ workspaceId = "default", actorId = "system", action, targetId = null, detail = {}, requestId = null }) {
    const entry = {
      id: crypto.randomUUID(),
      workspaceId,
      actorId,
      action,
      targetId,
      detail,
      requestId,
      createdAt: new Date().toISOString(),
    };
    if (!pg || !pg.isConfigured()) {
      memAudit.unshift(entry);
      return entry;
    }
    await pg.query(
      `INSERT INTO auth.service_audit_logs (id, workspace_id, actor_id, action, target_id, detail, request_id)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
      [entry.id, workspaceId, actorId, action, targetId, JSON.stringify(detail), requestId],
    );
    return entry;
  }

  return { getEntitlements, upsertEntitlements, recordAudit };
}

module.exports = { AUTH_TENANT_DDL, createAuthTenantStore };
