const express = require("express");

const router = express.Router();

const manifest = {
  service: "promotion-service",
  owns: ["Voucher", "Discount validation"],
  plannedEndpoints: [
    "POST /vouchers/apply",
    "GET /vouchers",
    "POST /vouchers",
    "PUT /vouchers/:id",
    "PATCH /vouchers/:id/disable",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/voucherController.js",
    "angiagreen_backend/routes/voucherRoutes.js",
    "angiagreen_backend/models/Voucher.js",
    "angiagreen_backend/validations/voucherSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
