const jwt = require("jsonwebtoken");
const { JWT_SECRET, JWT_EXPIRES_IN } = require("./env");

const REFRESH_EXPIRES_IN = "30d";

const signAccessToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role, tokenVersion: user.tokenVersion, type: "access" }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });

const signRefreshToken = (user) =>
  jwt.sign({ sub: user.id, tokenVersion: user.tokenVersion, type: "refresh" }, JWT_SECRET, {
    expiresIn: REFRESH_EXPIRES_IN,
  });

const verifyToken = (token) => jwt.verify(token, JWT_SECRET);

module.exports = { signAccessToken, signRefreshToken, verifyToken, JWT_EXPIRES_IN, REFRESH_EXPIRES_IN };
