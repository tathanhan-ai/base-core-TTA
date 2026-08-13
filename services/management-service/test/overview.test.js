const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");

const { clearCache, getCache, setCache } = require("../src/cache");
const { getOverview } = require("../src/overview");

const startServer = async (handler) => {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

test("aggregates project-scoped overview sections in parallel and preserves partial results", async (t) => {
  clearCache();
  const seen = [];
  const auth = await startServer((req, res) => {
    seen.push(req);
    setTimeout(() => res.end(JSON.stringify({ items: [], pagination: { total: 7 } })), 30);
  });
  const rbac = await startServer((req, res) => {
    seen.push(req);
    if (req.url.startsWith("/audit/logs")) return res.end(JSON.stringify({ items: [{ id: "audit-1" }] }));
    res.destroy();
  });
  t.after(async () => { await auth.close(); await rbac.close(); });

  const overview = await getOverview({
    projectId: "northwind",
    token: "access-token",
    requestId: "request-123",
    project: { projectId: "northwind", features: { auth: true, rbac: true, audit: true } },
    upstreams: { auth: auth.url, rbacAudit: rbac.url },
  });

  assert.equal(overview.projectId, "northwind");
  assert.deepEqual(overview.sections.users, { status: "ok", total: 7 });
  assert.deepEqual(overview.sections.roles, { status: "unavailable", errorCode: "UPSTREAM_ERROR" });
  assert.deepEqual(overview.sections.audit, { status: "ok", items: [{ id: "audit-1" }] });
  assert.equal(seen.length, 3);
  for (const req of seen) {
    assert.equal(req.headers.authorization, "Bearer access-token");
    assert.equal(req.headers["x-project-id"], "northwind");
    assert.equal(req.headers["x-request-id"], "request-123");
  }
});

test("normalizes upstream timeouts and caches overview data for thirty seconds", async (t) => {
  clearCache();
  let calls = 0;
  const auth = await startServer((_req, res) => {
    calls += 1;
    if (calls === 1) return setTimeout(() => res.end(JSON.stringify({ items: [], pagination: { total: 1 } })), 2100);
    res.end(JSON.stringify({ items: [], pagination: { total: 2 } }));
  });
  t.after(async () => auth.close());
  const input = {
    projectId: "northwind", token: "token", requestId: "req", project: { projectId: "northwind", features: { auth: true } }, upstreams: { auth: auth.url },
  };
  const first = await getOverview(input);
  const second = await getOverview(input);
  assert.deepEqual(first.sections.users, { status: "unavailable", errorCode: "UPSTREAM_TIMEOUT" });
  assert.equal(second.sections.users.total, 2);
  const cached = await getOverview(input);
  assert.equal(cached.sections.users.total, 2);
  assert.equal(calls, 2);
});

test("expires cache entries after the configured thirty-second lifetime", () => {
  clearCache();
  setCache("overview:northwind", { projectId: "northwind" }, 30_000, 100);
  assert.equal(getCache("overview:northwind", 30_099).projectId, "northwind");
  assert.equal(getCache("overview:northwind", 30_100), undefined);
});

test("reports enabled overview sections with missing targets as not configured and does not cache them", async () => {
  clearCache();
  const input = {
    projectId: "northwind",
    token: "token",
    requestId: "req",
    project: { projectId: "northwind", features: { auth: true, rbac: true, audit: true } },
    upstreams: {},
  };

  const first = await getOverview(input);
  const second = await getOverview(input);

  assert.deepEqual(first.sections, {
    users: { status: "unavailable", errorCode: "NOT_CONFIGURED" },
    roles: { status: "unavailable", errorCode: "NOT_CONFIGURED" },
    audit: { status: "unavailable", errorCode: "NOT_CONFIGURED" },
  });
  assert.equal(typeof second.checkedAt, "string");
  assert.equal(getCache("overview:northwind"), undefined);
});
