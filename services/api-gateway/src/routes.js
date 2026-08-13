const express = require("express");

const router = express.Router();

const upstreams = {
  auth: process.env.AUTH_SERVICE_URL || "http://localhost:4101",
  user: process.env.USER_SERVICE_URL || "http://localhost:4102",
  rbacAudit: process.env.RBAC_AUDIT_SERVICE_URL || "http://localhost:4103",
  notification: process.env.NOTIFICATION_SERVICE_URL || "http://localhost:4104",
  payment: process.env.PAYMENT_SERVICE_URL || "http://localhost:4105",
  media: process.env.MEDIA_SERVICE_URL || "http://localhost:4106",
  settings: process.env.SETTINGS_SERVICE_URL || "http://localhost:4107",
  management: process.env.MANAGEMENT_SERVICE_URL || "http://localhost:4108",
  catalog: process.env.CATALOG_SERVICE_URL || "http://localhost:4110",
  inventory: process.env.INVENTORY_SERVICE_URL || "http://localhost:4111",
  order: process.env.ORDER_SERVICE_URL || "http://localhost:4112",
  promotion: process.env.PROMOTION_SERVICE_URL || "http://localhost:4113",
  loyalty: process.env.LOYALTY_SERVICE_URL || "http://localhost:4114",
  booking: process.env.BOOKING_SERVICE_URL || "http://localhost:4115",
  content: process.env.CONTENT_SERVICE_URL || "http://localhost:4116",
};

const proxyHeaders = (req) => {
  const headers = new Headers();

  for (const [key, value] of Object.entries(req.headers)) {
    if (
      [
        "host",
        "content-length",
        "connection",
        "expect",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailer",
        "transfer-encoding",
        "upgrade",
        "x-forwarded-for",
        "x-forwarded-host",
        "x-forwarded-proto",
        "x-internal-token",
      ].includes(key)
    ) {
      continue;
    }

    if (Array.isArray(value)) {
      value.forEach((item) => headers.append(key, item));
      continue;
    }

    if (value !== undefined) {
      headers.set(key, value);
    }
  }

  headers.set("x-forwarded-host", req.get("host") || "");
  headers.set("x-forwarded-proto", req.protocol);
  headers.set("x-forwarded-for", req.socket.remoteAddress || req.ip);
  headers.set("x-request-id", req.requestId);

  return headers;
};

const proxyTo = (upstream, targetPrefix = "") => async (req, res, next) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.PROXY_TIMEOUT_MS || 10000));

  try {
    const hasBody = !["GET", "HEAD"].includes(req.method) && req.body !== undefined;
    const response = await fetch(`${upstream}${targetPrefix}${req.url}`, {
      method: req.method,
      headers: proxyHeaders(req),
      body: hasBody ? JSON.stringify(req.body) : undefined,
      signal: controller.signal,
    });
    const body = Buffer.from(await response.arrayBuffer());

    response.headers.forEach((value, key) => {
      if (!["content-encoding", "content-length", "connection", "transfer-encoding"].includes(key)) {
        res.setHeader(key, value);
      }
    });

    res.status(response.status).send(body);
  } catch (error) {
    error.statusCode = error.name === "AbortError" ? 504 : 502;
    error.code = error.name === "AbortError" ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR";
    next(error);
  } finally {
    clearTimeout(timeout);
  }
};

const routes = [
  ["/api/v1/auth", upstreams.auth],
  ["/api/v1/users", upstreams.user],
  ["/api/v1/rbac", upstreams.rbacAudit, "/rbac"],
  ["/api/v1/audit", upstreams.rbacAudit, "/audit"],
  ["/api/v1/notifications", upstreams.notification],
  ["/api/v1/payments", upstreams.payment],
  ["/api/v1/media", upstreams.media],
  ["/api/v1/settings", upstreams.settings],
  ["/api/v1/management", upstreams.management],
  ["/api/v1/catalog", upstreams.catalog],
  ["/api/v1/inventory", upstreams.inventory],
  ["/api/v1/orders", upstreams.order],
  ["/api/v1/promotions", upstreams.promotion],
  ["/api/v1/loyalty", upstreams.loyalty],
  ["/api/v1/bookings", upstreams.booking],
  ["/api/v1/content", upstreams.content],
];

router.use("/api/v1", (req, res, next) => {
  if (req.path.split("/").includes("internal")) {
    res.status(404).json({ message: "Route not found", code: "NOT_FOUND" });
    return;
  }

  next();
});

routes.forEach(([path, upstream, targetPrefix]) => {
  router.use(path, proxyTo(upstream, targetPrefix));
});

router.get("/", (_req, res) => {
  res.json({
    service: "api-gateway",
    purpose: "Single frontend entrypoint and future BFF layer.",
    upstreams,
    routes: routes.map(([path, upstream, targetPrefix]) => ({ path, upstream, targetPrefix })),
  });
});

router.get("/manifest", (_req, res) => {
  res.json({
    service: "api-gateway",
    responsibilities: [
      "Route frontend requests to domain services",
      "Centralize auth verification for frontend apps",
      "Shape customer/admin responses when needed",
    ],
    nextSteps: [
      "Add gateway-level auth guards",
      "Add gateway-level request logging",
    ],
  });
});

module.exports = router;
