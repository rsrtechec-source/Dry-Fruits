const express = require('express');
const bcrypt = require('bcryptjs');
const {
  uid,
  now,
  clean,
  cleanMultiline,
  emailNorm,
  asNumber,
  money,
  isValidEmail,
  isValidIndianPhone,
  isValidPincode,
  safeUser,
  QUOTATION_STATUSES
} = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth, optionalAuth, requireStaff, setAuthCookies, signToken } = require('../middleware/auth');
const { AppError, asyncRoute, createAuthLimiter } = require('../middleware/security');
const { syncProductTotalStock } = require('../services/orders');

function tierDiscountPercent(totalKg) {
  if (totalKg >= 50) return 10;
  if (totalKg >= 25) return 6;
  if (totalKg >= 10) return 3;
  return 0;
}

function createB2BRouter() {
  const router = express.Router();
  const authLimiter = createAuthLimiter();

  // Wholesale buyer registration
  router.post('/register', authLimiter, asyncRoute(async (req, res) => {
    const name = clean(req.body.name, 80);
    const email = emailNorm(req.body.email);
    const phone = clean(req.body.phone, 20);
    const password = String(req.body.password || '');
    const companyName = clean(req.body.companyName, 140);
    const gstin = clean(req.body.gstin || '', 20).toUpperCase();
    const businessType = clean(req.body.businessType || 'Retailer / Distributor', 80);

    if (name.length < 2 || !isValidEmail(email) || password.length < 8 || !companyName) {
      throw new AppError(400, 'Provide contact name, company name, valid email and password (min 8 chars).');
    }
    if (!isValidIndianPhone(phone)) {
      throw new AppError(400, 'Provide a valid 10-digit Indian mobile number.');
    }
    if (gstin && !/^[0-9A-Z]{15}$/.test(gstin)) {
      throw new AppError(400, 'GSTIN must be a valid 15-character alphanumeric code.');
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
      role: 'wholesale',
      active: true,
      tokenVersion: 1,
      addresses: [],
      businessProfile: {
        companyName,
        gstin,
        businessType,
        approved: false,
        registeredAt: now()
      },
      supportNotes: '',
      createdAt: now(),
      updatedAt: now()
    };

    storeManager.store.users.push(user);
    await storeManager.save();

    const token = signToken(user);
    const csrfToken = setAuthCookies(res, token);
    res.status(201).json({
      token,
      csrfToken,
      user: safeUser(user),
      message: 'Wholesale account created. You can request custom quotations right away.'
    });
  }));

  // Wholesale product catalogue with MOQ & volume tiers
  router.get('/catalog', (req, res) => {
    const items = storeManager.store.products
      .filter(p => p.active && p.status === 'active')
      .map(p => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        categoryId: p.categoryId,
        origin: p.origin,
        varietyGrade: p.varietyGrade,
        retailPricePerKg: p.pricePerKg,
        wholesalePricePerKg: p.wholesalePricePerKg || Math.round(p.pricePerKg * 0.85),
        minOrderQuantityKg: p.minOrderQuantityKg || 5,
        stock: p.stock,
        tiers: [
          { minKg: 5, discountPct: 0 },
          { minKg: 10, discountPct: 3 },
          { minKg: 25, discountPct: 6 },
          { minKg: 50, discountPct: 10 }
        ]
      }));
    res.json(items);
  });

  // Submit wholesale quotation request
  router.post('/quotations', optionalAuth, asyncRoute(async (req, res) => {
    const companyName = clean(req.body.companyName || req.user?.businessProfile?.companyName || '', 140);
    const gstin = clean(req.body.gstin || req.user?.businessProfile?.gstin || '', 20).toUpperCase();
    const contactName = clean(req.body.contactName || req.user?.name || '', 80);
    const email = emailNorm(req.body.email || req.user?.email || '');
    const phone = clean(req.body.phone || req.user?.phone || '', 20);
    const itemsIn = Array.isArray(req.body.items) ? req.body.items : [];
    const notes = cleanMultiline(req.body.notes || '', 800);

    if (!companyName || contactName.length < 2 || !isValidEmail(email) || !isValidIndianPhone(phone)) {
      throw new AppError(400, 'Provide company name, contact name, valid email and 10-digit phone.');
    }
    if (!itemsIn.length || itemsIn.length > 30) {
      throw new AppError(400, 'Select at least 1 product for your wholesale quotation.');
    }

    let totalKg = 0;
    const lines = [];
    for (const item of itemsIn) {
      const product = storeManager.store.products.find(p => p.id === clean(item.productId, 80) && p.active);
      if (!product) throw new AppError(400, 'One or more selected products were not found.');
      const qtyKg = asNumber(item.quantityKg, 0);
      const moq = product.minOrderQuantityKg || 5;
      if (qtyKg < moq) {
        throw new AppError(400, `Minimum wholesale quantity for ${product.name} is ${moq} kg.`);
      }
      totalKg += qtyKg;
      const baseRate = product.wholesalePricePerKg || Math.round(product.pricePerKg * 0.85);
      lines.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        quantityKg: qtyKg,
        quotedRatePerKg: baseRate,
        lineTotal: money(baseRate * qtyKg)
      });
    }

    const tierPct = tierDiscountPercent(totalKg);
    const rawTotal = money(lines.reduce((s, l) => s + l.lineTotal, 0));
    const discountAmount = money((rawTotal * tierPct) / 100);
    const totalEstimated = money(rawTotal - discountAmount);

    const quotation = {
      id: uid(),
      quotationNumber: `DKY-Q-${Date.now().toString().slice(-6)}`,
      userId: req.user?.id || null,
      companyName,
      gstin,
      contactName,
      email,
      phone,
      items: lines,
      totalKg,
      tierDiscountPercent: tierPct,
      discountAmount,
      totalEstimated,
      status: 'Requested',
      notes,
      adminNotes: '',
      orderId: '',
      createdAt: now(),
      updatedAt: now()
    };

    storeManager.store.quotations.unshift(quotation);
    await storeManager.save();
    res.status(201).json({ message: 'Wholesale quotation request submitted.', quotation });
  }));

  router.get('/quotations/my', requireAuth, (req, res) => {
    const list = storeManager.store.quotations
      .filter(q => q.userId === req.user.id || q.email === req.user.email)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json(list);
  });

  // Confirm an Approved / Quoted quotation into a bulk order
  router.post('/quotations/:id/confirm', requireAuth, asyncRoute(async (req, res) => {
    const q = storeManager.store.quotations.find(x => x.id === req.params.id);
    if (!q) throw new AppError(404, 'Quotation not found.');
    const isOwner = q.userId === req.user.id || q.email === req.user.email;
    const isStaff = ['owner', 'admin', 'staff'].includes(req.user.role);
    if (!isOwner && !isStaff) {
      throw new AppError(403, 'You do not have permission to confirm this quotation.');
    }
    if (!['Quoted', 'Approved'].includes(q.status)) {
      throw new AppError(400, `Quotation must be Quoted or Approved before confirming (current: ${q.status}).`);
    }
    if (q.orderId) {
      throw new AppError(400, 'This quotation has already been converted into a bulk order.');
    }

    const addr = req.body.shippingAddress || {};
    if (!clean(addr.line1, 180) || !clean(addr.city, 80) || !clean(addr.state, 80) || !isValidPincode(addr.postalCode)) {
      throw new AppError(400, 'Provide delivery address line1, city, state and 6-digit PIN code.');
    }

    const orderId = uid();
    const orderNumber = `DKY-B2B-${Date.now().toString().slice(-6)}`;
    const order = {
      id: orderId,
      orderNumber,
      orderType: 'wholesale',
      quotationId: q.id,
      userId: q.userId || req.user.id,
      customer: { name: q.companyName, contactName: q.contactName, email: q.email, phone: q.phone, gstin: q.gstin },
      shippingAddress: {
        fullName: clean(addr.fullName || q.contactName, 80),
        phone: clean(addr.phone || q.phone, 20),
        line1: clean(addr.line1, 180),
        line2: clean(addr.line2 || '', 180),
        city: clean(addr.city, 80),
        state: clean(addr.state, 80),
        postalCode: clean(addr.postalCode, 10),
        landmark: clean(addr.landmark || '', 120)
      },
      items: q.items.map(i => ({
        productId: i.productId,
        variantId: '',
        sku: i.sku,
        name: i.name,
        weight: `${i.quantityKg} kg (Bulk)`,
        unitPrice: i.quotedRatePerKg,
        taxRate: 0,
        taxAmount: 0,
        quantity: i.quantityKg,
        lineTotal: i.lineTotal
      })),
      subtotal: money(q.items.reduce((s, i) => s + i.lineTotal, 0)),
      discountTotal: q.discountAmount || 0,
      taxTotal: 0,
      shipping: 0,
      total: q.totalEstimated,
      couponCode: '',
      paymentMethod: clean(req.body.paymentMethod || 'UPI', 20),
      paymentStatus: 'Pending Verification',
      status: 'Confirmed',
      notes: q.notes,
      trackingNumber: '',
      carrier: '',
      internalNotes: `Converted from quotation ${q.quotationNumber}`,
      stockRestored: false,
      statusHistory: [{ status: 'Confirmed', at: now(), by: req.user.email, note: `Bulk quotation ${q.quotationNumber} confirmed` }],
      createdAt: now(),
      updatedAt: now()
    };

    // Deduct approximate kg from 1kg variant if available
    for (const line of q.items) {
      const prod = storeManager.store.products.find(p => p.id === line.productId);
      const kgVar = prod?.variants?.find(v => v.weightKg === 1);
      if (prod && kgVar && kgVar.stock >= Math.ceil(line.quantityKg)) {
        const prev = kgVar.stock;
        kgVar.stock -= Math.ceil(line.quantityKg);
        syncProductTotalStock(prod);
        storeManager.recordStockMovement({
          productId: prod.id,
          variantId: kgVar.id,
          productName: prod.name,
          variantLabel: kgVar.label,
          delta: -Math.ceil(line.quantityKg),
          previousStock: prev,
          newStock: kgVar.stock,
          reason: 'Bulk Order Confirmed',
          note: orderNumber,
          actor: req.user,
          orderId
        });
      }
    }

    q.status = 'Converted';
    q.orderId = orderId;
    q.updatedAt = now();
    storeManager.store.orders.push(order);
    await storeManager.save();

    res.status(201).json({ message: 'Bulk order confirmed.', order, quotation: q });
  }));

  // Admin quotation management
  router.get('/admin/quotations', requireAuth, requireStaff, (req, res) => {
    res.json([...storeManager.store.quotations].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
  });

  router.patch('/admin/quotations/:id', requireAuth, requireStaff, asyncRoute(async (req, res) => {
    const q = storeManager.store.quotations.find(x => x.id === req.params.id);
    if (!q) throw new AppError(404, 'Quotation not found.');

    if (req.body.status && QUOTATION_STATUSES.includes(req.body.status)) {
      q.status = req.body.status;
    }
    if (req.body.adminNotes !== undefined) {
      q.adminNotes = cleanMultiline(req.body.adminNotes, 800);
    }
    if (Array.isArray(req.body.items)) {
      q.items = req.body.items.map(i => {
        const qtyKg = Math.max(1, asNumber(i.quantityKg, 1));
        const rate = Math.max(1, money(asNumber(i.quotedRatePerKg, 1)));
        return {
          productId: clean(i.productId, 80),
          sku: clean(i.sku, 40),
          name: clean(i.name, 120),
          quantityKg: qtyKg,
          quotedRatePerKg: rate,
          lineTotal: money(qtyKg * rate)
        };
      });
      const raw = money(q.items.reduce((s, l) => s + l.lineTotal, 0));
      const disc = money(asNumber(req.body.discountAmount, q.discountAmount || 0));
      q.discountAmount = Math.min(raw, Math.max(0, disc));
      q.totalEstimated = money(raw - q.discountAmount);
    } else if (req.body.totalEstimated !== undefined) {
      q.totalEstimated = Math.max(0, money(asNumber(req.body.totalEstimated, q.totalEstimated)));
    }

    q.updatedAt = now();
    storeManager.recordAudit({
      actor: req.user,
      action: 'quotation.update',
      entityType: 'quotation',
      entityId: q.id,
      summary: `Updated quotation ${q.quotationNumber}: status=${q.status}, total=₹${q.totalEstimated}`
    });
    await storeManager.save();
    res.json(q);
  }));

  router.patch('/admin/wholesale-users/:id', requireAuth, requireStaff, asyncRoute(async (req, res) => {
    const user = storeManager.store.users.find(u => u.id === req.params.id && u.role === 'wholesale');
    if (!user) throw new AppError(404, 'Wholesale account not found.');
    user.businessProfile = user.businessProfile || {};
    user.businessProfile.approved = Boolean(req.body.approved);
    user.updatedAt = now();
    storeManager.recordAudit({
      actor: req.user,
      action: 'wholesale.approve',
      entityType: 'user',
      entityId: user.id,
      summary: `${user.businessProfile.approved ? 'Approved' : 'Unapproved'} wholesale account ${user.email}`
    });
    await storeManager.save();
    res.json(safeUser(user));
  }));

  return router;
}

module.exports = { createB2BRouter };
