const jwt = require("jsonwebtoken");
const { AppError, asyncHandler, requireEnv } = require("@internal/backend-core");
const User = require("../models/User");

const protect = asyncHandler(async (req, _res, next) => {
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

  const user = await User.findOne({ id: decoded.id }).select("+tokenVersion");
  if (!user) {
    throw new AppError("Authenticated user was not found", 401, "AUTH_USER_NOT_FOUND");
  }

  if (user.status !== "active") {
    throw new AppError("Account is locked or disabled", 403, "ACCOUNT_INACTIVE");
  }

  if ((decoded.tokenVersion || 0) !== (user.tokenVersion || 0)) {
    throw new AppError("Authentication token has been revoked", 401, "AUTH_TOKEN_REVOKED");
  }

  req.user = user;
  next();
});

const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) {
    next(new AppError("Authentication is required", 401, "AUTH_REQUIRED"));
    return;
  }

  if (!roles.includes(req.user.role)) {
    next(new AppError("You do not have permission for this action", 403, "FORBIDDEN"));
    return;
  }

  next();
};

module.exports = { protect, requireRole };
