const { Router } = require("express");
const { dbState } = require("../lib/db");

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "airlink-backend", db: dbState(), timestamp: new Date().toISOString() });
});

// Domain routers mount here as they are built, e.g.:
// router.use("/auth", require("./auth.routes"));
// router.use("/sim-plans", require("./sim-plans.routes"));
// router.use("/orders", require("./orders.routes"));
// router.use("/payments", require("./payments.routes"));
// router.use("/users", require("./users.routes"));
// router.use("/rbac", require("./rbac.routes"));
// router.use("/settings", require("./settings.routes"));
// router.use("/notifications", require("./notifications.routes"));

module.exports = router;
