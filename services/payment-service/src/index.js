require("dotenv").config();

const { PG_SCHEMAS } = require("@all1/shared-schema");
const { createEventBus, createPgDatabase, startService } = require("@internal/backend-core");
const { createPaymentRoutes } = require("./routes");
const { PAYMENT_DDL, createPaymentStore } = require("./store");

const serviceName = process.env.SERVICE_NAME || "payment-service";
const pg = createPgDatabase({ schema: process.env.PG_SCHEMA || PG_SCHEMAS.PAYMENT });
const eventBus = createEventBus({ serviceName });
const store = createPaymentStore(pg);
const routes = createPaymentRoutes({ store, eventBus });

startService({
  serviceName,
  port: process.env.PORT || 4602,
  routes,
  pg,
  eventBus,
  onBeforeStart: () => pg.init(PAYMENT_DDL),
});
