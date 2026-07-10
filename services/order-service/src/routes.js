const express = require("express");

const router = express.Router();

const manifest = {
  service: "order-service",
  owns: ["CartItem", "Order", "OrderStatusHistory"],
  plannedEndpoints: [
    "GET /cart",
    "POST /cart",
    "PUT /cart/:id",
    "DELETE /cart/:id",
    "DELETE /cart",
    "GET /orders",
    "GET /orders/my",
    "POST /orders",
    "GET /orders/:id",
    "PATCH /orders/:id",
    "PATCH /orders/:id/cancel",
  ],
  dependencies: [
    "catalog-service",
    "inventory-service",
    "promotion-service",
    "loyalty-service",
    "payment-service",
    "notification-service",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/orderController.js",
    "angiagreen_backend/controllers/cartController.js",
    "angiagreen_backend/routes/orderRoutes.js",
    "angiagreen_backend/routes/cartRoutes.js",
    "angiagreen_backend/services/order.service.js",
    "angiagreen_backend/models/Order.js",
    "angiagreen_backend/models/OrderStatusHistory.js",
    "angiagreen_backend/models/CartItem.js",
    "angiagreen_backend/validations/orderSchemas.js",
    "angiagreen_backend/validations/cartSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
