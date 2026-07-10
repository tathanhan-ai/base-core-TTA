const express = require("express");

const router = express.Router();

const manifest = {
  service: "payment-service",
  owns: ["Payment URL creation", "Gateway verification", "Payment provider adapters"],
  plannedEndpoints: [
    "POST /providers/vnpay/create-url",
    "POST /providers/vnpay/verify",
    "POST /transactions",
    "GET /transactions/:id",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/paymentController.js",
    "angiagreen_backend/routes/paymentRoutes.js",
    "angiagreen_backend/services/payment.service.js",
    "angiagreen_backend/utils/vnpay.js",
    "angiagreen_backend/validations/paymentSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
