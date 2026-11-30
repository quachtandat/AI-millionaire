const authService = require("../services/auth.service");
const pool = require("../config/db");
const { AuthError } = require("../utils/auth-error");

function normalizeEmail(value) {
  if (typeof value !== "string") throw new AuthError(400, "INVALID_EMAIL", "Enter a valid email address");
  const email = value.trim().toLowerCase();
  if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AuthError(400, "INVALID_EMAIL", "Enter a valid email address");
  }
  return email;
}

function validateOtp(value) {
  if (typeof value !== "string" || !/^\d{6}$/.test(value)) {
    throw new AuthError(400, "INVALID_OTP", "Enter the 6-digit code");
  }
  return value;
}

function validatePassword(value) {
  if (typeof value !== "string" || value.length < 8 || Buffer.byteLength(value, "utf8") > 72) {
    throw new AuthError(400, "INVALID_PASSWORD", "Password must be at least 8 characters and no more than 72 UTF-8 bytes");
  }
  return value;
}

async function register(req, res, next) {
  try {
    const { username, email, password } = req.body || {};
    const normalizedUsername = typeof username === "string" ? username.trim() : "";
    if (normalizedUsername.length < 3 || normalizedUsername.length > 50) {
      throw new AuthError(400, "INVALID_USERNAME", "Username must be 3–50 characters");
    }
    const result = await authService.registerUser(
      normalizedUsername,
      normalizeEmail(email),
      validatePassword(password)
    );
    return res.status(201).json({
      success: true,
      message: "Verification code queued for email delivery. Verify your email before signing in.",
      data: result
    });
  } catch (error) {
    return next(error);
  }
}

async function verifyEmail(req, res, next) {
  try {
    const result = await authService.verifyEmail(normalizeEmail(req.body?.email), validateOtp(req.body?.code));
    return res.json({ success: true, message: "Email verified successfully", data: result });
  } catch (error) {
    return next(error);
  }
}

async function resendVerification(req, res, next) {
  try {
    const result = await authService.resendVerification(normalizeEmail(req.body?.email));
    return res.status(202).json({ success: true, message: "If this account needs verification, a code will be sent.", data: result });
  } catch (error) {
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};
    if (typeof password !== "string" || !password) throw new AuthError(400, "INVALID_CREDENTIALS_INPUT", "Email and password are required");
    const result = await authService.loginUser(normalizeEmail(email), password);
    return res.json({ success: true, message: "Login successfully", data: result });
  } catch (error) {
    return next(error);
  }
}

async function requestPasswordReset(req, res, next) {
  try {
    const result = await authService.requestPasswordReset(normalizeEmail(req.body?.email));
    return res.status(202).json({ success: true, message: "If a verified account exists, a reset code will be sent.", data: result });
  } catch (error) {
    return next(error);
  }
}

async function resetPassword(req, res, next) {
  try {
    const result = await authService.resetPassword(
      normalizeEmail(req.body?.email),
      validateOtp(req.body?.code),
      validatePassword(req.body?.newPassword)
    );
    return res.json({ success: true, message: "Password reset successfully", data: result });
  } catch (error) {
    return next(error);
  }
}

async function googleLogin(req, res, next) {
  try {
    const result = await authService.loginWithGoogle(req.body?.idToken);
    return res.json({ success: true, message: "Google sign-in successful", data: result });
  } catch (error) {
    return next(error);
  }
}

async function linkGoogle(req, res, next) {
  try {
    const result = await authService.linkGoogleProvider(req.user.userId, req.body?.idToken);
    return res.json({ success: true, message: "Google account linked successfully", data: result });
  } catch (error) {
    return next(error);
  }
}

async function getMe(req, res, next) {
  try {
    const [users] = await pool.query(
      `SELECT id, username, email, avatar_url, role, email_verified_at, created_at
       FROM users WHERE id = ?`,
      [req.user.userId]
    );
    if (!users.length) throw new AuthError(404, "USER_NOT_FOUND", "User not found");
    return res.json({ success: true, data: users[0] });
  } catch (error) {
    return next(error);
  }
}

async function getProviders(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT provider, created_at FROM auth_providers WHERE user_id = ? ORDER BY provider ASC",
      [req.user.userId]
    );
    return res.json({ success: true, data: rows });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  login,
  requestPasswordReset,
  resetPassword,
  googleLogin,
  linkGoogle,
  getMe,
  getProviders
};
