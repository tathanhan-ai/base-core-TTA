require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "loyalty-service",
  port: process.env.PORT || 4114,
  routes,
});
