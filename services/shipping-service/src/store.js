const crypto = require("crypto");

const SHIPPING_DDL = [
  `CREATE TABLE IF NOT EXISTS shipments (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    target_app VARCHAR(32) NOT NULL DEFAULT 'all1-crm',
    idempotency_key VARCHAR(128),
    order_code VARCHAR(80) NOT NULL,
    carrier_code VARCHAR(32) NOT NULL,
    mode VARCHAR(24) NOT NULL DEFAULT 'ALL1_MASTER',
    tracking_code VARCHAR(80) NOT NULL UNIQUE,
    canonical_status VARCHAR(24) NOT NULL DEFAULT 'NEW',
    recipient_name VARCHAR(160) NOT NULL,
    recipient_phone VARCHAR(32) NOT NULL,
    recipient_address TEXT NOT NULL,
    weight_grams INTEGER NOT NULL DEFAULT 500,
    cod_amount_vnd BIGINT NOT NULL DEFAULT 0,
    estimated_fee_vnd BIGINT NOT NULL DEFAULT 0,
    cancel_reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_ws_idem
     ON shipments (workspace_id, idempotency_key)
     WHERE idempotency_key IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_shipments_order_code ON shipments (order_code)`,
  `CREATE TABLE IF NOT EXISTS tracking_events (
    id UUID PRIMARY KEY,
    shipment_id UUID REFERENCES shipments(id) ON DELETE SET NULL,
    carrier_code VARCHAR(32) NOT NULL,
    tracking_code VARCHAR(80),
    order_code VARCHAR(80),
    raw_status VARCHAR(80) NOT NULL,
    canonical_status VARCHAR(24) NOT NULL,
    target_app VARCHAR(32) NOT NULL DEFAULT 'all1-crm',
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tracking_events_tracking_code ON tracking_events (tracking_code, received_at DESC)`,
];

function mapShipmentRow(r) {
  if (!r) return null;
  return {
    shipmentId: r.id,
    workspaceId: r.workspace_id,
    targetApp: r.target_app,
    idempotencyKey: r.idempotency_key || undefined,
    orderCode: r.order_code,
    carrierCode: r.carrier_code,
    mode: r.mode,
    trackingCode: r.tracking_code,
    canonicalStatus: r.canonical_status,
    recipientName: r.recipient_name,
    recipientPhone: r.recipient_phone,
    recipientAddress: r.recipient_address,
    weightGrams: Number(r.weight_grams),
    codAmountVnd: Number(r.cod_amount_vnd),
    estimatedFeeVnd: Number(r.estimated_fee_vnd),
    cancelReason: r.cancel_reason || undefined,
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
  };
}

function createShippingStore(pg) {
  // In-memory fallback for unit tests when DATABASE_URL is not configured
  const memShipments = new Map();
  const memByIdem = new Map();
  const memEvents = [];

  async function createShipment(input) {
    const workspaceId = input.workspaceId || "default";
    const idemKey = input.idempotencyKey || null;

    if (!pg || !pg.isConfigured()) {
      if (idemKey) {
        const existingCode = memByIdem.get(`${workspaceId}:${idemKey}`);
        if (existingCode && memShipments.has(existingCode)) {
          return { shipment: memShipments.get(existingCode), duplicate: true };
        }
      }
      const now = new Date().toISOString();
      const shipment = {
        shipmentId: crypto.randomUUID(),
        workspaceId,
        targetApp: input.targetApp || "all1-crm",
        idempotencyKey: idemKey || undefined,
        orderCode: input.orderCode,
        carrierCode: input.carrierCode,
        mode: input.mode,
        trackingCode: input.trackingCode,
        canonicalStatus: "NEW",
        recipientName: input.recipientName,
        recipientPhone: input.recipientPhone,
        recipientAddress: input.recipientAddress,
        weightGrams: input.weightGrams,
        codAmountVnd: input.codAmountVnd,
        estimatedFeeVnd: input.estimatedFeeVnd,
        createdAt: now,
        updatedAt: now,
      };
      memShipments.set(shipment.trackingCode, shipment);
      if (idemKey) memByIdem.set(`${workspaceId}:${idemKey}`, shipment.trackingCode);
      return { shipment, duplicate: false };
    }

    if (idemKey) {
      const existing = await pg.query(
        `SELECT * FROM shipments WHERE workspace_id = $1 AND idempotency_key = $2 LIMIT 1`,
        [workspaceId, idemKey],
      );
      if (existing.rows.length > 0) {
        return { shipment: mapShipmentRow(existing.rows[0]), duplicate: true };
      }
    }

    const id = crypto.randomUUID();
    const res = await pg.query(
      `INSERT INTO shipments (
        id, workspace_id, target_app, idempotency_key, order_code, carrier_code, mode,
        tracking_code, canonical_status, recipient_name, recipient_phone, recipient_address,
        weight_grams, cod_amount_vnd, estimated_fee_vnd, metadata
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'NEW',$9,$10,$11,$12,$13,$14,$15::jsonb)
      RETURNING *`,
      [
        id,
        workspaceId,
        input.targetApp || "all1-crm",
        idemKey,
        input.orderCode,
        input.carrierCode,
        input.mode,
        input.trackingCode,
        input.recipientName,
        input.recipientPhone,
        input.recipientAddress,
        input.weightGrams,
        input.codAmountVnd,
        input.estimatedFeeVnd,
        JSON.stringify(input.metadata || {}),
      ],
    );
    return { shipment: mapShipmentRow(res.rows[0]), duplicate: false };
  }

  async function findByTrackingCode(trackingCode) {
    if (!pg || !pg.isConfigured()) {
      const shipment = memShipments.get(trackingCode) || null;
      const events = memEvents.filter((e) => e.trackingCode === trackingCode);
      return shipment ? { ...shipment, events } : null;
    }

    const sRes = await pg.query(`SELECT * FROM shipments WHERE tracking_code = $1 LIMIT 1`, [trackingCode]);
    if (sRes.rows.length === 0) return null;
    const eRes = await pg.query(
      `SELECT id, carrier_code, tracking_code, order_code, raw_status, canonical_status, received_at
         FROM tracking_events WHERE tracking_code = $1 ORDER BY received_at DESC LIMIT 50`,
      [trackingCode],
    );
    return {
      ...mapShipmentRow(sRes.rows[0]),
      events: eRes.rows.map((e) => ({
        eventId: e.id,
        carrierCode: e.carrier_code,
        trackingCode: e.tracking_code,
        orderCode: e.order_code,
        rawStatus: e.raw_status,
        canonicalStatus: e.canonical_status,
        receivedAt: new Date(e.received_at).toISOString(),
      })),
    };
  }

  async function cancelShipment(trackingCode, reason) {
    if (!pg || !pg.isConfigured()) {
      const existing = memShipments.get(trackingCode);
      if (existing) {
        existing.canonicalStatus = "CANCELLED";
        existing.cancelReason = reason;
        existing.updatedAt = new Date().toISOString();
      }
      return {
        trackingCode,
        canonicalStatus: "CANCELLED",
        reason,
        cancelledAt: new Date().toISOString(),
        found: Boolean(existing),
      };
    }

    const res = await pg.query(
      `UPDATE shipments SET canonical_status = 'CANCELLED', cancel_reason = $2, updated_at = NOW()
        WHERE tracking_code = $1 RETURNING *`,
      [trackingCode, reason],
    );
    return {
      trackingCode,
      canonicalStatus: "CANCELLED",
      reason,
      cancelledAt: new Date().toISOString(),
      found: res.rows.length > 0,
    };
  }

  async function recordWebhookEvent({ carrierCode, trackingCode, orderCode, rawStatus, canonicalStatus, targetApp, rawPayload }) {
    const eventId = crypto.randomUUID();
    const receivedAt = new Date().toISOString();

    if (!pg || !pg.isConfigured()) {
      const ev = { eventId, carrierCode, trackingCode, orderCode, rawStatus, canonicalStatus, targetApp, receivedAt };
      memEvents.unshift(ev);
      if (trackingCode && memShipments.has(trackingCode)) {
        const s = memShipments.get(trackingCode);
        s.canonicalStatus = canonicalStatus;
        s.updatedAt = receivedAt;
      }
      return ev;
    }

    let shipmentId = null;
    if (trackingCode) {
      const up = await pg.query(
        `UPDATE shipments SET canonical_status = $2, updated_at = NOW()
          WHERE tracking_code = $1 RETURNING id`,
        [trackingCode, canonicalStatus],
      );
      if (up.rows.length > 0) shipmentId = up.rows[0].id;
    }

    await pg.query(
      `INSERT INTO tracking_events (
        id, shipment_id, carrier_code, tracking_code, order_code,
        raw_status, canonical_status, target_app, raw_payload
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
      [
        eventId,
        shipmentId,
        carrierCode,
        trackingCode || null,
        orderCode || null,
        rawStatus,
        canonicalStatus,
        targetApp,
        JSON.stringify(rawPayload || {}),
      ],
    );

    return { eventId, shipmentId, carrierCode, trackingCode, orderCode, rawStatus, canonicalStatus, targetApp, receivedAt };
  }

  return {
    createShipment,
    findByTrackingCode,
    cancelShipment,
    recordWebhookEvent,
  };
}

module.exports = {
  SHIPPING_DDL,
  createShippingStore,
};
