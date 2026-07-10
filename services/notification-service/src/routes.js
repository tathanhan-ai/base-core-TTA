const crypto = require("crypto");
const express = require("express");
const { AppError, asyncHandler, requireEnv, validateRequest } = require("@internal/backend-core");
const { z } = require("zod");
const { sendPasswordResetOtp } = require("./adapters/mailAdapter");

const router = express.Router();

const requireInternalService = (req, _res, next) => {
  const expected = Buffer.from(requireEnv("INTERNAL_SERVICE_TOKEN"));
  const received = Buffer.from(String(req.get("x-internal-token") || ""));

  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    next(new AppError("Internal service authentication failed", 401, "INTERNAL_AUTH_FAILED"));
    return;
  }

  next();
};

const passwordResetOtpSchema = z.object({
  to: z.string().trim().email().max(255).toLowerCase(),
  otp: z.string().regex(/^\d{6}$/),
  expiresMinutes: z.number().int().min(1).max(60),
});

const manifest = {
  service: "notification-service",
  version: "v1-partial",
  owns: ["Notification delivery adapters"],
  endpoints: ["POST /internal/password-reset-otp"],
  plannedEndpoints: ["GET /my", "PATCH /:id/read", "POST /send/in-app"],
};

router.get("/", (_req, res) => res.json(manifest));
router.get("/manifest", (_req, res) => res.json(manifest));
router.post(
  "/internal/password-reset-otp",
  requireInternalService,
  validateRequest({ body: passwordResetOtpSchema }),
  asyncHandler(async (req, res) => {
    await sendPasswordResetOtp(req.body);
    res.status(202).json({ message: "Password reset OTP accepted for delivery" });
  })
);

module.exports = router;
