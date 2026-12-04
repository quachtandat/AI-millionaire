const emailProvider = require("./email.provider");

async function sendOtp({ email, purpose, code, challengeId }) {
  await emailProvider.sendOtp({ email, purpose, code, challengeId });
}

module.exports = { sendOtp };
