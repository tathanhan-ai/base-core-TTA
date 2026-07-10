const express = require("express");

const router = express.Router();

const manifest = {
  service: "inventory-service",
  owns: ["Inventory", "InventoryMovement"],
  plannedEndpoints: [
    "GET /inventory",
    "POST /inventory",
    "PUT /inventory/:id",
    "PATCH /inventory/:id/restock",
    "PATCH /inventory/:id/adjust",
    "GET /inventory/movements",
    "POST /inventory/check",
    "POST /inventory/reserve",
    "POST /inventory/release",
    "POST /inventory/commit",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/inventoryController.js",
    "angiagreen_backend/routes/inventoryRoutes.js",
    "angiagreen_backend/services/inventory.service.js",
    "angiagreen_backend/models/Inventory.js",
    "angiagreen_backend/models/InventoryMovement.js",
    "angiagreen_backend/validations/inventorySchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
