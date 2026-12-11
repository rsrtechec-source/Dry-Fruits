const express = require('express');
const { MARKET_FRESHNESS, uid, now, clean, asNumber, money } = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth, requireStaff, requireAdmin } = require('../middleware/auth');
const { AppError, asyncRoute } = require('../middleware/security');
const { syncProductTotalStock } = require('../services/orders');

function summariseMarketStats(entries) {
  if (!entries.length) return null;
  const prices = entries.map(e => Number(e.pricePerKg || 0)).filter(n => n > 0).sort((a, b) => a - b);
  if (!prices.length) return null;
  const min = prices[0];
  const max = prices[prices.length - 1];
  const avg = money(prices.reduce((s, n) => s + n, 0) / prices.length);
  const mid = Math.floor(prices.length / 2);
  const median = prices.length % 2 === 1 ? prices[mid] : money((prices[mid - 1] + prices[mid]) / 2);
  const latest = entries.reduce((acc, e) => (String(e.collectedAt) > String(acc) ? e.collectedAt : acc), entries[0].collectedAt);
  return { count: prices.length, min, max, avg, median, latestVerifiedAt: latest };
}

function computeFreshness(entry) {
  if (entry.dataFreshness === 'LIVE SOURCE DATA') return 'LIVE SOURCE DATA';
  const ageDays = (Date.now() - new Date(entry.collectedAt).getTime()) / (1000 * 60 * 60 * 24);
  if (Number.isFinite(ageDays) && ageDays > 30) return 'STALE REFERENCE PRICE';
  if (entry.dataFreshness && MARKET_FRESHNESS.includes(entry.dataFreshness)) return entry.dataFreshness;
  return 'MANUALLY ENTERED PRICE';
}

function parseCsvLines(csvText) {
  const lines = String(csvText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
  return lines.slice(1).map(line => {
    const cols = line.split(',').map(c => c.replace(/^"|"$/g, '').trim());
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i] || ''; });
    return obj;
  });
}

function createMarketRouter() {
  const router = express.Router();
  router.use(requireAuth, requireStaff);

  router.get('/', (req, res) => {
    const store = storeManager.store;
    const products = store.products.filter(p => p.active);
    const entries = (store.marketPrices || []).map(e => ({
      ...e,
      dataFreshness: computeFreshness(e),
      pricePer100g: e.pricePer100g || money((e.pricePerKg || 0) / 10)
    }));

    const comparison = products.map(p => {
      const prodEntries = entries.filter(e => e.productId === p.id);
      const retailStats = summariseMarketStats(prodEntries.filter(e => e.priceType === 'retail'));
      const wholesaleStats = summariseMarketStats(prodEntries.filter(e => e.priceType === 'wholesale'));
      const latestAny = retailStats?.latestVerifiedAt || wholesaleStats?.latestVerifiedAt || '';
      const latestEntry = prodEntries[0];
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        categoryId: p.categoryId,
        currentRetailPerKg: p.pricePerKg,
        currentWholesalePerKg: p.wholesalePricePerKg,
        retailStats,
        wholesaleStats,
        freshness: latestEntry ? latestEntry.dataFreshness : 'NO REFERENCE DATA',
        referenceLabel: latestAny
          ? `${latestEntry?.dataFreshness || 'RECENT REFERENCE PRICE'} – Last Verified ${String(latestAny).slice(0, 10)}`
          : 'No verified market reference yet'
      };
    });

    res.json({
      liveFeedConfigured: false,
      freshnessTypes: MARKET_FRESHNESS,
      feedNotice: 'No automated competitor scraping is active. Listings are clearly tagged RECENT REFERENCE PRICE, STALE REFERENCE PRICE, or MANUALLY ENTERED PRICE, and never alter customer selling prices without administrator approval.',
      sources: store.marketPriceSources || [],
      comparison,
      entries: [...entries].sort((a, b) => String(b.collectedAt).localeCompare(String(a.collectedAt))),
      history: [...(store.marketPriceHistory || [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100)
    });
  });

  router.get('/template.csv', (req, res) => {
    const lines = [
      'sku,sourceName,sourceUrl,priceType,variety,grade,origin,packSizeLabel,packWeightKg,mrp,observedPackPrice,availability,dataFreshness',
      'DKY-ALM-CAL,Happilo,https://happilo.com,retail,California Nonpareil,Grade A,USA,500 g,0.5,845,549,In Stock,RECENT REFERENCE PRICE',
      'DKY-CAS-320,Nutraj,https://www.nutraj.com,retail,W320,Grade A,India,500 g,0.5,749,679,In Stock,RECENT REFERENCE PRICE'
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="market-prices-import-template.csv"');
    res.send(lines.join('\r\n'));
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

  function buildMarketEntry(payload, product, actorEmail) {
    const sourceId = clean(payload.sourceId || '', 80);
    const sourceObj = (storeManager.store.marketPriceSources || []).find(s => s.id === sourceId);
    const sourceName = clean(payload.sourceName || sourceObj?.name || '', 100);
    const sourceUrl = clean(payload.sourceUrl || sourceObj?.websiteUrl || '', 240);
    const priceType = payload.priceType === 'wholesale' ? 'wholesale' : 'retail';
    const packWeightKg = asNumber(payload.packWeightKg, 0);
    const observedPackPrice = money(asNumber(payload.observedPackPrice ?? payload.offerPrice ?? payload.retailPrice, 0));
    const mrp = money(asNumber(payload.mrp, 0));
    const variety = clean(payload.variety || product.varietyGrade || '', 80);
    const grade = clean(payload.grade || product.varietyGrade || '', 80);
    const origin = clean(payload.origin || product.origin || '', 80);
    const packSizeLabel = clean(payload.packSizeLabel || `${packWeightKg >= 1 ? packWeightKg + ' kg' : Math.round(packWeightKg * 1000) + ' g'}`, 40);
    const availability = clean(payload.availability || 'In Stock', 40);
    const dataFreshness = MARKET_FRESHNESS.includes(payload.dataFreshness)
      ? payload.dataFreshness
      : 'MANUALLY ENTERED PRICE';

    if (!sourceName || packWeightKg <= 0 || observedPackPrice <= 0) {
      throw new AppError(400, 'Provide source name, positive pack weight (kg) and observed pack price (₹).');
    }

    const pricePerKg = money(observedPackPrice / packWeightKg);
    const pricePer100g = money(pricePerKg / 10);
    const collectedAt = clean(payload.collectedAt || '', 40) || now();

    return {
      id: uid(),
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      variety,
      sourceId: sourceObj?.id || '',
      sourceName,
      sourceUrl,
      priceType,
      grade,
      origin,
      packSizeLabel,
      packWeightKg,
      mrp,
      offerPrice: observedPackPrice,
      observedPackPrice,
      pricePer100g,
      pricePerKg,
      availability,
      dataFreshness,
      status: 'Verified Reference',
      label: `${dataFreshness} – Last Verified ${String(collectedAt).slice(0, 10)}`,
      collectedAt,
      addedBy: actorEmail
    };
  }

  router.post('/entries', asyncRoute(async (req, res) => {
    const product = storeManager.store.products.find(p => p.id === clean(req.body.productId, 80) || p.sku === clean(req.body.sku || '', 40).toUpperCase());
    if (!product) throw new AppError(404, 'Product not found.');

    const entry = buildMarketEntry(req.body, product, req.user.email);
    storeManager.store.marketPrices.unshift(entry);
    storeManager.recordAudit({
      actor: req.user,
      action: 'market_price.add',
      entityType: 'market_price',
      entityId: entry.id,
      summary: `Logged ${entry.priceType} (${entry.dataFreshness}) ₹${entry.pricePerKg}/kg for ${product.name} from ${entry.sourceName}`
    });
    await storeManager.save();
    res.status(201).json(entry);
  }));

  router.post('/import', asyncRoute(async (req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : parseCsvLines(req.body.csvText);
    if (!rows.length || rows.length > 300) {
      throw new AppError(400, 'Provide 1 to 300 market price rows (or valid CSV text) to import.');
    }
    let imported = 0;
    for (const row of rows) {
      const sku = clean(row.sku || '', 40).toUpperCase();
      const product = storeManager.store.products.find(p => p.id === row.productId || p.sku === sku);
      if (!product) continue;
      try {
        const entry = buildMarketEntry(row, product, req.user.email);
        storeManager.store.marketPrices.unshift(entry);
        imported += 1;
      } catch {
        // skip invalid row
      }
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
