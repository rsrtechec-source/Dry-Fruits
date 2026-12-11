const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const cors = require('cors');
const { getConfig, CATEGORIES } = require('./config');
const { storeManager } = require('./db/store');
const { AppError } = require('./middleware/security');
const { createPublicRouter } = require('./routes/public');
const { createAuthRouter } = require('./routes/auth');
const { createAccountRouter } = require('./routes/account');
const { createOrdersRouter } = require('./routes/orders');
const { createPaymentsRouter } = require('./routes/payments');
const { createAdminRouter } = require('./routes/admin');
const { createMarketRouter } = require('./routes/market');
const { createB2BRouter } = require('./routes/b2b');
const { createMediaRouter } = require('./routes/media');

function createApp() {
  const cfg = getConfig();
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://checkout.razorpay.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
        frameSrc: ["'self'", 'https://api.razorpay.com'],
        upgradeInsecureRequests: null
      }
    }
  }));

  app.use(cors({
    origin: cfg.corsOrigins.length ? cfg.corsOrigins : false,
    credentials: true
  }));

  // Allow larger payload for admin image upload / Media Library batch endpoints
  app.use('/api/admin/uploads', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '2mb' }));
  app.use('/api/admin/uploads', express.json({ limit: '4mb' }));
  app.use('/api/admin/media', express.json({ limit: '16mb' }));

  app.use(express.json({
    limit: '1mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    }
  }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Safe image serving outside public/, with PostgreSQL fallback for ephemeral cloud containers
  app.get('/uploads/:filename', async (req, res, next) => {
    const filename = String(req.params.filename || '');
    if (!/^img-\d+-[a-f0-9]+\.(jpg|png|webp)$/.test(filename)) {
      return res.status(404).end();
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const target = path.join(cfg.uploadsDir, filename);
    if (fs.existsSync(target)) {
      return res.sendFile(target);
    }
    if (storeManager.pgRepo) {
      try {
        const asset = await storeManager.pgRepo.getMediaBinary(filename);
        if (asset?.buffer) {
          res.type(asset.mimeType);
          return res.send(asset.buffer);
        }
      } catch (err) {
        return next(err);
      }
    }
    return res.status(404).end();
  });

  app.get('/runtime-config.js', (req, res) => {
    const payload = { apiBaseUrl: cfg.backendUrl || '' };
    res.type('application/javascript');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`window.__DAKSHAYINI_CONFIG__ = ${JSON.stringify(payload)};`);
  });

  app.use('/api', createPublicRouter());
  app.use('/api/auth', createAuthRouter());
  app.use('/api/account', createAccountRouter());
  app.use('/api', createOrdersRouter());
  app.use('/api/payments', createPaymentsRouter());
  app.use('/api/b2b', createB2BRouter());
  app.use('/api/admin/media', createMediaRouter());
  app.use('/api/admin/market-prices', createMarketRouter());
  app.use('/api/admin', createAdminRouter());

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain');
    res.send('User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: /sitemap.xml\n');
  });

  app.get('/sitemap.xml', (req, res) => {
    const base = `${req.protocol}://${req.get('host')}`;
    const staticRoutes = [
      '/', '/#/shop', '/#/about', '/#/bulk', '/#/track-order',
      '/#/faq', '/#/contact', '/#/privacy-policy', '/#/return-policy',
      '/#/shipping-policy', '/#/terms'
    ];
    const catRoutes = CATEGORIES.map(c => `/#/category/${c.id}`);
    const prodRoutes = (storeManager.store?.products || [])
      .filter(p => p.active && p.status === 'active')
      .map(p => `/#/product/${p.id}`);
    const urls = [...staticRoutes, ...catRoutes, ...prodRoutes];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${base}${u}</loc></url>`).join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });

  app.use('/api/*', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(express.static(cfg.publicDir, { extensions: ['html'] }));
  app.get('*', (req, res) => {
    res.sendFile(path.join(cfg.publicDir, 'index.html'));
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error(err);
    res.status(500).json({
      error: cfg.isProd ? 'Something went wrong. Please try again.' : (err.message || 'Internal server error.')
    });
  });

  return app;
}

module.exports = { createApp };
