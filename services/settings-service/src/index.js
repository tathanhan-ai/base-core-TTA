require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "settings-service",
  port: process.env.PORT || 4107,
  routes,
});
