const crypto = require("crypto");
const compression = require("compression");
const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const morgan = require("morgan");
const { z, ZodError } = require("zod");
const { createPgDatabase } = require("./postgres");
const { createEventBus } = require("./eventBus");

function logJson(serviceName, level, event, data = {}) {
  if (getEnv("NODE_ENV") === "test" && getEnv("LOG_IN_TEST") !== "true") return;
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      service: serviceName,
      level,
      event,
      ...data,
    })
  );
}

function timingSafeEqualString(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const da = crypto.createHash("sha256").update(a).digest();
  const db = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(da, db);
}

class AppError extends Error {
  constructor(message, statusCode = 500, code = "APP_ERROR", details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const getEnv = (key, fallback = "") => {
  const value = process.env[key];
  return value === undefined || value === "" ? fallback : value;
};

const requireEnv = (key) => {
  const value = getEnv(key);
  if (!value) {
    throw new AppError(`Missing required environment variable: ${key}`, 500, "ENV_MISSING");
  }
  return value;
};

const getNumberEnv = (key, fallback) => {
  const value = Number(getEnv(key, String(fallback)));
  return Number.isFinite(value) ? value : fallback;
};

const getAllowedOrigins = () =>
  getEnv("ALLOWED_ORIGINS")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const readiness = {
  mongo: "not_configured",
  error: "",
};

const requestContext = (req, res, next) => {
  const requestId = req.get("x-request-id") || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);
  next();
};

const authenticateJwt = asyncHandler(async (req, _res, next) => {
  const [scheme, token] = String(req.get("authorization") || "").split(" ");

  if (scheme !== "Bearer" || !token) {
    throw new AppError("Authentication token is required", 401, "AUTH_TOKEN_MISSING");
  }

  let decoded;
  try {
    decoded = jwt.verify(token, requireEnv("JWT_SECRET"));
  } catch {
    throw new AppError("Authentication token is invalid or expired", 401, "AUTH_TOKEN_INVALID");
  }

  const userId = decoded.id || decoded.sub;
  if (!userId) {
    throw new AppError("Authentication token has no user id", 401, "AUTH_TOKEN_INVALID");
  }

  if (getEnv("AUTH_INTROSPECTION_ENABLED") === "true") {
    let response;
    try {
      response = await fetch(`${requireEnv("AUTH_SERVICE_URL")}/internal/introspect`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "x-internal-token": requireEnv("INTERNAL_SERVICE_TOKEN"),
        },
        signal: AbortSignal.timeout(getNumberEnv("AUTH_INTROSPECTION_TIMEOUT_MS", 2000)),
      });
    } catch {
      throw new AppError("Authentication service is unavailable", 503, "AUTH_SERVICE_UNAVAILABLE");
    }
    if (!response.ok) {
      const status = response.status === 403 ? 403 : 401;
      throw new AppError(
        status === 403 ? "Account is locked or disabled" : "Authentication token is invalid",
        status,
        status === 403 ? "ACCOUNT_INACTIVE" : "AUTH_TOKEN_INVALID"
      );
    }
  }

  req.auth = {
    id: String(userId),
    email: decoded.email ? String(decoded.email) : undefined,
    name: decoded.name ? String(decoded.name) : undefined,
    role: decoded.role ? String(decoded.role) : undefined,
    projectIds: Array.isArray(decoded.projectIds) ? decoded.projectIds.map(String) : [],
    tokenVersion: Number(decoded.tokenVersion) || 0,
  };
  next();
});

const requireRoles = (...roles) => (req, _res, next) => {
  if (!req.auth) {
    next(new AppError("Authentication is required", 401, "AUTH_REQUIRED"));
    return;
  }

  if (!roles.includes(req.auth.role)) {
    next(new AppError("You do not have permission for this action", 403, "FORBIDDEN"));
    return;
  }

  next();
};

const requireInternalService = (req, _res, next) => {
  const expected = Buffer.from(requireEnv("INTERNAL_SERVICE_TOKEN"));
  const received = Buffer.from(String(req.get("x-internal-token") || ""));

  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    next(new AppError("Internal service authentication failed", 401, "INTERNAL_AUTH_FAILED"));
    return;
  }

  next();
};

/**
 * Verifies X-ALL1-App-Key (from gw.all1.vn or internal apps) with timing-safe comparison.
 * When GATEWAY_APP_KEY is not configured in local dev/test, allows requests unless REQUIRE_APP_KEY=true.
 */
const requireAppKey = (req, _res, next) => {
  const expected = getEnv("GATEWAY_APP_KEY");
  if (!expected) {
    if (getEnv("NODE_ENV") === "production" || getEnv("REQUIRE_APP_KEY") === "true") {
      next(new AppError("Gateway app key is not configured", 503, "APP_KEY_NOT_CONFIGURED"));
      return;
    }
    next();
    return;
  }

  const received = String(req.get("x-all1-app-key") || req.get("x-internal-token") || "").trim();
  if (!timingSafeEqualString(received, expected)) {
    next(new AppError("Missing or invalid X-ALL1-App-Key", 401, "UNAUTHORIZED"));
    return;
  }

  next();
};

const formatIssues = (error) =>
  error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));

const validateRequest = (schemas = {}) => (req, _res, next) => {
  try {
    const validated = {};

    if (schemas.body) {
      validated.body = schemas.body.parse(req.body);
      req.body = validated.body;
    }

    if (schemas.params) {
      validated.params = schemas.params.parse(req.params);
      req.params = validated.params;
    }

    if (schemas.query) {
      validated.query = schemas.query.parse(req.query);
      req.query = validated.query;
    }

    req.validated = {
      ...(req.validated || {}),
      ...validated,
    };

    next();
  } catch (error) {
    if (error instanceof ZodError) {
      next(new AppError("Invalid request data", 400, "VALIDATION_ERROR", formatIssues(error)));
      return;
    }

    next(error);
  }
};

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getPagination = (query = {}, defaults = {}) => {
  const maxLimit = defaults.maxLimit || 100;
  const page = Math.max(1, Number(query.page) || defaults.page || 1);
  const requestedLimit = Number(query.limit) || defaults.limit || 20;
  const limit = Math.min(Math.max(1, requestedLimit), maxLimit);

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
};

const toPaginatedResponse = (items, { page, limit }, total) => ({
  items,
  pagination: {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  },
});

const connectMongo = async (mongoUri = getEnv("MONGO_URI")) => {
  if (!mongoUri) {
    readiness.mongo = "not_configured";
    return null;
  }

  const mongoose = require("mongoose");

  if (mongoose.connection.readyState === 1) {
    readiness.mongo = "connected";
    return mongoose.connection;
  }

  readiness.mongo = "connecting";

  try {
    await mongoose.connect(mongoUri);
    readiness.mongo = "connected";
    readiness.error = "";

    mongoose.connection.on("disconnected", () => {
      readiness.mongo = "disconnected";
    });

    mongoose.connection.on("error", (error) => {
      readiness.mongo = "error";
      readiness.error = error.message;
    });

    return mongoose.connection;
  } catch (error) {
    readiness.mongo = "error";
    readiness.error = error.message;
    throw error;
  }
};

const createHealthRouter = (serviceName, { pg, eventBus } = {}) => {
  const router = express.Router();

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: serviceName,
      schema: pg?.schema || undefined,
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/ready", async (_req, res) => {
    const checks = {
      mongo: readiness.mongo,
    };
    let ready = readiness.mongo === "not_configured" || readiness.mongo === "connected";

    if (pg) {
      const pgCheck = await pg.ping();
      checks.postgres = pgCheck;
      if (pgCheck.status !== "connected" && pgCheck.status !== "not_configured") {
        ready = false;
      }
    }
    if (eventBus) {
      const redisCheck = await eventBus.ping();
      checks.redis = redisCheck;
      // Redis is optional-degrade unless strict, still reported transparently
      if (getEnv("STRICT_REDIS_READY") === "true" && redisCheck.status === "error") {
        ready = false;
      }
    }

    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "not_ready",
      service: serviceName,
      checks,
      error: readiness.error || undefined,
      timestamp: new Date().toISOString(),
    });
  });

  return router;
};

const notFound = (req, _res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, "NOT_FOUND"));
};

const errorHandler = (error, req, res, _next) => {
  const statusCode = error.statusCode || error.status || 500;

  res.status(statusCode).json({
    message: error.message || "Internal server error",
    code: error.code || "INTERNAL_ERROR",
    details: error.details,
    requestId: req.requestId,
  });
};

const createServiceApp = ({ serviceName, routes, pg, eventBus }) => {
  const app = express();
  const allowedOrigins = getAllowedOrigins();

  app.set("trust proxy", 1);
  app.use(requestContext);
  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      if (req.path === "/health") return;
      logJson(serviceName, res.statusCode >= 500 ? "error" : "info", "http_request", {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        latencyMs: Date.now() - start,
        workspaceId: req.get("x-workspace-id") || undefined,
      });
    });
    next();
  });
  app.use(compression());
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError("Not allowed by CORS", 403, "CORS_FORBIDDEN"));
      },
    })
  );
  app.use(express.json({ limit: getEnv("JSON_LIMIT", "2mb") }));

  if (getEnv("NODE_ENV") !== "test" && getEnv("LOG_FORMAT") === "dev") {
    app.use(morgan("dev"));
  }

  app.use(createHealthRouter(serviceName, { pg, eventBus }));

  if (routes) {
    app.use("/", routes);
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
};

const startService = ({
  serviceName,
  port,
  routes,
  mongoUri = process.env.MONGO_URI,
  pg,
  eventBus,
  onBeforeStart,
}) => {
  const app = createServiceApp({ serviceName, routes, pg, eventBus });
  const resolvedPort = Number(port || process.env.PORT || 4000);

  app.startPromise = Promise.resolve()
    .then(() => connectMongo(mongoUri))
    .then(() => (onBeforeStart ? onBeforeStart() : undefined))
    .then(() => (eventBus ? eventBus.connect() : undefined))
    .then(() => {
      app.server = app.listen(resolvedPort, () => {
        logJson(serviceName, "info", "service_started", {
          port: resolvedPort,
          schema: pg?.schema || undefined,
          redisConfigured: eventBus ? eventBus.isConfigured() : false,
        });
      });
    })
    .catch((error) => {
      logJson(serviceName, "error", "service_start_failed", { error: error.message });
      process.exitCode = 1;
    });

  return app;
};

module.exports = {
  AppError,
  authenticateJwt,
  asyncHandler,
  connectMongo,
  createEventBus,
  createPgDatabase,
  createServiceApp,
  escapeRegex,
  getAllowedOrigins,
  getEnv,
  getNumberEnv,
  getPagination,
  logJson,
  paginationQuerySchema,
  requestContext,
  requireAppKey,
  requireInternalService,
  requireEnv,
  requireRoles,
  startService,
  timingSafeEqualString,
  toPaginatedResponse,
  validateRequest,
};
