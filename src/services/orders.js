const {
  uid,
  now,
  clean,
  isValidIndianPhone,
  isValidPincode,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  getConfig
} = require('../config');
const { storeManager } = require('../db/store');
const { AppError } = require('../middleware/security');
const { calculateCart, checkPincodeServiceable } = require('./pricing');

function syncProductTotalStock(product) {
  if (Array.isArray(product.variants) && product.variants.length) {
    product.stock = product.variants.reduce((sum, v) => sum + Math.max(0, Number(v.stock || 0)), 0);
    product.price = product.variants[0].price;
    product.compareAtPrice = product.variants[0].compareAtPrice || 0;
    product.weight = product.variants[0].label;
  }
}

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randPart = Math.floor(1000 + Math.random() * 9000);
  return `DKY-${datePart}-${randPart}`;
}

async function createOrderFromCart({ user, itemsIn, shippingAddress, paymentMethod, couponCode, notes, idempotencyKey }) {
  const store = storeManager.store;
  const settings = store.settings;
  const cfg = getConfig();

  const cleanIdemKey = clean(idempotencyKey || '', 120);
  if (cleanIdemKey) {
    const existingRecord = (store.idempotencyRecords || []).find(
      r => r.key === cleanIdemKey && r.userId === user.id
    );
    if (existingRecord) {
      const existingOrder = store.orders.find(o => o.id === existingRecord.orderId);
      if (existingOrder) {
        return { order: existingOrder, replayed: true };
      }
    }
  }

  const address = shippingAddress || {};
  const requiredAddress = ['fullName', 'phone', 'line1', 'city', 'state', 'postalCode'];
  for (const field of requiredAddress) {
    if (!clean(address[field], 180)) {
      throw new AppError(400, `Please provide ${field.replace(/[A-Z]/g, c => ` ${c.toLowerCase()}`)}.`);
    }
  }
  if (!isValidPincode(address.postalCode)) {
    throw new AppError(400, 'Enter a valid 6-digit Indian PIN code.');
  }
  if (!isValidIndianPhone(address.phone)) {
    throw new AppError(400, 'Enter a valid 10-digit Indian mobile number.');
  }

  const serviceability = checkPincodeServiceable(address.postalCode, settings);
  if (!serviceability.serviceable) {
    throw new AppError(400, serviceability.message);
  }

  const method = ['COD', 'UPI', 'RAZORPAY'].includes(paymentMethod) ? paymentMethod : 'COD';
  if (method === 'COD' && settings.codEnabled === false) {
    throw new AppError(400, 'Cash on Delivery is currently disabled.');
  }
  if (method === 'UPI' && (!settings.manualUpiEnabled || !settings.upiId)) {
    throw new AppError(400, 'Manual UPI is not currently configured by the store.');
  }
  if (method === 'RAZORPAY' && (!cfg.razorpayKeyId || !cfg.razorpayKeySecret)) {
    throw new AppError(400, 'Online card/UPI payment gateway is not yet configured.');
  }

  const summary = calculateCart(itemsIn, {
    couponCode: couponCode || '',
    strictCoupon: Boolean(couponCode),
    postalCode: address.postalCode
  });

  if (method === 'COD' && settings.codMaxAmount > 0 && summary.total > settings.codMaxAmount) {
    throw new AppError(400, `Cash on Delivery is available up to ₹${settings.codMaxAmount}.`);
  }

  // Re-verify and deduct inventory after all validations pass
  for (const line of summary.items) {
    const product = store.products.find(p => p.id === line.productId);
    const variant = product?.variants?.find(v => v.id === line.variantId);
    if (!product || !variant || variant.stock < line.quantity) {
      throw new AppError(409, `Insufficient stock for ${line.name} (${line.weight}).`);
    }
  }

  const orderId = uid();
  const orderNumber = generateOrderNumber();

  for (const line of summary.items) {
    const product = store.products.find(p => p.id === line.productId);
    const variant = product.variants.find(v => v.id === line.variantId);
    const prevStock = variant.stock;
    variant.stock -= line.quantity;
    syncProductTotalStock(product);
    product.updatedAt = now();
    storeManager.recordStockMovement({
      productId: product.id,
      variantId: variant.id,
      productName: product.name,
      variantLabel: variant.label,
      delta: -line.quantity,
      previousStock: prevStock,
      newStock: variant.stock,
      reason: 'Order Placed',
      note: `Order ${orderNumber}`,
      actor: user,
      orderId
    });
  }

  if (summary.couponApplied) {
    const coupon = store.coupons.find(c => c.code === summary.couponApplied.code);
    if (coupon) coupon.usedCount = (coupon.usedCount || 0) + 1;
  }

  const order = {
    id: orderId,
    orderNumber,
    userId: user.id,
    customer: {
      name: clean(address.fullName, 80),
      email: user.email,
      phone: clean(address.phone, 20)
    },
    shippingAddress: Object.fromEntries(
      ['fullName', 'phone', 'line1', 'line2', 'city', 'state', 'postalCode', 'landmark']
        .map(k => [k, clean(address[k], 180)])
    ),
    items: summary.items.map(l => ({
      productId: l.productId,
      variantId: l.variantId,
      sku: l.sku,
      name: l.name,
      weight: l.weight,
      unitPrice: l.unitPrice,
      taxRate: l.taxRate,
      taxAmount: l.taxAmount,
      quantity: l.quantity,
      lineTotal: l.lineTotal
    })),
    subtotal: summary.subtotal,
    discountTotal: summary.discountTotal,
    taxTotal: summary.taxTotal,
    shipping: summary.shipping,
    total: summary.total,
    couponCode: summary.couponApplied ? summary.couponApplied.code : '',
    paymentMethod: method,
    paymentStatus: method === 'UPI' ? 'Pending Verification' : 'Pending',
    status: 'Placed',
    notes: clean(notes, 500),
    trackingNumber: '',
    carrier: '',
    internalNotes: '',
    paymentDetails: null,
    stockRestored: false,
    statusHistory: [{ status: 'Placed', at: now(), by: user.email, note: 'Order created' }],
    createdAt: now(),
    updatedAt: now()
  };

  store.orders.push(order);
  if (store.carts && user?.id) {
    store.carts[user.id] = [];
  }
  storeManager.recordNotification({
    channel: 'email',
    recipient: user.email,
    subject: `Order ${orderNumber} placed`,
    body: `Order total ₹${order.total} (${order.paymentMethod}).`,
    status: cfg.emailProviderConfigured ? 'Queued' : 'Not Sent (Email Provider Not Configured)',
    orderId: order.id
  });

  if (cleanIdemKey) {
    store.idempotencyRecords.unshift({
      key: cleanIdemKey,
      userId: user.id,
      orderId: order.id,
      createdAt: now()
    });
    if (store.idempotencyRecords.length > 500) store.idempotencyRecords.length = 500;
  }

  await storeManager.save();
  return { order, replayed: false };
}

function restoreOrderStockOnce(order, actor, reason = 'Order Cancelled') {
  if (order.stockRestored) return false;
  const store = storeManager.store;
  for (const item of order.items) {
    const product = store.products.find(p => p.id === item.productId);
    if (!product) continue;
    const variant = product.variants?.find(v => v.id === item.variantId) || product.variants?.[0];
    if (variant) {
      const prev = variant.stock;
      variant.stock += item.quantity;
      syncProductTotalStock(product);
      product.updatedAt = now();
      storeManager.recordStockMovement({
        productId: product.id,
        variantId: variant.id,
        productName: product.name,
        variantLabel: variant.label,
        delta: item.quantity,
        previousStock: prev,
        newStock: variant.stock,
        reason,
        note: `Order ${order.orderNumber}`,
        actor,
        orderId: order.id
      });
    } else {
      const prev = product.stock;
      product.stock += item.quantity;
      product.updatedAt = now();
      storeManager.recordStockMovement({
        productId: product.id,
        variantId: '',
        productName: product.name,
        variantLabel: item.weight || '',
        delta: item.quantity,
        previousStock: prev,
        newStock: product.stock,
        reason,
        note: `Order ${order.orderNumber}`,
        actor,
        orderId: order.id
      });
    }
  }
  order.stockRestored = true;
  return true;
}

async function cancelOrderByCustomer({ order, user, reason }) {
  if (!['Placed', 'Confirmed'].includes(order.status)) {
    throw new AppError(400, `Orders in "${order.status}" status cannot be cancelled online. Please contact support.`);
  }
  order.status = 'Cancelled';
  order.updatedAt = now();
  order.statusHistory = order.statusHistory || [];
  order.statusHistory.push({
    status: 'Cancelled',
    at: now(),
    by: user.email,
    note: clean(reason || 'Cancelled by customer', 200)
  });
  restoreOrderStockOnce(order, user, 'Customer Cancellation Restore');
  await storeManager.save();
  return order;
}

async function updateOrderByAdmin({ order, body, actor }) {
  let changed = false;

  if (body.status !== undefined) {
    if (!ORDER_STATUSES.includes(body.status)) {
      throw new AppError(400, 'Invalid order status.');
    }
    if (body.status !== order.status) {
      order.status = body.status;
      order.statusHistory = order.statusHistory || [];
      order.statusHistory.push({
        status: body.status,
        at: now(),
        by: actor.email,
        note: clean(body.statusNote || '', 200)
      });
      changed = true;
    }
  }

  if (body.paymentStatus !== undefined) {
    if (!PAYMENT_STATUSES.includes(body.paymentStatus)) {
      throw new AppError(400, 'Invalid payment status.');
    }
    if (body.paymentStatus !== order.paymentStatus) {
      order.paymentStatus = body.paymentStatus;
      changed = true;
    }
  }

  if (body.trackingNumber !== undefined) {
    order.trackingNumber = clean(body.trackingNumber, 80);
    changed = true;
  }
  if (body.carrier !== undefined) {
    order.carrier = clean(body.carrier, 80);
    changed = true;
  }
  if (body.internalNotes !== undefined) {
    order.internalNotes = clean(body.internalNotes, 600);
    changed = true;
  }

  // Restore stock once when cancelled or refunded (if requested or on first cancellation)
  if (order.status === 'Cancelled' || (order.status === 'Refunded' && body.restoreStock === true)) {
    restoreOrderStockOnce(order, actor, `${order.status} Stock Restore`);
  }

  if (changed) {
    order.updatedAt = now();
    storeManager.recordAudit({
      actor,
      action: 'order.update',
      entityType: 'order',
      entityId: order.id,
      summary: `Updated ${order.orderNumber}: status=${order.status}, payment=${order.paymentStatus}`
    });
    storeManager.recordNotification({
      channel: 'email',
      recipient: order.customer?.email || '',
      subject: `Order ${order.orderNumber} updated to ${order.status}`,
      body: `Fulfilment: ${order.status}, Payment: ${order.paymentStatus}${order.trackingNumber ? `, Tracking: ${order.trackingNumber}` : ''}`,
      status: getConfig().emailProviderConfigured ? 'Queued' : 'Not Sent (Email Provider Not Configured)',
      orderId: order.id
    });
    await storeManager.save();
  }
  return order;
}

module.exports = {
  syncProductTotalStock,
  createOrderFromCart,
  restoreOrderStockOnce,
  cancelOrderByCustomer,
  updateOrderByAdmin
};
