require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");
const { assertAuthConfig } = require("./services/tokenService");

assertAuthConfig();

startService({
  serviceName: process.env.SERVICE_NAME || "auth-service",
  port: process.env.PORT || 4101,
  routes,
});
