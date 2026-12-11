const express = require('express');
const { clean } = require('../config');
const { storeManager } = require('../db/store');
const { requireAuth } = require('../middleware/auth');
const { AppError, asyncRoute } = require('../middleware/security');
const {
  createRazorpayOrderForStoreOrder,
  confirmRazorpayPayment,
  verifyRazorpayWebhookSignature,
  processRazorpayWebhook
} = require('../services/payments');
const { customerOrderView } = require('./orders');

function createPaymentsRouter() {
  const router = express.Router();

  router.post('/razorpay/order', requireAuth, asyncRoute(async (req, res) => {
    const orderId = clean(req.body.orderId, 80);
    const order = storeManager.store.orders.find(o => o.id === orderId);
    if (!order) throw new AppError(404, 'Order not found.');
    if (order.userId !== req.user.id) {
      throw new AppError(403, 'You do not have permission to pay for this order.');
    }
    if (order.paymentStatus === 'Paid') {
      throw new AppError(400, 'This order is already paid.');
    }
    if (order.status === 'Cancelled' || order.status === 'Refunded') {
      throw new AppError(400, 'Cancelled orders cannot be paid.');
    }
    const result = await createRazorpayOrderForStoreOrder(order);
    res.json(result);
  }));

  router.post('/razorpay/verify', requireAuth, asyncRoute(async (req, res) => {
    const orderId = clean(req.body.orderId, 80);
    const razorpayOrderId = clean(req.body.razorpay_order_id, 120);
    const razorpayPaymentId = clean(req.body.razorpay_payment_id, 120);
    const razorpaySignature = clean(req.body.razorpay_signature, 200);

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      throw new AppError(400, 'Missing Razorpay payment verification fields.');
    }

    const order = storeManager.store.orders.find(o => o.id === orderId);
    if (!order) throw new AppError(404, 'Order not found.');
    if (order.userId !== req.user.id) {
      throw new AppError(403, 'You do not have permission to verify this order.');
    }

    const updated = await confirmRazorpayPayment({
      order,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    });

    res.json({
      message: 'Payment verified successfully.',
      order: customerOrderView(updated)
    });
  }));

  router.post('/razorpay/webhook', asyncRoute(async (req, res) => {
    const signature = req.headers['x-razorpay-signature'] || '';
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const valid = verifyRazorpayWebhookSignature(rawBody, signature);
    if (!valid) {
      throw new AppError(400, 'Invalid Razorpay webhook signature.');
    }
    const eventId = clean(req.headers['x-razorpay-event-id'] || '', 120);
    const result = await processRazorpayWebhook({ eventId, payload: req.body });
    res.json(result);
  }));

  return router;
}

module.exports = { createPaymentsRouter };
