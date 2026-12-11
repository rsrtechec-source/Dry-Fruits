const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const {
  uid,
  now,
  clean,
  emailNorm,
  isValidEmail,
  safeUser,
  getConfig
} = require('../config');
const { storeManager } = require('../db/store');
const {
  signToken,
  setAuthCookies,
  clearAuthCookies,
  requireAuth
} = require('../middleware/auth');
const {
  AppError,
  asyncRoute,
  createAuthLimiter,
  checkLoginThrottle,
  recordLoginFailure,
  clearLoginFailures
} = require('../middleware/security');

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function createAuthRouter() {
  const router = express.Router();
  const authLimiter = createAuthLimiter();

  router.post('/register', authLimiter, asyncRoute(async (req, res) => {
    const name = clean(req.body.name, 80);
    const email = emailNorm(req.body.email);
    const phone = clean(req.body.phone, 20);
    const password = String(req.body.password || '');

    if (name.length < 2 || !isValidEmail(email) || password.length < 8) {
      throw new AppError(400, 'Enter a valid name and email. Password must be at least 8 characters.');
    }
    if (password.length > 128) {
      throw new AppError(400, 'Password must be 128 characters or fewer.');
    }
    if (storeManager.store.users.some(u => u.email === email)) {
      throw new AppError(409, 'An account with this email already exists.');
    }

    const user = {
      id: uid(),
      name,
      email,
      phone,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'customer',
      active: true,
      tokenVersion: 1,
      addresses: [],
      supportNotes: '',
      createdAt: now(),
      updatedAt: now()
    };

    storeManager.store.users.push(user);
    await storeManager.save();

    const token = signToken(user);
    const csrfToken = setAuthCookies(res, token);
    res.status(201).json({ token, csrfToken, user: safeUser(user) });
  }));

  router.post('/login', authLimiter, asyncRoute(async (req, res) => {
    const identifier = emailNorm(req.body.email || req.body.username);
    const password = String(req.body.password || '');

    checkLoginThrottle(identifier);

    const user = storeManager.store.users.find(
      u => u.email === identifier || (u.username && u.username.toLowerCase() === identifier)
    );
    if (!user || user.active === false || !(await bcrypt.compare(password, user.passwordHash))) {
      recordLoginFailure(identifier);
      throw new AppError(401, 'Username/email or password is incorrect.');
    }

    clearLoginFailures(identifier);
    const token = signToken(user);
    const csrfToken = setAuthCookies(res, token);
    res.json({ token, csrfToken, user: safeUser(user) });
  }));

  router.post('/logout', (req, res) => {
    clearAuthCookies(res);
    res.json({ message: 'Signed out successfully.' });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: safeUser(req.user) });
  });

  router.post('/forgot-password', authLimiter, asyncRoute(async (req, res) => {
    const email = emailNorm(req.body.email);
    const cfg = getConfig();
    if (!isValidEmail(email)) {
      throw new AppError(400, 'Enter a valid email address.');
    }

    const user = storeManager.store.users.find(u => u.email === email && u.active !== false);
    if (user) {
      const rawToken = crypto.randomBytes(16).toString('hex');
      const tokenHash = hashResetToken(rawToken);
      // Remove previous reset requests for this user
      storeManager.store.passwordResets = storeManager.store.passwordResets.filter(r => r.userId !== user.id);
      storeManager.store.passwordResets.push({
        id: uid(),
        userId: user.id,
        email: user.email,
        tokenHash,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        createdAt: now()
      });
      await storeManager.save();

      if (!cfg.emailProviderConfigured) {
        return res.json({
          emailSent: false,
          message: 'Automated email delivery is not configured yet. Please contact store support to complete your password reset.',
          ...(process.env.NODE_ENV === 'test' ? { devResetToken: rawToken } : {})
        });
      }
    }

    if (!cfg.emailProviderConfigured) {
      return res.json({
        emailSent: false,
        message: 'Automated email delivery is not configured yet. Please contact store support for password assistance.'
      });
    }

    res.json({
      emailSent: true,
      message: 'If an account exists for this email, password reset instructions have been sent.'
    });
  }));

  router.post('/reset-password', authLimiter, asyncRoute(async (req, res) => {
    const email = emailNorm(req.body.email);
    const token = clean(req.body.token, 120);
    const newPassword = String(req.body.newPassword || '');

    if (!isValidEmail(email) || !token || newPassword.length < 8) {
      throw new AppError(400, 'Provide your email, valid reset token and a new password of at least 8 characters.');
    }

    const tokenHash = hashResetToken(token);
    const record = storeManager.store.passwordResets.find(
      r => r.email === email && r.tokenHash === tokenHash && new Date(r.expiresAt).getTime() > Date.now()
    );
    if (!record) {
      throw new AppError(400, 'Reset token is invalid or has expired.');
    }

    const user = storeManager.store.users.find(u => u.id === record.userId && u.active !== false);
    if (!user) {
      throw new AppError(400, 'Account not found.');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion = (user.tokenVersion || 1) + 1;
    user.updatedAt = now();
    storeManager.store.passwordResets = storeManager.store.passwordResets.filter(r => r.userId !== user.id);
    await storeManager.save();

    clearAuthCookies(res);
    res.json({ message: 'Password updated successfully. Please sign in with your new password.' });
  }));

  router.post('/change-password', requireAuth, asyncRoute(async (req, res) => {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');
    if (newPassword.length < 8) {
      throw new AppError(400, 'New password must be at least 8 characters.');
    }
    const ok = await bcrypt.compare(currentPassword, req.user.passwordHash);
    if (!ok) {
      throw new AppError(401, 'Current password is incorrect.');
    }
    req.user.passwordHash = await bcrypt.hash(newPassword, 12);
    req.user.tokenVersion = (req.user.tokenVersion || 1) + 1;
    req.user.updatedAt = now();
    await storeManager.save();

    const token = signToken(req.user);
    const csrfToken = setAuthCookies(res, token);
    res.json({ message: 'Password changed successfully.', token, csrfToken });
  }));

  return router;
}

module.exports = { createAuthRouter };
