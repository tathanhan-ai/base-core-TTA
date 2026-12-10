const crypto = require("crypto");

const CHANNELS_DDL = [
  `CREATE TABLE IF NOT EXISTS channel_connections (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    platform VARCHAR(32) NOT NULL,
    external_id VARCHAR(128) NOT NULL,
    display_name VARCHAR(160) NOT NULL DEFAULT '',
    status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
    token_expires_at TIMESTAMPTZ,
    last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workspace_id, platform, external_id)
  )`,
  `CREATE TABLE IF NOT EXISTS inbound_webhooks (
    id UUID PRIMARY KEY,
    platform VARCHAR(32) NOT NULL,
    external_event_id VARCHAR(160) NOT NULL,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    sender_id VARCHAR(128),
    sender_name VARCHAR(160),
    message_text TEXT DEFAULT '',
    media_url TEXT,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (platform, external_event_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_inbound_webhooks_received ON inbound_webhooks (received_at DESC)`,
];

function createChannelStore(pg) {
  const memConnections = new Map();
  const memEvents = new Map();

  async function upsertConnection({ workspaceId = "default", platform, externalId, displayName = "", status = "ACTIVE", tokenExpiresAt = null }) {
    const key = `${workspaceId}:${platform}:${externalId}`;
    const now = new Date().toISOString();
    if (!pg || !pg.isConfigured()) {
      const rec = {
        id: memConnections.get(key)?.id || crypto.randomUUID(),
        workspaceId,
        platform,
        externalId,
        displayName,
        status,
        tokenExpiresAt,
        lastSyncedAt: now,
      };
      memConnections.set(key, rec);
      return rec;
    }
    const id = crypto.randomUUID();
    const res = await pg.query(
      `INSERT INTO channel_connections (id, workspace_id, platform, external_id, display_name, status, token_expires_at, last_synced_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
       ON CONFLICT (workspace_id, platform, external_id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         status = EXCLUDED.status,
         token_expires_at = EXCLUDED.token_expires_at,
         last_synced_at = NOW()
       RETURNING *`,
      [id, workspaceId, platform, externalId, displayName, status, tokenExpiresAt],
    );
    const r = res.rows[0];
    return {
      id: r.id,
      workspaceId: r.workspace_id,
      platform: r.platform,
      externalId: r.external_id,
      displayName: r.display_name,
      status: r.status,
      tokenExpiresAt: r.token_expires_at ? new Date(r.token_expires_at).toISOString() : null,
      lastSyncedAt: new Date(r.last_synced_at).toISOString(),
    };
  }

  async function listConnections(workspaceId = "default") {
    if (!pg || !pg.isConfigured()) {
      return Array.from(memConnections.values()).filter((c) => c.workspaceId === workspaceId);
    }
    const res = await pg.query(
      `SELECT * FROM channel_connections WHERE workspace_id = $1 ORDER BY last_synced_at DESC`,
      [workspaceId],
    );
    return res.rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      platform: r.platform,
      externalId: r.external_id,
      displayName: r.display_name,
      status: r.status,
      tokenExpiresAt: r.token_expires_at ? new Date(r.token_expires_at).toISOString() : null,
      lastSyncedAt: new Date(r.last_synced_at).toISOString(),
    }));
  }

  async function recordInboundWebhook({ platform, externalEventId, workspaceId = "default", senderId, senderName, messageText, mediaUrl, rawPayload }) {
    const key = `${platform}:${externalEventId}`;
    const receivedAt = new Date().toISOString();
    if (!pg || !pg.isConfigured()) {
      if (memEvents.has(key)) return { event: memEvents.get(key), duplicate: true };
      const ev = {
        eventId: crypto.randomUUID(),
        platform,
        externalEventId,
        workspaceId,
        senderId,
        senderName,
        messageText,
        mediaUrl,
        receivedAt,
      };
      memEvents.set(key, ev);
      return { event: ev, duplicate: false };
    }

    const existing = await pg.query(
      `SELECT * FROM inbound_webhooks WHERE platform = $1 AND external_event_id = $2 LIMIT 1`,
      [platform, externalEventId],
    );
    if (existing.rows.length > 0) {
      const r = existing.rows[0];
      return {
        duplicate: true,
        event: {
          eventId: r.id,
          platform: r.platform,
          externalEventId: r.external_event_id,
          workspaceId: r.workspace_id,
          senderId: r.sender_id,
          senderName: r.sender_name,
          messageText: r.message_text,
          mediaUrl: r.media_url,
          receivedAt: new Date(r.received_at).toISOString(),
        },
      };
    }

    const id = crypto.randomUUID();
    await pg.query(
      `INSERT INTO inbound_webhooks (id, platform, external_event_id, workspace_id, sender_id, sender_name, message_text, media_url, raw_payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
      [id, platform, externalEventId, workspaceId, senderId || null, senderName || null, messageText || "", mediaUrl || null, JSON.stringify(rawPayload || {})],
    );
    return {
      duplicate: false,
      event: { eventId: id, platform, externalEventId, workspaceId, senderId, senderName, messageText, mediaUrl, receivedAt },
    };
  }

  return { upsertConnection, listConnections, recordInboundWebhook };
}

module.exports = { CHANNELS_DDL, createChannelStore };
