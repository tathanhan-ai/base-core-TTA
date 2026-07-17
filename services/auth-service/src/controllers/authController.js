const crypto = require("crypto");
const {
  AppError,
  asyncHandler,
  escapeRegex,
  getEnv,
  getNumberEnv,
  getPagination,
  requireEnv,
  toPaginatedResponse,
} = require("@internal/backend-core");
const { sendPasswordResetOtp } = require("../clients/notificationClient");
const PasswordResetRequest = require("../models/PasswordResetRequest");
const User = require("../models/User");
const {
  createAuthPayload,
  revokeAllUserTokens,
  revokeRefreshToken,
  rotateRefreshToken,
} = require("../services/tokenService");
const toSafeUser = require("../utils/toSafeUser");

const RESET_MESSAGE = "If the email exists, password reset instructions will be sent.";
const OTP_ATTEMPT_LIMIT = 5;

const createOtp = () => String(crypto.randomInt(100000, 1000000));
const getOtpSecret = () => getEnv("PASSWORD_RESET_SECRET") || requireEnv("JWT_SECRET");
const hashOtp = (email, otp) =>
  crypto.createHmac("sha256", getOtpSecret()).update(`${email}:${otp}`).digest("hex");

const isOtpMatch = (email, otp, otpHash) => {
  const expected = Buffer.from(otpHash, "hex");
  const actual = Buffer.from(hashOtp(email, otp), "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
};

const register = asyncHandler(async (req, res) => {
  const { name, email, phone, password } = req.body;

  if (await User.exists({ email })) {
    throw new AppError("Email already exists", 409, "EMAIL_EXISTS");
  }

  let user;
  try {
    user = await User.create({ name, email, phone, password });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError("Email already exists", 409, "EMAIL_EXISTS");
    }
    throw error;
  }

  res.status(201).json({ user: toSafeUser(user), ...(await createAuthPayload({ user, req })) });
});

const login = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email }).select("+password +tokenVersion");

  if (!user || !(await user.matchPassword(req.body.password))) {
    throw new AppError("Invalid email or password", 401, "AUTH_INVALID_CREDENTIALS");
  }

  if (user.status !== "active") {
    throw new AppError("Account is locked or disabled", 403, "ACCOUNT_INACTIVE");
  }

  res.json({ user: toSafeUser(user), ...(await createAuthPayload({ user, req })) });
});

const adminLogin = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email }).select("+password +tokenVersion");

  if (!user || !(await user.matchPassword(req.body.password))) {
    throw new AppError("Invalid email or password", 401, "AUTH_INVALID_CREDENTIALS");
  }

  const adminRoles = getEnv("ADMIN_ROLES", "admin,super_admin")
    .split(",")
    .map((role) => role.trim())
    .filter(Boolean);

  if (!adminRoles.includes(user.role)) {
    throw new AppError("Admin account is required", 403, "ADMIN_REQUIRED");
  }

  if (user.status !== "active") {
    throw new AppError("Account is locked or disabled", 403, "ACCOUNT_INACTIVE");
  }

  res.json({ user: toSafeUser(user), ...(await createAuthPayload({ user, req })) });
});

const refresh = asyncHandler(async (req, res) => {
  const payload = await rotateRefreshToken({ refreshToken: req.body.refreshToken, req });
  res.json({ ...payload, user: toSafeUser(payload.user) });
});

const logout = asyncHandler(async (req, res) => {
  if (req.body.refreshToken) {
    await revokeRefreshToken(req.body.refreshToken, req.user.id);
  }

  res.json({ message: "Logged out successfully" });
});

const me = asyncHandler(async (req, res) => {
  res.json(toSafeUser(req.user));
});

const adminListUsers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};

  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const search = escapeRegex(req.query.search);
    filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json(toPaginatedResponse(users.map(toSafeUser), { page, limit }, total));
});

const adminUpdateStatus = asyncHandler(async (req, res) => {
  if (req.params.userId === req.user.id && req.body.status !== "active") {
    throw new AppError("You cannot lock or disable your own account", 409, "SELF_STATUS_CHANGE");
  }

  const user = await User.findOneAndUpdate(
    { id: req.params.userId },
    { $set: { status: req.body.status }, $inc: { tokenVersion: 1 } },
    { returnDocument: "after", runValidators: true }
  ).select("+tokenVersion");
  if (!user) throw new AppError("User not found", 404, "USER_NOT_FOUND");

  if (user.status !== "active") await revokeAllUserTokens(user.id);
  res.json(toSafeUser(user));
});

const adminUpdateAccess = asyncHandler(async (req, res) => {
  if (req.params.userId === req.user.id && req.body.role !== "super_admin") {
    throw new AppError("You cannot remove your own super admin role", 409, "SELF_ACCESS_CHANGE");
  }
  const user = await User.findOneAndUpdate(
    { id: req.params.userId },
    {
      $set: { role: req.body.role, projectIds: [...new Set(req.body.projectIds)] },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: "after", runValidators: true }
  ).select("+tokenVersion");
  if (!user) throw new AppError("User not found", 404, "USER_NOT_FOUND");
  await revokeAllUserTokens(user.id);
  res.json(toSafeUser(user));
});

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const cooldownSeconds = Math.max(1, getNumberEnv("OTP_RESEND_COOLDOWN_SECONDS", 30));
  const expiresMinutes = Math.max(1, getNumberEnv("OTP_EXPIRES_MINUTES", 5));
  const latestRequest = await PasswordResetRequest.findOne({ email, status: "requested" }).sort({
    sentAt: -1,
    createdAt: -1,
  });

  if (latestRequest?.sentAt) {
    const remainingMs = cooldownSeconds * 1000 - (Date.now() - latestRequest.sentAt.getTime());
    if (remainingMs > 0) {
      res.status(429).json({
        message: "Please wait before requesting another OTP.",
        resendAfter: Math.ceil(remainingMs / 1000),
      });
      return;
    }
  }

  await PasswordResetRequest.updateMany(
    { email, status: "requested" },
    { $set: { status: "expired" } }
  );

  const otp = createOtp();
  await PasswordResetRequest.create({
    email,
    otpHash: hashOtp(email, otp),
    expiresAt: new Date(Date.now() + expiresMinutes * 60 * 1000),
    requestedIp: req.ip,
    userAgent: req.get("user-agent"),
  });

  if (await User.exists({ email })) {
    try {
      await sendPasswordResetOtp({
        to: email,
        otp,
        expiresMinutes,
        requestId: req.requestId,
      });
    } catch (error) {
      console.error(`Password reset notification failed: ${error.message}`);
    }
  }

  res.json({ message: RESET_MESSAGE, resendAfter: cooldownSeconds });
});

const resetPassword = asyncHandler(async (req, res) => {
  const { email, otp, password } = req.body;
  const resetRequest = await PasswordResetRequest.findOne({
    email,
    status: "requested",
    expiresAt: { $gt: new Date() },
  }).sort({ sentAt: -1, createdAt: -1 });

  if (!resetRequest || resetRequest.attempts >= OTP_ATTEMPT_LIMIT) {
    throw new AppError("Invalid or expired OTP", 400, "OTP_INVALID");
  }

  if (!isOtpMatch(email, otp, resetRequest.otpHash)) {
    resetRequest.attempts += 1;
    if (resetRequest.attempts >= OTP_ATTEMPT_LIMIT) {
      resetRequest.status = "expired";
    }
    await resetRequest.save();
    throw new AppError("Invalid or expired OTP", 400, "OTP_INVALID");
  }

  const user = await User.findOne({ email }).select("+password +tokenVersion");
  if (!user) {
    resetRequest.status = "used";
    await resetRequest.save();
    throw new AppError("Invalid or expired OTP", 400, "OTP_INVALID");
  }

  user.password = password;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  resetRequest.status = "used";
  await user.save();
  await Promise.all([resetRequest.save(), revokeAllUserTokens(user.id)]);

  res.json({ message: "Password has been reset successfully." });
});

module.exports = {
  adminUpdateAccess,
  adminListUsers,
  adminLogin,
  adminUpdateStatus,
  forgotPassword,
  login,
  logout,
  me,
  refresh,
  register,
  resetPassword,
};
