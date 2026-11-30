function getRedisConnectionOptions({ worker = false } = {}) {
  const retryStrategy = (attempt) => Math.min(attempt * 500, 10_000);
  const maxRetriesPerRequest = worker ? null : 1;
  const url = process.env.REDIS_URL;

  if (url) {
    const parsed = new URL(url);
    const options = {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      db: parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0,
      maxRetriesPerRequest,
      connectTimeout: 5_000,
      retryStrategy,
    };
    if (parsed.protocol === "rediss:") options.tls = {};
    if (!['redis:', 'rediss:'].includes(parsed.protocol)) throw new Error("REDIS_URL must use redis:// or rediss://");
    return options;
  }

  const host = process.env.REDIS_HOST;
  if (!host) throw new Error("Configure REDIS_URL or REDIS_HOST before using the email queue");
  return {
    host,
    port: Number(process.env.REDIS_PORT || 6379),
    username: process.env.REDIS_USERNAME || undefined,
    password: process.env.REDIS_PASSWORD || undefined,
    db: Number(process.env.REDIS_DB || 0),
    maxRetriesPerRequest,
    connectTimeout: 5_000,
    retryStrategy,
    ...(process.env.REDIS_TLS === "true" ? { tls: {} } : {}),
  };
}

module.exports = { getRedisConnectionOptions };
