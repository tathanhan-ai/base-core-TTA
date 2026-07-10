const express = require("express");

const router = express.Router();

const manifest = {
  service: "media-service",
  owns: ["File upload", "Image metadata", "Public media URLs"],
  plannedEndpoints: [
    "POST /uploads",
    "GET /files/:id",
    "DELETE /files/:id",
  ],
  sourceFiles: [
    "Not implemented in current An Gia Green backend",
    "Use this service for the next phase instead of storing image URLs by hand",
  ],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));

module.exports = router;
