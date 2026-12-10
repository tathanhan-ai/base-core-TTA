const Redis = require("ioredis");

/**
 * Lightweight Redis Streams Event Bus (`all1:events`) for cross-service domain events.
 * Gracefully degrades to no-op when REDIS_URL is not configured (e.g. unit tests).
 */
function createEventBus({
  redisUrl = process.env.REDIS_URL,
  streamKey = process.env.EVENT_STREAM_KEY || "all1:events",
  serviceName = process.env.SERVICE_NAME || "unknown-service",
} = {}) {
  let client = null;
  let status = redisUrl ? "configured" : "not_configured";
  let lastError = "";

  function getClient() {
    if (!redisUrl) return null;
    if (!client) {
      client = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        connectTimeout: 4000,
      });
      client.on("ready", () => {
        status = "connected";
        lastError = "";
      });
      client.on("error", (err) => {
        status = "error";
        lastError = err.message;
      });
      client.on("close", () => {
        if (status === "connected") status = "disconnected";
      });
    }
    return client;
  }

  async function connect() {
    const c = getClient();
    if (!c) return false;
    try {
      if (c.status === "wait") await c.connect();
      await c.ping();
      status = "connected";
      lastError = "";
      return true;
    } catch (err) {
      status = "error";
      lastError = err.message;
      return false;
    }
  }

  async function publish(event) {
    const c = getClient();
    if (!c) return { published: false, reason: "not_configured" };
    try {
      if (c.status === "wait") await c.connect();
      const id = await c.xadd(
        streamKey,
        "MAXLEN",
        "~",
        "50000",
        "*",
        "eventId",
        String(event.eventId || ""),
        "type",
        String(event.type || ""),
        "source",
        String(serviceName),
        "workspaceId",
        String(event.workspaceId || ""),
        "idempotencyKey",
        String(event.idempotencyKey || ""),
        "requestId",
        String(event.requestId || ""),
        "occurredAt",
        String(event.occurredAt || new Date().toISOString()),
        "payload",
        JSON.stringify(event.payload || {}),
      );
      status = "connected";
      return { published: true, streamId: id, streamKey };
    } catch (err) {
      status = "error";
      lastError = err.message;
      return { published: false, error: err.message };
    }
  }

  async function ping() {
    const c = getClient();
    if (!c) return { status: "not_configured" };
    try {
      if (c.status === "wait") await c.connect();
      await c.ping();
      status = "connected";
      lastError = "";
      return { status: "connected", streamKey };
    } catch (err) {
      status = "error";
      lastError = err.message;
      return { status: "error", error: err.message };
    }
  }

  async function close() {
    if (client) {
      await client.quit().catch(() => undefined);
      client = null;
    }
  }

  return {
    isConfigured: () => Boolean(redisUrl),
    getStatus: () => ({ status, streamKey, error: lastError || undefined }),
    connect,
    publish,
    ping,
    close,
  };
}

module.exports = {
  createEventBus,
};
