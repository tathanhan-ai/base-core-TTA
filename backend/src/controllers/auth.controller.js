const authService = require("../services/auth.service");
const auditService = require("../services/audit.service");

const register = async (req, res, next) => {
  try {
    res.status(201).json(await authService.register(req.body));
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    res.json(await authService.login(req.body));
  } catch (error) {
    next(error);
  }
};

const adminLogin = async (req, res, next) => {
  try {
    res.json(await authService.adminLogin(req.body));
  } catch (error) {
    next(error);
  }
};

const refresh = async (req, res, next) => {
  try {
    res.json(await authService.refresh(req.body.refreshToken));
  } catch (error) {
    next(error);
  }
};

const logout = async (_req, res) => {
  // Stateless refresh tokens: nothing to revoke server-side for a single
  // session. The client discards its tokens; adminUpdateStatus/adminUpdateAccess
  // remain the way to force-revoke a specific account's sessions.
  res.json({ message: "Logged out" });
};

const me = async (req, res, next) => {
  try {
    res.json(await authService.me(req.user.id));
  } catch (error) {
    next(error);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    res.json(await authService.forgotPassword(req.body.email));
  } catch (error) {
    next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    res.json(await authService.resetPassword(req.body));
  } catch (error) {
    next(error);
  }
};

const adminListUsers = async (req, res, next) => {
  try {
    res.json(await authService.adminListUsers(req.query));
  } catch (error) {
    next(error);
  }
};

const adminUpdateStatus = async (req, res, next) => {
  try {
    const updated = await authService.adminUpdateStatus(req.params.userId, req.body.status);
    await auditService.record({
      actor: req.user,
      action: "user.status.update",
      resource: "user",
      resourceId: req.params.userId,
      metadata: { status: req.body.status },
    });
    res.json(updated);
  } catch (error) {
    next(error);
  }
};

const adminUpdateAccess = async (req, res, next) => {
  try {
    const updated = await authService.adminUpdateAccess(req.params.userId, req.body.role);
    await auditService.record({
      actor: req.user,
      action: "user.access.update",
      resource: "user",
      resourceId: req.params.userId,
      metadata: { role: req.body.role },
    });
    res.json(updated);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  adminLogin,
  refresh,
  logout,
  me,
  forgotPassword,
  resetPassword,
  adminListUsers,
  adminUpdateStatus,
  adminUpdateAccess,
};
