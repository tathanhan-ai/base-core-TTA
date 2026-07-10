const express = require("express");

const router = express.Router();

const manifest = {
  service: "catalog-service",
  owns: ["Product", "Category", "Review"],
  plannedEndpoints: [
    "GET /products",
    "POST /products",
    "GET /products/by-ids",
    "GET /products/:slug",
    "PUT /products/:id",
    "DELETE /products/:id",
    "GET /products/:id/reviews",
    "POST /products/:id/reviews",
    "GET /categories",
    "POST /categories",
    "PUT /categories/:id",
    "DELETE /categories/:id",
    "GET /admin/reviews",
    "PATCH /admin/reviews/:id",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/productController.js",
    "angiagreen_backend/controllers/categoryController.js",
    "angiagreen_backend/controllers/reviewController.js",
    "angiagreen_backend/routes/productRoutes.js",
    "angiagreen_backend/routes/categoryRoutes.js",
    "angiagreen_backend/routes/reviewRoutes.js",
    "angiagreen_backend/models/Product.js",
    "angiagreen_backend/models/Category.js",
    "angiagreen_backend/models/Review.js",
    "angiagreen_backend/validations/productSchemas.js",
    "angiagreen_backend/validations/reviewSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
