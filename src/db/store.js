const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');
const bcrypt = require('bcryptjs');
const {
  CATEGORIES,
  uid,
  now,
  clean,
  emailNorm,
  asNumber,
  getConfig
} = require('../config');
const {
  buildCatalogSeedProducts,
  getDefaultCatalogImage,
  DEFAULT_MARKET_SOURCES,
  buildInitialMarketPrices
} = require('./catalogSeed');
const { PostgresStoreRepository } = require('./postgres');

function defaultBanners() {
  return {
    homepage: {
      url: '/catalog/hero-banner.jpg',
      altText: 'Dakshayini Dry Fruits festive assortment in brass and walnut bowls on marble',
      role: 'HOMEPAGE BANNER'
    },
    promotional: null,
    brandStory: {
      url: '/catalog/cat-exclusives.jpg',
      altText: 'Dakshayini Dry Fruits curated almonds, cashews, pistachios, dates, figs and berries',
      role: 'BRAND STORY IMAGE'
    },
    giftBox: {
      url: '/catalog/gift-box-6comp.jpg',
      altText: 'Dakshayini Royal Maroon and Gold 6-Compartment Dry Fruit Gift Box',
      role: 'GIFT BOX IMAGE'
    }
  };
}

function defaultSettingsFromEnv() {
  return {
    storeName: process.env.STORE_NAME || 'Dakshayini Dry Fruits',
    phone: process.env.STORE_PHONE || '+91-0000000000',
    email: process.env.STORE_EMAIL || 'hello@example.com',
    address: process.env.STORE_ADDRESS || 'Add the verified shop address here',
    whatsappNumber: process.env.WHATSAPP_NUMBER || '',
    upiId: process.env.UPI_ID || '',
    freeShippingThreshold: asNumber(process.env.FREE_SHIPPING_THRESHOLD, 999),
    shippingFee: asNumber(process.env.SHIPPING_FEE, 60),
    currency: 'INR',
    gstNumber: process.env.GST_NUMBER || '',
    sellerLegalName: process.env.SELLER_LEGAL_NAME || '',
    taxEnabled: false,
    defaultTaxRate: 5,
    serviceablePincodes: [],
    dispatchRuleText: 'Dispatch timeline to be confirmed by store owner.',
    estimatedDeliveryText: 'Estimated delivery details will be shown once configured.',
    codEnabled: true,
    codMaxAmount: 10000,
    manualUpiEnabled: Boolean(process.env.UPI_ID),
    businessHours: 'Business hours to be configured by owner',
    heroEyebrow: 'CAREFULLY SELECTED • THOUGHTFULLY PACKED',
    heroTitle: 'Goodness that brings us together.',
    heroSubtitle: 'Discover delicious dry fruits, nourishing seeds and beautiful gift hampers, selected for the moments that matter.',
    storyText: 'We believe the best moments are often shared over something delicious. Dakshayini Dry Fruits brings together a considered selection of nuts, dates, berries, seeds and gifting favourites for your home, your guests and the people you love.',
    storyVerified: false,
    locations: [],
    faqs: [
      { id: 'faq-1', question: 'How are orders packed and dispatched?', answer: 'Owner to configure verified packaging and dispatch timeline in Store Settings.' },
      { id: 'faq-2', question: 'Do you accept bulk or corporate gifting enquiries?', answer: 'Yes. Register as a wholesale buyer or submit a bulk quotation request in our Bulk & Wholesale Portal.' },
      { id: 'faq-3', question: 'How do pack sizes and per-kg prices work?', answer: 'Every retail dry-fruit item supports 100g, 200g, 250g, 500g, 1kg, 2kg and 5kg packs calculated from the approved price per kilogram.' }
    ],
    policies: {
      shipping: 'Shipping rates, dispatch schedule and PIN-code coverage are configured by the store owner. Update this notice before launch.',
      returns: 'Add Dakshayini’s approved return window, eligible product conditions, damaged-item process, refund method and support contact here.',
      cancellation: 'Orders in Placed or Confirmed status may be cancelled before dispatch. Add approved cancellation terms before launch.',
      privacy: 'Publish a reviewed privacy notice covering customer account details, delivery addresses, order records, session cookies, retention and deletion requests.',
      terms: 'Add approved terms covering product descriptions, pricing, order acceptance, stock availability, delivery, cancellations and payment before accepting live orders.'
    },
    socialLinks: {
      instagram: '',
      facebook: ''
    },
    verifiedFlags: {
      contactVerified: false,
      addressVerified: false,
      policiesVerified: false,
      catalogueVerified: false,
      shippingVerified: false,
      taxVerified: false
    }
  };
}

function normaliseExistingProduct(p) {
  const variants = Array.isArray(p.variants) && p.variants.length
    ? p.variants.map((v, idx) => ({
        id: v.id || `${p.id}-v${idx + 1}`,
        label: clean(v.label || p.weight || 'Standard', 60),
        weightKg: asNumber(v.weightKg, 0.25),
        sku: clean(v.sku || p.sku || `DKY-${String(p.id).slice(0, 6).toUpperCase()}`, 40),
        price: asNumber(v.price, p.price),
        compareAtPrice: asNumber(v.compareAtPrice, p.compareAtPrice || 0),
        costPrice: asNumber(v.costPrice, 0),
        stock: Math.max(0, Math.floor(asNumber(v.stock, p.stock))),
        lowStockThreshold: Math.max(0, Math.floor(asNumber(v.lowStockThreshold, p.lowStockThreshold ?? 5)))
      }))
    : [{
        id: `${p.id}-v1`,
        label: clean(p.weight || 'Standard', 60),
        weightKg: asNumber(p.weightKg, 0.25),
        sku: clean(p.sku || `DKY-${String(p.id).slice(0, 6).toUpperCase()}`, 40),
        price: asNumber(p.price, 0),
        compareAtPrice: asNumber(p.compareAtPrice, 0),
        costPrice: asNumber(p.costPrice, 0),
        stock: Math.max(0, Math.floor(asNumber(p.stock, 0))),
        lowStockThreshold: Math.max(0, Math.floor(asNumber(p.lowStockThreshold, 5)))
      }];

  const totalStock = variants.reduce((sum, v) => sum + v.stock, 0);
  const first = variants[0];
  return {
    id: p.id,
    sku: clean(p.sku || first.sku, 40),
    barcode: clean(p.barcode || '', 60),
    name: clean(p.name, 120),
    categoryId: clean(p.categoryId, 80),
    brand: clean(p.brand || 'Dakshayini Dry Fruits', 80),
    origin: clean(p.origin || 'To be verified by owner', 80),
    varietyGrade: clean(p.varietyGrade || '', 80),
    qualityClass: clean(p.qualityClass || '', 80),
    pricePerKg: asNumber(p.pricePerKg, first.weightKg > 0 ? Math.round(first.price / first.weightKg) : first.price),
    mrpPerKg: asNumber(p.mrpPerKg, first.weightKg > 0 && first.compareAtPrice ? Math.round(first.compareAtPrice / first.weightKg) : 0),
    wholesalePricePerKg: asNumber(p.wholesalePricePerKg, 0),
    costPricePerKg: asNumber(p.costPricePerKg, 0),
    minOrderQuantityKg: Math.max(1, asNumber(p.minOrderQuantityKg, 5)),
    price: first.price,
    compareAtPrice: first.compareAtPrice,
    costPrice: asNumber(p.costPrice, first.costPrice || 0),
    taxRate: Math.max(0, Math.min(28, asNumber(p.taxRate, 0))),
    weight: first.label,
    stock: totalStock,
    lowStockThreshold: Math.max(0, Math.floor(asNumber(p.lowStockThreshold, 5))),
    emoji: '',
    images: Array.isArray(p.images) ? p.images.filter(Boolean).slice(0, 8) : [],
    media: Array.isArray(p.media) ? p.media : [],
    imageStatus: (Array.isArray(p.images) && p.images.filter(Boolean).length > 0) ? 'READY' : 'IMAGE_REQUIRED',
    featured: Boolean(p.featured),
    newArrival: Boolean(p.newArrival),
    bestSeller: Boolean(p.bestSeller),
    tags: Array.isArray(p.tags) ? p.tags.map(t => clean(t, 40)).filter(Boolean) : [],
    highlights: Array.isArray(p.highlights) ? p.highlights.map(h => clean(h, 200)).filter(Boolean) : [],
    description: clean(p.description || '', 800),
    ingredients: clean(p.ingredients || '', 400),
    storageInstructions: clean(p.storageInstructions || '', 300),
    allergenInfo: clean(p.allergenInfo || '', 300),
    bestBefore: clean(p.bestBefore || '', 160),
    nutritionalInfo: clean(p.nutritionalInfo || '', 300),
    seoTitle: clean(p.seoTitle || '', 120),
    seoDescription: clean(p.seoDescription || '', 260),
    variants,
    status: p.status || (p.active === false ? 'archived' : 'active'),
    active: p.active !== false && p.status !== 'archived',
    isSampleData: Boolean(p.isSampleData),
    createdAt: p.createdAt || now(),
    updatedAt: p.updatedAt || now()
  };
}

class StoreManager {
  constructor() {
    this.store = null;
    this.dbFile = null;
    this.pgRepo = null;
    this.writeQueue = Promise.resolve();
  }

  async healthCheck() {
    const started = Date.now();
    if (this.pgRepo) {
      return this.pgRepo.healthCheck();
    }
    const productsCount = Array.isArray(this.store?.products) ? this.store.products.length : 0;
    const connected = Boolean(this.store) && (!this.dbFile || fs.existsSync(this.dbFile));
    return {
      engine: 'json',
      connected,
      latencyMs: Date.now() - started,
      productsCount
    };
  }

  async save() {
    if (this.pgRepo) {
      this.writeQueue = this.writeQueue.then(() => this.pgRepo.save(this.store));
      return this.writeQueue;
    }
    const target = this.dbFile;
    const snapshot = JSON.stringify(this.store, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      await fsp.mkdir(path.dirname(target), { recursive: true });
      const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
      await fsp.writeFile(tmp, snapshot, 'utf8');
      await fsp.rename(tmp, target);
    });
    return this.writeQueue;
  }

  async initialise(options = {}) {
    const cfg = getConfig();
    this.dbFile = options.dbFile ? path.resolve(options.dbFile) : cfg.dbFile;
    this.pgRepo = options.pgRepo !== undefined
      ? options.pgRepo
      : (cfg.usePostgres ? new PostgresStoreRepository() : null);
    await fsp.mkdir(cfg.uploadsDir, { recursive: true });
    if (!this.pgRepo) {
      await fsp.mkdir(path.dirname(this.dbFile), { recursive: true });
    }

    let migrated = false;
    let loadedStore = null;
    if (this.pgRepo) {
      loadedStore = await this.pgRepo.load();
    } else if (fs.existsSync(this.dbFile)) {
      try {
        loadedStore = JSON.parse(await fsp.readFile(this.dbFile, 'utf8'));
      } catch (error) {
        throw new Error(`Could not read ${this.dbFile}. Back up and repair the JSON database before restarting. ${error.message}`);
      }
    }

    if (loadedStore) {
      this.store = loadedStore;
    } else {
      const products = buildCatalogSeedProducts(uid, now).map(p => normaliseExistingProduct(p));
      this.store = {
        schemaVersion: 6,
        categories: CATEGORIES.map(c => ({ ...c, active: true })),
        mediaLibrary: [],
        banners: defaultBanners(),
        users: [],
        products,
        orders: [],
        enquiries: [],
        messages: [],
        coupons: [],
        reviews: [],
        newsletter: [],
        wishlists: {},
        carts: {},
        quotations: [],
        marketPriceSources: DEFAULT_MARKET_SOURCES,
        marketPrices: buildInitialMarketPrices(products, uid, now),
        marketPriceHistory: [],
        notifications: [],
        inventoryMovements: [],
        auditLogs: [],
        passwordResets: [],
        idempotencyRecords: [],
        processedWebhooks: [],
        settings: defaultSettingsFromEnv()
      };
      migrated = true;
    }

    if (!this.store.schemaVersion || this.store.schemaVersion < 6) {
      migrated = true;
      this.store.schemaVersion = 6;
      if (!Array.isArray(this.store.categories) || !this.store.categories.length) {
        this.store.categories = CATEGORIES.map(c => ({ ...c, active: true }));
      } else {
        this.store.categories = this.store.categories.map(cat => {
          const defCat = CATEGORIES.find(c => c.id === cat.id);
          return defCat && !cat.imageUrl
            ? { ...cat, imageUrl: defCat.imageUrl, altText: cat.altText || defCat.altText }
            : cat;
        });
      }
      if (!Array.isArray(this.store.mediaLibrary)) {
        this.store.mediaLibrary = [];
      }
      const defBanners = defaultBanners();
      if (!this.store.banners || typeof this.store.banners !== 'object') {
        this.store.banners = defBanners;
      } else {
        this.store.banners = {
          homepage: this.store.banners.homepage || defBanners.homepage,
          promotional: this.store.banners.promotional || null,
          brandStory: this.store.banners.brandStory || defBanners.brandStory,
          giftBox: this.store.banners.giftBox || defBanners.giftBox
        };
      }
      this.store.products = (this.store.products || []).map(p => normaliseExistingProduct(p));
      const existingNames = new Set(this.store.products.map(p => p.name.toLowerCase()));
      const seedCatalog = buildCatalogSeedProducts(uid, now);
      for (const item of seedCatalog) {
        if (!existingNames.has(item.name.toLowerCase())) {
          this.store.products.push(normaliseExistingProduct(item));
        }
      }
      this.store.products = this.store.products.map(p => {
        const isSeedManaged = !Array.isArray(p.media) || !p.media.length || p.media.every(m => String(m.id || '').startsWith('seed-media-'));
        if (p.isSampleData && isSeedManaged) {
          const fallbackImg = getDefaultCatalogImage(p.sku, p.categoryId);
          if (fallbackImg && p.images?.[0] !== fallbackImg) {
            return normaliseExistingProduct({
              ...p,
              images: [fallbackImg],
              media: [
                {
                  id: `seed-media-${String(p.sku || p.id).toLowerCase()}`,
                  url: fallbackImg,
                  role: p.categoryId === 'gift-boxes' ? 'GIFT BOX IMAGE' : 'PRIMARY PRODUCT IMAGE',
                  altText: `${p.name} photograph`,
                  sourceType: 'Original Dakshayini Photo',
                  rightsInfo: 'Dakshayini Dry Fruits Catalogue Asset'
                }
              ],
              imageStatus: 'READY'
            });
          }
        }
        return p;
      });

      this.store.users = (this.store.users || []).map(u => ({
        ...u,
        active: u.active !== false,
        addresses: Array.isArray(u.addresses) ? u.addresses : [],
        businessProfile: u.businessProfile || null,
        supportNotes: u.supportNotes || ''
      }));
      this.store.orders = (this.store.orders || []).map(o => ({
        ...o,
        discountTotal: asNumber(o.discountTotal, 0),
        taxTotal: asNumber(o.taxTotal, 0),
        couponCode: o.couponCode || '',
        trackingNumber: o.trackingNumber || '',
        carrier: o.carrier || '',
        internalNotes: o.internalNotes || '',
        paymentDetails: o.paymentDetails || null
      }));
      const defaults = defaultSettingsFromEnv();
      this.store.settings = {
        ...defaults,
        ...(this.store.settings || {}),
        policies: { ...defaults.policies, ...(this.store.settings?.policies || {}) },
        socialLinks: { ...defaults.socialLinks, ...(this.store.settings?.socialLinks || {}) },
        verifiedFlags: { ...defaults.verifiedFlags, ...(this.store.settings?.verifiedFlags || {}) }
      };
      // Ensure new reference sources exist
      const existingSourceIds = new Set((this.store.marketPriceSources || []).map(s => s.id));
      this.store.marketPriceSources = [...(this.store.marketPriceSources || [])];
      for (const src of DEFAULT_MARKET_SOURCES) {
        if (!existingSourceIds.has(src.id)) this.store.marketPriceSources.push(src);
      }
      if (!Array.isArray(this.store.marketPrices) || !this.store.marketPrices.length) {
        this.store.marketPrices = buildInitialMarketPrices(this.store.products, uid, now);
      }
    }

    for (const key of [
      'categories', 'mediaLibrary', 'users', 'products', 'orders', 'enquiries', 'messages',
      'coupons', 'reviews', 'newsletter', 'quotations',
      'marketPriceSources', 'marketPrices', 'marketPriceHistory',
      'notifications', 'inventoryMovements', 'auditLogs',
      'passwordResets', 'idempotencyRecords', 'processedWebhooks'
    ]) {
      if (!Array.isArray(this.store[key])) {
        this.store[key] = [];
        migrated = true;
      }
    }
    if (!this.store.wishlists || typeof this.store.wishlists !== 'object') {
      this.store.wishlists = {};
      migrated = true;
    }
    if (!this.store.carts || typeof this.store.carts !== 'object') {
      this.store.carts = {};
      migrated = true;
    }

    const adminEmail = emailNorm(process.env.ADMIN_EMAIL || 'admin@dakshayini.local');
    const adminUsername = clean(process.env.ADMIN_USERNAME || 'admin', 60).toLowerCase();
    // Deactivate old starter admin if admin email has been rotated in .env
    if (adminEmail !== 'admin@dakshayini.local') {
      const legacy = this.store.users.find(u => u.email === 'admin@dakshayini.local');
      if (legacy && legacy.active !== false) {
        legacy.active = false;
        legacy.tokenVersion = (legacy.tokenVersion || 1) + 1;
        migrated = true;
      }
    }
    const configuredPassword = process.env.ADMIN_PASSWORD || '';
    const existingAdmin = this.store.users.find(u => u.email === adminEmail);
    if (!existingAdmin) {
      const password = configuredPassword || 'ChangeThisAdminPassword123!';
      if (password.length < 8 && process.env.NODE_ENV === 'production') {
        throw new Error('ADMIN_PASSWORD must be at least 8 characters in production.');
      }
      this.store.users.push({
        id: uid(),
        name: clean(process.env.ADMIN_NAME || 'Store Administrator', 80),
        username: adminUsername,
        email: adminEmail,
        phone: '',
        passwordHash: await bcrypt.hash(password, 12),
        role: 'admin',
        active: true,
        tokenVersion: 1,
        addresses: [],
        businessProfile: null,
        supportNotes: '',
        createdAt: now(),
        updatedAt: now()
      });
      migrated = true;
      if (!options.silent) console.log(`Seeded admin account: ${adminEmail} (${adminUsername})`);
    } else {
      if (adminUsername && existingAdmin.username !== adminUsername) {
        existingAdmin.username = adminUsername;
        migrated = true;
      }
      if (configuredPassword && !(await bcrypt.compare(configuredPassword, existingAdmin.passwordHash))) {
        if (configuredPassword.length < 8 && process.env.NODE_ENV === 'production') {
          throw new Error('ADMIN_PASSWORD must be at least 8 characters in production.');
        }
        existingAdmin.passwordHash = await bcrypt.hash(configuredPassword, 12);
        existingAdmin.tokenVersion = (existingAdmin.tokenVersion || 1) + 1;
        existingAdmin.updatedAt = now();
        migrated = true;
        if (!options.silent) console.log(`Synced admin credentials from environment: ${adminEmail} (${adminUsername})`);
      }
    }

    if (migrated) {
      await this.save();
    }
    return this.store;
  }

  recordAudit({ actor, action, entityType, entityId, summary, meta = {} }) {
    this.store.auditLogs.unshift({
      id: uid(),
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || 'system',
      actorRole: actor?.role || 'system',
      action: clean(action, 80),
      entityType: clean(entityType, 60),
      entityId: clean(entityId, 80),
      summary: clean(summary, 280),
      meta,
      createdAt: now()
    });
    if (this.store.auditLogs.length > 1000) {
      this.store.auditLogs.length = 1000;
    }
  }

  recordStockMovement({ productId, variantId, productName, variantLabel, delta, previousStock, newStock, reason, note = '', actor, orderId = '' }) {
    this.store.inventoryMovements.unshift({
      id: uid(),
      productId,
      variantId: variantId || '',
      productName: clean(productName, 120),
      variantLabel: clean(variantLabel || '', 60),
      delta: Number(delta),
      previousStock: Number(previousStock),
      newStock: Number(newStock),
      reason: clean(reason, 60),
      note: clean(note, 240),
      orderId: clean(orderId, 80),
      actorId: actor?.id || 'system',
      actorEmail: actor?.email || 'system',
      createdAt: now()
    });
    if (this.store.inventoryMovements.length > 2000) {
      this.store.inventoryMovements.length = 2000;
    }
  }

  recordNotification({ channel, recipient, subject, body, status = 'Not Configured', orderId = '' }) {
    this.store.notifications.unshift({
      id: uid(),
      channel: clean(channel, 30),
      recipient: clean(recipient, 160),
      subject: clean(subject, 160),
      body: clean(body, 500),
      status: clean(status, 40),
      orderId: clean(orderId, 80),
      createdAt: now()
    });
    if (this.store.notifications.length > 500) {
      this.store.notifications.length = 500;
    }
  }
}

const storeManager = new StoreManager();

module.exports = {
  storeManager,
  defaultSettingsFromEnv,
  normaliseExistingProduct
};
