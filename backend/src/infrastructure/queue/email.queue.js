const { Queue } = require("bullmq");
const { getRedisConnectionOptions } = require("../redis/redis.config");

const EMAIL_QUEUE_NAME = "auth-email";
let queue;

function getEmailQueue() {
  if (!queue) {
    queue = new Queue(EMAIL_QUEUE_NAME, {
      connection: getRedisConnectionOptions(),
      prefix: process.env.BULLMQ_PREFIX || "ai-millionaire",
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 2_000 },
        removeOnComplete: { age: 3_600, count: 1_000 },
        removeOnFail: { age: 604_800, count: 10_000 },
      },
    });
    queue.on("error", (error) => console.error("Email queue connection error:", error.code || error.name));
  }
  return queue;
}

async function closeEmailQueue() {
  if (!queue) return;
  const current = queue;
  queue = undefined;
  await current.close();
}

module.exports = { EMAIL_QUEUE_NAME, getEmailQueue, closeEmailQueue };
