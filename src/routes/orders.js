const express = require('express');
const { uid, now, clean, cleanMultiline, asNumber } = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth } = require('../middleware/auth');
const { AppError, asyncRoute } = require('../middleware/security');
const { calculateCart, findActiveProduct } = require('../services/pricing');
const { createOrderFromCart, cancelOrderByCustomer } = require('../services/orders');

function customerOrderView(order) {
  const { internalNotes, ...safe } = order;
  return safe;
}

function createOrdersRouter() {
  const router = express.Router();

  router.post('/cart/validate', (req, res) => {
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    const couponCode = clean(req.body.couponCode || '', 40);
    const postalCode = clean(req.body.postalCode || '', 10);
    const summary = calculateCart(items, {
      couponCode,
      strictCoupon: false,
      postalCode
    });
    res.json(summary);
  });

  router.get('/orders/my', requireAuth, (req, res) => {
    const orders = storeManager.store.orders
      .filter(o => o.userId === req.user.id)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(customerOrderView);
    res.json(orders);
  });

  router.get('/orders/track', (req, res) => {
    const orderNumber = clean(req.query.orderNumber || '', 40).toUpperCase();
    const contact = clean(req.query.contact || '', 120).toLowerCase();
    if (!orderNumber || !contact) {
      return res.status(400).json({ error: 'Enter both your order number and email or mobile number.' });
    }
    const order = storeManager.store.orders.find(o => o.orderNumber.toUpperCase() === orderNumber);
    if (!order) {
      return res.status(404).json({ error: 'No matching order found.' });
    }
    const emailMatch = String(order.customer?.email || '').toLowerCase() === contact;
    const phoneDigits = String(order.customer?.phone || '').replace(/\D/g, '').slice(-10);
    const contactDigits = contact.replace(/\D/g, '').slice(-10);
    const phoneMatch = phoneDigits && contactDigits && phoneDigits === contactDigits;
    if (!emailMatch && !phoneMatch) {
      return res.status(404).json({ error: 'Order number and contact details do not match.' });
    }
    res.json({
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      carrier: order.carrier || '',
      trackingNumber: order.trackingNumber || '',
      total: order.total,
      itemCount: order.items.reduce((s, i) => s + i.quantity, 0),
      statusHistory: order.statusHistory || [],
      createdAt: order.createdAt,
      updatedAt: order.updatedAt
    });
  });

  router.get('/orders/:id', requireAuth, (req, res) => {
    const order = storeManager.store.orders.find(o => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.userId !== req.user.id && !['owner', 'admin', 'staff'].includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to view this order.' });
    }
    res.json(customerOrderView(order));
  });

  router.post('/orders', requireAuth, asyncRoute(async (req, res) => {
    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotencyKey || '';
    const { order, replayed } = await createOrderFromCart({
      user: req.user,
      itemsIn: req.body.items,
      shippingAddress: req.body.shippingAddress,
      paymentMethod: req.body.paymentMethod,
      couponCode: req.body.couponCode,
      notes: req.body.notes,
      idempotencyKey
    });

    res.status(replayed ? 200 : 201).json({
      message: replayed ? 'Order already created.' : 'Order placed successfully.',
      replayed,
      order: customerOrderView(order)
    });
  }));

  router.post('/orders/:id/cancel', requireAuth, asyncRoute(async (req, res) => {
    const order = storeManager.store.orders.find(o => o.id === req.params.id);
    if (!order) throw new AppError(404, 'Order not found.');
    if (order.userId !== req.user.id) {
      throw new AppError(403, 'You can only cancel your own orders.');
    }
    const updated = await cancelOrderByCustomer({
      order,
      user: req.user,
      reason: req.body.reason
    });
    res.json({ message: 'Order cancelled and stock restored.', order: customerOrderView(updated) });
  }));

  router.post('/products/:id/reviews', requireAuth, asyncRoute(async (req, res) => {
    const product = findActiveProduct(req.params.id);
    if (!product) throw new AppError(404, 'Product not found.');

    const rating = Math.floor(asNumber(req.body.rating, 0));
    const comment = cleanMultiline(req.body.comment, 600);
    if (rating < 1 || rating > 5 || comment.length < 5) {
      throw new AppError(400, 'Provide a rating from 1 to 5 and a short review (at least 5 characters).');
    }

    const verifiedPurchase = storeManager.store.orders.some(
      o => o.userId === req.user.id &&
        o.status === 'Delivered' &&
        o.items.some(i => i.productId === product.id)
    );

    const review = {
      id: uid(),
      productId: product.id,
      productName: product.name,
      userId: req.user.id,
      authorName: req.user.name,
      rating,
      comment,
      verifiedPurchase,
      status: 'Pending', // Requires admin approval before appearing on storefront
      createdAt: now()
    };

    storeManager.store.reviews.unshift(review);
    await storeManager.save();
    res.status(201).json({
      message: 'Thank you! Your review has been submitted for store moderation.',
      review
    });
  }));

  return router;
}

module.exports = { createOrdersRouter, customerOrderView };
