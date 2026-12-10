const crypto = require("crypto");

const AI_DDL = [
  `CREATE TABLE IF NOT EXISTS ai_guidelines (
    workspace_id VARCHAR(64) PRIMARY KEY,
    tone VARCHAR(64) NOT NULL DEFAULT 'Thân thiện, ngắn gọn, tự nhiên',
    auto_reply_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    system_prompt TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS ai_daily_usage (
    workspace_id VARCHAR(64) NOT NULL,
    usage_date DATE NOT NULL,
    used_count INTEGER NOT NULL DEFAULT 0,
    daily_limit INTEGER NOT NULL DEFAULT 500,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (workspace_id, usage_date)
  )`,
  `CREATE TABLE IF NOT EXISTS mcp_tool_calls (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    actor_id VARCHAR(64) NOT NULL DEFAULT 'claude-desktop',
    tool_name VARCHAR(120) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'OK',
    latency_ms INTEGER NOT NULL DEFAULT 0,
    summary TEXT DEFAULT '',
    request_id VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_mcp_tool_calls_ws ON mcp_tool_calls (workspace_id, created_at DESC)`,
];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function createAiMcpStore(pg) {
  const memGuide = new Map();
  const memUsage = new Map();
  const memMcp = [];

  async function getGuideline(workspaceId = "default") {
    const def = { workspaceId, tone: "Thân thiện, ngắn gọn, tự nhiên", autoReplyEnabled: true, systemPrompt: "" };
    if (!pg || !pg.isConfigured()) return memGuide.get(workspaceId) || def;
    const res = await pg.query(`SELECT * FROM ai_guidelines WHERE workspace_id = $1 LIMIT 1`, [workspaceId]);
    if (res.rows.length === 0) return def;
    const r = res.rows[0];
    return {
      workspaceId: r.workspace_id,
      tone: r.tone,
      autoReplyEnabled: Boolean(r.auto_reply_enabled),
      systemPrompt: r.system_prompt,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  async function upsertGuideline({ workspaceId = "default", tone, autoReplyEnabled = true, systemPrompt = "" }) {
    const rec = {
      workspaceId,
      tone: tone || "Thân thiện, ngắn gọn, tự nhiên",
      autoReplyEnabled: Boolean(autoReplyEnabled),
      systemPrompt: String(systemPrompt || ""),
      updatedAt: new Date().toISOString(),
    };
    if (!pg || !pg.isConfigured()) {
      memGuide.set(workspaceId, rec);
      return rec;
    }
    await pg.query(
      `INSERT INTO ai_guidelines (workspace_id, tone, auto_reply_enabled, system_prompt, updated_at)
       VALUES ($1,$2,$3,$4,NOW())
       ON CONFLICT (workspace_id) DO UPDATE SET
         tone = EXCLUDED.tone,
         auto_reply_enabled = EXCLUDED.auto_reply_enabled,
         system_prompt = EXCLUDED.system_prompt,
         updated_at = NOW()`,
      [workspaceId, rec.tone, rec.autoReplyEnabled, rec.systemPrompt],
    );
    return rec;
  }

  async function consumeQuota(workspaceId = "default", dailyLimit = 500, units = 1) {
    const date = todayIso();
    const safeLimit = Math.max(1, Number(dailyLimit) || 500);
    const safeUnits = Math.max(1, Number(units) || 1);
    const key = `${workspaceId}:${date}`;

    if (!pg || !pg.isConfigured()) {
      const cur = memUsage.get(key) || { usedCount: 0, dailyLimit: safeLimit };
      if (cur.usedCount + safeUnits > safeLimit) {
        return { allowed: false, usedCount: cur.usedCount, dailyLimit: safeLimit, usageDate: date };
      }
      cur.usedCount += safeUnits;
      cur.dailyLimit = safeLimit;
      memUsage.set(key, cur);
      return { allowed: true, usedCount: cur.usedCount, dailyLimit: safeLimit, usageDate: date };
    }

    return pg.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO ai_daily_usage (workspace_id, usage_date, used_count, daily_limit)
         VALUES ($1, $2::date, 0, $3) ON CONFLICT (workspace_id, usage_date) DO NOTHING`,
        [workspaceId, date, safeLimit],
      );
      const row = await client.query(
        `SELECT used_count FROM ai_daily_usage WHERE workspace_id = $1 AND usage_date = $2::date FOR UPDATE`,
        [workspaceId, date],
      );
      const used = Number(row.rows[0].used_count);
      if (used + safeUnits > safeLimit) {
        return { allowed: false, usedCount: used, dailyLimit: safeLimit, usageDate: date };
      }
      await client.query(
        `UPDATE ai_daily_usage SET used_count = used_count + $3, daily_limit = $4, updated_at = NOW()
          WHERE workspace_id = $1 AND usage_date = $2::date`,
        [workspaceId, date, safeUnits, safeLimit],
      );
      return { allowed: true, usedCount: used + safeUnits, dailyLimit: safeLimit, usageDate: date };
    });
  }

  async function recordMcpAudit({ workspaceId = "default", actorId = "claude-desktop", toolName, status = "OK", latencyMs = 0, summary = "", requestId = null }) {
    const entry = {
      id: crypto.randomUUID(),
      workspaceId,
      actorId,
      toolName,
      status: String(status).toUpperCase(),
      latencyMs: Math.max(0, Number(latencyMs) || 0),
      summary: String(summary || ""),
      requestId,
      createdAt: new Date().toISOString(),
    };
    if (!pg || !pg.isConfigured()) {
      memMcp.unshift(entry);
      return entry;
    }
    await pg.query(
      `INSERT INTO mcp_tool_calls (id, workspace_id, actor_id, tool_name, status, latency_ms, summary, request_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [entry.id, workspaceId, actorId, toolName, entry.status, entry.latencyMs, entry.summary, requestId],
    );
    return entry;
  }

  async function listMcpAudit(workspaceId = "default", limit = 30) {
    const safe = Math.min(100, Math.max(1, Number(limit) || 30));
    if (!pg || !pg.isConfigured()) {
      return memMcp.filter((m) => m.workspaceId === workspaceId).slice(0, safe);
    }
    const res = await pg.query(
      `SELECT * FROM mcp_tool_calls WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [workspaceId, safe],
    );
    return res.rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      actorId: r.actor_id,
      toolName: r.tool_name,
      status: r.status,
      latencyMs: Number(r.latency_ms),
      summary: r.summary,
      requestId: r.request_id,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  return { getGuideline, upsertGuideline, consumeQuota, recordMcpAudit, listMcpAudit };
}

module.exports = { AI_DDL, createAiMcpStore };
