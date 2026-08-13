require("dotenv").config();

const { startService } = require("@internal/backend-core");
const { createManagementRoutes } = require("./routes");

startService({
  serviceName: process.env.SERVICE_NAME || "management-service",
  port: process.env.PORT || 4108,
  routes: createManagementRoutes(),
  mongoUri: "",
});
