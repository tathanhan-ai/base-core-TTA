const express = require("express");

const router = express.Router();

const manifest = {
  service: "loyalty-service",
  owns: [
    "MembershipLevel",
    "MembershipPackage",
    "MembershipOrder",
    "MembershipSubscription",
    "PointTransaction",
  ],
  plannedEndpoints: [
    "GET /membership-levels",
    "GET /membership-packages",
    "POST /membership-packages",
    "PUT /membership-packages/:id",
    "DELETE /membership-packages/:id",
    "POST /membership-orders",
    "GET /membership-orders",
    "GET /membership-orders/my",
    "PATCH /membership-orders/:id",
    "GET /membership-subscriptions",
    "GET /membership-subscriptions/my",
    "POST /benefits/calculate",
    "POST /points/adjust",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/membershipController.js",
    "angiagreen_backend/routes/membershipRoutes.js",
    "angiagreen_backend/services/membership.service.js",
    "angiagreen_backend/models/MembershipLevel.js",
    "angiagreen_backend/models/MembershipPackage.js",
    "angiagreen_backend/models/MembershipOrder.js",
    "angiagreen_backend/models/MembershipSubscription.js",
    "angiagreen_backend/models/PointTransaction.js",
    "angiagreen_backend/validations/membershipSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
