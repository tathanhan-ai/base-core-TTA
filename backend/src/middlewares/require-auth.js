const { verifyToken } = require("../lib/jwt");
const { AppError } = require("../lib/app-error");
const User = require("../models/user.model");

module.exports = function requireAuth() {
  return async (req, _res, next) => {
    try {
      const header = req.headers.authorization || "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : null;
      if (!token) throw new AppError("Authentication is required", 401, "AUTH_REQUIRED");

      const payload = verifyToken(token);
      if (payload.type !== "access") throw new AppError("Invalid token type", 401, "AUTH_REQUIRED");

      const user = await User.findById(payload.sub);
      if (!user) throw new AppError("Account no longer exists", 401, "AUTH_REQUIRED");
      if (user.tokenVersion !== payload.tokenVersion) {
        throw new AppError("Session has been revoked", 401, "AUTH_REQUIRED");
      }
      if (user.status !== "active") throw new AppError("Account is not active", 403, "ACCOUNT_INACTIVE");

      req.user = user;
      next();
    } catch (error) {
      if (error instanceof AppError) return next(error);
      next(new AppError("Invalid or expired token", 401, "AUTH_REQUIRED"));
    }
  };
};
