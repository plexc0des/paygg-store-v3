// ============================================================
//  PayGG — Small, focused security helpers
// ============================================================
const crypto = require("crypto");

// Constant-time string comparison for verification codes, so response
// timing doesn't leak how many leading characters were correct.
function safeCompare(a, b) {
  const bufA = Buffer.from(String(a ?? ""));
  const bufB = Buffer.from(String(b ?? ""));
  if (bufA.length !== bufB.length) {
    // Still run a comparison of equal length buffers to avoid a fast
    // early-return that leaks length information via timing.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// Escapes user input before it's used inside a RegExp, preventing
// regex-injection / ReDoS via crafted search queries.
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function generate6DigitCode() {
  return String(crypto.randomInt(100000, 1000000));
}
function generate12DigitCode() {
  return String(crypto.randomInt(100000000000, 999999999999));
}
function generateAlnumCode(length = 6) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars
  let out = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}
function generateToken() {
  return crypto.randomBytes(24).toString("hex");
}

// Tiny in-memory fixed-window rate limiter — good enough to blunt brute
// force / spam on auth & code-verification endpoints without adding a
// new dependency. Keyed by an arbitrary caller-supplied string (usually
// `ip + ":" + route`).
const buckets = new Map();
function rateLimit({ key, max, windowMs }) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }
  bucket.count += 1;
  if (bucket.count > max) return { allowed: false, retryAfterMs: bucket.resetAt - now };
  return { allowed: true };
}

function rateLimitMiddleware({ max, windowMs, keyPrefix }) {
  return (req, res, next) => {
    const key = `${keyPrefix}:${req.ip}`;
    const result = rateLimit({ key, max, windowMs });
    if (!result.allowed) {
      const retrySec = Math.ceil(result.retryAfterMs / 1000);
      if (req.accepts("html")) {
        return res.status(429).send(`Too many attempts. Please try again in ${retrySec}s.`);
      }
      return res.status(429).json({ ok: false, message: `Too many attempts. Try again in ${retrySec}s.` });
    }
    next();
  };
}

module.exports = {
  safeCompare,
  escapeRegex,
  generate6DigitCode,
  generate12DigitCode,
  generateAlnumCode,
  generateToken,
  rateLimit,
  rateLimitMiddleware,
};
