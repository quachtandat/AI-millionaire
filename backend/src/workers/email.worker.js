require("dotenv").config();

const { Worker } = require("bullmq");
const { EMAIL_QUEUE_NAME } = require("../infrastructure/queue/email.queue");
const { getRedisConnectionOptions } = require("../infrastructure/redis/redis.config");
const { decryptOtpPayload } = require("../utils/otp-payload-crypto");
const emailProvider = require("../services/email.provider");
const pool = require("../config/db");

const worker = new Worker(EMAIL_QUEUE_NAME, async (job) => {
  if (job.name !== "send-otp") throw new Error(`Unsupported email job: ${job.name}`);
  const [activeChallenges] = await pool.query(
    "SELECT id FROM auth_otp_challenges WHERE id = ? AND consumed_at IS NULL AND expires_at > NOW(3)",
    [job.data.challengeId],
  );
  if (!activeChallenges.length) return { skipped: true, reason: "challenge_inactive" };
  const { email, purpose, code } = decryptOtpPayload(job.data.encryptedPayload);
  await emailProvider.sendOtp({ email, purpose, code, challengeId: job.data.challengeId });
  return { delivered: true };
}, {
  connection: getRedisConnectionOptions({ worker: true }),
  prefix: process.env.BULLMQ_PREFIX || "ai-millionaire",
  concurrency: Number(process.env.EMAIL_WORKER_CONCURRENCY || 5),
  lockDuration: 60_000,
  maxStalledCount: 2,
});

worker.on("completed", (job) => console.info("Email job completed:", job.id));
worker.on("failed", (job, error) => console.error("Email job failed:", job?.id, error.code || error.name));
worker.on("error", (error) => console.error("Email worker connection error:", error.code || error.name));

async function shutdown(signal) {
  console.info(`Email worker shutting down (${signal})`);
  try { await worker.close(); await pool.end(); process.exit(0); }
  catch (error) { console.error("Email worker shutdown failed:", error.code || error.name); process.exit(1); }
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

console.info("Email worker started");
