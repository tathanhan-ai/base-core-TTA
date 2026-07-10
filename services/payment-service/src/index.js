require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "payment-service",
  port: process.env.PORT || 4105,
  routes,
});
