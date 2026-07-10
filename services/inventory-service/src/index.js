require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "inventory-service",
  port: process.env.PORT || 4111,
  routes,
});
