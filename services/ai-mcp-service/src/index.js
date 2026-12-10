require("dotenv").config();

const { PG_SCHEMAS } = require("@all1/shared-schema");
const { createEventBus, createPgDatabase, startService } = require("@internal/backend-core");
const { createAiMcpRoutes } = require("./routes");
const { AI_DDL, createAiMcpStore } = require("./store");

const serviceName = process.env.SERVICE_NAME || "ai-mcp-service";
const pg = createPgDatabase({ schema: process.env.PG_SCHEMA || PG_SCHEMAS.AI });
const eventBus = createEventBus({ serviceName });
const store = createAiMcpStore(pg);
const routes = createAiMcpRoutes({ store, eventBus });

startService({
  serviceName,
  port: process.env.PORT || 4622,
  routes,
  pg,
  eventBus,
  onBeforeStart: () => pg.init(AI_DDL),
});
