const rateLimit = require('express-rate-limit');
const crypto = require('crypto');

class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createAuthLimiter(options = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.limit || 40,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please wait a few minutes and try again.' }
  });
}

function createPublicWriteLimiter(options = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.limit || 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many submissions. Please wait a few minutes and try again.' }
  });
}

// In-memory per-account login throttle
const loginFailures = new Map();
const MAX_FAILURES = 6;
const LOCK_WINDOW_MS = 10 * 60 * 1000;

function checkLoginThrottle(email) {
  const rec = loginFailures.get(email);
  if (!rec) return;
  if (Date.now() > rec.resetAt) {
    loginFailures.delete(email);
    return;
  }
  if (rec.count >= MAX_FAILURES) {
    const secs = Math.ceil((rec.resetAt - Date.now()) / 1000);
    throw new AppError(429, `Too many failed sign-in attempts. Please wait ${secs} seconds.`);
  }
}

function recordLoginFailure(email) {
  const existing = loginFailures.get(email);
  if (!existing || Date.now() > existing.resetAt) {
    loginFailures.set(email, { count: 1, resetAt: Date.now() + LOCK_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function clearLoginFailures(email) {
  loginFailures.delete(email);
}

function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function safeUploadFilename(ext) {
  return `img-${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
}

module.exports = {
  AppError,
  asyncRoute,
  createAuthLimiter,
  createPublicWriteLimiter,
  checkLoginThrottle,
  recordLoginFailure,
  clearLoginFailures,
  detectImageType,
  safeUploadFilename
};
