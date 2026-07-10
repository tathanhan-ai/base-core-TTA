require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "rbac-audit-service",
  port: process.env.PORT || 4103,
  routes,
});
