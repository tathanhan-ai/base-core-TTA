require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "api-gateway",
  port: process.env.PORT || 4100,
  routes,
});
