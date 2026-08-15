const { AppError } = require("../lib/app-error");

module.exports = function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new AppError("Authentication is required", 401, "AUTH_REQUIRED"));
    if (!roles.includes(req.user.role)) {
      return next(new AppError("You do not have permission for this action", 403, "FORBIDDEN"));
    }
    next();
  };
};
