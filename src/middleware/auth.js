const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getConfig, STAFF_ROLES } = require('../config');
const { storeManager } = require('../db/store');

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function signToken(user) {
  const cfg = getConfig();
  return jwt.sign(
    { sub: user.id, role: user.role, tv: user.tokenVersion || 1 },
    cfg.jwtSecret,
    { expiresIn: cfg.jwtExpiresIn }
  );
}

function setAuthCookies(res, token) {
  const cfg = getConfig();
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
  res.cookie('dky_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cfg.isProd,
    path: '/',
    maxAge: maxAgeMs
  });
  res.cookie('dky_csrf', csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: cfg.isProd,
    path: '/',
    maxAge: maxAgeMs
  });
  return csrfToken;
}

function clearAuthCookies(res) {
  res.clearCookie('dky_session', { path: '/' });
  res.clearCookie('dky_csrf', { path: '/' });
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractAuth(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return { token: header.slice(7).trim(), viaCookie: false };
  }
  const cookies = parseCookies(req);
  if (cookies.dky_session) {
    return { token: cookies.dky_session, viaCookie: true, csrfCookie: cookies.dky_csrf || '' };
  }
  return { token: '', viaCookie: false };
}

function requireAuth(req, res, next) {
  const cfg = getConfig();
  const { token, viaCookie, csrfCookie } = extractAuth(req);
  if (!token) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }

  // Enforce double-submit CSRF check when authenticating via browser cookie on mutations
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const csrfHeader = req.headers['x-csrf-token'] || '';
    if (!safeEqual(csrfHeader, csrfCookie)) {
      return res.status(403).json({ error: 'Session verification failed. Please refresh the page and try again.' });
    }
  }

  try {
    const payload = jwt.verify(token, cfg.jwtSecret);
    const user = storeManager.store.users.find(u => u.id === payload.sub);
    if (!user || user.active === false) {
      return res.status(401).json({ error: 'Account not found or deactivated. Please sign in again.' });
    }
    if ((payload.tv || 1) !== (user.tokenVersion || 1)) {
      return res.status(401).json({ error: 'Your session is no longer valid. Please sign in again.' });
    }
    req.user = user;
    req.authViaCookie = viaCookie;
    next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

function optionalAuth(req, res, next) {
  const cfg = getConfig();
  const { token } = extractAuth(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, cfg.jwtSecret);
    const user = storeManager.store.users.find(u => u.id === payload.sub);
    if (user && user.active !== false && (payload.tv || 1) === (user.tokenVersion || 1)) {
      req.user = user;
    }
  } catch {
    // Ignore invalid optional auth
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    }
    next();
  };
}

const requireStaff = requireRole(...STAFF_ROLES);
const requireAdmin = requireRole('owner', 'admin');

module.exports = {
  parseCookies,
  signToken,
  setAuthCookies,
  clearAuthCookies,
  requireAuth,
  optionalAuth,
  requireRole,
  requireStaff,
  requireAdmin
};
