require("dotenv").config();

const { PG_SCHEMAS } = require("@all1/shared-schema");
const { createEventBus, createPgDatabase, startService } = require("@internal/backend-core");
const { createNotificationRoutes } = require("./routes");
const { NOTIFY_DDL, createNotificationStore } = require("./store");

const serviceName = process.env.SERVICE_NAME || "notification-service";
const pg = createPgDatabase({ schema: process.env.PG_SCHEMA || PG_SCHEMAS.NOTIFY });
const eventBus = createEventBus({ serviceName });
const store = createNotificationStore(pg);
const routes = createNotificationRoutes({ store, eventBus });

startService({
  serviceName,
  port: process.env.PORT || 4601,
  routes,
  pg,
  eventBus,
  onBeforeStart: () => pg.init(NOTIFY_DDL),
});
