const express = require("express");
const rateLimit = require("express-rate-limit");
const { getNumberEnv, requireInternalService, validateRequest } = require("@internal/backend-core");
const {
  adminListUsers,
  adminLogin,
  adminUpdateAccess,
  adminUpdateStatus,
  forgotPassword,
  login,
  logout,
  me,
  refresh,
  register,
  resetPassword,
} = require("./controllers/authController");
const { protect, requireRole } = require("./middlewares/authMiddleware");
const {
  accountStatusSchema,
  accountAccessSchema,
  adminUsersQuerySchema,
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  userIdParamsSchema,
} = require("./validations/authSchemas");

const router = express.Router();
const windowMs = getNumberEnv("AUTH_RATE_LIMIT_WINDOW_MINUTES", 15) * 60 * 1000;

// ponytail: these limits are per process; add a shared store when auth runs on multiple replicas.
const authLimiter = rateLimit({
  windowMs,
  limit: getNumberEnv("AUTH_RATE_LIMIT_MAX", 20),
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many authentication attempts", code: "RATE_LIMITED" },
});
const passwordResetLimiter = rateLimit({
  windowMs,
  limit: getNumberEnv("PASSWORD_RESET_RATE_LIMIT_MAX", 5),
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many password reset attempts", code: "RATE_LIMITED" },
});

const manifest = {
  service: "auth-service",
  version: "v1",
  owns: ["User credentials", "Access tokens", "Refresh tokens", "Password reset requests"],
  endpoints: [
    "POST /register",
    "POST /login",
    "POST /admin/login",
    "POST /refresh",
    "POST /logout",
    "POST /forgot-password",
    "POST /reset-password",
    "GET /me",
    "GET /admin/users",
    "PATCH /admin/users/:userId/status",
    "PATCH /admin/users/:userId/access",
    "POST /internal/introspect",
  ],
  dependencies: ["MongoDB", "notification-service for password reset delivery"],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));
router.post("/internal/introspect", requireInternalService, protect, (_req, res) => res.status(204).end());
router.post("/register", authLimiter, validateRequest({ body: registerSchema }), register);
router.post("/login", authLimiter, validateRequest({ body: loginSchema }), login);
router.post("/admin/login", authLimiter, validateRequest({ body: loginSchema }), adminLogin);
router.post("/refresh", authLimiter, validateRequest({ body: refreshTokenSchema }), refresh);
router.post("/logout", protect, validateRequest({ body: logoutSchema }), logout);
router.post(
  "/forgot-password",
  passwordResetLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  forgotPassword
);
router.post(
  "/reset-password",
  passwordResetLimiter,
  validateRequest({ body: resetPasswordSchema }),
  resetPassword
);
router.get("/me", protect, me);
router.get(
  "/admin/users",
  protect,
  requireRole("admin", "super_admin"),
  validateRequest({ query: adminUsersQuerySchema }),
  adminListUsers
);
router.patch(
  "/admin/users/:userId/status",
  protect,
  requireRole("admin", "super_admin"),
  validateRequest({ params: userIdParamsSchema, body: accountStatusSchema }),
  adminUpdateStatus
);
router.patch(
  "/admin/users/:userId/access",
  protect,
  requireRole("super_admin"),
  validateRequest({ params: userIdParamsSchema, body: accountAccessSchema }),
  adminUpdateAccess
);

module.exports = router;
