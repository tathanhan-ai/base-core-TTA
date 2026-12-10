const { Pool } = require("pg");

const SCHEMA_RE = /^[a-z][a-z0-9_]{0,62}$/;

function assertValidSchema(schema) {
  if (!schema || !SCHEMA_RE.test(schema)) {
    throw new Error(`Invalid PostgreSQL schema name: "${schema}"`);
  }
}

/**
 * Creates a schema-scoped PostgreSQL pool.
 * Every connection automatically sets `search_path` to `<schema>, public` so each microservice
 * reads and writes strictly inside its own isolated PostgreSQL schema.
 */
function createPgDatabase({ databaseUrl = process.env.DATABASE_URL, schema, max = 10 } = {}) {
  assertValidSchema(schema);
  let pool = null;
  let status = databaseUrl ? "configured" : "not_configured";
  let lastError = "";

  function getPool() {
    if (!databaseUrl) return null;
    if (!pool) {
      pool = new Pool({
        connectionString: databaseUrl,
        max: Number(process.env.PG_POOL_MAX || max),
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
        options: `-c search_path=${schema},public`,
      });
      pool.on("error", (err) => {
        status = "error";
        lastError = err.message;
      });
    }
    return pool;
  }

  async function init(ddlStatements = []) {
    const p = getPool();
    if (!p) {
      status = "not_configured";
      return false;
    }
    const client = await p.connect();
    try {
      await client.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
      await client.query(`SET search_path TO "${schema}", public`);
      for (const sql of ddlStatements) {
        if (sql && sql.trim()) {
          await client.query(sql);
        }
      }
      status = "connected";
      lastError = "";
      return true;
    } catch (err) {
      status = "error";
      lastError = err.message;
      throw err;
    } finally {
      client.release();
    }
  }

  async function query(text, params = []) {
    const p = getPool();
    if (!p) {
      throw new Error(`PostgreSQL not configured for schema "${schema}"`);
    }
    return p.query(text, params);
  }

  async function withTransaction(fn) {
    const p = getPool();
    if (!p) {
      throw new Error(`PostgreSQL not configured for schema "${schema}"`);
    }
    const client = await p.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async function ping() {
    const p = getPool();
    if (!p) return { status: "not_configured" };
    try {
      await p.query("SELECT 1");
      status = "connected";
      lastError = "";
      return { status: "connected", schema };
    } catch (err) {
      status = "error";
      lastError = err.message;
      return { status: "error", schema, error: err.message };
    }
  }

  async function close() {
    if (pool) {
      await pool.end();
      pool = null;
    }
  }

  return {
    schema,
    isConfigured: () => Boolean(databaseUrl),
    getStatus: () => ({ status, schema, error: lastError || undefined }),
    init,
    query,
    withTransaction,
    ping,
    close,
  };
}

module.exports = {
  createPgDatabase,
  assertValidSchema,
};
