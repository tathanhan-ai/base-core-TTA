require("dotenv").config();

const { PG_SCHEMAS } = require("@all1/shared-schema");
const { createEventBus, createPgDatabase, startService } = require("@internal/backend-core");
const { createAuthTenantRoutes } = require("./routes");
const { AUTH_TENANT_DDL, createAuthTenantStore } = require("./store");

const serviceName = process.env.SERVICE_NAME || "auth-tenant-service";
const pg = createPgDatabase({ schema: process.env.PG_SCHEMA || PG_SCHEMAS.AUTH });
const eventBus = createEventBus({ serviceName });
const store = createAuthTenantStore(pg);
const routes = createAuthTenantRoutes({ store, eventBus });

startService({
  serviceName,
  port: process.env.PORT || 4620,
  routes,
  pg,
  eventBus,
  onBeforeStart: () => pg.init(AUTH_TENANT_DDL),
});
