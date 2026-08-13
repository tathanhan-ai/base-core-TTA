const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

const { clearCache } = require("../src/cache");
const { SERVICE_DEFINITIONS, checkAllServices, checkServices } = require("../src/service-health");

const startServer = async (handler) => {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
};

test("checks only configured, feature-enabled registry services and merges health endpoints", async (t) => {
  const received = [];
  const auth = await startServer((req, res) => {
    received.push(req);
    if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
    if (req.url === "/ready") return res.end(JSON.stringify({ status: "ready" }));
    if (req.url === "/manifest") return res.end(JSON.stringify({ version: "1.2.3", responsibilities: ["sessions"] }));
    res.statusCode = 404;
    res.end();
  });
  t.after(async () => auth.close());

  const services = await checkServices({
    project: { projectId: "northwind", features: { auth: true, content: false } },
    requestId: "health-123",
    token: "access-token",
    registry: { auth: auth.url, content: "http://127.0.0.1:1" },
    requestedUrl: "http://169.254.169.254/latest/meta-data",
  });

  assert.equal(services.length, 1);
  assert.equal(services[0].key, "auth");
  assert.equal(services[0].state, "healthy");
  assert.equal(services[0].health, "ok");
  assert.equal(services[0].readiness, "ready");
  assert.equal(services[0].manifest.version, "1.2.3");
  assert.equal(services[0].latencyMs >= 0, true);
  for (const req of received) {
    assert.equal(req.headers.authorization, "Bearer access-token");
    assert.equal(req.headers["x-project-id"], "northwind");
    assert.equal(req.headers["x-request-id"], "health-123");
  }
});

test("checks every canonical service globally without a project header", async (t) => {
  clearCache();
  const received = [];
  const auth = await startServer((req, res) => {
    received.push(req);
    if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
    if (req.url === "/ready") return res.end(JSON.stringify({ status: "ready" }));
    res.end(JSON.stringify({ version: "2.0.0", responsibilities: ["sessions"] }));
  });
  t.after(async () => auth.close());

  const services = await checkAllServices({
    requestId: "global-health",
    token: "access-token",
    registry: { auth: auth.url },
  });

  assert.equal(services.length, Object.keys(SERVICE_DEFINITIONS).length);
  assert.equal(services[0].key, "apiGateway");
  assert.equal(services.find((service) => service.key === "auth").state, "healthy");
  assert.equal(services.find((service) => service.key === "user").state, "not_configured");
  assert.equal(services.find((service) => service.key === "auth").port, 4101);
  for (const req of received) {
    assert.equal(req.headers.authorization, "Bearer access-token");
    assert.equal(req.headers["x-project-id"], undefined);
    assert.equal(req.headers["x-request-id"], "global-health");
  }
});

test("marks enabled services without a configured URL as not configured", async () => {
  clearCache();
  const services = await checkServices({ project: { projectId: "northwind", features: { auth: true } }, requestId: "health-124", registry: {} });
  assert.deepEqual(services[0].state, "not_configured");
  assert.equal(services[0].errorCode, "NOT_CONFIGURED");
});

test("caches project service health for thirty seconds and reprobes after expiry", async (t) => {
  clearCache();
  let probes = 0;
  const auth = await startServer((req, res) => {
    probes += 1;
    if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
    if (req.url === "/ready") return res.end(JSON.stringify({ status: "ready" }));
    res.end(JSON.stringify({ version: "1.0.0" }));
  });
  t.after(async () => auth.close());
  const input = {
    project: { projectId: "northwind", features: { auth: true } },
    requestId: "health-cache",
    registry: { auth: auth.url },
  };

  const first = await checkServices({ ...input, now: 100 });
  const second = await checkServices({ ...input, now: 30_099 });
  assert.deepEqual(second, first);
  assert.equal(probes, 3);

  await checkServices({ ...input, now: 30_100 });
  assert.equal(probes, 6);
});

test("parses a 503 readiness response as not ready and degraded", async (t) => {
  clearCache();
  const auth = await startServer((req, res) => {
    if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
    if (req.url === "/ready") {
      res.statusCode = 503;
      return res.end(JSON.stringify({ status: "not_ready" }));
    }
    res.end(JSON.stringify({ version: "1.0.0" }));
  });
  t.after(async () => auth.close());

  const [service] = await checkServices({
    project: { projectId: "readiness-503", features: { auth: true } },
    requestId: "health-not-ready",
    registry: { auth: auth.url },
  });

  assert.equal(service.health, "ok");
  assert.equal(service.readiness, "not_ready");
  assert.equal(service.state, "degraded");
});

test("rejects a contradictory 503 ready response", async (t) => {
  clearCache();
  const auth = await startServer((req, res) => {
    if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
    if (req.url === "/ready") {
      res.statusCode = 503;
      return res.end(JSON.stringify({ status: "ready" }));
    }
    res.end(JSON.stringify({ version: "1.0.0" }));
  });
  t.after(async () => auth.close());

  const [service] = await checkServices({
    project: { projectId: "contradictory-503", features: { auth: true } },
    requestId: "health-contradictory",
    registry: { auth: auth.url },
  });

  assert.equal(service.state, "degraded");
  assert.equal(service.readiness, undefined);
  assert.equal(service.errorCode, "UPSTREAM_INVALID_RESPONSE");
});

test("does not call malformed health or readiness payloads healthy", async (t) => {
  clearCache();
  const auth = await startServer((req, res) => {
    if (req.url === "/health") return res.end(JSON.stringify({ status: "up" }));
    if (req.url === "/ready") return res.end(JSON.stringify({ ready: true }));
    res.end(JSON.stringify({ version: "1.0.0" }));
  });
  t.after(async () => auth.close());

  const [service] = await checkServices({
    project: { projectId: "malformed-health", features: { auth: true } },
    requestId: "health-malformed",
    registry: { auth: auth.url },
  });

  assert.equal(service.state, "degraded");
  assert.equal(service.health, undefined);
  assert.equal(service.readiness, undefined);
  assert.equal(service.errorCode, "UPSTREAM_INVALID_RESPONSE");
});

test("rejects malformed manifest responsibilities instead of exposing unsafe data", async (t) => {
  clearCache();
  const auth = await startServer((req, res) => {
    if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
    if (req.url === "/ready") return res.end(JSON.stringify({ status: "ready" }));
    res.end(JSON.stringify({ version: "1.0.0", responsibilities: "not-an-array" }));
  });
  t.after(async () => auth.close());

  const services = await checkAllServices({
    requestId: "malformed-manifest",
    registry: { auth: auth.url },
  });
  const service = services.find((item) => item.key === "auth");

  assert.equal(service.state, "degraded");
  assert.equal(service.manifest, undefined);
  assert.equal(service.errorCode, "UPSTREAM_INVALID_RESPONSE");
});
