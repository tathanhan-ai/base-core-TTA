const express = require("express");

const router = express.Router();

const manifest = {
  service: "user-service",
  owns: ["Customer profile", "Addresses", "Favorites", "Payment methods", "Internal account admin"],
  plannedEndpoints: [
    "GET /me",
    "PUT /me",
    "GET /me/addresses",
    "POST /me/addresses",
    "PUT /me/addresses/:addressId",
    "DELETE /me/addresses/:addressId",
    "GET /admin/users",
    "POST /admin/users",
    "PUT /admin/users/:id",
    "DELETE /admin/users/:id",
  ],
  sourceFiles: [
    "angiagreen_backend/modules/account/account.controller.js",
    "angiagreen_backend/modules/account/account.routes.js",
    "angiagreen_backend/controllers/userController.js",
    "angiagreen_backend/routes/userRoutes.js",
    "angiagreen_backend/models/User.js",
    "angiagreen_backend/validations/accountSchemas.js",
    "angiagreen_backend/validations/userSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
