const { getEmailQueue } = require("../infrastructure/queue/email.queue");
const { encryptOtpPayload } = require("../utils/otp-payload-crypto");

async function sendOtp({ email, purpose, code, challengeId }) {
  const encryptedPayload = encryptOtpPayload({ email, purpose, code });
  await getEmailQueue().add(
    "send-otp",
    { challengeId, encryptedPayload },
    { jobId: `otp-${challengeId}` },
  );
}

module.exports = { sendOtp };
