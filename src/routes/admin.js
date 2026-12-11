const express = require('express');
const path = require('path');
const fsp = require('fs/promises');
const bcrypt = require('bcryptjs');
const {
  CATEGORIES,
  ENQUIRY_STATUSES,
  REVIEW_STATUSES,
  STAFF_ROLES,
  uid,
  now,
  clean,
  cleanMultiline,
  emailNorm,
  asNumber,
  money,
  isValidEmail,
  isValidPincode,
  adminSafeCustomer,
  getConfig
} = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth, requireStaff, requireAdmin } = require('../middleware/auth');
const { AppError, asyncRoute, detectImageType, safeUploadFilename } = require('../middleware/security');
const { syncProductTotalStock, updateOrderByAdmin } = require('../services/orders');

function csvCell(val) {
  let s = String(val ?? '');
  // Guard against spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function normaliseProductPayload(body, existing = null) {
  const name = clean(body.name !== undefined ? body.name : existing?.name, 120);
  const categoryId = clean(body.categoryId !== undefined ? body.categoryId : existing?.categoryId, 80);
  const price = money(asNumber(body.price !== undefined ? body.price : existing?.price, -1));
  const compareAtPrice = money(asNumber(body.compareAtPrice !== undefined ? body.compareAtPrice : existing?.compareAtPrice, 0));
  const costPrice = money(asNumber(body.costPrice !== undefined ? body.costPrice : existing?.costPrice, 0));
  const taxRate = Math.max(0, Math.min(28, asNumber(body.taxRate !== undefined ? body.taxRate : existing?.taxRate, 0)));
  const stock = Math.floor(asNumber(body.stock !== undefined ? body.stock : existing?.stock, -1));
  const lowStockThreshold = Math.max(0, Math.floor(asNumber(body.lowStockThreshold !== undefined ? body.lowStockThreshold : existing?.lowStockThreshold, 5)));
  const weight = clean(body.weight !== undefined ? body.weight : existing?.weight, 60);
  const sku = clean(body.sku !== undefined ? body.sku : (existing?.sku || `DKY-${uid().slice(0, 6).toUpperCase()}`), 40);
  const barcode = clean(body.barcode !== undefined ? body.barcode : (existing?.barcode || ''), 60);
  const emoji = clean(body.emoji !== undefined ? body.emoji : (existing?.emoji || '🥜'), 8);
  const featured = body.featured !== undefined ? Boolean(body.featured) : Boolean(existing?.featured);
  const newArrival = body.newArrival !== undefined ? Boolean(body.newArrival) : Boolean(existing?.newArrival);
  const bestSeller = body.bestSeller !== undefined ? Boolean(body.bestSeller) : Boolean(existing?.bestSeller);
  const statusInput = clean(body.status !== undefined ? body.status : (existing?.status || 'active'), 20);
  const status = ['active', 'draft', 'archived'].includes(statusInput) ? statusInput : 'active';
  const description = cleanMultiline(body.description !== undefined ? body.description : (existing?.description || ''), 800);
  const ingredients = clean(body.ingredients !== undefined ? body.ingredients : (existing?.ingredients || ''), 400);
  const storageInstructions = clean(body.storageInstructions !== undefined ? body.storageInstructions : (existing?.storageInstructions || ''), 300);
  const allergenInfo = clean(body.allergenInfo !== undefined ? body.allergenInfo : (existing?.allergenInfo || ''), 300);
  const seoTitle = clean(body.seoTitle !== undefined ? body.seoTitle : (existing?.seoTitle || ''), 120);
  const seoDescription = clean(body.seoDescription !== undefined ? body.seoDescription : (existing?.seoDescription || ''), 260);
  const allowHigherSalePrice = Boolean(body.allowHigherSalePrice);

  let tags = existing?.tags || [];
  if (body.tags !== undefined) {
    tags = Array.isArray(body.tags)
      ? body.tags.map(t => clean(t, 40)).filter(Boolean)
      : String(body.tags || '').split(',').map(t => clean(t, 40)).filter(Boolean);
  }

  let images = existing?.images || [];
  if (body.images !== undefined) {
    images = (Array.isArray(body.images) ? body.images : [])
      .map(u => clean(u, 300))
      .filter(u => u.startsWith('/uploads/') || u.startsWith('/catalog/') || u.startsWith('https://') || u.startsWith('http://'))
      .slice(0, 8);
  }

  const cats = storeManager.store?.categories?.length ? storeManager.store.categories : CATEGORIES;
  if (!name || !cats.some(c => c.id === categoryId)) {
    throw new AppError(400, 'Provide a valid product name and category.');
  }
  if (price <= 0 || stock < 0 || compareAtPrice < 0 || costPrice < 0) {
    throw new AppError(400, 'Price must be positive and stock/compare-at/cost prices cannot be negative.');
  }
  if (compareAtPrice > 0 && price > compareAtPrice && !allowHigherSalePrice) {
    throw new AppError(400, 'Sale price cannot exceed regular (compare-at) price without an explicit override.');
  }

  let variants = null;
  if (Array.isArray(body.variants) && body.variants.length) {
    variants = body.variants.map((v, idx) => {
      const vPrice = money(asNumber(v.price, -1));
      const vCompare = money(asNumber(v.compareAtPrice, 0));
      const vStock = Math.floor(asNumber(v.stock, -1));
      const vCost = money(asNumber(v.costPrice, 0));
      const vLabel = clean(v.label, 60);
      if (!vLabel || vPrice <= 0 || vStock < 0 || vCompare < 0 || vCost < 0) {
        throw new AppError(400, `Variant ${idx + 1} must have a valid pack label, positive price and non-negative stock.`);
      }
      if (vCompare > 0 && vPrice > vCompare && !allowHigherSalePrice) {
        throw new AppError(400, `Variant "${vLabel}" price cannot exceed its regular price without an override.`);
      }
      return {
        id: clean(v.id || uid(), 80),
        label: vLabel,
        weightKg: asNumber(v.weightKg, 0.25),
        sku: clean(v.sku || `${sku}-${idx + 1}`, 40),
        price: vPrice,
        compareAtPrice: vCompare,
        costPrice: vCost,
        stock: vStock,
        lowStockThreshold: Math.max(0, Math.floor(asNumber(v.lowStockThreshold, lowStockThreshold)))
      };
    });
  } else if (existing?.variants?.length && body.variants === undefined) {
    // Update primary variant to stay consistent with top-level price/stock/weight edits
    variants = existing.variants.map((v, idx) => idx === 0
      ? { ...v, label: weight || v.label, sku: sku || v.sku, price, compareAtPrice, costPrice, stock, lowStockThreshold }
      : v
    );
  } else {
    variants = [{
      id: `${existing?.id || uid()}-v1`,
      label: weight || 'Standard',
      sku,
      price,
      compareAtPrice,
      costPrice,
      stock,
      lowStockThreshold
    }];
  }

  const product = {
    sku,
    barcode,
    name,
    categoryId,
    brand: clean(body.brand !== undefined ? body.brand : (existing?.brand || 'Dakshayini Dry Fruits'), 80),
    origin: clean(body.origin !== undefined ? body.origin : (existing?.origin || ''), 80),
    varietyGrade: clean(body.varietyGrade !== undefined ? body.varietyGrade : (existing?.varietyGrade || ''), 80),
    qualityClass: clean(body.qualityClass !== undefined ? body.qualityClass : (existing?.qualityClass || ''), 80),
    pricePerKg: money(asNumber(body.pricePerKg !== undefined ? body.pricePerKg : existing?.pricePerKg, price)),
    mrpPerKg: money(asNumber(body.mrpPerKg !== undefined ? body.mrpPerKg : existing?.mrpPerKg, compareAtPrice)),
    wholesalePricePerKg: money(asNumber(body.wholesalePricePerKg !== undefined ? body.wholesalePricePerKg : existing?.wholesalePricePerKg, 0)),
    costPricePerKg: money(asNumber(body.costPricePerKg !== undefined ? body.costPricePerKg : existing?.costPricePerKg, costPrice)),
    minOrderQuantityKg: Math.max(1, asNumber(body.minOrderQuantityKg !== undefined ? body.minOrderQuantityKg : existing?.minOrderQuantityKg, 5)),
    price,
    compareAtPrice,
    costPrice,
    taxRate,
    weight: weight || variants[0].label,
    stock,
    lowStockThreshold,
    emoji: '',
    images,
    media: Array.isArray(body.media) ? body.media : (existing?.media || []),
    imageStatus: images.length > 0 ? 'READY' : 'IMAGE_REQUIRED',
    featured,
    newArrival,
    bestSeller,
    tags,
    highlights: Array.isArray(body.highlights) ? body.highlights.map(h => clean(h, 200)).filter(Boolean) : (existing?.highlights || []),
    description,
    ingredients,
    storageInstructions,
    allergenInfo,
    bestBefore: clean(body.bestBefore !== undefined ? body.bestBefore : (existing?.bestBefore || ''), 160),
    nutritionalInfo: clean(body.nutritionalInfo !== undefined ? body.nutritionalInfo : (existing?.nutritionalInfo || ''), 300),
    seoTitle,
    seoDescription,
    variants,
    status,
    active: status !== 'archived',
    isSampleData: body.isSampleData !== undefined ? Boolean(body.isSampleData) : false
  };
  syncProductTotalStock(product);
  return product;
}

function buildConfigurationChecklist(store) {
  const s = store.settings;
  const cfg = getConfig();
  const gaps = [];
  if (!s.verifiedFlags?.contactVerified || String(s.phone).includes('000000') || String(s.email).endsWith('@example.com')) {
    gaps.push({ key: 'contact', label: 'Verified phone, email & WhatsApp number' });
  }
  if (!s.verifiedFlags?.addressVerified || String(s.address).toLowerCase().includes('add the verified')) {
    gaps.push({ key: 'address', label: 'Verified store address & locations' });
  }
  if (!s.verifiedFlags?.catalogueVerified || store.products.some(p => p.active && p.isSampleData)) {
    gaps.push({ key: 'catalogue', label: 'Replace sample starter products with verified owner catalogue' });
  }
  if (!s.verifiedFlags?.policiesVerified) {
    gaps.push({ key: 'policies', label: 'Owner-approved Shipping, Returns, Cancellation, Privacy & Terms policies' });
  }
  if (!s.upiId && !(cfg.razorpayKeyId && cfg.razorpayKeySecret)) {
    gaps.push({ key: 'payments', label: 'Configure UPI ID and/or Razorpay API keys for online payments' });
  }
  if (!s.gstNumber && s.taxEnabled) {
    gaps.push({ key: 'tax', label: 'Seller legal name & GSTIN for tax invoices' });
  }
  return gaps;
}

function createAdminRouter() {
  const router = express.Router();
  router.use(requireAuth, requireStaff);

  router.get('/overview', (req, res) => {
    const store = storeManager.store;
    const period = clean(req.query.period || 'all', 20);
    const nowMs = Date.now();
    const cutoffMs = period === 'day'
      ? nowMs - 24 * 60 * 60 * 1000
      : period === 'week'
        ? nowMs - 7 * 24 * 60 * 60 * 1000
        : period === 'month'
          ? nowMs - 30 * 24 * 60 * 60 * 1000
          : 0;

    const ordersInPeriod = store.orders.filter(o => !cutoffMs || new Date(o.createdAt).getTime() >= cutoffMs);
    const validSalesOrders = ordersInPeriod.filter(o => !['Cancelled', 'Refunded'].includes(o.status));
    const grossSales = money(validSalesOrders.reduce((sum, o) => sum + o.total, 0));
    const averageOrderValue = validSalesOrders.length ? money(grossSales / validSalesOrders.length) : 0;

    const todayStr = now().slice(0, 10);
    const monthStr = now().slice(0, 7);
    const allValidOrders = store.orders.filter(o => !['Cancelled', 'Refunded'].includes(o.status));
    const todaySales = money(allValidOrders.filter(o => String(o.createdAt).startsWith(todayStr)).reduce((s, o) => s + o.total, 0));
    const monthlySales = money(allValidOrders.filter(o => String(o.createdAt).startsWith(monthStr)).reduce((s, o) => s + o.total, 0));

    // Category-wise & product-wise sales + estimated gross profit from recorded costPrice
    const storeCats = store.categories?.length ? store.categories : CATEGORIES;
    const catRevenue = Object.fromEntries(storeCats.map(c => [c.id, 0]));
    const prodSalesMap = new Map();
    let recordedCostTotal = 0;
    let coveredRevenue = 0;
    for (const o of validSalesOrders) {
      for (const item of o.items || []) {
        const prod = store.products.find(p => p.id === item.productId);
        if (prod) {
          catRevenue[prod.categoryId] = money((catRevenue[prod.categoryId] || 0) + item.lineTotal);
          const v = prod.variants?.find(x => x.id === item.variantId);
          const unitCost = asNumber(v?.costPrice, asNumber(prod.costPrice, 0));
          if (unitCost > 0) {
            recordedCostTotal += unitCost * item.quantity;
            coveredRevenue += item.lineTotal;
          }
        }
        const cur = prodSalesMap.get(item.productId) || { name: item.name, units: 0, revenue: 0 };
        cur.units += item.quantity;
        cur.revenue = money(cur.revenue + item.lineTotal);
        prodSalesMap.set(item.productId, cur);
      }
    }

    const activeProducts = store.products.filter(p => p.active && p.status !== 'archived');
    const outOfStock = activeProducts.filter(p => p.stock <= 0);
    const lowStock = activeProducts.filter(p => p.stock > 0 && p.stock <= (p.lowStockThreshold ?? 5));
    const recentOrders = [...store.orders]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 10);

    res.json({
      period,
      metrics: {
        products: activeProducts.filter(p => p.status === 'active').length,
        customers: store.users.filter(u => ['customer', 'wholesale'].includes(u.role)).length,
        wholesaleBuyers: store.users.filter(u => u.role === 'wholesale').length,
        orders: ordersInPeriod.length,
        grossSales,
        todaySales,
        monthlySales,
        averageOrderValue,
        pendingOrders: store.orders.filter(o => !['Delivered', 'Cancelled', 'Refunded'].includes(o.status)).length,
        completedOrders: store.orders.filter(o => o.status === 'Delivered').length,
        lowStockCount: lowStock.length,
        outOfStockCount: outOfStock.length,
        newEnquiries: store.enquiries.filter(e => e.status === 'New').length + store.messages.filter(m => m.status === 'New').length,
        quotationsCount: (store.quotations || []).length,
        pendingReviews: store.reviews.filter(r => r.status === 'Pending').length,
        estimatedMarginOnCostedItems: coveredRevenue > 0 ? money(coveredRevenue - recordedCostTotal) : 0,
        costedRevenueCoverage: money(coveredRevenue)
      },
      categorySales: storeCats.map(c => ({ id: c.id, name: c.name, revenue: catRevenue[c.id] || 0 })),
      topProducts: [...prodSalesMap.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 8),
      lowStock: [...outOfStock, ...lowStock],
      recentOrders,
      recentAudit: store.auditLogs.slice(0, 8),
      toBeConfigured: buildConfigurationChecklist(store)
    });
  });

  // Products CRUD
  router.get('/products', (req, res) => {
    res.json(storeManager.store.products);
  });

  router.post('/products', asyncRoute(async (req, res) => {
    const normalised = normaliseProductPayload(req.body);
    const created = {
      id: uid(),
      ...normalised,
      createdAt: now(),
      updatedAt: now()
    };
    storeManager.store.products.push(created);
    if (created.stock > 0) {
      storeManager.recordStockMovement({
        productId: created.id,
        variantId: created.variants[0]?.id || '',
        productName: created.name,
        variantLabel: created.weight,
        delta: created.stock,
        previousStock: 0,
        newStock: created.stock,
        reason: 'Initial Stock',
        actor: req.user
      });
    }
    storeManager.recordAudit({
      actor: req.user,
      action: 'product.create',
      entityType: 'product',
      entityId: created.id,
      summary: `Created product ${created.name} (SKU ${created.sku})`
    });
    await storeManager.save();
    res.status(201).json(created);
  }));

  router.patch('/products/:id', asyncRoute(async (req, res) => {
    const product = storeManager.store.products.find(p => p.id === req.params.id);
    if (!product) throw new AppError(404, 'Product not found.');
    const prevStock = product.stock;
    const updated = normaliseProductPayload(req.body, product);
    Object.assign(product, updated, { updatedAt: now() });
    if (product.stock !== prevStock) {
      storeManager.recordStockMovement({
        productId: product.id,
        variantId: product.variants[0]?.id || '',
        productName: product.name,
        variantLabel: product.weight,
        delta: product.stock - prevStock,
        previousStock: prevStock,
        newStock: product.stock,
        reason: 'Product Edit',
        actor: req.user
      });
    }
    storeManager.recordAudit({
      actor: req.user,
      action: 'product.update',
      entityType: 'product',
      entityId: product.id,
      summary: `Updated product ${product.name}`
    });
    await storeManager.save();
    res.json(product);
  }));

  router.get('/products/template.csv', (req, res) => {
    const lines = [
      'sku,name,categoryId,origin,varietyGrade,qualityClass,pricePerKg,mrpPerKg,wholesalePricePerKg,minOrderQuantityKg,taxRate,description',
      'DKY-ALM-NEW,California Almonds,nuts-dry-fruits,USA,Nonpareil 23/25,Grade A,920,1080,780,5,5,Whole California almonds packed in food-grade pouches.'
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="products-import-template.csv"');
    res.send(lines.join('\r\n'));
  });

  // Category Management
  router.get('/categories', (req, res) => {
    res.json(storeManager.store.categories || CATEGORIES);
  });

  router.post('/categories', requireAdmin, asyncRoute(async (req, res) => {
    const name = clean(req.body.name, 80);
    const id = clean(req.body.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), 60);
    const code = clean(req.body.code || name.slice(0, 3).toUpperCase(), 6);
    const description = clean(req.body.description || '', 200);
    if (!name || !id) throw new AppError(400, 'Category name and slug ID are required.');
    const list = storeManager.store.categories || CATEGORIES;
    if (list.some(c => c.id === id)) throw new AppError(409, 'A category with this ID already exists.');
    const created = { id, name, code, icon: code, imageUrl: clean(req.body.imageUrl || '', 300), altText: clean(req.body.altText || name, 120), description, active: true };
    storeManager.store.categories.push(created);
    storeManager.recordAudit({ actor: req.user, action: 'category.create', entityType: 'category', entityId: id, summary: `Created category ${name}` });
    await storeManager.save();
    res.status(201).json(created);
  }));

  router.patch('/categories/:id', requireAdmin, asyncRoute(async (req, res) => {
    const cat = (storeManager.store.categories || []).find(c => c.id === req.params.id);
    if (!cat) throw new AppError(404, 'Category not found.');
    if (req.body.name !== undefined) cat.name = clean(req.body.name, 80);
    if (req.body.code !== undefined) { cat.code = clean(req.body.code, 6); cat.icon = cat.code; }
    if (req.body.description !== undefined) cat.description = clean(req.body.description, 200);
    if (req.body.imageUrl !== undefined) cat.imageUrl = clean(req.body.imageUrl, 300);
    if (req.body.altText !== undefined) cat.altText = clean(req.body.altText, 120);
    if (req.body.active !== undefined) cat.active = Boolean(req.body.active);
    storeManager.recordAudit({ actor: req.user, action: 'category.update', entityType: 'category', entityId: cat.id, summary: `Updated category ${cat.name}` });
    await storeManager.save();
    res.json(cat);
  }));

  router.delete('/categories/:id', requireAdmin, asyncRoute(async (req, res) => {
    const idx = (storeManager.store.categories || []).findIndex(c => c.id === req.params.id);
    if (idx === -1) throw new AppError(404, 'Category not found.');
    const hasProducts = storeManager.store.products.some(p => p.active && p.categoryId === req.params.id);
    if (hasProducts) throw new AppError(400, 'Reassign or archive active products in this category before deleting it.');
    const [removed] = storeManager.store.categories.splice(idx, 1);
    storeManager.recordAudit({ actor: req.user, action: 'category.delete', entityType: 'category', entityId: removed.id, summary: `Deleted category ${removed.name}` });
    await storeManager.save();
    res.json({ message: 'Category deleted.' });
  }));

  router.delete('/products/:id', requireAdmin, asyncRoute(async (req, res) => {
    const product = storeManager.store.products.find(p => p.id === req.params.id);
    if (!product) throw new AppError(404, 'Product not found.');
    product.active = false;
    product.status = 'archived';
    product.updatedAt = now();
    storeManager.recordAudit({
      actor: req.user,
      action: 'product.archive',
      entityType: 'product',
      entityId: product.id,
      summary: `Archived product ${product.name}`
    });
    await storeManager.save();
    res.json({ message: 'Product archived.' });
  }));

  router.post('/products/:id/restore', asyncRoute(async (req, res) => {
    const product = storeManager.store.products.find(p => p.id === req.params.id);
    if (!product) throw new AppError(404, 'Product not found.');
    product.active = true;
    product.status = 'active';
    product.updatedAt = now();
    storeManager.recordAudit({
      actor: req.user,
      action: 'product.restore',
      entityType: 'product',
      entityId: product.id,
      summary: `Restored product ${product.name}`
    });
    await storeManager.save();
    res.json(product);
  }));

  router.get('/products/template.csv', (req, res) => {
    const lines = [
      'sku,name,categoryId,origin,varietyGrade,qualityClass,pricePerKg,mrpPerKg,wholesalePricePerKg,minOrderQuantityKg,taxRate,description',
      'DKY-ALM-NEW,California Almonds,nuts-dry-fruits,USA,Nonpareil 23/25,Grade A,920,1080,780,5,5,Whole California almonds packed in food-grade pouches.'
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="products-import-template.csv"');
    res.send(lines.join('\r\n'));
  });

  // Category Management
  router.get('/categories', (req, res) => {
    res.json(storeManager.store.categories || CATEGORIES);
  });

  router.post('/categories', requireAdmin, asyncRoute(async (req, res) => {
    const name = clean(req.body.name, 80);
    const id = clean(req.body.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), 60);
    const code = clean(req.body.code || name.slice(0, 3).toUpperCase(), 6);
    const description = clean(req.body.description || '', 200);
    if (!name || !id) throw new AppError(400, 'Category name and slug ID are required.');
    const list = storeManager.store.categories || CATEGORIES;
    if (list.some(c => c.id === id)) throw new AppError(409, 'A category with this ID already exists.');
    const created = { id, name, code, icon: code, imageUrl: clean(req.body.imageUrl || '', 300), altText: clean(req.body.altText || name, 120), description, active: true };
    storeManager.store.categories.push(created);
    storeManager.recordAudit({ actor: req.user, action: 'category.create', entityType: 'category', entityId: id, summary: `Created category ${name}` });
    await storeManager.save();
    res.status(201).json(created);
  }));

  router.patch('/categories/:id', requireAdmin, asyncRoute(async (req, res) => {
    const cat = (storeManager.store.categories || []).find(c => c.id === req.params.id);
    if (!cat) throw new AppError(404, 'Category not found.');
    if (req.body.name !== undefined) cat.name = clean(req.body.name, 80);
    if (req.body.code !== undefined) { cat.code = clean(req.body.code, 6); cat.icon = cat.code; }
    if (req.body.description !== undefined) cat.description = clean(req.body.description, 200);
    if (req.body.imageUrl !== undefined) cat.imageUrl = clean(req.body.imageUrl, 300);
    if (req.body.altText !== undefined) cat.altText = clean(req.body.altText, 120);
    if (req.body.active !== undefined) cat.active = Boolean(req.body.active);
    storeManager.recordAudit({ actor: req.user, action: 'category.update', entityType: 'category', entityId: cat.id, summary: `Updated category ${cat.name}` });
    await storeManager.save();
    res.json(cat);
  }));

  router.delete('/categories/:id', requireAdmin, asyncRoute(async (req, res) => {
    const idx = (storeManager.store.categories || []).findIndex(c => c.id === req.params.id);
    if (idx === -1) throw new AppError(404, 'Category not found.');
    const hasProducts = storeManager.store.products.some(p => p.active && p.categoryId === req.params.id);
    if (hasProducts) throw new AppError(400, 'Reassign or archive active products in this category before deleting it.');
    const [removed] = storeManager.store.categories.splice(idx, 1);
    storeManager.recordAudit({ actor: req.user, action: 'category.delete', entityType: 'category', entityId: removed.id, summary: `Deleted category ${removed.name}` });
    await storeManager.save();
    res.json({ message: 'Category deleted.' });
  }));

  // Safe image upload (base64 dataUrl or raw binary with magic-byte validation)
  router.post('/uploads', asyncRoute(async (req, res) => {
    const cfg = getConfig();
    let buffer = null;
    if (Buffer.isBuffer(req.body)) {
      buffer = req.body;
    } else if (req.body && typeof req.body.dataUrl === 'string') {
      const match = req.body.dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        throw new AppError(400, 'Upload must be a valid JPEG, PNG, or WEBP image.');
      }
      buffer = Buffer.from(match[2], 'base64');
    } else {
      throw new AppError(400, 'No image data supplied.');
    }

    if (buffer.length > 2 * 1024 * 1024) {
      throw new AppError(400, 'Image exceeds the 2 MB size limit.');
    }
    const detected = detectImageType(buffer);
    if (!detected) {
      throw new AppError(400, 'Invalid image file signature. Only JPEG, PNG, and WEBP are permitted.');
    }

    await fsp.mkdir(cfg.uploadsDir, { recursive: true });
    const filename = safeUploadFilename(detected.ext);
    await fsp.writeFile(path.join(cfg.uploadsDir, filename), buffer);

    storeManager.recordAudit({
      actor: req.user,
      action: 'media.upload',
      entityType: 'upload',
      entityId: filename,
      summary: `Uploaded ${detected.mime} (${buffer.length} bytes)`
    });
    await storeManager.save();
    res.status(201).json({ url: `/uploads/${filename}`, mime: detected.mime, size: buffer.length });
  }));

  // Inventory adjustments & ledger
  router.get('/inventory/movements', (req, res) => {
    const productId = clean(req.query.productId || '', 80);
    const list = productId
      ? storeManager.store.inventoryMovements.filter(m => m.productId === productId)
      : storeManager.store.inventoryMovements;
    res.json(list.slice(0, 200));
  });

  router.post('/inventory/adjust', asyncRoute(async (req, res) => {
    const productId = clean(req.body.productId, 80);
    const variantId = clean(req.body.variantId || '', 80);
    const delta = Math.floor(asNumber(req.body.delta, 0));
    const reason = clean(req.body.reason, 60);
    const note = clean(req.body.note || '', 240);

    const validReasons = ['Restock', 'Correction', 'Damaged', 'Expired', 'Return'];
    if (!validReasons.includes(reason)) {
      throw new AppError(400, 'Select a valid inventory adjustment reason.');
    }
    if (!delta) {
      throw new AppError(400, 'Stock adjustment delta must be non-zero.');
    }

    const product = storeManager.store.products.find(p => p.id === productId);
    if (!product) throw new AppError(404, 'Product not found.');

    const variant = (variantId ? product.variants?.find(v => v.id === variantId) : product.variants?.[0]) || null;
    if (variant) {
      const prev = variant.stock;
      if (prev + delta < 0) {
        throw new AppError(400, `Cannot reduce stock below 0 (current stock: ${prev}).`);
      }
      variant.stock += delta;
      syncProductTotalStock(product);
      product.updatedAt = now();
      storeManager.recordStockMovement({
        productId: product.id,
        variantId: variant.id,
        productName: product.name,
        variantLabel: variant.label,
        delta,
        previousStock: prev,
        newStock: variant.stock,
        reason,
        note,
        actor: req.user
      });
    } else {
      const prev = product.stock;
      if (prev + delta < 0) {
        throw new AppError(400, `Cannot reduce stock below 0 (current stock: ${prev}).`);
      }
      product.stock += delta;
      product.updatedAt = now();
      storeManager.recordStockMovement({
        productId: product.id,
        variantId: '',
        productName: product.name,
        variantLabel: product.weight,
        delta,
        previousStock: prev,
        newStock: product.stock,
        reason,
        note,
        actor: req.user
      });
    }

    storeManager.recordAudit({
      actor: req.user,
      action: 'inventory.adjust',
      entityType: 'product',
      entityId: product.id,
      summary: `${reason}: ${delta > 0 ? '+' : ''}${delta} on ${product.name}`
    });
    await storeManager.save();
    res.json(product);
  }));

  router.get('/products/template.csv', (req, res) => {
    const lines = [
      'sku,name,categoryId,origin,varietyGrade,qualityClass,pricePerKg,mrpPerKg,wholesalePricePerKg,minOrderQuantityKg,taxRate,description',
      'DKY-ALM-NEW,California Almonds,nuts-dry-fruits,USA,Nonpareil 23/25,Grade A,920,1080,780,5,5,Whole California almonds packed in food-grade pouches.'
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="products-import-template.csv"');
    res.send(lines.join('\r\n'));
  });

  // Category Management
  router.get('/categories', (req, res) => {
    res.json(storeManager.store.categories || CATEGORIES);
  });

  router.post('/categories', requireAdmin, asyncRoute(async (req, res) => {
    const name = clean(req.body.name, 80);
    const id = clean(req.body.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), 60);
    const code = clean(req.body.code || name.slice(0, 3).toUpperCase(), 6);
    const description = clean(req.body.description || '', 200);
    if (!name || !id) throw new AppError(400, 'Category name and slug ID are required.');
    const list = storeManager.store.categories || CATEGORIES;
    if (list.some(c => c.id === id)) throw new AppError(409, 'A category with this ID already exists.');
    const created = { id, name, code, icon: code, imageUrl: clean(req.body.imageUrl || '', 300), altText: clean(req.body.altText || name, 120), description, active: true };
    storeManager.store.categories.push(created);
    storeManager.recordAudit({ actor: req.user, action: 'category.create', entityType: 'category', entityId: id, summary: `Created category ${name}` });
    await storeManager.save();
    res.status(201).json(created);
  }));

  router.patch('/categories/:id', requireAdmin, asyncRoute(async (req, res) => {
    const cat = (storeManager.store.categories || []).find(c => c.id === req.params.id);
    if (!cat) throw new AppError(404, 'Category not found.');
    if (req.body.name !== undefined) cat.name = clean(req.body.name, 80);
    if (req.body.code !== undefined) { cat.code = clean(req.body.code, 6); cat.icon = cat.code; }
    if (req.body.description !== undefined) cat.description = clean(req.body.description, 200);
    if (req.body.imageUrl !== undefined) cat.imageUrl = clean(req.body.imageUrl, 300);
    if (req.body.altText !== undefined) cat.altText = clean(req.body.altText, 120);
    if (req.body.active !== undefined) cat.active = Boolean(req.body.active);
    storeManager.recordAudit({ actor: req.user, action: 'category.update', entityType: 'category', entityId: cat.id, summary: `Updated category ${cat.name}` });
    await storeManager.save();
    res.json(cat);
  }));

  router.delete('/categories/:id', requireAdmin, asyncRoute(async (req, res) => {
    const idx = (storeManager.store.categories || []).findIndex(c => c.id === req.params.id);
    if (idx === -1) throw new AppError(404, 'Category not found.');
    const hasProducts = storeManager.store.products.some(p => p.active && p.categoryId === req.params.id);
    if (hasProducts) throw new AppError(400, 'Reassign or archive active products in this category before deleting it.');
    const [removed] = storeManager.store.categories.splice(idx, 1);
    storeManager.recordAudit({ actor: req.user, action: 'category.delete', entityType: 'category', entityId: removed.id, summary: `Deleted category ${removed.name}` });
    await storeManager.save();
    res.json({ message: 'Category deleted.' });
  }));

  // Orders management
  router.get('/orders', (req, res) => {
    const search = clean(req.query.search || '', 100).toLowerCase();
    const status = clean(req.query.status || '', 30);
    const paymentStatus = clean(req.query.paymentStatus || '', 30);

    const orders = storeManager.store.orders
      .filter(o => {
        if (status && o.status !== status) return false;
        if (paymentStatus && o.paymentStatus !== paymentStatus) return false;
        if (search) {
          const hay = `${o.orderNumber} ${o.customer?.name || ''} ${o.customer?.email || ''} ${o.customer?.phone || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json(orders);
  });

  router.get('/orders/:id', (req, res) => {
    const order = storeManager.store.orders.find(o => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    res.json(order);
  });

  router.patch('/orders/:id', asyncRoute(async (req, res) => {
    const order = storeManager.store.orders.find(o => o.id === req.params.id);
    if (!order) throw new AppError(404, 'Order not found.');
    const updated = await updateOrderByAdmin({ order, body: req.body, actor: req.user });
    res.json(updated);
  }));

  // Coupons management
  router.get('/coupons', (req, res) => {
    res.json(storeManager.store.coupons);
  });

  router.post('/coupons', asyncRoute(async (req, res) => {
    const code = clean(req.body.code, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const type = req.body.type === 'flat' ? 'flat' : 'percent';
    const value = money(asNumber(req.body.value, 0));
    const minOrderAmount = money(asNumber(req.body.minOrderAmount, 0));
    const maxDiscount = money(asNumber(req.body.maxDiscount, 0));
    const usageLimit = Math.max(0, Math.floor(asNumber(req.body.usageLimit, 0)));
    const expiresAt = clean(req.body.expiresAt || '', 40);

    if (!code || code.length < 3 || value <= 0) {
      throw new AppError(400, 'Provide a valid coupon code (min 3 chars) and positive discount value.');
    }
    if (type === 'percent' && value > 90) {
      throw new AppError(400, 'Percentage discount cannot exceed 90%.');
    }
    if (storeManager.store.coupons.some(c => c.code === code)) {
      throw new AppError(409, 'A coupon with this code already exists.');
    }

    const coupon = {
      id: uid(),
      code,
      type,
      value,
      minOrderAmount,
      maxDiscount,
      usageLimit,
      usedCount: 0,
      expiresAt,
      active: req.body.active !== false,
      createdAt: now()
    };
    storeManager.store.coupons.push(coupon);
    storeManager.recordAudit({
      actor: req.user,
      action: 'coupon.create',
      entityType: 'coupon',
      entityId: coupon.id,
      summary: `Created coupon ${coupon.code}`
    });
    await storeManager.save();
    res.status(201).json(coupon);
  }));

  router.patch('/coupons/:id', asyncRoute(async (req, res) => {
    const coupon = storeManager.store.coupons.find(c => c.id === req.params.id);
    if (!coupon) throw new AppError(404, 'Coupon not found.');
    if (req.body.active !== undefined) coupon.active = Boolean(req.body.active);
    if (req.body.usageLimit !== undefined) coupon.usageLimit = Math.max(0, Math.floor(asNumber(req.body.usageLimit, 0)));
    if (req.body.expiresAt !== undefined) coupon.expiresAt = clean(req.body.expiresAt, 40);
    await storeManager.save();
    res.json(coupon);
  }));

  router.delete('/coupons/:id', requireAdmin, asyncRoute(async (req, res) => {
    const idx = storeManager.store.coupons.findIndex(c => c.id === req.params.id);
    if (idx === -1) throw new AppError(404, 'Coupon not found.');
    const removed = storeManager.store.coupons.splice(idx, 1)[0];
    storeManager.recordAudit({
      actor: req.user,
      action: 'coupon.delete',
      entityType: 'coupon',
      entityId: removed.id,
      summary: `Deleted coupon ${removed.code}`
    });
    await storeManager.save();
    res.json({ message: 'Coupon deleted.' });
  }));

  // Customers & Wholesale buyers (no passwordHash or tokens ever returned)
  router.get('/customers', (req, res) => {
    const search = clean(req.query.search || '', 100).toLowerCase();
    const roleFilter = clean(req.query.role || '', 20);
    const customers = storeManager.store.users
      .filter(u => ['customer', 'wholesale'].includes(u.role))
      .filter(u => !roleFilter || u.role === roleFilter)
      .filter(u => !search || `${u.name} ${u.email} ${u.phone || ''} ${u.businessProfile?.companyName || ''}`.toLowerCase().includes(search))
      .map(u => {
        const orders = storeManager.store.orders.filter(o => o.userId === u.id);
        return {
          ...adminSafeCustomer(u),
          orderCount: orders.length,
          totalSpent: money(orders.filter(o => !['Cancelled', 'Refunded'].includes(o.status)).reduce((s, o) => s + o.total, 0))
        };
      });
    res.json(customers);
  });

  router.get('/customers/:id', (req, res) => {
    const user = storeManager.store.users.find(u => u.id === req.params.id && ['customer', 'wholesale'].includes(u.role));
    if (!user) return res.status(404).json({ error: 'Customer not found.' });
    const orders = storeManager.store.orders
      .filter(o => o.userId === user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ customer: adminSafeCustomer(user), orders });
  });

  router.patch('/customers/:id/notes', asyncRoute(async (req, res) => {
    const user = storeManager.store.users.find(u => u.id === req.params.id && ['customer', 'wholesale'].includes(u.role));
    if (!user) throw new AppError(404, 'Customer not found.');
    user.supportNotes = cleanMultiline(req.body.supportNotes || '', 1000);
    user.updatedAt = now();
    await storeManager.save();
    res.json(adminSafeCustomer(user));
  }));

  router.get('/notifications', (req, res) => {
    res.json((storeManager.store.notifications || []).slice(0, 100));
  });

  // Enquiries, Contact Messages, Reviews, Newsletter
  router.get('/enquiries', (req, res) => {
    res.json({
      enquiries: [...storeManager.store.enquiries].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      messages: [...storeManager.store.messages].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    });
  });

  router.patch('/enquiries/:id', asyncRoute(async (req, res) => {
    const record = [...storeManager.store.enquiries, ...storeManager.store.messages].find(x => x.id === req.params.id);
    if (!record) throw new AppError(404, 'Enquiry not found.');
    if (req.body.status && ENQUIRY_STATUSES.includes(req.body.status)) {
      record.status = req.body.status;
    }
    if (req.body.internalNotes !== undefined) {
      record.internalNotes = cleanMultiline(req.body.internalNotes, 600);
    }
    record.updatedAt = now();
    await storeManager.save();
    res.json(record);
  }));

  router.get('/reviews', (req, res) => {
    res.json([...storeManager.store.reviews].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
  });

  router.patch('/reviews/:id', asyncRoute(async (req, res) => {
    const review = storeManager.store.reviews.find(r => r.id === req.params.id);
    if (!review) throw new AppError(404, 'Review not found.');
    if (!REVIEW_STATUSES.includes(req.body.status)) {
      throw new AppError(400, 'Invalid review status.');
    }
    review.status = req.body.status;
    review.moderatedBy = req.user.email;
    review.moderatedAt = now();
    storeManager.recordAudit({
      actor: req.user,
      action: 'review.moderate',
      entityType: 'review',
      entityId: review.id,
      summary: `Marked review on ${review.productName} as ${review.status}`
    });
    await storeManager.save();
    res.json(review);
  }));

  router.get('/newsletter', (req, res) => {
    res.json(storeManager.store.newsletter);
  });

  // Staff access & Audit logs (admin / owner only)
  router.get('/staff', requireAdmin, (req, res) => {
    const staff = storeManager.store.users
      .filter(u => STAFF_ROLES.includes(u.role))
      .map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        active: u.active !== false,
        createdAt: u.createdAt
      }));
    res.json(staff);
  });

  router.post('/staff', requireAdmin, asyncRoute(async (req, res) => {
    const name = clean(req.body.name, 80);
    const email = emailNorm(req.body.email);
    const role = STAFF_ROLES.includes(req.body.role) ? req.body.role : 'staff';
    const password = String(req.body.password || '');

    if (name.length < 2 || !isValidEmail(email) || password.length < 10) {
      throw new AppError(400, 'Provide name, valid email and a password of at least 10 characters.');
    }
    if (role === 'owner' && req.user.role !== 'owner') {
      throw new AppError(403, 'Only an owner can assign the owner role.');
    }
    if (storeManager.store.users.some(u => u.email === email)) {
      throw new AppError(409, 'An account with this email already exists.');
    }

    const member = {
      id: uid(),
      name,
      email,
      phone: '',
      passwordHash: await bcrypt.hash(password, 12),
      role,
      active: true,
      tokenVersion: 1,
      addresses: [],
      supportNotes: '',
      createdAt: now(),
      updatedAt: now()
    };
    storeManager.store.users.push(member);
    storeManager.recordAudit({
      actor: req.user,
      action: 'staff.create',
      entityType: 'user',
      entityId: member.id,
      summary: `Added ${role} account ${member.email}`
    });
    await storeManager.save();
    res.status(201).json({ id: member.id, name: member.name, email: member.email, role: member.role, active: true, createdAt: member.createdAt });
  }));

  router.patch('/staff/:id', requireAdmin, asyncRoute(async (req, res) => {
    const member = storeManager.store.users.find(u => u.id === req.params.id && STAFF_ROLES.includes(u.role));
    if (!member) throw new AppError(404, 'Staff member not found.');
    if (member.id === req.user.id) {
      throw new AppError(400, 'You cannot deactivate or change your own role.');
    }
    if (req.body.role !== undefined && STAFF_ROLES.includes(req.body.role)) {
      if (req.body.role === 'owner' && req.user.role !== 'owner') {
        throw new AppError(403, 'Only an owner can assign the owner role.');
      }
      member.role = req.body.role;
    }
    if (req.body.active !== undefined) {
      member.active = Boolean(req.body.active);
      member.tokenVersion = (member.tokenVersion || 1) + 1;
    }
    member.updatedAt = now();
    storeManager.recordAudit({
      actor: req.user,
      action: 'staff.update',
      entityType: 'user',
      entityId: member.id,
      summary: `Updated ${member.email}: role=${member.role}, active=${member.active}`
    });
    await storeManager.save();
    res.json({ id: member.id, name: member.name, email: member.email, role: member.role, active: member.active });
  }));

  router.get('/audit-logs', requireAdmin, (req, res) => {
    res.json(storeManager.store.auditLogs.slice(0, 200));
  });

  // CSV Reports
  router.get('/reports/orders.csv', (req, res) => {
    const from = clean(req.query.from || '', 30);
    const to = clean(req.query.to || '', 30);
    const orders = storeManager.store.orders.filter(o => {
      const dateStr = String(o.createdAt).slice(0, 10);
      if (from && dateStr < from) return false;
      if (to && dateStr > to) return false;
      return true;
    });

    const header = ['Order Number', 'Date', 'Customer', 'Email', 'Phone', 'PIN Code', 'Subtotal', 'Discount', 'Tax', 'Shipping', 'Gross Total', 'Payment Method', 'Payment Status', 'Fulfilment Status'];
    const rows = orders.map(o => [
      o.orderNumber,
      o.createdAt,
      o.customer?.name || '',
      o.customer?.email || '',
      o.customer?.phone || '',
      o.shippingAddress?.postalCode || '',
      o.subtotal,
      o.discountTotal || 0,
      o.taxTotal || 0,
      o.shipping,
      o.total,
      o.paymentMethod,
      o.paymentStatus,
      o.status
    ].map(csvCell).join(','));

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="dakshayini-orders-report.csv"');
    res.send([header.map(csvCell).join(','), ...rows].join('\r\n'));
  });

  router.get('/reports/inventory.csv', (req, res) => {
    const header = ['SKU', 'Product', 'Category', 'Variant', 'Price', 'Compare At', 'Cost Price', 'Stock', 'Low Stock Threshold', 'Status'];
    const rows = [];
    for (const p of storeManager.store.products) {
      for (const v of (p.variants || [{ label: p.weight, sku: p.sku, price: p.price, compareAtPrice: p.compareAtPrice, costPrice: p.costPrice, stock: p.stock, lowStockThreshold: p.lowStockThreshold }])) {
        rows.push([
          v.sku || p.sku,
          p.name,
          p.categoryId,
          v.label,
          v.price,
          v.compareAtPrice || 0,
          v.costPrice || 0,
          v.stock,
          v.lowStockThreshold ?? p.lowStockThreshold ?? 5,
          p.status
        ].map(csvCell).join(','));
      }
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="dakshayini-inventory-report.csv"');
    res.send([header.map(csvCell).join(','), ...rows].join('\r\n'));
  });

  // Settings (admin / owner only for writes)
  router.get('/settings', (req, res) => {
    res.json({
      ...storeManager.store.settings,
      toBeConfigured: buildConfigurationChecklist(storeManager.store)
    });
  });

  router.patch('/settings', requireAdmin, asyncRoute(async (req, res) => {
    const s = storeManager.store.settings;
    const stringFields = {
      storeName: 120,
      phone: 40,
      email: 160,
      address: 300,
      whatsappNumber: 30,
      upiId: 120,
      gstNumber: 30,
      sellerLegalName: 160,
      dispatchRuleText: 300,
      estimatedDeliveryText: 300,
      businessHours: 160,
      heroEyebrow: 120,
      heroTitle: 160,
      heroSubtitle: 360,
      storyText: 1500
    };
    for (const [field, max] of Object.entries(stringFields)) {
      if (req.body[field] !== undefined) {
        s[field] = cleanMultiline(req.body[field], max);
      }
    }
    for (const numField of ['freeShippingThreshold', 'shippingFee', 'codMaxAmount', 'defaultTaxRate']) {
      if (req.body[numField] !== undefined) {
        const val = asNumber(req.body[numField], -1);
        const maxVal = numField === 'defaultTaxRate' ? 28 : 100000;
        if (val < 0 || val > maxVal) {
          throw new AppError(400, `Invalid ${numField}.`);
        }
        s[numField] = money(val);
      }
    }
    for (const boolField of ['taxEnabled', 'codEnabled', 'manualUpiEnabled', 'storyVerified']) {
      if (req.body[boolField] !== undefined) {
        s[boolField] = Boolean(req.body[boolField]);
      }
    }
    if (req.body.serviceablePincodes !== undefined) {
      const raw = Array.isArray(req.body.serviceablePincodes)
        ? req.body.serviceablePincodes
        : String(req.body.serviceablePincodes || '').split(/[\s,]+/);
      const cleaned = raw.map(x => clean(x, 10)).filter(Boolean);
      for (const pin of cleaned) {
        if (!isValidPincode(pin) && !/^\d{2,5}\*$/.test(pin)) {
          throw new AppError(400, `Invalid serviceable PIN entry "${pin}". Use 6-digit PINs or prefix* (e.g. 560*).`);
        }
      }
      s.serviceablePincodes = cleaned;
    }
    if (req.body.policies && typeof req.body.policies === 'object') {
      s.policies = s.policies || {};
      for (const k of ['shipping', 'returns', 'cancellation', 'privacy', 'terms']) {
        if (req.body.policies[k] !== undefined) {
          s.policies[k] = cleanMultiline(req.body.policies[k], 3000);
        }
      }
    }
    if (req.body.socialLinks && typeof req.body.socialLinks === 'object') {
      s.socialLinks = s.socialLinks || {};
      for (const k of ['instagram', 'facebook']) {
        if (req.body.socialLinks[k] !== undefined) {
          const link = clean(req.body.socialLinks[k], 240);
          if (link && !link.startsWith('https://') && !link.startsWith('http://')) {
            throw new AppError(400, `Social link for ${k} must start with https:// or http://.`);
          }
          s.socialLinks[k] = link;
        }
      }
    }
    if (req.body.locations !== undefined && Array.isArray(req.body.locations)) {
      s.locations = req.body.locations.slice(0, 10).map(loc => ({
        name: clean(loc.name, 80),
        address: clean(loc.address, 240),
        phone: clean(loc.phone, 30),
        hours: clean(loc.hours, 120)
      })).filter(loc => loc.name && loc.address);
    }
    if (req.body.faqs !== undefined && Array.isArray(req.body.faqs)) {
      s.faqs = req.body.faqs.slice(0, 20).map((f, idx) => ({
        id: clean(f.id || `faq-${idx + 1}`, 40),
        question: clean(f.question, 200),
        answer: cleanMultiline(f.answer, 600)
      })).filter(f => f.question && f.answer);
    }
    if (req.body.verifiedFlags && typeof req.body.verifiedFlags === 'object') {
      s.verifiedFlags = { ...(s.verifiedFlags || {}) };
      for (const k of ['contactVerified', 'addressVerified', 'policiesVerified', 'catalogueVerified', 'shippingVerified', 'taxVerified']) {
        if (req.body.verifiedFlags[k] !== undefined) {
          s.verifiedFlags[k] = Boolean(req.body.verifiedFlags[k]);
        }
      }
    }

    storeManager.recordAudit({
      actor: req.user,
      action: 'settings.update',
      entityType: 'settings',
      entityId: 'store',
      summary: 'Updated store settings'
    });
    await storeManager.save();
    res.json({ ...s, toBeConfigured: buildConfigurationChecklist(storeManager.store) });
  }));

  return router;
}

module.exports = { createAdminRouter, buildConfigurationChecklist };
