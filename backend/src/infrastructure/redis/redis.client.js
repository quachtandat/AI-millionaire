const Redis = require("ioredis");
const { getRedisConnectionOptions } = require("./redis.config");

let client;

function getRedisClient() {
  if (!client) {
    client = new Redis(getRedisConnectionOptions());
    client.on("error", (error) => console.error("Redis connection error:", error.code || error.name));
  }
  return client;
}

async function closeRedisClient() {
  if (!client) return;
  const current = client;
  client = undefined;
  if (current.status === "wait" || current.status === "end") return;
  await current.quit().catch(() => current.disconnect());
}

module.exports = { getRedisClient, closeRedisClient };
