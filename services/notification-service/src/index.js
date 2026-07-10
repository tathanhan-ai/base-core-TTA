require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "notification-service",
  port: process.env.PORT || 4104,
  routes,
});
