const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcrypt");
const pool = require("../src/config/db");
const authService = require("../src/services/auth.service");

test("registerUser normalizes email and persists only a password hash", async () => {
  const originalQuery = pool.query;
  const calls = [];
  pool.query = async (sql, values) => {
    calls.push({ sql, values });
    if (sql.includes("SELECT id FROM users")) return [[]];
    if (sql.includes("INSERT INTO users")) return [{ insertId: 31 }];
    throw new Error("Unexpected query");
  };
  try {
    const user = await authService.registerUser("  player  ", " PLAYER@EXAMPLE.COM ", "Password123");
    assert.deepEqual(user, { id: 31, username: "player", email: "player@example.com" });
    const insert = calls.find(({ sql }) => sql.includes("INSERT INTO users"));
    assert.equal(insert.values[0], "player");
    assert.equal(insert.values[1], "player@example.com");
    assert.notEqual(insert.values[2], "Password123");
    assert.equal(await bcrypt.compare("Password123", insert.values[2]), true);
  } finally {
    pool.query = originalQuery;
  }
});

test("registerUser reports duplicate-key races without leaking DB details", async () => {
  const originalQuery = pool.query;
  pool.query = async (sql) => {
    if (sql.includes("SELECT id FROM users")) return [[]];
    if (sql.includes("INSERT INTO users")) throw Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" });
    throw new Error("Unexpected query");
  };
  try {
    await assert.rejects(authService.registerUser("player", "player@example.com", "Password123"), /Email or username already exists/);
  } finally {
    pool.query = originalQuery;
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
    id: 31, username: "player", email: "player@example.com", password_hash: hash, avatar_url: null, role: "user"
  }]];
  try {
    const result = await authService.loginUser("player@example.com", "Password123");
    assert.ok(result.token);
    assert.deepEqual(result.user, { id: 31, username: "player", email: "player@example.com", avatar_url: null, role: "user" });
    await assert.rejects(authService.loginUser("player@example.com", "incorrect"), /Invalid email or password/);
  } finally {
    pool.query = originalQuery;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalExpiry === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = originalExpiry;
  }
});
