require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "booking-service",
  port: process.env.PORT || 4115,
  routes,
});
