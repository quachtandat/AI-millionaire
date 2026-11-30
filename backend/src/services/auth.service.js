const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("node:crypto");
const defaultPool = require("../config/db");
const defaultEmailService = require("./email.service");
const { verifyGoogleIdToken: defaultGoogleTokenVerifier } = require("./google-token.service");
const { AuthError } = require("../utils/auth-error");

const OTP_TTL_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;

function createAuthService({
  pool = defaultPool,
  emailService = defaultEmailService,
  verifyGoogleIdToken = defaultGoogleTokenVerifier,
} = {}) {

function createAppToken(user) {
  return jwt.sign(
    { userId: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    avatar_url: user.avatar_url,
    role: user.role,
    email_verified: Boolean(user.email_verified_at)
  };
}

function invalidCredentials() {
  return new AuthError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
}

function hashOtp(code) {
  const secret = process.env.OTP_HASH_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new AuthError(503, "OTP_NOT_CONFIGURED", "Email verification is not configured");
  }
  return crypto.createHmac("sha256", secret).update(code).digest("hex");
}

function verifyOtpHash(code, storedHash) {
  const candidate = Buffer.from(hashOtp(code), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

async function issueOtpChallenge(connection, userId, purpose) {
  const [rows] = await connection.query(
    `SELECT id, consumed_at,
            TIMESTAMPDIFF(SECOND, last_sent_at, NOW(3)) AS seconds_since_sent
     FROM auth_otp_challenges
     WHERE user_id = ? AND purpose = ?
     ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [userId, purpose]
  );
  const previous = rows[0];
  if (previous && Number(previous.seconds_since_sent) < OTP_RESEND_COOLDOWN_SECONDS) {
    throw new AuthError(429, "OTP_RESEND_COOLDOWN", "Please wait before requesting another code");
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const tokenHash = hashOtp(code);
  if (previous) {
    await connection.query("UPDATE auth_otp_challenges SET consumed_at = NOW(3) WHERE id = ?", [previous.id]);
  }
  const [result] = await connection.query(
    `INSERT INTO auth_otp_challenges
     (user_id, purpose, token_hash, expires_at, failed_attempts, last_sent_at)
     VALUES (?, ?, ?, DATE_ADD(NOW(3), INTERVAL ? MINUTE), 0, NOW(3))`,
    [userId, purpose, tokenHash, OTP_TTL_MINUTES]
  );
  return { code, challengeId: result.insertId };
}

async function sendOtp(email, purpose, { code, challengeId }) {
  try {
    await emailService.sendOtp({ email, purpose, code, challengeId });
  } catch (error) {
    if (purpose === "password_reset") {
      console.error("Password reset email delivery failed:", error.code || error.name);
      return false;
    }
    throw new AuthError(503, "OTP_EMAIL_FAILED", "Could not send the verification email. You can request another code shortly.");
  }
  return true;
}

async function registerUser(username, email, password) {
  username = username.trim();
  email = email.trim().toLowerCase();
  const connection = await pool.getConnection();
  let user;
  let otp;
  try {
    await connection.beginTransaction();
    const [existingUsers] = await connection.query("SELECT id FROM users WHERE email = ? FOR UPDATE", [email]);
    if (existingUsers.length) throw new AuthError(409, "EMAIL_ALREADY_EXISTS", "An account with this email already exists");
    const [existingUsername] = await connection.query("SELECT id FROM users WHERE username = ? FOR UPDATE", [username]);
    if (existingUsername.length) throw new AuthError(409, "USERNAME_ALREADY_EXISTS", "This username is already in use");

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await connection.query(
      "INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)",
      [username, email, passwordHash]
    );
    user = { id: result.insertId, username, email };
    otp = await issueOtpChallenge(connection, user.id, "verify_email");
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    if (error.code === "ER_DUP_ENTRY") throw new AuthError(409, "ACCOUNT_ALREADY_EXISTS", "An account with these details already exists");
    throw error;
  } finally {
    connection.release();
  }

  await sendOtp(email, "verify_email", otp);
  return { ...user, verificationRequired: true };
}

async function findOtpChallenge(connection, userId, purpose) {
  const [rows] = await connection.query(
    `SELECT id, token_hash, failed_attempts, expires_at > NOW(3) AS not_expired
     FROM auth_otp_challenges
     WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL
     ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [userId, purpose]
  );
  return rows[0];
}

async function validateAndConsumeOtp(connection, challenge, code) {
  if (!challenge || !challenge.not_expired || Number(challenge.failed_attempts) >= OTP_MAX_ATTEMPTS) {
    if (challenge) await connection.query("UPDATE auth_otp_challenges SET consumed_at = NOW(3) WHERE id = ?", [challenge.id]);
    return false;
  }
  if (!verifyOtpHash(code, challenge.token_hash)) {
    const nextAttempts = Number(challenge.failed_attempts) + 1;
    await connection.query(
      `UPDATE auth_otp_challenges
       SET failed_attempts = ?, consumed_at = IF(? >= ?, NOW(3), consumed_at)
       WHERE id = ?`,
      [nextAttempts, nextAttempts, OTP_MAX_ATTEMPTS, challenge.id]
    );
    return false;
  }
  await connection.query("UPDATE auth_otp_challenges SET consumed_at = NOW(3) WHERE id = ?", [challenge.id]);
  return true;
}

async function verifyEmail(email, code) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.query("SELECT id, email_verified_at FROM users WHERE email = ? FOR UPDATE", [email]);
    if (!users.length) throw new AuthError(400, "INVALID_OR_EXPIRED_OTP", "The code is invalid or expired");
    const user = users[0];
    if (user.email_verified_at) {
      await connection.commit();
      return { verified: true };
    }
    const challenge = await findOtpChallenge(connection, user.id, "verify_email");
    if (!await validateAndConsumeOtp(connection, challenge, code)) {
      await connection.commit();
      throw new AuthError(400, "INVALID_OR_EXPIRED_OTP", "The code is invalid or expired");
    }
    await connection.query("UPDATE users SET email_verified_at = NOW() WHERE id = ?", [user.id]);
    await connection.commit();
    return { verified: true };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function resendVerification(email) {
  const connection = await pool.getConnection();
  let otp;
  try {
    await connection.beginTransaction();
    const [users] = await connection.query("SELECT id, email_verified_at FROM users WHERE email = ? FOR UPDATE", [email]);
    if (!users.length || users[0].email_verified_at) {
      await connection.commit();
      return { accepted: true };
    }
    otp = await issueOtpChallenge(connection, users[0].id, "verify_email");
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  await sendOtp(email, "verify_email", otp);
  return { accepted: true };
}

async function requestPasswordReset(email) {
  const connection = await pool.getConnection();
  let otp;
  try {
    await connection.beginTransaction();
    const [users] = await connection.query(
      "SELECT id FROM users WHERE email = ? AND email_verified_at IS NOT NULL FOR UPDATE",
      [email]
    );
    if (!users.length) {
      await connection.commit();
      return { accepted: true };
    }
    try {
      otp = await issueOtpChallenge(connection, users[0].id, "password_reset");
    } catch (error) {
      if (!(error instanceof AuthError) || error.status !== 429) throw error;
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  if (otp) await sendOtp(email, "password_reset", otp);
  return { accepted: true };
}

async function resetPassword(email, code, newPassword) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [users] = await connection.query(
      "SELECT id FROM users WHERE email = ? AND email_verified_at IS NOT NULL FOR UPDATE",
      [email]
    );
    if (!users.length) throw new AuthError(400, "INVALID_OR_EXPIRED_OTP", "The code is invalid or expired");
    const challenge = await findOtpChallenge(connection, users[0].id, "password_reset");
    if (!await validateAndConsumeOtp(connection, challenge, code)) {
      await connection.commit();
      throw new AuthError(400, "INVALID_OR_EXPIRED_OTP", "The code is invalid or expired");
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await connection.query("UPDATE users SET password_hash = ? WHERE id = ?", [passwordHash, users[0].id]);
    await connection.commit();
    return { passwordReset: true };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function loginUser(email, password) {
  const [users] = await pool.query(
    `SELECT id, username, email, password_hash, avatar_url, role, email_verified_at
     FROM users WHERE email = ?`,
    [email]
  );
  if (!users.length || !users[0].password_hash) throw invalidCredentials();
  const user = users[0];
  if (!await bcrypt.compare(password, user.password_hash)) throw invalidCredentials();
  if (!user.email_verified_at) throw new AuthError(403, "EMAIL_NOT_VERIFIED", "Verify your email before signing in");
  return { token: createAppToken(user), user: publicUser(user) };
}

async function loginWithGoogle(idToken) {
  const identity = await verifyGoogleIdToken(idToken);
  const connection = await pool.getConnection();
  let user;
  try {
    await connection.beginTransaction();
    const [linked] = await connection.query(
      `SELECT u.id, u.username, u.email, u.avatar_url, u.role, u.email_verified_at
       FROM auth_providers ap JOIN users u ON u.id = ap.user_id
       WHERE ap.provider = 'google' AND ap.provider_user_id = ? FOR UPDATE`,
      [identity.subject]
    );
    if (linked.length) {
      user = linked[0];
      await connection.commit();
      return { token: createAppToken(user), user: publicUser(user) };
    }

    const [existing] = await connection.query("SELECT id FROM users WHERE email = ? FOR UPDATE", [identity.email]);
    if (existing.length) throw new AuthError(409, "ACCOUNT_LINK_REQUIRED", "Sign in to your existing account, then link Google from account settings");

    const localPart = identity.email.split("@")[0].replace(/[^\p{L}\p{N}_.-]+/gu, "_").slice(0, 32) || "player";
    const username = `${localPart}_${crypto.randomBytes(4).toString("hex")}`.slice(0, 50);
    const [inserted] = await connection.query(
      "INSERT INTO users (username, email, password_hash, email_verified_at) VALUES (?, ?, NULL, NOW())",
      [username, identity.email]
    );
    await connection.query(
      "INSERT INTO auth_providers (user_id, provider, provider_user_id) VALUES (?, 'google', ?)",
      [inserted.insertId, identity.subject]
    );
    user = { id: inserted.insertId, username, email: identity.email, avatar_url: null, role: "user", email_verified_at: new Date() };
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    if (error.code === "ER_DUP_ENTRY") {
      const [linked] = await pool.query(
        `SELECT u.id, u.username, u.email, u.avatar_url, u.role, u.email_verified_at
         FROM auth_providers ap JOIN users u ON u.id = ap.user_id
         WHERE ap.provider = 'google' AND ap.provider_user_id = ?`,
        [identity.subject]
      );
      if (linked.length) return { token: createAppToken(linked[0]), user: publicUser(linked[0]) };
      throw new AuthError(409, "ACCOUNT_LINK_REQUIRED", "Sign in to your existing account, then link Google from account settings");
    }
    throw error;
  } finally {
    connection.release();
  }
  return { token: createAppToken(user), user: publicUser(user) };
}

async function linkGoogleProvider(userId, idToken) {
  const identity = await verifyGoogleIdToken(idToken);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.query(
      "SELECT user_id FROM auth_providers WHERE provider = 'google' AND provider_user_id = ? FOR UPDATE",
      [identity.subject]
    );
    if (existing.length) {
      if (Number(existing[0].user_id) !== Number(userId)) throw new AuthError(409, "GOOGLE_ACCOUNT_ALREADY_LINKED", "This Google account is linked to another user");
      await connection.commit();
      return { linked: true };
    }
    const [users] = await connection.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
    if (!users.length) throw new AuthError(404, "USER_NOT_FOUND", "User account was not found");
    await connection.query(
      "INSERT INTO auth_providers (user_id, provider, provider_user_id) VALUES (?, 'google', ?)",
      [userId, identity.subject]
    );
    await connection.commit();
    return { linked: true };
  } catch (error) {
    await connection.rollback().catch(() => {});
    if (error.code === "ER_DUP_ENTRY") throw new AuthError(409, "GOOGLE_ACCOUNT_ALREADY_LINKED", "This Google account is already linked");
    throw error;
  } finally {
    connection.release();
  }
}

  return {
  registerUser,
  verifyEmail,
  resendVerification,
  requestPasswordReset,
  resetPassword,
  loginUser,
  loginWithGoogle,
  linkGoogleProvider,
  hashOtp,
  verifyOtpHash
  };
}

const authService = createAuthService();
module.exports = Object.assign(authService, { createAuthService });
