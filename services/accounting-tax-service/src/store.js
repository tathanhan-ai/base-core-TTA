const crypto = require("crypto");

const ACCOUNTING_DDL = [
  `CREATE TABLE IF NOT EXISTS tax_ledger (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    order_code VARCHAR(80) NOT NULL,
    channel VARCHAR(32) NOT NULL DEFAULT 'POS_COUNTER',
    payment_method VARCHAR(32) NOT NULL DEFAULT 'CASH',
    carrier_code VARCHAR(32),
    total_vnd BIGINT NOT NULL DEFAULT 0,
    vat_estimate_vnd BIGINT NOT NULL DEFAULT 0,
    pit_estimate_vnd BIGINT NOT NULL DEFAULT 0,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workspace_id, order_code)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tax_ledger_ws_paid ON tax_ledger (workspace_id, paid_at DESC)`,
  `CREATE TABLE IF NOT EXISTS kiotviet_sync_logs (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    entity_type VARCHAR(32) NOT NULL,
    entity_code VARCHAR(80) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'QUEUED',
    message TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

function createAccountingStore(pg) {
  const memLedger = new Map();
  const memSync = [];

  async function recordLedgerEntry({ workspaceId = "default", orderCode, channel = "POS_COUNTER", paymentMethod = "CASH", carrierCode = null, totalVnd = 0, paidAt }) {
    const safeTotal = Math.max(0, Math.round(Number(totalVnd || 0)));
    // Circular 40/2021/TT-BTC retail goods estimate: 1% VAT + 0.5% PIT
    const vatEstimateVnd = Math.round(safeTotal * 0.01);
    const pitEstimateVnd = Math.round(safeTotal * 0.005);
    const key = `${workspaceId}:${orderCode}`;

    if (!pg || !pg.isConfigured()) {
      if (memLedger.has(key)) return { entry: memLedger.get(key), duplicate: true };
      const entry = {
        id: crypto.randomUUID(),
        workspaceId,
        orderCode,
        channel,
        paymentMethod,
        carrierCode,
        totalVnd: safeTotal,
        vatEstimateVnd,
        pitEstimateVnd,
        paidAt: paidAt || new Date().toISOString(),
      };
      memLedger.set(key, entry);
      return { entry, duplicate: false };
    }

    const existing = await pg.query(
      `SELECT * FROM tax_ledger WHERE workspace_id = $1 AND order_code = $2 LIMIT 1`,
      [workspaceId, orderCode],
    );
    if (existing.rows.length > 0) {
      return { entry: mapRow(existing.rows[0]), duplicate: true };
    }
    const res = await pg.query(
      `INSERT INTO tax_ledger (id, workspace_id, order_code, channel, payment_method, carrier_code, total_vnd, vat_estimate_vnd, pit_estimate_vnd, paid_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        crypto.randomUUID(),
        workspaceId,
        orderCode,
        channel,
        paymentMethod,
        carrierCode,
        safeTotal,
        vatEstimateVnd,
        pitEstimateVnd,
        paidAt || new Date().toISOString(),
      ],
    );
    return { entry: mapRow(res.rows[0]), duplicate: false };
  }

  async function getTaxSummary(workspaceId = "default") {
    let rows;
    if (!pg || !pg.isConfigured()) {
      rows = Array.from(memLedger.values()).filter((e) => e.workspaceId === workspaceId);
    } else {
      const res = await pg.query(
        `SELECT * FROM tax_ledger WHERE workspace_id = $1 ORDER BY paid_at DESC LIMIT 200`,
        [workspaceId],
      );
      rows = res.rows.map(mapRow);
    }

    let totalRevenueVnd = 0;
    let totalVatVnd = 0;
    let totalPitVnd = 0;
    let codRevenueVnd = 0;
    for (const r of rows) {
      totalRevenueVnd += r.totalVnd;
      totalVatVnd += r.vatEstimateVnd;
      totalPitVnd += r.pitEstimateVnd;
      if (r.paymentMethod === "COD" || r.channel === "COD_PAYOUT") codRevenueVnd += r.totalVnd;
    }

    return {
      workspaceId,
      entriesCount: rows.length,
      totalRevenueVnd,
      codRevenueVnd,
      vatEstimateVnd: totalVatVnd,
      pitEstimateVnd: totalPitVnd,
      totalTaxEstimateVnd: totalVatVnd + totalPitVnd,
      recentEntries: rows.slice(0, 20),
    };
  }

  async function recordKiotvietSync({ workspaceId = "default", entityType = "ORDER", entityCode, status = "QUEUED", message = "" }) {
    const entry = {
      id: crypto.randomUUID(),
      workspaceId,
      entityType,
      entityCode,
      status,
      message,
      createdAt: new Date().toISOString(),
    };
    if (!pg || !pg.isConfigured()) {
      memSync.unshift(entry);
      return entry;
    }
    await pg.query(
      `INSERT INTO kiotviet_sync_logs (id, workspace_id, entity_type, entity_code, status, message) VALUES ($1,$2,$3,$4,$5,$6)`,
      [entry.id, workspaceId, entityType, entityCode, status, message],
    );
    return entry;
  }

  async function listKiotvietLogs(workspaceId = "default", limit = 20) {
    const safe = Math.min(100, Math.max(1, Number(limit) || 20));
    if (!pg || !pg.isConfigured()) {
      return memSync.filter((s) => s.workspaceId === workspaceId).slice(0, safe);
    }
    const res = await pg.query(
      `SELECT id, workspace_id, entity_type, entity_code, status, message, created_at
         FROM kiotviet_sync_logs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [workspaceId, safe],
    );
    return res.rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      entityType: r.entity_type,
      entityCode: r.entity_code,
      status: r.status,
      message: r.message,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  return { recordLedgerEntry, getTaxSummary, recordKiotvietSync, listKiotvietLogs };
}

function mapRow(r) {
  return {
    id: r.id,
    workspaceId: r.workspace_id,
    orderCode: r.order_code,
    channel: r.channel,
    paymentMethod: r.payment_method,
    carrierCode: r.carrier_code,
    totalVnd: Number(r.total_vnd),
    vatEstimateVnd: Number(r.vat_estimate_vnd),
    pitEstimateVnd: Number(r.pit_estimate_vnd),
    paidAt: new Date(r.paid_at).toISOString(),
  };
}

module.exports = { ACCOUNTING_DDL, createAccountingStore };
