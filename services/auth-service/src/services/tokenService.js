const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { AppError, getEnv, getNumberEnv, requireEnv } = require("@internal/backend-core");
const RefreshToken = require("../models/RefreshToken");
const User = require("../models/User");

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

const assertAuthConfig = () => {
  const secret = requireEnv("JWT_SECRET");

  if (secret.length < 32) {
    throw new AppError("JWT_SECRET must contain at least 32 characters", 500, "AUTH_CONFIG_INVALID");
  }

  if (getEnv("NODE_ENV") === "production" && secret.startsWith("replace-with-")) {
    throw new AppError("JWT_SECRET must be changed in production", 500, "AUTH_CONFIG_INVALID");
  }
};

const createAccessToken = (user) =>
  jwt.sign(
    {
      sub: user.id,
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      projectIds: user.projectIds || [],
      tokenVersion: user.tokenVersion || 0,
    },
    requireEnv("JWT_SECRET"),
    {
    expiresIn: getEnv("ACCESS_TOKEN_EXPIRES_IN", "15m"),
    }
  );

const createRefreshToken = async ({ userId, req }) => {
  const token = crypto.randomBytes(48).toString("hex");
  const tokenHash = hashToken(token);
  const days = Math.max(1, getNumberEnv("REFRESH_TOKEN_EXPIRES_DAYS", 30));
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  await RefreshToken.create({
    userId,
    tokenHash,
    expiresAt,
    userAgent: req.get("user-agent"),
    ip: req.ip,
  });

  return { token, tokenHash, expiresAt };
};

const createAuthPayload = async ({ user, req }) => {
  const refresh = await createRefreshToken({ userId: user.id, req });
  const accessToken = createAccessToken(user);

  return {
    token: accessToken,
    accessToken,
    accessTokenExpiresIn: getEnv("ACCESS_TOKEN_EXPIRES_IN", "15m"),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt,
  };
};

const rotateRefreshToken = async ({ refreshToken, req }) => {
  const tokenHash = hashToken(refreshToken);
  const now = new Date();
  const storedToken = await RefreshToken.findOneAndUpdate(
    {
      tokenHash,
      revokedAt: { $exists: false },
      expiresAt: { $gt: now },
    },
    { $set: { revokedAt: now } },
    { returnDocument: "after" }
  );

  if (!storedToken) {
    throw new AppError("Refresh token is invalid or expired", 401, "REFRESH_TOKEN_INVALID");
  }

  const user = await User.findOne({ id: storedToken.userId }).select("+tokenVersion");
  if (!user || user.status !== "active") {
    throw new AppError("User is not active", 401, "AUTH_USER_INACTIVE");
  }

  const nextRefresh = await createRefreshToken({ userId: user.id, req });
  storedToken.replacedByTokenHash = nextRefresh.tokenHash;
  await storedToken.save();

  const accessToken = createAccessToken(user);
  return {
    user,
    token: accessToken,
    accessToken,
    accessTokenExpiresIn: getEnv("ACCESS_TOKEN_EXPIRES_IN", "15m"),
    refreshToken: nextRefresh.token,
    refreshTokenExpiresAt: nextRefresh.expiresAt,
  };
};

const revokeRefreshToken = (refreshToken, userId) =>
  RefreshToken.findOneAndUpdate(
    { tokenHash: hashToken(refreshToken), userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } }
  );

const revokeAllUserTokens = (userId) =>
  RefreshToken.updateMany(
    { userId, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } }
  );

module.exports = {
  assertAuthConfig,
  createAuthPayload,
  hashToken,
  revokeAllUserTokens,
  revokeRefreshToken,
  rotateRefreshToken,
};
