const crypto = require("node:crypto");
const { AuthError } = require("./auth-error");

function getKey() {
  const value = (process.env.OTP_QUEUE_ENCRYPTION_KEY || "").trim();
  if (!/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new AuthError(503, "OTP_QUEUE_NOT_CONFIGURED", "OTP email queue encryption is not configured");
  }
  return Buffer.from(value, "hex");
}

function encryptOtpPayload(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}

function decryptOtpPayload(encrypted) {
  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), Buffer.from(encrypted.iv, "base64"));
  decipher.setAuthTag(Buffer.from(encrypted.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encrypted.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plaintext);
}

module.exports = { encryptOtpPayload, decryptOtpPayload };
