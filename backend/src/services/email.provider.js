const nodemailer = require("nodemailer");
const { AuthError } = require("../utils/auth-error");

let transporter;

function getTransporter() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASSWORD } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD) {
    throw new AuthError(503, "EMAIL_NOT_CONFIGURED", "Email delivery is not configured");
  }
  if (!transporter) {
    const secure = process.env.SMTP_SECURE === "true";
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(process.env.SMTP_PORT || (secure ? 465 : 587)),
      secure,
      requireTLS: !secure,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
      auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    });
  }
  return transporter;
}

async function sendOtp({ email, purpose, code, challengeId }) {
  const isVerification = purpose === "verify_email";
  const action = isVerification ? "xác minh email" : "đặt lại mật khẩu";
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await getTransporter().sendMail({
    from,
    to: email,
    messageId: challengeId ? `<auth-otp-${challengeId}@ai-millionaire.invalid>` : undefined,
    subject: isVerification ? "Mã xác minh AI Millionaire" : "Mã đặt lại mật khẩu AI Millionaire",
    text: `Mã OTP để ${action} của bạn là ${code}. Mã có hiệu lực trong 10 phút và chỉ dùng được một lần. Nếu bạn không yêu cầu thao tác này, hãy bỏ qua email.`,
    html: `<p>Mã OTP để ${action} của bạn là:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>Mã có hiệu lực trong 10 phút và chỉ dùng được một lần.</p><p>Nếu bạn không yêu cầu thao tác này, hãy bỏ qua email.</p>`,
  });
}

module.exports = { sendOtp, getTransporter };
