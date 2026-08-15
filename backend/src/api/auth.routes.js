const { Router } = require("express");
const controller = require("../controllers/auth.controller");
const requireAuth = require("../middlewares/require-auth");
const requireRole = require("../middlewares/require-role");
const validate = require("../middlewares/validate");
const { authLimiter } = require("../middlewares/rate-limit");
const {
  registerSchema,
  loginSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  adminUsersQuerySchema,
  userIdParamsSchema,
  accountStatusSchema,
  accountAccessSchema,
} = require("../validations/auth.validation");

const router = Router();

router.post("/register", authLimiter, validate({ body: registerSchema }), controller.register);
router.post("/login", authLimiter, validate({ body: loginSchema }), controller.login);
router.post("/admin/login", authLimiter, validate({ body: loginSchema }), controller.adminLogin);
router.post("/refresh", authLimiter, validate({ body: refreshSchema }), controller.refresh);
router.post("/logout", requireAuth(), controller.logout);
router.get("/me", requireAuth(), controller.me);
router.post("/forgot-password", authLimiter, validate({ body: forgotPasswordSchema }), controller.forgotPassword);
router.post("/reset-password", authLimiter, validate({ body: resetPasswordSchema }), controller.resetPassword);

router.get(
  "/admin/users",
  requireAuth(),
  requireRole("admin", "super_admin"),
  validate({ query: adminUsersQuerySchema }),
  controller.adminListUsers,
);
router.patch(
  "/admin/users/:userId/status",
  requireAuth(),
  requireRole("admin", "super_admin"),
  validate({ params: userIdParamsSchema, body: accountStatusSchema }),
  controller.adminUpdateStatus,
);
router.patch(
  "/admin/users/:userId/access",
  requireAuth(),
  requireRole("super_admin"),
  validate({ params: userIdParamsSchema, body: accountAccessSchema }),
  controller.adminUpdateAccess,
);

module.exports = router;
