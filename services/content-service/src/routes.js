const express = require("express");

const router = express.Router();

const manifest = {
  service: "content-service",
  owns: ["Article", "ContentPage"],
  plannedEndpoints: [
    "GET /articles",
    "GET /articles/admin/list",
    "POST /articles",
    "GET /articles/:slug",
    "PUT /articles/:id",
    "DELETE /articles/:id",
    "GET /content/pages",
    "GET /content/pages/:key",
    "GET /content/admin/pages",
    "POST /content/admin/pages",
    "PUT /content/admin/pages/:key",
    "DELETE /content/admin/pages/:key",
  ],
  sourceFiles: [
    "angiagreen_backend/controllers/articleController.js",
    "angiagreen_backend/routes/articleRoutes.js",
    "angiagreen_backend/models/Article.js",
    "angiagreen_backend/modules/content/content.controller.js",
    "angiagreen_backend/modules/content/content.routes.js",
    "angiagreen_backend/modules/content/content.model.js",
    "angiagreen_backend/validations/contentListSchemas.js",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
