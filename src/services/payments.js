const crypto = require('crypto');
const { getConfig, now } = require('../config');
const { storeManager } = require('../db/store');
const { AppError } = require('../middleware/security');

function isRazorpayConfigured() {
  const cfg = getConfig();
  return Boolean(cfg.razorpayKeyId && cfg.razorpayKeySecret);
}

function safeCompareHex(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function createRazorpayOrderForStoreOrder(order) {
  const cfg = getConfig();
  if (!cfg.razorpayKeyId || !cfg.razorpayKeySecret) {
    throw new AppError(400, 'Razorpay credentials are not configured on the server.');
  }
  const amountPaise = Math.round(Number(order.total) * 100);
  if (amountPaise < 100) {
    throw new AppError(400, 'Order total must be at least ₹1 for online payment.');
  }

  const authHeader = Buffer.from(`${cfg.razorpayKeyId}:${cfg.razorpayKeySecret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${authHeader}`
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: order.orderNumber,
      notes: {
        storeOrderId: order.id,
        orderNumber: order.orderNumber
      }
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) {
    throw new AppError(502, data?.error?.description || 'Failed to initiate payment order with Razorpay.');
  }

  order.paymentDetails = {
    ...(order.paymentDetails || {}),
    provider: 'razorpay',
    razorpayOrderId: data.id,
    amountPaise,
    createdAt: now()
  };
  order.updatedAt = now();
  await storeManager.save();

  return {
    keyId: cfg.razorpayKeyId,
    razorpayOrderId: data.id,
    amount: amountPaise,
    currency: 'INR',
    orderId: order.id,
    orderNumber: order.orderNumber
  };
}

function verifyRazorpayPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const cfg = getConfig();
  if (!cfg.razorpayKeySecret) {
    throw new AppError(400, 'Razorpay secret is not configured.');
  }
  const expected = crypto
    .createHmac('sha256', cfg.razorpayKeySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  return safeCompareHex(expected, razorpaySignature);
}

async function confirmRazorpayPayment({ order, razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  if (!order.paymentDetails || order.paymentDetails.razorpayOrderId !== razorpayOrderId) {
    throw new AppError(400, 'Razorpay order ID does not match this store order.');
  }
  const valid = verifyRazorpayPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature });
  if (!valid) {
    order.paymentStatus = 'Failed';
    order.updatedAt = now();
    await storeManager.save();
    throw new AppError(400, 'Payment signature verification failed.');
  }

  if (order.paymentStatus !== 'Paid') {
    order.paymentStatus = 'Paid';
    if (order.status === 'Placed') {
      order.status = 'Confirmed';
      order.statusHistory = order.statusHistory || [];
      order.statusHistory.push({
        status: 'Confirmed',
        at: now(),
        by: 'razorpay-verify',
        note: `Verified Razorpay payment ${razorpayPaymentId}`
      });
    }
    order.paymentDetails = {
      ...order.paymentDetails,
      razorpayPaymentId,
      verifiedAt: now()
    };
    order.updatedAt = now();
    await storeManager.save();
  }
  return order;
}

function verifyRazorpayWebhookSignature(rawBody, signatureHeader) {
  const cfg = getConfig();
  if (!cfg.razorpayWebhookSecret) {
    throw new AppError(400, 'Razorpay webhook secret is not configured.');
  }
  const expected = crypto
    .createHmac('sha256', cfg.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');
  return safeCompareHex(expected, signatureHeader);
}

async function processRazorpayWebhook({ eventId, payload }) {
  const store = storeManager.store;
  if (eventId && store.processedWebhooks.includes(eventId)) {
    return { status: 'already_processed' };
  }

  const event = payload?.event || '';
  const paymentEntity = payload?.payload?.payment?.entity;
  const rpOrderId = paymentEntity?.order_id;
  if (rpOrderId) {
    const order = store.orders.find(o => o.paymentDetails?.razorpayOrderId === rpOrderId);
    if (order) {
      if (event === 'payment.captured' || event === 'order.paid') {
        order.paymentStatus = 'Paid';
        if (order.status === 'Placed') {
          order.status = 'Confirmed';
          order.statusHistory = order.statusHistory || [];
          order.statusHistory.push({
            status: 'Confirmed',
            at: now(),
            by: 'razorpay-webhook',
            note: `Webhook ${event}: ${paymentEntity.id || ''}`
          });
        }
        order.paymentDetails = {
          ...(order.paymentDetails || {}),
          razorpayPaymentId: paymentEntity.id || order.paymentDetails?.razorpayPaymentId,
          webhookConfirmedAt: now()
        };
      } else if (event === 'payment.failed') {
        if (order.paymentStatus !== 'Paid') {
          order.paymentStatus = 'Failed';
        }
      } else if (event === 'refund.processed') {
        order.paymentStatus = 'Refunded';
        order.status = 'Refunded';
      }
      order.updatedAt = now();
    }
  }

  if (eventId) {
    store.processedWebhooks.unshift(eventId);
    if (store.processedWebhooks.length > 1000) store.processedWebhooks.length = 1000;
  }
  await storeManager.save();
  return { status: 'processed', event };
}

module.exports = {
  isRazorpayConfigured,
  createRazorpayOrderForStoreOrder,
  verifyRazorpayPaymentSignature,
  confirmRazorpayPayment,
  verifyRazorpayWebhookSignature,
  processRazorpayWebhook
};
