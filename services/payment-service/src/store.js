const crypto = require("crypto");

const PAYMENT_DDL = [
  `CREATE TABLE IF NOT EXISTS payment_intents (
    id UUID PRIMARY KEY,
    workspace_id VARCHAR(64) NOT NULL DEFAULT 'default',
    target_app VARCHAR(32) NOT NULL DEFAULT 'all1-crm',
    payment_code VARCHAR(80) NOT NULL UNIQUE,
    order_code VARCHAR(80) NOT NULL,
    provider VARCHAR(24) NOT NULL DEFAULT 'tingee',
    bank_code VARCHAR(32) NOT NULL,
    account_number VARCHAR(64) NOT NULL,
    account_name VARCHAR(160) NOT NULL DEFAULT '',
    amount_vnd BIGINT NOT NULL,
    memo VARCHAR(200) NOT NULL,
    qr_url TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    paid_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_payment_intents_order_code ON payment_intents (order_code)`,
  `CREATE TABLE IF NOT EXISTS payment_transactions (
    id UUID PRIMARY KEY,
    intent_id UUID REFERENCES payment_intents(id) ON DELETE SET NULL,
    provider VARCHAR(24) NOT NULL,
    provider_tx_id VARCHAR(128) NOT NULL,
    target_app VARCHAR(32) NOT NULL DEFAULT 'all1-crm',
    amount_vnd BIGINT NOT NULL,
    memo TEXT NOT NULL DEFAULT '',
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, provider_tx_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_payment_tx_received_at ON payment_transactions (received_at DESC)`,
];

function mapIntentRow(r) {
  if (!r) return null;
  const expired = r.status === "PENDING" && new Date(r.expires_at).getTime() < Date.now();
  return {
    intentId: r.id,
    workspaceId: r.workspace_id,
    targetApp: r.target_app,
    paymentCode: r.payment_code,
    orderCode: r.order_code,
    provider: r.provider,
    bankCode: r.bank_code,
    accountNumber: r.account_number,
    accountName: r.account_name,
    amountVnd: Number(r.amount_vnd),
    memo: r.memo,
    qrUrl: r.qr_url,
    status: expired ? "EXPIRED" : r.status,
    paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
    expiresAt: new Date(r.expires_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
  };
}

function createPaymentStore(pg) {
  const memIntents = new Map();
  const memTx = new Map();

  async function createIntent(input) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000);

    if (!pg || !pg.isConfigured()) {
      if (memIntents.has(input.paymentCode)) {
        return { intent: memIntents.get(input.paymentCode), duplicate: true };
      }
      const intent = {
        intentId: crypto.randomUUID(),
        workspaceId: input.workspaceId,
        targetApp: input.targetApp,
        paymentCode: input.paymentCode,
        orderCode: input.orderCode,
        provider: input.provider,
        bankCode: input.bankCode,
        accountNumber: input.accountNumber,
        accountName: input.accountName,
        amountVnd: input.amountVnd,
        memo: input.memo,
        qrUrl: input.qrUrl,
        status: "PENDING",
        paidAt: null,
        expiresAt: expiresAt.toISOString(),
        createdAt: now.toISOString(),
      };
      memIntents.set(intent.paymentCode, intent);
      return { intent, duplicate: false };
    }

    const existing = await pg.query(`SELECT * FROM payment_intents WHERE payment_code = $1 LIMIT 1`, [input.paymentCode]);
    if (existing.rows.length > 0) {
      return { intent: mapIntentRow(existing.rows[0]), duplicate: true };
    }

    const res = await pg.query(
      `INSERT INTO payment_intents (
        id, workspace_id, target_app, payment_code, order_code, provider,
        bank_code, account_number, account_name, amount_vnd, memo, qr_url, status, expires_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PENDING',$13)
      RETURNING *`,
      [
        crypto.randomUUID(),
        input.workspaceId,
        input.targetApp,
        input.paymentCode,
        input.orderCode,
        input.provider,
        input.bankCode,
        input.accountNumber,
        input.accountName,
        input.amountVnd,
        input.memo,
        input.qrUrl,
        expiresAt.toISOString(),
      ],
    );
    return { intent: mapIntentRow(res.rows[0]), duplicate: false };
  }

  async function findIntent(code) {
    if (!pg || !pg.isConfigured()) {
      return memIntents.get(code) || null;
    }
    const res = await pg.query(
      `SELECT * FROM payment_intents WHERE payment_code = $1 OR order_code = $1 ORDER BY created_at DESC LIMIT 1`,
      [code],
    );
    return res.rows.length > 0 ? mapIntentRow(res.rows[0]) : null;
  }

  async function recordWebhookTransaction({ provider, providerTxId, amountVnd, memo, targetApp, rawPayload }) {
    const key = `${provider}:${providerTxId}`;
    const receivedAt = new Date().toISOString();

    if (!pg || !pg.isConfigured()) {
      if (memTx.has(key)) {
        return { transaction: memTx.get(key), duplicate: true, matchedIntent: null };
      }
      let matchedIntent = null;
      const upperMemo = String(memo || "").toUpperCase();
      for (const intent of memIntents.values()) {
        if (intent.status === "PENDING" && upperMemo.includes(intent.paymentCode.toUpperCase()) && amountVnd >= intent.amountVnd) {
          intent.status = "PAID";
          intent.paidAt = receivedAt;
          matchedIntent = intent;
          break;
        }
      }
      const tx = {
        transactionId: crypto.randomUUID(),
        intentId: matchedIntent?.intentId || null,
        provider,
        providerTxId,
        targetApp: matchedIntent?.targetApp || targetApp,
        amountVnd,
        memo,
        receivedAt,
      };
      memTx.set(key, tx);
      return { transaction: tx, duplicate: false, matchedIntent };
    }

    return pg.withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT * FROM payment_transactions WHERE provider = $1 AND provider_tx_id = $2 LIMIT 1`,
        [provider, providerTxId],
      );
      if (existing.rows.length > 0) {
        const r = existing.rows[0];
        return {
          duplicate: true,
          matchedIntent: null,
          transaction: {
            transactionId: r.id,
            intentId: r.intent_id,
            provider: r.provider,
            providerTxId: r.provider_tx_id,
            targetApp: r.target_app,
            amountVnd: Number(r.amount_vnd),
            memo: r.memo,
            receivedAt: new Date(r.received_at).toISOString(),
          },
        };
      }

      // Match pending intent whose payment_code appears inside bank transfer memo
      const intentRes = await client.query(
        `SELECT * FROM payment_intents
          WHERE status = 'PENDING'
            AND amount_vnd <= $1
            AND POSITION(UPPER(payment_code) IN UPPER($2)) > 0
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [amountVnd, memo || ""],
      );
      let matchedIntent = null;
      if (intentRes.rows.length > 0) {
        const up = await client.query(
          `UPDATE payment_intents SET status = 'PAID', paid_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
          [intentRes.rows[0].id],
        );
        matchedIntent = mapIntentRow(up.rows[0]);
      }

      const txId = crypto.randomUUID();
      const resolvedTarget = matchedIntent?.targetApp || targetApp;
      await client.query(
        `INSERT INTO payment_transactions (
          id, intent_id, provider, provider_tx_id, target_app, amount_vnd, memo, raw_payload
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [
          txId,
          matchedIntent?.intentId || null,
          provider,
          providerTxId,
          resolvedTarget,
          amountVnd,
          memo || "",
          JSON.stringify(rawPayload || {}),
        ],
      );

      return {
        duplicate: false,
        matchedIntent,
        transaction: {
          transactionId: txId,
          intentId: matchedIntent?.intentId || null,
          provider,
          providerTxId,
          targetApp: resolvedTarget,
          amountVnd,
          memo,
          receivedAt,
        },
      };
    });
  }

  async function listRecentTransactions(limit = 20) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
    if (!pg || !pg.isConfigured()) {
      return Array.from(memTx.values()).slice(-safeLimit).reverse();
    }
    const res = await pg.query(
      `SELECT id, intent_id, provider, provider_tx_id, target_app, amount_vnd, memo, received_at
         FROM payment_transactions ORDER BY received_at DESC LIMIT $1`,
      [safeLimit],
    );
    return res.rows.map((r) => ({
      transactionId: r.id,
      intentId: r.intent_id,
      provider: r.provider,
      providerTxId: r.provider_tx_id,
      targetApp: r.target_app,
      amountVnd: Number(r.amount_vnd),
      memo: r.memo,
      receivedAt: new Date(r.received_at).toISOString(),
    }));
  }

  return {
    createIntent,
    findIntent,
    recordWebhookTransaction,
    listRecentTransactions,
  };
}

module.exports = {
  PAYMENT_DDL,
  createPaymentStore,
};
