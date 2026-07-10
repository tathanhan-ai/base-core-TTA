require("dotenv").config();

const { startService } = require("@internal/backend-core");
const routes = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "user-service",
  port: process.env.PORT || 4102,
  routes,
});
