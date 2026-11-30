function createRateLimiter({ windowMs, max, keyGenerator = (req) => req.ip }) {
  const attempts = new Map();
  let lastCleanup = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now - lastCleanup > windowMs) {
      for (const [key, record] of attempts) {
        if (now - record.windowStart >= windowMs) attempts.delete(key);
      }
      lastCleanup = now;
    }

    const key = String(keyGenerator(req) || "unknown");
    let record = attempts.get(key);
    if (!record || now - record.windowStart >= windowMs) {
      record = { windowStart: now, count: 0 };
      attempts.set(key, record);
    }
    record.count += 1;

    if (record.count > max) {
      res.set("Retry-After", String(Math.ceil((record.windowStart + windowMs - now) / 1000)));
      return res.status(429).json({ success: false, message: "Quá nhiều yêu cầu. Vui lòng thử lại sau." });
    }
    return next();
  };
}

module.exports = { createRateLimiter };
