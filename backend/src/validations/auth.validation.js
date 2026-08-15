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

const refreshSchema = z.object({
  refreshToken: z.string().trim().min(10),
});

const forgotPasswordSchema = z.object({ email: emailSchema });

const resetPasswordSchema = z.object({
  email: emailSchema,
  otp: z.string().trim().regex(/^\d{6}$/, "OTP must contain 6 digits"),
  password: passwordSchema,
});

const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  search: z.string().trim().max(120).optional(),
  status: z.enum(["active", "locked", "disabled"]).optional(),
});

const userIdParamsSchema = z.object({ userId: z.string().trim().min(1).max(60) });

const accountStatusSchema = z.object({ status: z.enum(["active", "locked", "disabled"]) });

const accountAccessSchema = z.object({
  role: z.enum(["customer", "admin", "super_admin"]),
});

module.exports = {
  registerSchema,
  loginSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  adminUsersQuerySchema,
  userIdParamsSchema,
  accountStatusSchema,
  accountAccessSchema,
};
