require("dotenv").config();

const { PG_SCHEMAS } = require("@all1/shared-schema");
const { createEventBus, createPgDatabase, startService } = require("@internal/backend-core");
const { createChannelRoutes } = require("./routes");
const { CHANNELS_DDL, createChannelStore } = require("./store");

const serviceName = process.env.SERVICE_NAME || "channel-connector-service";
const pg = createPgDatabase({ schema: process.env.PG_SCHEMA || PG_SCHEMAS.CHANNELS });
const eventBus = createEventBus({ serviceName });
const store = createChannelStore(pg);
const routes = createChannelRoutes({ store, eventBus });

startService({
  serviceName,
  port: process.env.PORT || 4621,
  routes,
  pg,
  eventBus,
  onBeforeStart: () => pg.init(CHANNELS_DDL),
});
