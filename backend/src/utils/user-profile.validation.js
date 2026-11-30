function normalizeProfileInput(username, email, avatarUrl) {
  if (typeof username !== "string" || typeof email !== "string") throw new Error("Username and email must be strings");
  const normalizedUsername = username.trim();
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedUsername.length < 3 || normalizedUsername.length > 50 || !/^[\p{L}\p{N}_ .-]+$/u.test(normalizedUsername)) {
    throw new Error("Username must be 3-50 characters and contain only letters, numbers, spaces, dots, underscores or hyphens");
  }
  if (normalizedEmail.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error("Email address is invalid or too long");
  if (avatarUrl !== undefined && avatarUrl !== null && typeof avatarUrl !== "string") throw new Error("Avatar URL must be a string up to 500 characters");
  const normalizedAvatarUrl = typeof avatarUrl === "string" ? avatarUrl.trim() || null : null;
  if (normalizedAvatarUrl && normalizedAvatarUrl.length > 500) throw new Error("Avatar URL must be a string up to 500 characters");
  return { username: normalizedUsername, email: normalizedEmail, avatar_url: normalizedAvatarUrl };
}

module.exports = { normalizeProfileInput };
