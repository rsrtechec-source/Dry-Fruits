const { uid, now, clean } = require('../config');

const ROLE_DESCRIPTIONS = {
  customer: 'Retail customer account',
  wholesale: 'B2B / Wholesale buyer account',
  staff: 'Store staff member',
  admin: 'Store administrator',
  owner: 'Store owner'
};

const toNum = (v, fb = 0) => {
  if (v === null || v === undefined || v === '') return fb;
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
};

const toIso = d => (d instanceof Date ? d.toISOString() : (d ? String(d) : now()));

class PostgresStoreRepository {
  constructor(options = {}) {
    this.prisma = options.prisma || null;
  }

  async getClient() {
    if (this.prisma) return this.prisma;
    const { PrismaClient } = require('@prisma/client');
    this.prisma = new PrismaClient();
    await this.prisma.$connect();
    return this.prisma;
  }

  async disconnect() {
    if (this.prisma && typeof this.prisma.$disconnect === 'function') {
      await this.prisma.$disconnect();
    }
  }

  async healthCheck() {
    const started = Date.now();
    try {
      const db = await this.getClient();
      await db.$queryRawUnsafe('SELECT 1');
      const productsCount = await db.product.count();
      return {
        engine: 'postgresql',
        connected: true,
        latencyMs: Date.now() - started,
        productsCount
      };
    } catch (err) {
      return {
        engine: 'postgresql',
        connected: false,
        latencyMs: Date.now() - started,
        error: clean(err.message || 'Database check failed', 180)
      };
    }
  }

  async saveMediaBinary(asset, buffer) {
    if (!asset?.filename || !Buffer.isBuffer(buffer)) return;
    const db = await this.getClient();
    await db.mediaAsset.upsert({
      where: { filename: asset.filename },
      create: {
        id: asset.id || uid(),
        filename: asset.filename,
        originalName: asset.originalName || asset.filename,
        url: asset.url,
        role: asset.role || 'PRIMARY PRODUCT IMAGE',
        altText: asset.altText || '',
        sourceType: asset.sourceType || 'Original Dakshayini Photo',
        rightsInfo: asset.rightsInfo || '',
        assignedSku: asset.assignedSku || null,
        assignedCategoryId: asset.assignedCategoryId || null,
        mimeType: asset.mime || asset.mimeType || 'image/jpeg',
        sizeBytes: buffer.length,
        binaryData: buffer
      },
      update: {
        originalName: asset.originalName || asset.filename,
        url: asset.url,
        role: asset.role || 'PRIMARY PRODUCT IMAGE',
        altText: asset.altText || '',
        sourceType: asset.sourceType || 'Original Dakshayini Photo',
        rightsInfo: asset.rightsInfo || '',
        assignedSku: asset.assignedSku || null,
        assignedCategoryId: asset.assignedCategoryId || null,
        mimeType: asset.mime || asset.mimeType || 'image/jpeg',
        sizeBytes: buffer.length,
        binaryData: buffer
      }
    });
  }

  async getMediaBinary(filename) {
    const db = await this.getClient();
    const row = await db.mediaAsset.findUnique({
      where: { filename },
      select: { mimeType: true, binaryData: true }
    });
    if (!row || !row.binaryData) return null;
    return { mimeType: row.mimeType || 'application/octet-stream', buffer: Buffer.from(row.binaryData) };
  }

  async load() {
    const db = await this.getClient();
    const [
      settingsRows,
      roleRows,
      userRows,
      categoryRows,
      mediaRows,
      productRows,
      invTxRows,
      cartRows,
      wishlistRows,
      orderRows,
      couponRows,
      reviewRows,
      sourceRows,
      marketPriceRows,
      marketHistoryRows,
      enquiryRows,
      quotationRows,
      notificationRows,
      auditRows
    ] = await Promise.all([
      db.storeSetting.findMany(),
      db.role.findMany(),
      db.user.findMany({ include: { role: true, addresses: true } }),
      db.category.findMany(),
      db.mediaAsset.findMany({
        select: {
          id: true, filename: true, originalName: true, url: true, role: true,
          altText: true, sourceType: true, rightsInfo: true, assignedSku: true,
          assignedCategoryId: true, mimeType: true, sizeBytes: true, createdAt: true
        }
      }),
      db.product.findMany({
        include: {
          variants: { include: { inventory: true } },
          images: { orderBy: { sortOrder: 'asc' } }
        }
      }),
      db.inventoryTransaction.findMany({
        orderBy: { createdAt: 'desc' },
        take: 2000,
        include: {
          variant: { include: { product: { select: { id: true, name: true } } } },
          actor: { select: { id: true, email: true } }
        }
      }),
      db.cart.findMany({
        include: { items: { include: { variant: { select: { id: true, productId: true } } } } }
      }),
      db.wishlist.findMany(),
      db.order.findMany({
        orderBy: { createdAt: 'desc' },
        include: { items: true, payments: true, shipments: true }
      }),
      db.coupon.findMany(),
      db.review.findMany({
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { name: true } } }
      }),
      db.marketPriceSource.findMany(),
      db.marketPrice.findMany({ include: { product: { select: { name: true } } } }),
      db.marketPriceHistory.findMany({ orderBy: { createdAt: 'desc' } }),
      db.bulkEnquiry.findMany({ orderBy: { createdAt: 'desc' } }),
      db.quotation.findMany({ orderBy: { createdAt: 'desc' } }),
      db.notification.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
      db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 })
    ]);

    const settingsDefault = settingsRows.find(r => r.id === 'default')?.data || null;
    const aux = settingsRows.find(r => r.id === 'auxiliary')?.data || null;

    if (!settingsDefault && !userRows.length && !productRows.length && !categoryRows.length) {
      return null;
    }

    const users = userRows.map(u => ({
      id: u.id,
      name: u.name,
      username: u.username || '',
      email: u.email,
      phone: u.phone || '',
      passwordHash: u.passwordHash,
      role: u.role?.name || 'customer',
      active: u.active !== false,
      tokenVersion: u.tokenVersion || 1,
      addresses: (u.addresses || []).map(a => ({
        id: a.id,
        label: a.label,
        fullName: a.fullName,
        phone: a.phone,
        line1: a.line1,
        line2: a.line2 || '',
        city: a.city,
        state: a.state,
        postalCode: a.postalCode,
        landmark: a.landmark || '',
        isDefault: Boolean(a.isDefault),
        createdAt: toIso(a.createdAt),
        updatedAt: toIso(a.updatedAt)
      })),
      businessProfile: u.companyName
        ? { companyName: u.companyName, gstin: u.gstin || '', wholesaleApproved: Boolean(u.wholesaleApproved) }
        : null,
      supportNotes: u.supportNotes || '',
      createdAt: toIso(u.createdAt),
      updatedAt: toIso(u.updatedAt)
    }));

    const categories = categoryRows.map(c => ({
      id: c.id,
      name: c.name,
      code: c.code || c.icon || c.name.slice(0, 3).toUpperCase(),
      icon: c.icon || c.code || c.name.slice(0, 3).toUpperCase(),
      imageUrl: c.imageUrl || '',
      altText: c.altText || c.name,
      active: c.active !== false,
      description: c.description || ''
    }));

    const products = productRows.map(p => {
      const variants = (p.variants || []).map(v => ({
        id: v.id,
        label: v.label,
        weightKg: toNum(v.weightKg, 0.25),
        sku: v.sku,
        price: toNum(v.price, 0),
        compareAtPrice: toNum(v.compareAtPrice, 0),
        costPrice: toNum(v.costPrice, 0),
        stock: v.inventory ? toNum(v.inventory.stock, 0) : 0,
        lowStockThreshold: v.inventory ? toNum(v.inventory.lowStockThreshold, 5) : 5
      }));
      const first = variants[0] || {};
      const imgs = (p.images || []).map(i => i.url);
      return {
        id: p.id,
        sku: p.sku,
        barcode: p.barcode || '',
        name: p.name,
        categoryId: p.categoryId,
        brand: p.brand,
        origin: p.origin || '',
        varietyGrade: p.varietyGrade || '',
        qualityClass: p.qualityClass || '',
        pricePerKg: toNum(p.pricePerKg, 0),
        mrpPerKg: toNum(p.mrpPerKg, 0),
        wholesalePricePerKg: toNum(p.wholesalePricePerKg, 0),
        costPricePerKg: toNum(p.costPricePerKg, 0),
        minOrderQuantityKg: toNum(p.minOrderQuantityKg, 5),
        price: toNum(p.price, first.price || 0),
        compareAtPrice: toNum(p.compareAtPrice, first.compareAtPrice || 0),
        costPrice: toNum(p.costPrice, first.costPrice || 0),
        weight: p.weight || first.label || 'Standard',
        stock: variants.reduce((s, v) => s + v.stock, 0),
        lowStockThreshold: first.lowStockThreshold ?? 5,
        taxRate: toNum(p.taxRate, 5),
        emoji: '',
        images: imgs,
        media: (p.images || []).map(i => ({
          id: i.id,
          url: i.url,
          role: i.role || 'PRIMARY PRODUCT IMAGE',
          altText: i.altText || p.name,
          sourceType: i.sourceType || 'Original Dakshayini Photo',
          rightsInfo: i.rightsInfo || ''
        })),
        imageStatus: imgs.length > 0 ? 'READY' : (p.imageStatus || 'IMAGE_REQUIRED'),
        featured: Boolean(p.featured),
        newArrival: Boolean(p.newArrival),
        bestSeller: Boolean(p.bestSeller),
        tags: Array.isArray(p.tags) ? p.tags : [],
        highlights: Array.isArray(p.highlights) ? p.highlights : [],
        description: p.description || '',
        ingredients: p.ingredients || '',
        storageInstructions: p.storageInstructions || '',
        allergenInfo: p.allergenInfo || '',
        bestBefore: p.bestBefore || '',
        nutritionalInfo: p.nutritionalInfo || '',
        seoTitle: p.seoTitle || '',
        seoDescription: p.seoDescription || '',
        variants,
        status: p.status || 'active',
        active: p.status !== 'archived',
        isSampleData: Boolean(p.isSampleData),
        createdAt: toIso(p.createdAt),
        updatedAt: toIso(p.updatedAt)
      };
    });

    const carts = {};
    for (const c of cartRows) {
      carts[c.userId] = {
        items: (c.items || []).map(ci => ({
          productId: ci.variant?.productId || '',
          variantId: ci.variantId,
          quantity: ci.quantity
        })).filter(x => x.productId),
        updatedAt: toIso(c.updatedAt)
      };
    }

    const wishlists = {};
    for (const w of wishlistRows) {
      wishlists[w.userId] = wishlists[w.userId] || [];
      wishlists[w.userId].push(w.productId);
    }

    const orders = orderRows.map(o => {
      const ship = (o.shipments || [])[0] || null;
      const pay = (o.payments || [])[0] || null;
      const userObj = users.find(u => u.id === o.userId);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        userId: o.userId,
        customerName: userObj?.name || o.shippingAddress?.fullName || '',
        customerEmail: userObj?.email || '',
        orderType: o.orderType || 'retail',
        shippingAddress: o.shippingAddress,
        items: (o.items || []).map(i => ({
          id: i.id,
          productId: products.find(pr => pr.variants.some(v => v.id === i.variantId) || pr.sku === i.sku)?.id || '',
          variantId: i.variantId || '',
          sku: i.sku,
          name: i.name,
          weight: i.weight,
          unitPrice: toNum(i.unitPrice, 0),
          taxRate: toNum(i.taxRate, 0),
          taxAmount: toNum(i.taxAmount, 0),
          quantity: i.quantity,
          lineTotal: toNum(i.lineTotal, 0)
        })),
        subtotal: toNum(o.subtotal, 0),
        discountTotal: toNum(o.discountTotal, 0),
        taxTotal: toNum(o.taxTotal, 0),
        shipping: toNum(o.shipping, 0),
        total: toNum(o.total, 0),
        couponCode: o.couponCode || '',
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        paymentDetails: o.paymentDetails || (pay ? {
          provider: pay.provider,
          razorpayOrderId: pay.providerOrderId || '',
          razorpayPaymentId: pay.providerPaymentId || '',
          ...(pay.rawMeta || {})
        } : null),
        status: o.status,
        statusHistory: Array.isArray(o.statusHistory) ? o.statusHistory : [],
        carrier: ship?.carrier || '',
        trackingNumber: ship?.trackingNumber || '',
        stockRestored: Boolean(o.stockRestored),
        notes: o.notes || '',
        internalNotes: o.internalNotes || '',
        createdAt: toIso(o.createdAt),
        updatedAt: toIso(o.updatedAt)
      };
    });

    return {
      schemaVersion: aux?.schemaVersion || 6,
      categories,
      mediaLibrary: mediaRows.map(m => ({
        id: m.id,
        filename: m.filename,
        originalName: m.originalName || m.filename,
        url: m.url,
        role: m.role,
        altText: m.altText || '',
        sourceType: m.sourceType || 'Original Dakshayini Photo',
        rightsInfo: m.rightsInfo || '',
        assignedSku: m.assignedSku || '',
        assignedCategoryId: m.assignedCategoryId || '',
        mime: m.mimeType || 'image/jpeg',
        sizeBytes: m.sizeBytes || 0,
        createdAt: toIso(m.createdAt)
      })),
      banners: aux?.banners || undefined,
      users,
      products,
      orders,
      enquiries: enquiryRows.map(e => ({
        id: e.id,
        name: e.name,
        email: e.email,
        phone: e.phone,
        businessName: e.businessName || '',
        quantity: e.quantity || '',
        requirement: e.requirement || '',
        message: e.message || '',
        notes: e.notes || '',
        status: e.status,
        createdAt: toIso(e.createdAt)
      })),
      messages: Array.isArray(aux?.messages) ? aux.messages : [],
      coupons: couponRows.map(c => ({
        id: c.id,
        code: c.code,
        type: c.type,
        value: toNum(c.value, 0),
        minOrderAmount: toNum(c.minOrderAmount, 0),
        maxDiscount: toNum(c.maxDiscount, 0),
        usageLimit: c.usageLimit || 0,
        usedCount: c.usedCount || 0,
        expiresAt: c.expiresAt ? toIso(c.expiresAt) : null,
        active: Boolean(c.active),
        createdAt: toIso(c.createdAt)
      })),
      reviews: reviewRows.map(r => ({
        id: r.id,
        productId: r.productId,
        userId: r.userId,
        customerName: r.user?.name || 'Customer',
        rating: r.rating,
        comment: r.comment,
        verifiedPurchase: Boolean(r.verifiedPurchase),
        status: r.status,
        createdAt: toIso(r.createdAt)
      })),
      newsletter: Array.isArray(aux?.newsletter) ? aux.newsletter : [],
      wishlists,
      carts,
      quotations: quotationRows.map(q => ({
        id: q.id,
        quotationNumber: q.quotationNumber,
        userId: q.userId || null,
        companyName: q.companyName,
        gstin: q.gstin || '',
        contactName: q.contactName,
        email: q.email,
        phone: q.phone,
        items: Array.isArray(q.items) ? q.items : [],
        totalEstimated: toNum(q.totalEstimated, 0),
        status: q.status,
        notes: q.notes || '',
        adminNotes: q.adminNotes || '',
        orderId: q.orderId || '',
        createdAt: toIso(q.createdAt),
        updatedAt: toIso(q.updatedAt)
      })),
      marketPriceSources: sourceRows.map(s => ({
        id: s.id,
        name: s.name,
        websiteUrl: s.websiteUrl || '',
        accessMethod: s.accessMethod,
        notes: s.notes || ''
      })),
      marketPrices: marketPriceRows.map(mp => ({
        id: mp.id,
        productId: mp.productId,
        productName: mp.product?.name || '',
        sku: mp.sku || '',
        variety: mp.variety || '',
        sourceId: mp.sourceId,
        sourceName: mp.sourceName || '',
        sourceUrl: mp.sourceUrl || '',
        priceType: mp.priceType,
        grade: mp.grade || '',
        origin: mp.origin || '',
        packSizeLabel: mp.packSizeLabel || '',
        packWeightKg: toNum(mp.packWeightKg, 1),
        mrp: toNum(mp.mrp, 0),
        offerPrice: toNum(mp.offerPrice, toNum(mp.observedPackPrice, 0)),
        observedPackPrice: toNum(mp.observedPackPrice, 0),
        pricePer100g: toNum(mp.pricePer100g, 0),
        pricePerKg: toNum(mp.pricePerKg, 0),
        availability: mp.availability || '',
        dataFreshness: mp.dataFreshness || 'RECENT REFERENCE PRICE',
        status: mp.status,
        label: mp.label || '',
        collectedAt: toIso(mp.collectedAt),
        approvedBy: mp.approvedBy || ''
      })),
      marketPriceHistory: marketHistoryRows.map(mh => ({
        id: mh.id,
        productId: mh.productId,
        oldPricePerKg: toNum(mh.oldPricePerKg, 0),
        newPricePerKg: toNum(mh.newPricePerKg, 0),
        reason: mh.reason,
        approvedBy: mh.approvedBy,
        createdAt: toIso(mh.createdAt)
      })),
      notifications: notificationRows.map(n => ({
        id: n.id,
        userId: n.userId || null,
        channel: n.channel,
        recipient: n.recipient,
        subject: n.subject,
        body: n.body,
        status: n.status,
        orderId: n.orderId || '',
        createdAt: toIso(n.createdAt)
      })),
      inventoryMovements: invTxRows.map(tx => ({
        id: tx.id,
        productId: tx.variant?.product?.id || '',
        variantId: tx.variantId,
        productName: tx.variant?.product?.name || '',
        variantLabel: '',
        delta: tx.delta,
        previousStock: tx.previousStock,
        newStock: tx.newStock,
        reason: tx.reason,
        note: tx.note || '',
        orderId: tx.orderId || '',
        actorId: tx.actorId || 'system',
        actorEmail: tx.actor?.email || 'system',
        createdAt: toIso(tx.createdAt)
      })),
      auditLogs: auditRows.map(a => ({
        id: a.id,
        actorId: a.actorId || 'system',
        actorEmail: a.actorEmail,
        action: a.action,
        entityType: a.entityType,
        entityId: a.entityId,
        summary: a.summary,
        meta: a.meta || {},
        createdAt: toIso(a.createdAt)
      })),
      passwordResets: Array.isArray(aux?.passwordResets) ? aux.passwordResets : [],
      idempotencyRecords: Array.isArray(aux?.idempotencyRecords) ? aux.idempotencyRecords : [],
      processedWebhooks: Array.isArray(aux?.processedWebhooks) ? aux.processedWebhooks : [],
      settings: settingsDefault || {}
    };
  }

  async save(store) {
    if (!store) return;
    const db = await this.getClient();
    await db.$transaction(async tx => {
      // 1. Roles
      const roleMap = {};
      for (const name of Object.keys(ROLE_DESCRIPTIONS)) {
        const r = await tx.role.upsert({
          where: { name },
          create: { id: `role-${name}`, name, description: ROLE_DESCRIPTIONS[name] },
          update: { description: ROLE_DESCRIPTIONS[name] }
        });
        roleMap[name] = r.id;
      }

      // 2. Store Settings + Auxiliary State
      await tx.storeSetting.upsert({
        where: { id: 'default' },
        create: { id: 'default', data: store.settings || {} },
        update: { data: store.settings || {} }
      });
      await tx.storeSetting.upsert({
        where: { id: 'auxiliary' },
        create: {
          id: 'auxiliary',
          data: {
            schemaVersion: store.schemaVersion || 6,
            banners: store.banners || {},
            messages: store.messages || [],
            newsletter: store.newsletter || [],
            passwordResets: store.passwordResets || [],
            idempotencyRecords: store.idempotencyRecords || [],
            processedWebhooks: store.processedWebhooks || []
          }
        },
        update: {
          data: {
            schemaVersion: store.schemaVersion || 6,
            banners: store.banners || {},
            messages: store.messages || [],
            newsletter: store.newsletter || [],
            passwordResets: store.passwordResets || [],
            idempotencyRecords: store.idempotencyRecords || [],
            processedWebhooks: store.processedWebhooks || []
          }
        }
      });

      // 3. Categories
      const catIds = (store.categories || []).map(c => c.id);
      for (const c of (store.categories || [])) {
        await tx.category.upsert({
          where: { id: c.id },
          create: {
            id: c.id,
            name: c.name,
            code: c.code || null,
            icon: c.icon || null,
            imageUrl: c.imageUrl || null,
            altText: c.altText || null,
            active: c.active !== false,
            description: c.description || null
          },
          update: {
            name: c.name,
            code: c.code || null,
            icon: c.icon || null,
            imageUrl: c.imageUrl || null,
            altText: c.altText || null,
            active: c.active !== false,
            description: c.description || null
          }
        });
      }
      if (catIds.length) {
        await tx.category.deleteMany({ where: { id: { notIn: catIds } } });
      }

      // 4. Users & Addresses
      const userIds = new Set();
      for (const u of (store.users || [])) {
        userIds.add(u.id);
        const roleId = roleMap[u.role] || roleMap.customer;
        const usernameVal = u.username ? clean(u.username, 60).toLowerCase() : null;
        await tx.user.upsert({
          where: { id: u.id },
          create: {
            id: u.id,
            name: u.name,
            username: usernameVal,
            email: u.email,
            phone: u.phone || null,
            passwordHash: u.passwordHash,
            roleId,
            active: u.active !== false,
            tokenVersion: u.tokenVersion || 1,
            companyName: u.businessProfile?.companyName || null,
            gstin: u.businessProfile?.gstin || null,
            wholesaleApproved: Boolean(u.businessProfile?.wholesaleApproved),
            supportNotes: u.supportNotes || null
          },
          update: {
            name: u.name,
            username: usernameVal,
            email: u.email,
            phone: u.phone || null,
            passwordHash: u.passwordHash,
            roleId,
            active: u.active !== false,
            tokenVersion: u.tokenVersion || 1,
            companyName: u.businessProfile?.companyName || null,
            gstin: u.businessProfile?.gstin || null,
            wholesaleApproved: Boolean(u.businessProfile?.wholesaleApproved),
            supportNotes: u.supportNotes || null
          }
        });
        await tx.address.deleteMany({ where: { userId: u.id } });
        for (const a of (u.addresses || [])) {
          await tx.address.create({
            data: {
              id: a.id || uid(),
              userId: u.id,
              label: a.label || 'Home',
              fullName: a.fullName || u.name,
              phone: a.phone || u.phone || '0000000000',
              line1: a.line1 || '',
              line2: a.line2 || null,
              city: a.city || '',
              state: a.state || '',
              postalCode: a.postalCode || '',
              landmark: a.landmark || null,
              isDefault: Boolean(a.isDefault)
            }
          });
        }
      }

      // 5. Products, Variants, Inventory & Images
      const variantIds = new Set();
      const prodIds = new Set();
      for (const p of (store.products || [])) {
        prodIds.add(p.id);
        await tx.product.upsert({
          where: { id: p.id },
          create: {
            id: p.id,
            sku: p.sku,
            barcode: p.barcode || null,
            name: p.name,
            categoryId: p.categoryId,
            brand: p.brand || 'Dakshayini Dry Fruits',
            origin: p.origin || null,
            varietyGrade: p.varietyGrade || null,
            qualityClass: p.qualityClass || null,
            pricePerKg: toNum(p.pricePerKg, 0),
            mrpPerKg: toNum(p.mrpPerKg, 0),
            wholesalePricePerKg: toNum(p.wholesalePricePerKg, 0),
            costPricePerKg: toNum(p.costPricePerKg, 0),
            minOrderQuantityKg: toNum(p.minOrderQuantityKg, 5),
            price: toNum(p.price, 0),
            compareAtPrice: toNum(p.compareAtPrice, 0),
            costPrice: toNum(p.costPrice, 0),
            weight: p.weight || 'Standard',
            taxRate: toNum(p.taxRate, 5),
            description: p.description || '',
            ingredients: p.ingredients || null,
            storageInstructions: p.storageInstructions || null,
            allergenInfo: p.allergenInfo || null,
            bestBefore: p.bestBefore || null,
            nutritionalInfo: p.nutritionalInfo || null,
            tags: p.tags || [],
            highlights: p.highlights || [],
            imageStatus: p.imageStatus || 'READY',
            featured: Boolean(p.featured),
            newArrival: Boolean(p.newArrival),
            bestSeller: Boolean(p.bestSeller),
            status: p.status || 'active',
            isSampleData: Boolean(p.isSampleData),
            seoTitle: p.seoTitle || null,
            seoDescription: p.seoDescription || null
          },
          update: {
            sku: p.sku,
            barcode: p.barcode || null,
            name: p.name,
            categoryId: p.categoryId,
            brand: p.brand || 'Dakshayini Dry Fruits',
            origin: p.origin || null,
            varietyGrade: p.varietyGrade || null,
            qualityClass: p.qualityClass || null,
            pricePerKg: toNum(p.pricePerKg, 0),
            mrpPerKg: toNum(p.mrpPerKg, 0),
            wholesalePricePerKg: toNum(p.wholesalePricePerKg, 0),
            costPricePerKg: toNum(p.costPricePerKg, 0),
            minOrderQuantityKg: toNum(p.minOrderQuantityKg, 5),
            price: toNum(p.price, 0),
            compareAtPrice: toNum(p.compareAtPrice, 0),
            costPrice: toNum(p.costPrice, 0),
            weight: p.weight || 'Standard',
            taxRate: toNum(p.taxRate, 5),
            description: p.description || '',
            ingredients: p.ingredients || null,
            storageInstructions: p.storageInstructions || null,
            allergenInfo: p.allergenInfo || null,
            bestBefore: p.bestBefore || null,
            nutritionalInfo: p.nutritionalInfo || null,
            tags: p.tags || [],
            highlights: p.highlights || [],
            imageStatus: p.imageStatus || 'READY',
            featured: Boolean(p.featured),
            newArrival: Boolean(p.newArrival),
            bestSeller: Boolean(p.bestSeller),
            status: p.status || 'active',
            isSampleData: Boolean(p.isSampleData),
            seoTitle: p.seoTitle || null,
            seoDescription: p.seoDescription || null
          }
        });

        const curVariantIds = [];
        for (const v of (p.variants || [])) {
          variantIds.add(v.id);
          curVariantIds.push(v.id);
          await tx.productVariant.upsert({
            where: { id: v.id },
            create: {
              id: v.id,
              productId: p.id,
              label: v.label,
              weightKg: toNum(v.weightKg, 0.25),
              sku: v.sku,
              price: toNum(v.price, 0),
              compareAtPrice: toNum(v.compareAtPrice, 0),
              costPrice: toNum(v.costPrice, 0)
            },
            update: {
              label: v.label,
              weightKg: toNum(v.weightKg, 0.25),
              sku: v.sku,
              price: toNum(v.price, 0),
              compareAtPrice: toNum(v.compareAtPrice, 0),
              costPrice: toNum(v.costPrice, 0)
            }
          });
          await tx.inventory.upsert({
            where: { variantId: v.id },
            create: {
              id: `inv-${v.id}`,
              variantId: v.id,
              stock: Math.max(0, Math.floor(toNum(v.stock, 0))),
              lowStockThreshold: Math.max(0, Math.floor(toNum(v.lowStockThreshold, 5)))
            },
            update: {
              stock: Math.max(0, Math.floor(toNum(v.stock, 0))),
              lowStockThreshold: Math.max(0, Math.floor(toNum(v.lowStockThreshold, 5)))
            }
          });
        }
        if (curVariantIds.length) {
          await tx.productVariant.deleteMany({ where: { productId: p.id, id: { notIn: curVariantIds } } });
        }

        await tx.productImage.deleteMany({ where: { productId: p.id } });
        const imgEntries = (p.media && p.media.length)
          ? p.media
          : (p.images || []).map(url => ({ url, role: 'PRIMARY PRODUCT IMAGE', altText: p.name }));
        let idx = 0;
        for (const img of imgEntries) {
          if (!img?.url) continue;
          await tx.productImage.create({
            data: {
              id: uid(),
              productId: p.id,
              url: img.url,
              role: img.role || 'PRIMARY PRODUCT IMAGE',
              altText: img.altText || p.name,
              sourceType: img.sourceType || null,
              rightsInfo: img.rightsInfo || null,
              sortOrder: idx++
            }
          });
        }
      }

      // 6. Media Library Metadata (preserve binaryData)
      const mediaIds = (store.mediaLibrary || []).map(m => m.id);
      for (const m of (store.mediaLibrary || [])) {
        await tx.mediaAsset.upsert({
          where: { filename: m.filename },
          create: {
            id: m.id,
            filename: m.filename,
            originalName: m.originalName || m.filename,
            url: m.url,
            role: m.role || 'PRIMARY PRODUCT IMAGE',
            altText: m.altText || null,
            sourceType: m.sourceType || null,
            rightsInfo: m.rightsInfo || null,
            assignedSku: m.assignedSku || null,
            assignedCategoryId: m.assignedCategoryId || null,
            mimeType: m.mime || null,
            sizeBytes: toNum(m.sizeBytes, 0)
          },
          update: {
            role: m.role || 'PRIMARY PRODUCT IMAGE',
            altText: m.altText || null,
            sourceType: m.sourceType || null,
            rightsInfo: m.rightsInfo || null,
            assignedSku: m.assignedSku || null,
            assignedCategoryId: m.assignedCategoryId || null
          }
        });
      }
      if (mediaIds.length) {
        await tx.mediaAsset.deleteMany({ where: { id: { notIn: mediaIds } } });
      } else {
        await tx.mediaAsset.deleteMany({});
      }

      // 7. Carts & Wishlists
      for (const [userId, cart] of Object.entries(store.carts || {})) {
        if (!userIds.has(userId)) continue;
        const c = await tx.cart.upsert({
          where: { userId },
          create: { id: `cart-${userId}`, userId },
          update: { updatedAt: new Date() }
        });
        await tx.cartItem.deleteMany({ where: { cartId: c.id } });
        for (const item of (cart.items || [])) {
          if (!variantIds.has(item.variantId)) continue;
          await tx.cartItem.create({
            data: { id: uid(), cartId: c.id, variantId: item.variantId, quantity: Math.max(1, Number(item.quantity || 1)) }
          });
        }
      }

      for (const [userId, productIds] of Object.entries(store.wishlists || {})) {
        if (!userIds.has(userId)) continue;
        await tx.wishlist.deleteMany({ where: { userId } });
        for (const productId of (productIds || [])) {
          if (!prodIds.has(productId)) continue;
          await tx.wishlist.create({ data: { id: uid(), userId, productId } });
        }
      }

      // 8. Coupons
      const couponIds = (store.coupons || []).map(c => c.id);
      for (const c of (store.coupons || [])) {
        await tx.coupon.upsert({
          where: { id: c.id },
          create: {
            id: c.id,
            code: c.code,
            type: c.type,
            value: toNum(c.value, 0),
            minOrderAmount: toNum(c.minOrderAmount, 0),
            maxDiscount: toNum(c.maxDiscount, 0),
            usageLimit: toNum(c.usageLimit, 0),
            usedCount: toNum(c.usedCount, 0),
            expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
            active: c.active !== false
          },
          update: {
            code: c.code,
            type: c.type,
            value: toNum(c.value, 0),
            minOrderAmount: toNum(c.minOrderAmount, 0),
            maxDiscount: toNum(c.maxDiscount, 0),
            usageLimit: toNum(c.usageLimit, 0),
            usedCount: toNum(c.usedCount, 0),
            expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
            active: c.active !== false
          }
        });
      }
      if (couponIds.length) {
        await tx.coupon.deleteMany({ where: { id: { notIn: couponIds } } });
      } else {
        await tx.coupon.deleteMany({});
      }

      // 9. Orders, Order Items, Payments & Shipments
      for (const o of (store.orders || [])) {
        if (!userIds.has(o.userId)) continue;
        await tx.order.upsert({
          where: { id: o.id },
          create: {
            id: o.id,
            orderNumber: o.orderNumber,
            userId: o.userId,
            orderType: o.orderType || 'retail',
            shippingAddress: o.shippingAddress || {},
            subtotal: toNum(o.subtotal, 0),
            discountTotal: toNum(o.discountTotal, 0),
            taxTotal: toNum(o.taxTotal, 0),
            shipping: toNum(o.shipping, 0),
            total: toNum(o.total, 0),
            couponCode: o.couponCode || null,
            paymentMethod: o.paymentMethod || 'COD',
            paymentStatus: o.paymentStatus || 'Pending',
            status: o.status || 'Placed',
            stockRestored: Boolean(o.stockRestored),
            notes: o.notes || null,
            internalNotes: o.internalNotes || null,
            statusHistory: o.statusHistory || [],
            paymentDetails: o.paymentDetails || null
          },
          update: {
            paymentStatus: o.paymentStatus || 'Pending',
            status: o.status || 'Placed',
            stockRestored: Boolean(o.stockRestored),
            notes: o.notes || null,
            internalNotes: o.internalNotes || null,
            statusHistory: o.statusHistory || [],
            paymentDetails: o.paymentDetails || null
          }
        });

        const existingItems = await tx.orderItem.count({ where: { orderId: o.id } });
        if (!existingItems) {
          for (const item of (o.items || [])) {
            await tx.orderItem.create({
              data: {
                id: item.id || uid(),
                orderId: o.id,
                variantId: variantIds.has(item.variantId) ? item.variantId : null,
                sku: item.sku || '',
                name: item.name || '',
                weight: item.weight || 'Standard',
                unitPrice: toNum(item.unitPrice, 0),
                taxRate: toNum(item.taxRate, 0),
                taxAmount: toNum(item.taxAmount, 0),
                quantity: Math.max(1, Number(item.quantity || 1)),
                lineTotal: toNum(item.lineTotal, 0)
              }
            });
          }
        }

        if (o.paymentDetails || o.paymentMethod) {
          await tx.payment.upsert({
            where: { id: `pay-${o.id}` },
            create: {
              id: `pay-${o.id}`,
              orderId: o.id,
              provider: o.paymentDetails?.provider || String(o.paymentMethod || 'cod').toLowerCase(),
              providerOrderId: o.paymentDetails?.razorpayOrderId || null,
              providerPaymentId: o.paymentDetails?.razorpayPaymentId || null,
              amount: toNum(o.total, 0),
              status: o.paymentStatus || 'Pending',
              rawMeta: o.paymentDetails || null
            },
            update: {
              providerOrderId: o.paymentDetails?.razorpayOrderId || null,
              providerPaymentId: o.paymentDetails?.razorpayPaymentId || null,
              status: o.paymentStatus || 'Pending',
              rawMeta: o.paymentDetails || null
            }
          });
        }

        await tx.shipment.upsert({
          where: { id: `ship-${o.id}` },
          create: {
            id: `ship-${o.id}`,
            orderId: o.id,
            carrier: o.carrier || null,
            trackingNumber: o.trackingNumber || null,
            status: o.status || 'Pending'
          },
          update: {
            carrier: o.carrier || null,
            trackingNumber: o.trackingNumber || null,
            status: o.status || 'Pending'
          }
        });
      }

      // 10. Reviews
      for (const r of (store.reviews || [])) {
        if (!prodIds.has(r.productId) || !userIds.has(r.userId)) continue;
        await tx.review.upsert({
          where: { id: r.id },
          create: {
            id: r.id,
            productId: r.productId,
            userId: r.userId,
            rating: Number(r.rating || 5),
            comment: r.comment || '',
            verifiedPurchase: Boolean(r.verifiedPurchase),
            status: r.status || 'Pending'
          },
          update: { status: r.status || 'Pending' }
        });
      }

      // 11. Market Price Sources, Entries & History
      for (const s of (store.marketPriceSources || [])) {
        await tx.marketPriceSource.upsert({
          where: { id: s.id },
          create: {
            id: s.id,
            name: s.name,
            websiteUrl: s.websiteUrl || null,
            accessMethod: s.accessMethod || 'Manual',
            notes: s.notes || null
          },
          update: {
            name: s.name,
            websiteUrl: s.websiteUrl || null,
            accessMethod: s.accessMethod || 'Manual',
            notes: s.notes || null
          }
        });
      }
      for (const mp of (store.marketPrices || [])) {
        if (!prodIds.has(mp.productId)) continue;
        await tx.marketPrice.upsert({
          where: { id: mp.id },
          create: {
            id: mp.id,
            productId: mp.productId,
            sku: mp.sku || null,
            variety: mp.variety || null,
            sourceId: mp.sourceId,
            sourceName: mp.sourceName || null,
            sourceUrl: mp.sourceUrl || null,
            priceType: mp.priceType || 'retail',
            grade: mp.grade || null,
            origin: mp.origin || null,
            packSizeLabel: mp.packSizeLabel || null,
            packWeightKg: toNum(mp.packWeightKg, 1),
            mrp: toNum(mp.mrp, 0),
            offerPrice: toNum(mp.offerPrice, 0),
            observedPackPrice: toNum(mp.observedPackPrice, 0),
            pricePer100g: toNum(mp.pricePer100g, 0),
            pricePerKg: toNum(mp.pricePerKg, 0),
            availability: mp.availability || null,
            dataFreshness: mp.dataFreshness || null,
            status: mp.status || 'Verified Reference',
            label: mp.label || null,
            approvedBy: mp.approvedBy || null
          },
          update: {
            observedPackPrice: toNum(mp.observedPackPrice, 0),
            pricePerKg: toNum(mp.pricePerKg, 0),
            status: mp.status || 'Verified Reference',
            approvedBy: mp.approvedBy || null
          }
        });
      }
      for (const mh of (store.marketPriceHistory || []).slice(0, 200)) {
        if (!prodIds.has(mh.productId)) continue;
        await tx.marketPriceHistory.upsert({
          where: { id: mh.id },
          create: {
            id: mh.id,
            productId: mh.productId,
            oldPricePerKg: toNum(mh.oldPricePerKg, 0),
            newPricePerKg: toNum(mh.newPricePerKg, 0),
            reason: mh.reason || '',
            approvedBy: mh.approvedBy || ''
          },
          update: {}
        });
      }

      // 12. Enquiries & Quotations
      for (const e of (store.enquiries || [])) {
        await tx.bulkEnquiry.upsert({
          where: { id: e.id },
          create: {
            id: e.id,
            name: e.name,
            email: e.email,
            phone: e.phone,
            businessName: e.businessName || null,
            quantity: e.quantity || null,
            requirement: e.requirement || null,
            message: e.message || null,
            notes: e.notes || null,
            status: e.status || 'New'
          },
          update: {
            notes: e.notes || null,
            status: e.status || 'New'
          }
        });
      }
      for (const q of (store.quotations || [])) {
        await tx.quotation.upsert({
          where: { id: q.id },
          create: {
            id: q.id,
            quotationNumber: q.quotationNumber,
            userId: q.userId && userIds.has(q.userId) ? q.userId : null,
            companyName: q.companyName,
            gstin: q.gstin || null,
            contactName: q.contactName,
            email: q.email,
            phone: q.phone,
            items: q.items || [],
            totalEstimated: toNum(q.totalEstimated, 0),
            status: q.status || 'Requested',
            notes: q.notes || null,
            adminNotes: q.adminNotes || null,
            orderId: q.orderId || null
          },
          update: {
            status: q.status || 'Requested',
            adminNotes: q.adminNotes || null,
            orderId: q.orderId || null
          }
        });
      }

      // 13. Append-only logs (Inventory Transactions, Notifications, Audit Logs)
      for (const m of (store.inventoryMovements || []).slice(0, 100)) {
        if (!variantIds.has(m.variantId)) continue;
        await tx.inventoryTransaction.upsert({
          where: { id: m.id },
          create: {
            id: m.id,
            variantId: m.variantId,
            delta: Number(m.delta || 0),
            previousStock: Number(m.previousStock || 0),
            newStock: Number(m.newStock || 0),
            reason: m.reason || 'Adjustment',
            note: m.note || null,
            orderId: m.orderId || null,
            actorId: m.actorId && userIds.has(m.actorId) ? m.actorId : null
          },
          update: {}
        });
      }
      for (const n of (store.notifications || []).slice(0, 100)) {
        await tx.notification.upsert({
          where: { id: n.id },
          create: {
            id: n.id,
            userId: n.userId && userIds.has(n.userId) ? n.userId : null,
            channel: n.channel || 'email',
            recipient: n.recipient || '',
            subject: n.subject || '',
            body: n.body || '',
            status: n.status || 'Not Configured',
            orderId: n.orderId || null
          },
          update: {}
        });
      }
      for (const a of (store.auditLogs || []).slice(0, 100)) {
        await tx.auditLog.upsert({
          where: { id: a.id },
          create: {
            id: a.id,
            actorId: a.actorId && userIds.has(a.actorId) ? a.actorId : null,
            actorEmail: a.actorEmail || 'system',
            action: a.action || '',
            entityType: a.entityType || '',
            entityId: a.entityId || '',
            summary: a.summary || '',
            meta: a.meta || {}
          },
          update: {}
        });
      }
    }, { maxWait: 15000, timeout: 60000 });
  }
}

module.exports = { PostgresStoreRepository };
