const express = require("express");
const {
  AppError,
  asyncHandler,
  authenticateJwt,
  getEnv,
  requireRoles,
  validateRequest,
} = require("@internal/backend-core");
const ProjectSettings = require("./model");
const { projectIdSchema, settingsUpdateSchema } = require("./validation");

const router = express.Router();

const requireProjectAccess = (req, _res, next) => {
  const projectId = resolveProjectId(req);
  if (!req.auth.projectIds.includes(projectId)) {
    return next(new AppError("You do not have access to this project", 403, "PROJECT_FORBIDDEN"));
  }
  req.projectId = projectId;
  next();
};

const resolveProjectId = (req) => {
  const result = projectIdSchema.safeParse(req.get("x-project-id") || getEnv("PROJECT_ID", "default"));
  if (!result.success) {
    throw new AppError("Invalid project id", 400, "PROJECT_ID_INVALID", result.error.issues);
  }
  const allowed = getEnv("ALLOWED_PROJECT_IDS", getEnv("PROJECT_ID", "default"))
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (!allowed.includes(result.data)) {
    throw new AppError("Project is not provisioned", 404, "PROJECT_NOT_FOUND");
  }
  return result.data;
};

const serialize = (document) => {
  const value = typeof document.toObject === "function"
    ? document.toObject({ flattenMaps: true })
    : { ...document };
  delete value._id;
  return value;
};

const provisionSettings = (projectId) =>
  ProjectSettings.findOneAndUpdate(
    { projectId },
    {
      $setOnInsert: {
        projectId,
        siteName: getEnv("DEFAULT_SITE_NAME", "Internal Platform"),
      },
    },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
  );

const manifest = {
  service: "settings-service",
  version: "v1",
  owns: ["Public project settings", "Feature flags", "SEO and contact settings"],
  endpoints: ["GET /public", "PUT /admin"],
};

const toMongoUpdate = (body) => {
  const update = {};
  for (const [key, value] of Object.entries(body)) {
    if (["seo", "contact"].includes(key)) {
      for (const [nestedKey, nestedValue] of Object.entries(value)) {
        update[`${key}.${nestedKey}`] = nestedValue;
      }
    } else {
      update[key] = value;
    }
  }
  return update;
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));
router.get("/public", asyncHandler(async (req, res) => {
  const projectId = resolveProjectId(req);
  const settings = await ProjectSettings.findOne({ projectId });
  res.json(serialize(settings || {
    projectId,
    siteName: getEnv("DEFAULT_SITE_NAME", "Internal Platform"),
    logoUrl: "",
    faviconUrl: "",
    locales: ["vi", "en"],
    defaultLocale: "vi",
    seo: { title: "", description: "", keywords: [] },
    contact: { email: "", phone: "", address: "" },
    socialLinks: {},
    features: {},
  }));
}));
router.put(
  "/admin",
  authenticateJwt,
  requireRoles("admin", "super_admin"),
  requireProjectAccess,
  validateRequest({ body: settingsUpdateSchema }),
  asyncHandler(async (req, res) => {
    const projectId = req.projectId;
    const current = await provisionSettings(projectId);
    const locales = req.body.locales || current.locales;
    const defaultLocale = req.body.defaultLocale || current.defaultLocale;
    if (!locales.includes(defaultLocale)) {
      throw new AppError("Default locale must be included in locales", 400, "DEFAULT_LOCALE_INVALID");
    }
    const settings = await ProjectSettings.findOneAndUpdate(
      { projectId },
      { $set: toMongoUpdate(req.body) },
      { returnDocument: "after", runValidators: true }
    );
    res.json(serialize(settings));
  })
);

module.exports = router;
