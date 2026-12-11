const { asNumber, clean, isValidPincode, money } = require('../config');
const { storeManager } = require('../db/store');
const { AppError } = require('../middleware/security');

function findActiveProduct(id) {
  return storeManager.store.products.find(p => p.id === id && p.active && p.status !== 'draft' && p.status !== 'archived');
}

function resolveVariant(product, variantId) {
  const variants = Array.isArray(product.variants) && product.variants.length ? product.variants : null;
  if (!variants) {
    return {
      id: `${product.id}-v1`,
      label: product.weight || 'Standard',
      sku: product.sku || '',
      price: product.price,
      compareAtPrice: product.compareAtPrice || 0,
      stock: product.stock
    };
  }
  if (variantId) {
    const found = variants.find(v => v.id === variantId);
    if (!found) return null;
    return found;
  }
  return variants[0];
}

function checkPincodeServiceable(postalCode, settings) {
  const pin = String(postalCode || '').trim();
  if (!isValidPincode(pin)) {
    return { serviceable: false, message: 'Enter a valid 6-digit Indian PIN code.' };
  }
  const configured = Array.isArray(settings.serviceablePincodes) ? settings.serviceablePincodes.filter(Boolean) : [];
  if (!configured.length) {
    return {
      serviceable: true,
      restrictedListConfigured: false,
      message: settings.estimatedDeliveryText || 'Standard PIN-code delivery available.'
    };
  }
  const matched = configured.some(entry => {
    const rule = String(entry).trim();
    return rule.endsWith('*') ? pin.startsWith(rule.slice(0, -1)) : pin === rule;
  });
  return matched
    ? { serviceable: true, restrictedListConfigured: true, message: settings.estimatedDeliveryText || 'Delivery available to this PIN code.' }
    : { serviceable: false, restrictedListConfigured: true, message: `Sorry, delivery is not currently configured for PIN code ${pin}.` };
}

function validateCoupon(codeRaw, subtotal) {
  const code = clean(codeRaw, 40).toUpperCase();
  if (!code) return { valid: false, discountAmount: 0, coupon: null, message: '' };
  const coupon = (storeManager.store.coupons || []).find(c => c.code === code);
  if (!coupon || !coupon.active) {
    return { valid: false, discountAmount: 0, coupon: null, message: 'Coupon code is invalid or inactive.' };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < Date.now()) {
    return { valid: false, discountAmount: 0, coupon: null, message: 'This coupon has expired.' };
  }
  if (coupon.usageLimit > 0 && (coupon.usedCount || 0) >= coupon.usageLimit) {
    return { valid: false, discountAmount: 0, coupon: null, message: 'This coupon has reached its usage limit.' };
  }
  if (subtotal < asNumber(coupon.minOrderAmount, 0)) {
    return {
      valid: false,
      discountAmount: 0,
      coupon: null,
      message: `Minimum order of ₹${asNumber(coupon.minOrderAmount, 0)} required for ${coupon.code}.`
    };
  }
  let discount = 0;
  if (coupon.type === 'percent') {
    discount = money((subtotal * asNumber(coupon.value, 0)) / 100);
    if (asNumber(coupon.maxDiscount, 0) > 0) {
      discount = Math.min(discount, asNumber(coupon.maxDiscount, 0));
    }
  } else {
    discount = money(asNumber(coupon.value, 0));
  }
  discount = Math.min(subtotal, Math.max(0, discount));
  return {
    valid: true,
    discountAmount: discount,
    coupon,
    message: `Coupon ${coupon.code} applied (saved ₹${discount}).`
  };
}

function calculateCart(itemsIn, options = {}) {
  const settings = storeManager.store.settings;
  if (!Array.isArray(itemsIn) || !itemsIn.length || itemsIn.length > 50) {
    throw new AppError(400, 'Your cart is empty or exceeds the 50-line limit.');
  }

  // Merge duplicate product + variant lines
  const combined = new Map();
  for (const item of itemsIn) {
    const productId = clean(item?.productId, 80);
    const variantId = clean(item?.variantId, 80);
    const quantity = Math.floor(asNumber(item?.quantity, 0));
    if (!productId || quantity < 1 || quantity > 50) {
      throw new AppError(400, 'One or more cart items have invalid quantities. Please refresh your bag.');
    }
    const key = `${productId}::${variantId}`;
    const existing = combined.get(key);
    if (existing) {
      existing.quantity += quantity;
    } else {
      combined.set(key, { productId, variantId, quantity });
    }
  }

  const lines = [];
  for (const entry of combined.values()) {
    const product = findActiveProduct(entry.productId);
    if (!product) {
      throw new AppError(400, 'One or more items in your bag are no longer available. Please refresh your bag.');
    }
    const variant = resolveVariant(product, entry.variantId);
    if (!variant) {
      throw new AppError(400, `Selected pack option for ${product.name} is no longer available.`);
    }
    if (entry.quantity > 50) {
      throw new AppError(400, `Requested quantity for ${product.name} exceeds the per-item limit of 50.`);
    }
    if (variant.stock < entry.quantity) {
      throw new AppError(409, `Only ${variant.stock} unit(s) of ${product.name} (${variant.label}) are currently available.`);
    }
    const unitPrice = money(variant.price);
    const lineSubtotal = money(unitPrice * entry.quantity);
    const taxRate = settings.taxEnabled ? asNumber(product.taxRate, asNumber(settings.defaultTaxRate, 0)) : 0;
    const taxAmount = settings.taxEnabled && taxRate > 0 ? money((lineSubtotal * taxRate) / 100) : 0;

    lines.push({
      productId: product.id,
      variantId: variant.id,
      sku: variant.sku || product.sku || '',
      name: product.name,
      weight: variant.label || product.weight || '',
      emoji: product.emoji || '🥜',
      image: Array.isArray(product.images) && product.images[0] ? product.images[0] : '',
      unitPrice,
      compareAtPrice: money(variant.compareAtPrice || 0),
      quantity: entry.quantity,
      availableStock: variant.stock,
      taxRate,
      taxAmount,
      lineTotal: lineSubtotal
    });
  }

  const subtotal = money(lines.reduce((sum, l) => sum + l.lineTotal, 0));
  let discountTotal = 0;
  let couponApplied = null;
  let couponMessage = '';

  if (options.couponCode) {
    const couponCheck = validateCoupon(options.couponCode, subtotal);
    if (!couponCheck.valid) {
      if (options.strictCoupon) throw new AppError(400, couponCheck.message);
      couponMessage = couponCheck.message;
    } else {
      discountTotal = couponCheck.discountAmount;
      couponApplied = {
        code: couponCheck.coupon.code,
        type: couponCheck.coupon.type,
        value: couponCheck.coupon.value,
        discountAmount: discountTotal
      };
      couponMessage = couponCheck.message;
    }
  }

  const discountedSubtotal = money(Math.max(0, subtotal - discountTotal));
  const taxTotal = settings.taxEnabled
    ? money(lines.reduce((sum, l) => sum + l.taxAmount, 0) * (subtotal > 0 ? discountedSubtotal / subtotal : 1))
    : 0;
  const threshold = asNumber(settings.freeShippingThreshold, 999);
  const shippingFee = asNumber(settings.shippingFee, 60);
  const shipping = discountedSubtotal >= threshold ? 0 : money(shippingFee);
  const total = money(discountedSubtotal + taxTotal + shipping);

  let serviceability = null;
  if (options.postalCode) {
    serviceability = checkPincodeServiceable(options.postalCode, settings);
  }

  return {
    items: lines,
    subtotal,
    discountTotal,
    taxTotal,
    shipping,
    total,
    freeShippingThreshold: threshold,
    couponApplied,
    couponMessage,
    serviceability
  };
}

module.exports = {
  findActiveProduct,
  resolveVariant,
  checkPincodeServiceable,
  validateCoupon,
  calculateCart
};
