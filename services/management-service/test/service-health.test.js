const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

const { checkServices } = require("../src/service-health");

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

test("marks enabled services without a configured URL as not configured", async () => {
  const services = await checkServices({ project: { projectId: "northwind", features: { auth: true } }, requestId: "health-124", registry: {} });
  assert.deepEqual(services[0].state, "not_configured");
  assert.equal(services[0].errorCode, "NOT_CONFIGURED");
});
