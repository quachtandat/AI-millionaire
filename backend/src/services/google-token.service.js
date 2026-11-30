const { OAuth2Client } = require("google-auth-library");
const { AuthError } = require("../utils/auth-error");

const client = new OAuth2Client();

function getAllowedClientIds() {
  return (process.env.GOOGLE_CLIENT_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

async function verifyGoogleIdToken(idToken) {
  const audiences = getAllowedClientIds();
  if (!audiences.length) throw new AuthError(503, "GOOGLE_NOT_CONFIGURED", "Google sign-in is not configured");
  if (typeof idToken !== "string" || !idToken || idToken.length > 8192) {
    throw new AuthError(400, "INVALID_GOOGLE_TOKEN", "Google ID token is invalid");
  }

  try {
    const ticket = await client.verifyIdToken({ idToken, audience: audiences });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new Error("Required verified identity claims are missing");
    }
    return { subject: payload.sub, email: payload.email.trim().toLowerCase() };
  } catch {
    throw new AuthError(401, "INVALID_GOOGLE_TOKEN", "Google ID token is invalid or expired");
  }
}

module.exports = { verifyGoogleIdToken, getAllowedClientIds };
