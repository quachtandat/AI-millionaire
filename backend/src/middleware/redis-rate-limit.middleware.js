const { getRedisClient } = require("../infrastructure/redis/redis.client");

const INCREMENT_WINDOW_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;

function createRedisRateLimiter({ scope, windowMs, max, keyGenerator = (req) => req.ip }) {
  return async (req, res, next) => {
    const identifier = String(keyGenerator(req) || "unknown").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 128);
    const key = `ai-millionaire:ratelimit:${scope}:${identifier}`;
    try {
      const [count, ttl] = await getRedisClient().eval(INCREMENT_WINDOW_SCRIPT, 1, key, windowMs);
      if (Number(count) > max) {
        res.set("Retry-After", String(Math.max(1, Math.ceil(Number(ttl) / 1000))));
        return res.status(429).json({ success: false, code: "RATE_LIMITED", message: "Quá nhiều yêu cầu. Vui lòng thử lại sau." });
      }
      return next();
    } catch (error) {
      console.error("Redis rate limiter unavailable:", error.code || error.name);
      return res.status(503).json({ success: false, code: "RATE_LIMIT_UNAVAILABLE", message: "Dịch vụ xác thực tạm thời không khả dụng." });
    }
  };
}

module.exports = { createRedisRateLimiter };
