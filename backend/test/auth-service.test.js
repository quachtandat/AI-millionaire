const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const pool = require("../src/config/db");
const authService = require("../src/services/auth.service");
const emailService = require("../src/services/email.service");

function fakeConnection(handler) {
  return {
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
    query: handler
  };
}

test("registerUser normalizes email and persists only a password hash", async () => {
  const originalGetConnection = pool.getConnection;
  const originalSendOtp = emailService.sendOtp;
  const originalSecret = process.env.OTP_HASH_SECRET;
  process.env.OTP_HASH_SECRET = "unit-test-secret-that-is-long-enough-123";
  const calls = [];
  const connection = fakeConnection(async (sql, values) => {
    calls.push({ sql, values });
    if (sql.includes("SELECT id FROM users")) return [[]];
    if (sql.includes("INSERT INTO users")) return [{ insertId: 31 }];
    if (sql.includes("SELECT id, consumed_at")) return [[]];
    if (sql.includes("INSERT INTO auth_otp_challenges")) return [{ insertId: 42 }];
    throw new Error("Unexpected query: " + sql);
  });
  pool.getConnection = async () => connection;
  let emailSent;
  emailService.sendOtp = async (payload) => { emailSent = payload; };
  try {
    const user = await authService.registerUser("  player  ", " PLAYER@EXAMPLE.COM ", "Password123");
    assert.deepEqual(user, { id: 31, username: "player", email: "player@example.com", verificationRequired: true });
    const insert = calls.find(({ sql }) => sql.includes("INSERT INTO users"));
    assert.equal(insert.values[0], "player");
    assert.equal(insert.values[1], "player@example.com");
    assert.notEqual(insert.values[2], "Password123");
    assert.equal(await bcrypt.compare("Password123", insert.values[2]), true);
    assert.equal(emailSent.email, "player@example.com");
    assert.match(emailSent.code, /^\d{6}$/);
    assert.notEqual(calls.find(({ sql }) => sql.includes("INSERT INTO auth_otp_challenges")).values[2], emailSent.code);
  } finally {
    pool.getConnection = originalGetConnection;
    emailService.sendOtp = originalSendOtp;
    if (originalSecret === undefined) delete process.env.OTP_HASH_SECRET;
    else process.env.OTP_HASH_SECRET = originalSecret;
  }
});

test("registerUser reports duplicate-key races without leaking DB details", async () => {
  const originalGetConnection = pool.getConnection;
  const connection = fakeConnection(async (sql) => {
    if (sql.includes("SELECT id FROM users")) return [[]];
    if (sql.includes("INSERT INTO users")) throw Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" });
    throw new Error("Unexpected query");
  });
  pool.getConnection = async () => connection;
  try {
    await assert.rejects(authService.registerUser("player", "player@example.com", "Password123"), /An account with these details already exists/);
  } finally {
    pool.getConnection = originalGetConnection;
  }
});

test("loginUser returns an app JWT for a matching password and rejects a mismatch", async () => {
  const originalQuery = pool.query;
  const originalSecret = process.env.JWT_SECRET;
  const originalExpiry = process.env.JWT_EXPIRES_IN;
  process.env.JWT_SECRET = "unit-test-secret";
  process.env.JWT_EXPIRES_IN = "5m";
  const hash = await bcrypt.hash("Password123", 4);
  pool.query = async () => [[{
    id: 31, username: "player", email: "player@example.com", password_hash: hash, avatar_url: null, role: "user", email_verified_at: new Date()
  }]];
  try {
    const result = await authService.loginUser("player@example.com", "Password123");
    assert.ok(result.token);
    assert.deepEqual(result.user, { id: 31, username: "player", email: "player@example.com", avatar_url: null, role: "user", email_verified: true });
    await assert.rejects(authService.loginUser("player@example.com", "incorrect"), /Email or password is incorrect/);
  } finally {
    pool.query = originalQuery;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = originalExpiry;
  }
});

test("loginUser rejects a correct password until the email is verified", async () => {
  const originalQuery = pool.query;
  const hash = await bcrypt.hash("Password123", 4);
  pool.query = async () => [[{
    id: 31, username: "player", email: "player@example.com", password_hash: hash, avatar_url: null, role: "user", email_verified_at: null
  }]];
  try {
    await assert.rejects(authService.loginUser("player@example.com", "Password123"), (error) => error.code === "EMAIL_NOT_VERIFIED");
  } finally { pool.query = originalQuery; }
});
