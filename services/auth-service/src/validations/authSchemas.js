const { z } = require("zod");

const emailSchema = z.string().trim().email().max(255).toLowerCase();
const passwordSchema = z.string().min(6).max(128);

const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
  phone: z.string().trim().max(20).optional(),
  password: passwordSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

const forgotPasswordSchema = z.object({ email: emailSchema });

const resetPasswordSchema = z.object({
  email: emailSchema,
  otp: z.string().trim().regex(/^\d{6}$/, "OTP must contain 6 digits"),
  password: passwordSchema,
});

const refreshTokenSchema = z.object({ refreshToken: z.string().trim().min(20) });
const logoutSchema = z.object({ refreshToken: z.string().trim().min(20).optional() });
const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  search: z.string().trim().max(120).optional(),
  status: z.enum(["active", "locked", "disabled"]).optional(),
});
const userIdParamsSchema = z.object({ userId: z.string().trim().min(1).max(120) });
const accountStatusSchema = z.object({ status: z.enum(["active", "locked", "disabled"]) });
const accountAccessSchema = z.object({
  role: z.string().trim().min(1).max(80).regex(/^[a-z0-9_]+$/),
  projectIds: z.array(z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)).max(100),
});

module.exports = {
  accountAccessSchema,
  accountStatusSchema,
  adminUsersQuerySchema,
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  userIdParamsSchema,
};
