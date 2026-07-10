require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "media-service",
  port: process.env.PORT || 4106,
  routes,
});
