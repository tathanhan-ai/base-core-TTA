require("dotenv").config();

const { PG_SCHEMAS } = require("@all1/shared-schema");
const { createEventBus, createPgDatabase, startService } = require("@internal/backend-core");
const { createShippingRoutes } = require("./routes");
const { SHIPPING_DDL, createShippingStore } = require("./store");

const serviceName = process.env.SERVICE_NAME || "shipping-service";
const pg = createPgDatabase({ schema: process.env.PG_SCHEMA || PG_SCHEMAS.SHIPPING });
const eventBus = createEventBus({ serviceName });
const store = createShippingStore(pg);
const routes = createShippingRoutes({ store, eventBus });

startService({
  serviceName,
  port: process.env.PORT || 4603,
  routes,
  pg,
  eventBus,
  onBeforeStart: () => pg.init(SHIPPING_DDL),
});
