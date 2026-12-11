const express = require('express');
const {
  CATEGORIES,
  uid,
  now,
  clean,
  cleanMultiline,
  emailNorm,
  asNumber,
  isValidEmail,
  getConfig
} = require('../config');
const { storeManager } = require('../db/store');
const { asyncRoute, createPublicWriteLimiter, AppError } = require('../middleware/security');
const { checkPincodeServiceable, findActiveProduct } = require('../services/pricing');

function publicProductView(p) {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    categoryId: p.categoryId,
    brand: p.brand || 'Dakshayini Dry Fruits',
    origin: p.origin || '',
    varietyGrade: p.varietyGrade || '',
    qualityClass: p.qualityClass || '',
    pricePerKg: p.pricePerKg || 0,
    mrpPerKg: p.mrpPerKg || 0,
    wholesalePricePerKg: p.wholesalePricePerKg || 0,
    minOrderQuantityKg: p.minOrderQuantityKg || 5,
    price: p.price,
    compareAtPrice: p.compareAtPrice,
    taxRate: p.taxRate || 0,
    weight: p.weight,
    stock: p.stock,
    lowStockThreshold: p.lowStockThreshold ?? 5,
    emoji: '',
    images: Array.isArray(p.images) ? p.images : [],
    media: Array.isArray(p.media) ? p.media : [],
    imageStatus: (Array.isArray(p.images) && p.images.length > 0) ? 'READY' : 'IMAGE_REQUIRED',
    featured: Boolean(p.featured),
    newArrival: Boolean(p.newArrival),
    bestSeller: Boolean(p.bestSeller),
    tags: Array.isArray(p.tags) ? p.tags : [],
    highlights: Array.isArray(p.highlights) ? p.highlights : [],
    description: p.description,
    ingredients: p.ingredients || '',
    storageInstructions: p.storageInstructions || '',
    allergenInfo: p.allergenInfo || '',
    bestBefore: p.bestBefore || '',
    nutritionalInfo: p.nutritionalInfo || '',
    seoTitle: p.seoTitle || '',
    seoDescription: p.seoDescription || '',
    isSampleData: Boolean(p.isSampleData),
    variants: (p.variants || []).map(v => ({
      id: v.id,
      label: v.label,
      weightKg: v.weightKg || 0,
      sku: v.sku,
      price: v.price,
      compareAtPrice: v.compareAtPrice || 0,
      stock: v.stock
    })),
    createdAt: p.createdAt
  };
}

function createPublicRouter() {
  const router = express.Router();
  const writeLimiter = createPublicWriteLimiter();

  router.get('/health', asyncRoute(async (req, res) => {
    const cfg = getConfig();
    const database = await storeManager.healthCheck();
    const ok = Boolean(database?.connected);
    res.status(ok ? 200 : 503).json({
      status: ok ? 'ok' : 'degraded',
      service: 'dakshayini-store-api',
      environment: cfg.isProd ? 'production' : (process.env.NODE_ENV || 'development'),
      database,
      timestamp: now()
    });
  }));

  router.get('/config', (req, res) => {
    const s = storeManager.store.settings;
    const cfg = getConfig();
    const isPlaceholderContact =
      !s.verifiedFlags?.contactVerified &&
      (String(s.phone).includes('000000') || String(s.email).endsWith('@example.com'));

    res.json({
      storeName: s.storeName,
      phone: s.phone,
      email: s.email,
      address: s.address,
      whatsappNumber: s.whatsappNumber,
      businessHours: s.businessHours || '',
      freeShippingThreshold: s.freeShippingThreshold,
      shippingFee: s.shippingFee,
      currency: s.currency || 'INR',
      taxEnabled: Boolean(s.taxEnabled),
      codEnabled: s.codEnabled !== false,
      codMaxAmount: asNumber(s.codMaxAmount, 10000),
      manualUpiEnabled: Boolean(s.manualUpiEnabled && s.upiId),
      upiId: s.manualUpiEnabled && s.upiId ? s.upiId : '',
      razorpayEnabled: Boolean(cfg.razorpayKeyId && cfg.razorpayKeySecret),
      razorpayKeyId: cfg.razorpayKeyId && cfg.razorpayKeySecret ? cfg.razorpayKeyId : '',
      dispatchRuleText: s.dispatchRuleText || '',
      estimatedDeliveryText: s.estimatedDeliveryText || '',
      heroEyebrow: s.heroEyebrow || '',
      heroTitle: s.heroTitle || '',
      heroSubtitle: s.heroSubtitle || '',
      storyText: s.storyText || '',
      storyVerified: Boolean(s.storyVerified),
      locations: Array.isArray(s.locations) ? s.locations : [],
      faqs: Array.isArray(s.faqs) ? s.faqs : [],
      policies: s.policies || {},
      socialLinks: s.socialLinks || {},
      verifiedFlags: s.verifiedFlags || {},
      isPlaceholderContact,
      banners: storeManager.store.banners || {},
      categories: (storeManager.store.categories || CATEGORIES).filter(c => c.active !== false)
    });
  });

  router.get('/categories', (req, res) => {
    res.json((storeManager.store.categories || CATEGORIES).filter(c => c.active !== false));
  });

  router.get('/products', (req, res) => {
    const categoryId = clean(req.query.category, 80);
    const search = clean(req.query.search, 100).toLowerCase();
    const tag = clean(req.query.tag, 40).toLowerCase();
    const featured = req.query.featured === 'true';
    const newArrival = req.query.newArrival === 'true';
    const bestSeller = req.query.bestSeller === 'true';
    const inStock = req.query.inStock === 'true';
    const sort = clean(req.query.sort, 30);

    let list = storeManager.store.products.filter(p => {
      if (!p.active || p.status === 'draft' || p.status === 'archived') return false;
      if (categoryId && p.categoryId !== categoryId) return false;
      if (featured && !p.featured) return false;
      if (newArrival && !p.newArrival) return false;
      if (bestSeller && !p.bestSeller) return false;
      if (inStock && Number(p.stock) <= 0) return false;
      if (tag && !(p.tags || []).some(t => t.toLowerCase() === tag)) return false;
      if (search) {
        const hay = `${p.name} ${p.description} ${p.categoryId} ${p.sku || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
    else if (sort === 'popularity') list.sort((a, b) => (Number(b.bestSeller) * 2 + Number(b.featured)) - (Number(a.bestSeller) * 2 + Number(a.featured)));
    else if (sort === 'newest') list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    else if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else list.sort((a, b) => Number(b.featured) - Number(a.featured));

    // Optional pagination: preserve plain array when neither page nor limit is requested for API compatibility
    if (req.query.page || req.query.limit) {
      const page = Math.max(1, Math.floor(asNumber(req.query.page, 1)));
      const limit = Math.min(100, Math.max(1, Math.floor(asNumber(req.query.limit, 12))));
      const total = list.length;
      const start = (page - 1) * limit;
      const items = list.slice(start, start + limit).map(publicProductView);
      return res.json({ items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }

    res.json(list.map(publicProductView));
  });

  router.get('/products/:id', (req, res) => {
    const product = findActiveProduct(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const approvedReviews = (storeManager.store.reviews || []).filter(
      r => r.productId === product.id && r.status === 'Approved'
    );
    const view = publicProductView(product);
    view.reviews = approvedReviews.map(({ id, authorName, rating, comment, verifiedPurchase, createdAt }) => ({
      id,
      authorName,
      rating,
      comment,
      verifiedPurchase: Boolean(verifiedPurchase),
      createdAt
    }));
    view.reviewCount = approvedReviews.length;
    view.averageRating = approvedReviews.length
      ? Math.round((approvedReviews.reduce((s, r) => s + r.rating, 0) / approvedReviews.length) * 10) / 10
      : null;
    res.json(view);
  });

  router.get('/products/:id/reviews', (req, res) => {
    const product = findActiveProduct(req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const reviews = (storeManager.store.reviews || [])
      .filter(r => r.productId === product.id && r.status === 'Approved')
      .map(({ id, authorName, rating, comment, verifiedPurchase, createdAt }) => ({
        id,
        authorName,
        rating,
        comment,
        verifiedPurchase: Boolean(verifiedPurchase),
        createdAt
      }));
    res.json(reviews);
  });

  router.get('/serviceability', (req, res) => {
    const result = checkPincodeServiceable(req.query.postalCode, storeManager.store.settings);
    res.json(result);
  });

  router.post('/bulk-enquiries', writeLimiter, asyncRoute(async (req, res) => {
    const enquiry = {
      id: uid(),
      name: clean(req.body.name, 80),
      email: emailNorm(req.body.email),
      phone: clean(req.body.phone, 20),
      businessName: clean(req.body.businessName, 120),
      quantity: clean(req.body.quantity, 80),
      requirement: clean(req.body.requirement, 80),
      message: cleanMultiline(req.body.message, 1200),
      status: 'New',
      internalNotes: '',
      createdAt: now(),
      updatedAt: now()
    };
    if (enquiry.name.length < 2 || !isValidEmail(enquiry.email) || !enquiry.phone) {
      throw new AppError(400, 'Please provide your name, valid email and phone number.');
    }
    storeManager.store.enquiries.push(enquiry);
    await storeManager.save();
    res.status(201).json({ message: 'Your bulk enquiry has been received. Our team will contact you.', id: enquiry.id });
  }));

  router.post('/contact', writeLimiter, asyncRoute(async (req, res) => {
    const message = {
      id: uid(),
      name: clean(req.body.name, 80),
      email: emailNorm(req.body.email),
      phone: clean(req.body.phone, 20),
      subject: clean(req.body.subject, 120),
      message: cleanMultiline(req.body.message, 1200),
      status: 'New',
      internalNotes: '',
      createdAt: now(),
      updatedAt: now()
    };
    if (message.name.length < 2 || !isValidEmail(message.email) || message.message.length < 5) {
      throw new AppError(400, 'Please enter your name, valid email and message.');
    }
    storeManager.store.messages.push(message);
    await storeManager.save();
    res.status(201).json({ message: 'Thanks for contacting us. We will get back to you.', id: message.id });
  }));

  router.post('/newsletter', writeLimiter, asyncRoute(async (req, res) => {
    const email = emailNorm(req.body.email);
    const name = clean(req.body.name || '', 80);
    if (!isValidEmail(email)) {
      throw new AppError(400, 'Please enter a valid email address.');
    }
    const existing = storeManager.store.newsletter.find(n => n.email === email);
    if (!existing) {
      storeManager.store.newsletter.push({
        id: uid(),
        email,
        name,
        subscribed: true,
        createdAt: now()
      });
      await storeManager.save();
    } else if (!existing.subscribed) {
      existing.subscribed = true;
      existing.updatedAt = now();
      await storeManager.save();
    }
    res.status(201).json({ message: 'Thank you for subscribing to Dakshayini updates.' });
  }));

  return router;
}

module.exports = { createPublicRouter, publicProductView };
