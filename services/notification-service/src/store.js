const crypto = require("crypto");

const NOTIFY_DDL = [
  `CREATE TABLE IF NOT EXISTS dispatch_logs (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    app_code VARCHAR(32) NOT NULL DEFAULT 'all1-web',
    channel VARCHAR(32) NOT NULL,
    fallback_channel VARCHAR(32),
    recipient_masked VARCHAR(160) NOT NULL,
    template_code VARCHAR(80) NOT NULL DEFAULT 'default_otp',
    service_name VARCHAR(80) NOT NULL DEFAULT 'ALL1',
    code_hash VARCHAR(32),
    status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    delivery_status VARCHAR(32),
    provider_message_id VARCHAR(128),
    error_message TEXT,
    request_id VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dispatch_logs_created_at ON dispatch_logs (created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_dispatch_logs_provider_msg ON dispatch_logs (provider_message_id) WHERE provider_message_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS dlr_events (
    id UUID PRIMARY KEY,
    provider VARCHAR(32) NOT NULL,
    provider_message_id VARCHAR(128),
    status VARCHAR(48) NOT NULL,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

function maskRecipient(recipient) {
  const s = String(recipient || "").trim();
  if (s.includes("@")) {
    const [u, d] = s.split("@");
    return `${u.slice(0, 2)}***@${d}`;
  }
  if (s.length >= 7) return `${s.slice(0, 3)}****${s.slice(-3)}`;
  return "***";
}

function hashCodePrefix(code) {
  if (!code) return null;
  return crypto.createHash("sha256").update(String(code)).digest("hex").slice(0, 16);
}

function createNotificationStore(pg) {
  const memLogs = [];
  const memDlrs = [];

  async function recordDispatch(input) {
    const id = input.dispatchId || crypto.randomUUID();
    const now = new Date().toISOString();
    const masked = maskRecipient(input.recipient);
    const codeHash = hashCodePrefix(input.code);

    if (!pg || !pg.isConfigured()) {
      const entry = {
        dispatchId: id,
        workspaceId: input.workspaceId || "default",
        appCode: input.appCode || "all1-web",
        channel: input.channel,
        fallbackChannel: input.fallbackChannel || null,
        recipientMasked: masked,
        templateCode: input.templateCode || "default_otp",
        serviceName: input.serviceName || "ALL1",
        status: input.status || "QUEUED",
        deliveryStatus: null,
        providerMessageId: input.providerMessageId || null,
        errorMessage: input.errorMessage || null,
        requestId: input.requestId || null,
        createdAt: now,
      };
      memLogs.unshift(entry);
      return entry;
    }

    await pg.query(
      `INSERT INTO dispatch_logs (
        id, workspace_id, app_code, channel, fallback_channel, recipient_masked,
        template_code, service_name, code_hash, status, provider_message_id, error_message, request_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        id,
        input.workspaceId || "default",
        input.appCode || "all1-web",
        input.channel,
        input.fallbackChannel || null,
        masked,
        input.templateCode || "default_otp",
        input.serviceName || "ALL1",
        codeHash,
        input.status || "QUEUED",
        input.providerMessageId || null,
        input.errorMessage || null,
        input.requestId || null,
      ],
    );

    return {
      dispatchId: id,
      workspaceId: input.workspaceId || "default",
      appCode: input.appCode || "all1-web",
      channel: input.channel,
      fallbackChannel: input.fallbackChannel || null,
      recipientMasked: masked,
      templateCode: input.templateCode || "default_otp",
      serviceName: input.serviceName || "ALL1",
      status: input.status || "QUEUED",
      providerMessageId: input.providerMessageId || null,
      errorMessage: input.errorMessage || null,
      requestId: input.requestId || null,
      createdAt: now,
    };
  }

  async function recordDlr({ provider, providerMessageId, status, rawPayload }) {
    const id = crypto.randomUUID();
    const receivedAt = new Date().toISOString();

    if (!pg || !pg.isConfigured()) {
      const ev = { dlrId: id, provider, providerMessageId, status, receivedAt };
      memDlrs.unshift(ev);
      if (providerMessageId) {
        const hit = memLogs.find((l) => l.providerMessageId === providerMessageId);
        if (hit) hit.deliveryStatus = status;
      }
      return ev;
    }

    await pg.query(
      `INSERT INTO dlr_events (id, provider, provider_message_id, status, raw_payload) VALUES ($1,$2,$3,$4,$5::jsonb)`,
      [id, provider, providerMessageId || null, status, JSON.stringify(rawPayload || {})],
    );
    if (providerMessageId) {
      await pg.query(
        `UPDATE dispatch_logs SET delivery_status = $2, updated_at = NOW() WHERE provider_message_id = $1`,
        [providerMessageId, status],
      );
    }
    return { dlrId: id, provider, providerMessageId, status, receivedAt };
  }

  async function listLogs(limit = 20) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    if (!pg || !pg.isConfigured()) {
      return memLogs.slice(0, safeLimit);
    }
    const res = await pg.query(
      `SELECT id, workspace_id, app_code, channel, fallback_channel, recipient_masked,
              template_code, service_name, status, delivery_status, provider_message_id,
              error_message, request_id, created_at
         FROM dispatch_logs ORDER BY created_at DESC LIMIT $1`,
      [safeLimit],
    );
    return res.rows.map((r) => ({
      dispatchId: r.id,
      workspaceId: r.workspace_id,
      appCode: r.app_code,
      channel: r.channel,
      fallbackChannel: r.fallback_channel,
      recipientMasked: r.recipient_masked,
      templateCode: r.template_code,
      serviceName: r.service_name,
      status: r.status,
      deliveryStatus: r.delivery_status,
      providerMessageId: r.provider_message_id,
      errorMessage: r.error_message,
      requestId: r.request_id,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  return {
    recordDispatch,
    recordDlr,
    listLogs,
  };
}

module.exports = {
  NOTIFY_DDL,
  createNotificationStore,
  maskRecipient,
};
