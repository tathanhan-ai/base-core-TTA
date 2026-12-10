require("dotenv").config();

const { PG_SCHEMAS } = require("@all1/shared-schema");
const { createEventBus, createPgDatabase, startService } = require("@internal/backend-core");
const { createAccountingRoutes } = require("./routes");
const { ACCOUNTING_DDL, createAccountingStore } = require("./store");

const serviceName = process.env.SERVICE_NAME || "accounting-tax-service";
const pg = createPgDatabase({ schema: process.env.PG_SCHEMA || PG_SCHEMAS.ACCOUNTING });
const eventBus = createEventBus({ serviceName });
const store = createAccountingStore(pg);
const routes = createAccountingRoutes({ store, eventBus });

startService({
  serviceName,
  port: process.env.PORT || 4613,
  routes,
  pg,
  eventBus,
  onBeforeStart: () => pg.init(ACCOUNTING_DDL),
});
