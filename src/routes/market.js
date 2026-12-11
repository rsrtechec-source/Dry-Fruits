const express = require('express');
const { uid, now, clean, asNumber, money } = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth, requireStaff, requireAdmin } = require('../middleware/auth');
const { AppError, asyncRoute } = require('../middleware/security');
const { syncProductTotalStock } = require('../services/orders');

function summariseMarketStats(entries) {
  if (!entries.length) return null;
  const prices = entries.map(e => Number(e.pricePerKg || 0)).filter(n => n > 0);
  if (!prices.length) return null;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const avg = money(prices.reduce((s, n) => s + n, 0) / prices.length);
  const latest = entries.reduce((acc, e) => (String(e.collectedAt) > String(acc) ? e.collectedAt : acc), entries[0].collectedAt);
  return { count: prices.length, min, max, avg, latestVerifiedAt: latest };
}

function createMarketRouter() {
  const router = express.Router();
  router.use(requireAuth, requireStaff);

  router.get('/', (req, res) => {
    const store = storeManager.store;
    const products = store.products.filter(p => p.active);
    const entries = store.marketPrices || [];

    const comparison = products.map(p => {
      const prodEntries = entries.filter(e => e.productId === p.id);
      const retailStats = summariseMarketStats(prodEntries.filter(e => e.priceType === 'retail'));
      const wholesaleStats = summariseMarketStats(prodEntries.filter(e => e.priceType === 'wholesale'));
      const latestAny = retailStats?.latestVerifiedAt || wholesaleStats?.latestVerifiedAt || '';
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        categoryId: p.categoryId,
        currentRetailPerKg: p.pricePerKg,
        currentWholesalePerKg: p.wholesalePricePerKg,
        retailStats,
        wholesaleStats,
        referenceLabel: latestAny
          ? `Reference Price – Last Verified ${String(latestAny).slice(0, 10)}`
          : 'No verified market reference yet'
      };
    });

    res.json({
      liveFeedConfigured: false,
      feedNotice: 'Reference Price – Last Verified on observation date. Automatic selling-price changes are disabled; administrator approval is required.',
      sources: store.marketPriceSources || [],
      comparison,
      entries: [...entries].sort((a, b) => String(b.collectedAt).localeCompare(String(a.collectedAt))),
      history: [...(store.marketPriceHistory || [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100)
    });
  });

  router.post('/sources', requireAdmin, asyncRoute(async (req, res) => {
    const name = clean(req.body.name, 100);
    const websiteUrl = clean(req.body.websiteUrl || '', 240);
    const accessMethod = clean(req.body.accessMethod || 'Manual Reference Entry', 100);
    const notes = clean(req.body.notes || '', 240);
    if (!name) throw new AppError(400, 'Source name is required.');
    if (websiteUrl && !websiteUrl.startsWith('https://') && !websiteUrl.startsWith('http://')) {
      throw new AppError(400, 'Source URL must start with https:// or http://.');
    }
    const source = { id: uid(), name, websiteUrl, accessMethod, notes };
    storeManager.store.marketPriceSources.push(source);
    await storeManager.save();
    res.status(201).json(source);
  }));

  router.post('/entries', asyncRoute(async (req, res) => {
    const product = storeManager.store.products.find(p => p.id === clean(req.body.productId, 80));
    if (!product) throw new AppError(404, 'Product not found.');

    const sourceId = clean(req.body.sourceId || '', 80);
    const sourceObj = (storeManager.store.marketPriceSources || []).find(s => s.id === sourceId);
    const sourceName = clean(req.body.sourceName || sourceObj?.name || '', 100);
    const sourceUrl = clean(req.body.sourceUrl || sourceObj?.websiteUrl || '', 240);
    const priceType = req.body.priceType === 'wholesale' ? 'wholesale' : 'retail';
    const packWeightKg = asNumber(req.body.packWeightKg, 0);
    const observedPackPrice = money(asNumber(req.body.observedPackPrice, 0));
    const grade = clean(req.body.grade || product.varietyGrade || '', 80);
    const origin = clean(req.body.origin || product.origin || '', 80);

    if (!sourceName || packWeightKg <= 0 || observedPackPrice <= 0) {
      throw new AppError(400, 'Provide source name, positive pack weight (kg) and observed pack price (₹).');
    }

    const pricePerKg = money(observedPackPrice / packWeightKg);
    const collectedAt = clean(req.body.collectedAt || '', 40) || now();
    const entry = {
      id: uid(),
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      sourceId: sourceObj?.id || '',
      sourceName,
      sourceUrl,
      priceType,
      grade,
      origin,
      packWeightKg,
      observedPackPrice,
      pricePerKg,
      status: 'Verified Reference',
      label: `Reference Price – Last Verified ${String(collectedAt).slice(0, 10)}`,
      collectedAt,
      addedBy: req.user.email
    };

    storeManager.store.marketPrices.unshift(entry);
    storeManager.recordAudit({
      actor: req.user,
      action: 'market_price.add',
      entityType: 'market_price',
      entityId: entry.id,
      summary: `Logged ${priceType} reference ₹${pricePerKg}/kg for ${product.name} from ${sourceName}`
    });
    await storeManager.save();
    res.status(201).json(entry);
  }));

  router.post('/import', asyncRoute(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    if (!rows.length || rows.length > 200) {
      throw new AppError(400, 'Provide 1 to 200 market price rows to import.');
    }
    let imported = 0;
    for (const row of rows) {
      const sku = clean(row.sku || '', 40).toUpperCase();
      const product = storeManager.store.products.find(p => p.id === row.productId || p.sku === sku);
      const packWeightKg = asNumber(row.packWeightKg, 1);
      const observedPackPrice = money(asNumber(row.observedPackPrice, 0));
      const sourceName = clean(row.sourceName || 'Imported Reference', 100);
      if (!product || packWeightKg <= 0 || observedPackPrice <= 0) continue;

      const pricePerKg = money(observedPackPrice / packWeightKg);
      const collectedAt = now();
      storeManager.store.marketPrices.unshift({
        id: uid(),
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        sourceId: '',
        sourceName,
        sourceUrl: clean(row.sourceUrl || '', 240),
        priceType: row.priceType === 'wholesale' ? 'wholesale' : 'retail',
        grade: clean(row.grade || product.varietyGrade || '', 80),
        origin: clean(row.origin || product.origin || '', 80),
        packWeightKg,
        observedPackPrice,
        pricePerKg,
        status: 'Verified Reference',
        label: `Reference Price – Last Verified ${collectedAt.slice(0, 10)}`,
        collectedAt,
        addedBy: req.user.email
      });
      imported += 1;
    }

    if (!imported) throw new AppError(400, 'No valid rows matched existing product SKUs.');
    storeManager.recordAudit({
      actor: req.user,
      action: 'market_price.import',
      entityType: 'market_price',
      entityId: 'bulk',
      summary: `Imported ${imported} market reference price row(s)`
    });
    await storeManager.save();
    res.status(201).json({ imported, message: `Imported ${imported} reference price record(s).` });
  }));

  // Admin approval workflow: explicitly approves & applies a new ₹/kg selling price to pack variants
  router.post('/approve-price', requireAdmin, asyncRoute(async (req, res) => {
    const productId = clean(req.body.productId, 80);
    const newPricePerKg = money(asNumber(req.body.newPricePerKg, 0));
    const newWholesalePerKg = req.body.newWholesalePerKg !== undefined
      ? money(asNumber(req.body.newWholesalePerKg, 0))
      : undefined;
    const reason = clean(req.body.reason || 'Approved against market reference', 200);

    const product = storeManager.store.products.find(p => p.id === productId);
    if (!product) throw new AppError(404, 'Product not found.');
    if (newPricePerKg <= 0) throw new AppError(400, 'Approved price per kg must be positive.');

    const oldPricePerKg = product.pricePerKg || 0;
    product.pricePerKg = newPricePerKg;
    if (newWholesalePerKg !== undefined && newWholesalePerKg > 0) {
      product.wholesalePricePerKg = newWholesalePerKg;
    }

    // Recalculate pack variants proportionally from approved ₹/kg
    if (Array.isArray(product.variants)) {
      for (const v of product.variants) {
        if (v.weightKg > 0) {
          v.price = Math.max(10, Math.round(newPricePerKg * v.weightKg));
          if (product.mrpPerKg > newPricePerKg) {
            v.compareAtPrice = Math.round(product.mrpPerKg * v.weightKg);
          }
        }
      }
    }
    syncProductTotalStock(product);
    product.updatedAt = now();

    const historyEntry = {
      id: uid(),
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      oldPricePerKg,
      newPricePerKg,
      reason,
      approvedBy: req.user.email,
      createdAt: now()
    };
    storeManager.store.marketPriceHistory.unshift(historyEntry);

    storeManager.recordAudit({
      actor: req.user,
      action: 'market_price.approve',
      entityType: 'product',
      entityId: product.id,
      summary: `Approved ₹${newPricePerKg}/kg (was ₹${oldPricePerKg}/kg) for ${product.name}`
    });
    await storeManager.save();
    res.json({ message: 'Selling price approved and pack variants recalculated.', product, historyEntry });
  }));

  return router;
}

module.exports = { createMarketRouter };
