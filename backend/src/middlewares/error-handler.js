const { NODE_ENV } = require("../lib/env");

// eslint-disable-next-line no-unused-vars
module.exports = function errorHandler(err, req, res, _next) {
  const status = err.status || 500;
  const code = err.code || "INTERNAL_ERROR";

  if (status >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  res.status(status).json({
    message: err.message || "Unexpected error",
    code,
    details: err.details,
    stack: NODE_ENV === "development" ? err.stack : undefined,
  });
};
