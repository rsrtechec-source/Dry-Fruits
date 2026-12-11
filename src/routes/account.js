const express = require('express');
const {
  uid,
  now,
  clean,
  isValidIndianPhone,
  isValidPincode,
  safeUser
} = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth } = require('../middleware/auth');
const { AppError, asyncRoute } = require('../middleware/security');

function normaliseAddressInput(body) {
  const addr = {
    label: clean(body.label || 'Home', 40),
    fullName: clean(body.fullName, 80),
    phone: clean(body.phone, 20),
    line1: clean(body.line1, 180),
    line2: clean(body.line2 || '', 180),
    city: clean(body.city, 80),
    state: clean(body.state, 80),
    postalCode: clean(body.postalCode, 10),
    landmark: clean(body.landmark || '', 120),
    isDefault: Boolean(body.isDefault)
  };
  if (!addr.fullName || !addr.line1 || !addr.city || !addr.state) {
    throw new AppError(400, 'Please fill in full name, address line 1, city and state.');
  }
  if (!isValidIndianPhone(addr.phone)) {
    throw new AppError(400, 'Enter a valid 10-digit Indian mobile number.');
  }
  if (!isValidPincode(addr.postalCode)) {
    throw new AppError(400, 'Enter a valid 6-digit PIN code.');
  }
  return addr;
}

function createAccountRouter() {
  const router = express.Router();
  router.use(requireAuth);

  router.get('/profile', (req, res) => {
    res.json({ user: safeUser(req.user) });
  });

  router.patch('/profile', asyncRoute(async (req, res) => {
    const name = req.body.name !== undefined ? clean(req.body.name, 80) : req.user.name;
    const phone = req.body.phone !== undefined ? clean(req.body.phone, 20) : req.user.phone;
    if (!name || name.length < 2) {
      throw new AppError(400, 'Name must be at least 2 characters.');
    }
    if (phone && !isValidIndianPhone(phone)) {
      throw new AppError(400, 'Enter a valid 10-digit Indian mobile number.');
    }
    req.user.name = name;
    req.user.phone = phone;
    req.user.updatedAt = now();
    await storeManager.save();
    res.json({ user: safeUser(req.user), message: 'Profile updated.' });
  }));

  router.get('/addresses', (req, res) => {
    res.json(Array.isArray(req.user.addresses) ? req.user.addresses : []);
  });

  router.post('/addresses', asyncRoute(async (req, res) => {
    const addr = normaliseAddressInput(req.body);
    req.user.addresses = Array.isArray(req.user.addresses) ? req.user.addresses : [];
    if (req.user.addresses.length >= 10) {
      throw new AppError(400, 'You can save up to 10 addresses.');
    }
    const created = { id: uid(), ...addr, createdAt: now(), updatedAt: now() };
    if (created.isDefault || req.user.addresses.length === 0) {
      req.user.addresses.forEach(a => { a.isDefault = false; });
      created.isDefault = true;
    }
    req.user.addresses.push(created);
    req.user.updatedAt = now();
    await storeManager.save();
    res.status(201).json(created);
  }));

  router.patch('/addresses/:id', asyncRoute(async (req, res) => {
    req.user.addresses = Array.isArray(req.user.addresses) ? req.user.addresses : [];
    const addr = req.user.addresses.find(a => a.id === req.params.id);
    if (!addr) throw new AppError(404, 'Address not found.');
    const updated = normaliseAddressInput({ ...addr, ...req.body });
    if (updated.isDefault) {
      req.user.addresses.forEach(a => { a.isDefault = false; });
    }
    Object.assign(addr, updated, { updatedAt: now() });
    req.user.updatedAt = now();
    await storeManager.save();
    res.json(addr);
  }));

  router.delete('/addresses/:id', asyncRoute(async (req, res) => {
    req.user.addresses = Array.isArray(req.user.addresses) ? req.user.addresses : [];
    const idx = req.user.addresses.findIndex(a => a.id === req.params.id);
    if (idx === -1) throw new AppError(404, 'Address not found.');
    const removed = req.user.addresses.splice(idx, 1)[0];
    if (removed.isDefault && req.user.addresses.length) {
      req.user.addresses[0].isDefault = true;
    }
    req.user.updatedAt = now();
    await storeManager.save();
    res.json({ message: 'Address removed.' });
  }));

  // Wishlist (persisted per user)
  router.get('/wishlist', (req, res) => {
    const ids = storeManager.store.wishlists[req.user.id] || [];
    const items = ids
      .map(id => storeManager.store.products.find(p => p.id === id && p.active))
      .filter(Boolean)
      .map(p => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        categoryId: p.categoryId,
        price: p.price,
        compareAtPrice: p.compareAtPrice,
        weight: p.weight,
        emoji: p.emoji,
        images: p.images || [],
        stock: p.stock
      }));
    res.json(items);
  });

  router.post('/wishlist/:productId', asyncRoute(async (req, res) => {
    const pid = req.params.productId;
    const prod = storeManager.store.products.find(p => p.id === pid && p.active);
    if (!prod) throw new AppError(404, 'Product not found.');
    const list = storeManager.store.wishlists[req.user.id] || [];
    if (!list.includes(pid)) {
      list.unshift(pid);
      storeManager.store.wishlists[req.user.id] = list.slice(0, 100);
      await storeManager.save();
    }
    res.status(201).json({ productIds: storeManager.store.wishlists[req.user.id] });
  }));

  router.delete('/wishlist/:productId', asyncRoute(async (req, res) => {
    const pid = req.params.productId;
    const list = storeManager.store.wishlists[req.user.id] || [];
    storeManager.store.wishlists[req.user.id] = list.filter(id => id !== pid);
    await storeManager.save();
    res.json({ productIds: storeManager.store.wishlists[req.user.id] });
  }));

  // Persistent server-side cart
  router.get('/cart', (req, res) => {
    const items = storeManager.store.carts[req.user.id] || [];
    res.json({ items });
  });

  router.put('/cart', asyncRoute(async (req, res) => {
    const itemsIn = Array.isArray(req.body.items) ? req.body.items : [];
    const cleaned = itemsIn.slice(0, 50).map(item => ({
      productId: String(item.productId || '').slice(0, 80),
      variantId: String(item.variantId || '').slice(0, 80),
      quantity: Math.max(1, Math.min(50, Math.floor(Number(item.quantity || 1))))
    })).filter(i => i.productId);
    storeManager.store.carts[req.user.id] = cleaned;
    await storeManager.save();
    res.json({ items: cleaned });
  }));

  return router;
}

module.exports = { createAccountRouter };
