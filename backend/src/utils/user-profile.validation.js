function normalizeProfileInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Profile updates must be an object");
  const allowedFields = new Set(["username", "email", "avatar_url"]);
  const fields = Object.keys(input);
  if (fields.some((field) => !allowedFields.has(field))) throw new Error("Request contains unsupported profile fields");
  if (!fields.length) throw new Error("At least one profile field must be provided");

  const normalized = {};
  if (Object.hasOwn(input, "username")) {
    if (typeof input.username !== "string") throw new Error("Username must be a string");
    const username = input.username.trim();
    if (username.length < 3 || username.length > 50 || !/^[\p{L}\p{N}_ .-]+$/u.test(username)) {
      throw new Error("Username must be 3-50 characters and contain only letters, numbers, spaces, dots, underscores or hyphens");
    }
    normalized.username = username;
  }

  if (Object.hasOwn(input, "email")) {
    if (typeof input.email !== "string") throw new Error("Email must be a string");
    const email = input.email.trim().toLowerCase();
    if (email.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Email address is invalid or too long");
    normalized.email = email;
  }

  if (Object.hasOwn(input, "avatar_url")) {
    if (input.avatar_url !== null && typeof input.avatar_url !== "string") throw new Error("Avatar URL must be a string or null");
    const avatarUrl = typeof input.avatar_url === "string" ? input.avatar_url.trim() : null;
    if (avatarUrl === "") throw new Error("Avatar URL must be a non-empty string or null");
    if (avatarUrl && avatarUrl.length > 500) throw new Error("Avatar URL must be a string up to 500 characters");
    normalized.avatar_url = avatarUrl;
  }
  return normalized;
}

function buildProfileUpdate(input, userId) {
  const updates = normalizeProfileInput(input);
  const fields = Object.keys(updates);
  return {
    updates,
    sql: `UPDATE users SET ${fields.map((field) => `${field} = ?`).join(", ")} WHERE id = ?`,
    values: [...fields.map((field) => updates[field]), userId]
  };
}

module.exports = { normalizeProfileInput, buildProfileUpdate };
