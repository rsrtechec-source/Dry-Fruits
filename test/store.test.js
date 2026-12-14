const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

describe('Dakshayini Dry Fruits E-commerce API & E2E Tests', () => {
  let tmpDir;
  let server;
  let baseUrl;
  let storeManager;
  let adminToken;
  let customerToken;
  let staffToken;
  let createdProductId;
  let createdOrderId;

  before(async () => {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dky-test-'));
    delete process.env.DATABASE_URL;
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-secret-with-more-than-32-characters-12345';
    process.env.ADMIN_EMAIL = 'admin@dakshayini.local';
    process.env.ADMIN_USERNAME = 'admin';
    process.env.ADMIN_PASSWORD = 'admin@123';
    process.env.DB_FILE = path.join(tmpDir, 'store.json');
    process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key123';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_abc123';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_webhook_secret_xyz';

    storeManager = require('../src/db/store').storeManager;
    await storeManager.initialise({ dbFile: process.env.DB_FILE, silent: true });
    const { createApp } = require('../src/app');
    const app = createApp();

    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  async function req(urlPath, { method = 'GET', token = '', body, headers = {} } = {}) {
    const h = { ...headers };
    if (body !== undefined && typeof body !== 'string' && !Buffer.isBuffer(body)) {
      h['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    if (token) h.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: h, body });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, headers: res.headers, data };
  }

  it('GET /api/health and /api/config return ok and 6 categories', async () => {
    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const config = await req('/api/config');
    assert.equal(config.status, 200);
    assert.equal(config.data.currency, 'INR');
    assert.equal(config.data.categories.length, 6);
    assert.equal(config.data.razorpayEnabled, true);
  });

  it('supports customer registration, duplicate rejection, login, and cookie CSRF enforcement', async () => {
    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: { name: 'Asha Rao', email: 'asha@example.com', phone: '9876543210', password: 'Password123!' }
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.role, 'customer');
    assert.equal(reg.data.user.passwordHash, undefined);
    customerToken = reg.data.token;

    const dup = await req('/api/auth/register', {
      method: 'POST',
      body: { name: 'Asha 2', email: 'asha@example.com', password: 'Password123!' }
    });
    assert.equal(dup.status, 409);

    const login = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'asha@example.com', password: 'Password123!' }
    });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie') || '';
    const sessionMatch = setCookie.match(/dky_session=([^;]+)/);
    const csrfMatch = setCookie.match(/dky_csrf=([^;]+)/);
    assert.ok(sessionMatch && csrfMatch, 'Auth cookies should be set');

    // Cookie-authenticated mutation without X-CSRF-Token must fail (403)
    const noCsrf = await req('/api/account/profile', {
      method: 'PATCH',
      headers: { Cookie: `dky_session=${sessionMatch[1]}; dky_csrf=${csrfMatch[1]}` },
      body: { name: 'Asha Updated' }
    });
    assert.equal(noCsrf.status, 403);

    // Cookie-authenticated mutation with matching X-CSRF-Token succeeds
    const withCsrf = await req('/api/account/profile', {
      method: 'PATCH',
      headers: {
        Cookie: `dky_session=${sessionMatch[1]}; dky_csrf=${csrfMatch[1]}`,
        'X-CSRF-Token': csrfMatch[1]
      },
      body: { name: 'Asha Updated' }
    });
    assert.equal(withCsrf.status, 200);
    assert.equal(withCsrf.data.user.name, 'Asha Updated');
  });

  it('enforces password reset flow and invalidates previous tokens', async () => {
    const forgot = await req('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'asha@example.com' }
    });
    assert.equal(forgot.status, 200);
    assert.equal(forgot.data.emailSent, false);
    assert.ok(forgot.data.devResetToken);

    const reset = await req('/api/auth/reset-password', {
      method: 'POST',
      body: { email: 'asha@example.com', token: forgot.data.devResetToken, newPassword: 'NewPassword123!' }
    });
    assert.equal(reset.status, 200);

    // Previous token should now be rejected due to tokenVersion bump
    const oldSession = await req('/api/auth/me', { token: customerToken });
    assert.equal(oldSession.status, 401);

    // Log back in with new password
    const login = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'asha@example.com', password: 'NewPassword123!' }
    });
    assert.equal(login.status, 200);
    customerToken = login.data.token;
  });

  it('enforces customer, staff, and admin RBAC on protected endpoints', async () => {
    // Customer blocked from admin routes
    const custAdmin = await req('/api/admin/overview', { token: customerToken });
    assert.equal(custAdmin.status, 403);

    // Admin login by email AND by username
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@dakshayini.local', password: 'admin@123' }
    });
    assert.equal(adminLogin.status, 200);
    adminToken = adminLogin.data.token;
    assert.equal(adminLogin.data.user.role, 'admin');
    assert.equal(adminLogin.data.user.username, 'admin');

    const adminUserLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin', password: 'admin@123' }
    });
    assert.equal(adminUserLogin.status, 200);
    assert.equal(adminUserLogin.data.user.email, 'admin@dakshayini.local');

    // Admin creates a staff member
    const createStaff = await req('/api/admin/staff', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Packing Staff', email: 'staff@dakshayini.local', role: 'staff', password: 'StaffPassword123!' }
    });
    assert.equal(createStaff.status, 201);

    const staffLogin = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'staff@dakshayini.local', password: 'StaffPassword123!' }
    });
    staffToken = staffLogin.data.token;

    // Staff can access overview and orders, but NOT settings PATCH or staff list
    const staffOverview = await req('/api/admin/overview', { token: staffToken });
    assert.equal(staffOverview.status, 200);

    const staffSettingsWrite = await req('/api/admin/settings', {
      method: 'PATCH',
      token: staffToken,
      body: { shippingFee: 99 }
    });
    assert.equal(staffSettingsWrite.status, 403);
  });

  it('validates product creation, variants, filtering, archive/restore, and image upload', async () => {
    // Reject negative stock & sale price > regular price
    const badProd = await req('/api/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Bad Nut', categoryId: 'nuts-dry-fruits', price: 500, compareAtPrice: 400, stock: -1 }
    });
    assert.equal(badProd.status, 400);

    // Create valid product with 2 variants
    const created = await req('/api/admin/products', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Roasted Cashew Special',
        sku: 'DKY-TEST-CAS',
        categoryId: 'nuts-dry-fruits',
        price: 450,
        compareAtPrice: 500,
        costPrice: 300,
        weight: '250 g',
        stock: 10,
        featured: true,
        newArrival: true,
        variants: [
          { label: '250 g', sku: 'DKY-TEST-CAS-250', price: 450, compareAtPrice: 500, stock: 10 },
          { label: '500 g', sku: 'DKY-TEST-CAS-500', price: 850, compareAtPrice: 950, stock: 4 }
        ]
      }
    });
    assert.equal(created.status, 201);
    createdProductId = created.data.id;
    assert.equal(created.data.stock, 14);

    // Public products list must never expose costPrice
    const pubList = await req('/api/products?category=nuts-dry-fruits&search=Roasted%20Cashew%20Special');
    assert.equal(pubList.status, 200);
    assert.equal(pubList.data.length, 1);
    assert.equal(pubList.data[0].costPrice, undefined);

    // Minimal valid PNG upload check
    const pngBytes = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
    const upload = await req('/api/admin/uploads', {
      method: 'POST',
      token: adminToken,
      body: { filename: 'test.png', dataUrl: `data:image/png;base64,${pngBytes.toString('base64')}` }
    });
    assert.equal(upload.status, 201);
    assert.ok(upload.data.url.startsWith('/uploads/img-'));

    // Archive and restore
    const arch = await req(`/api/admin/products/${createdProductId}`, { method: 'DELETE', token: adminToken });
    assert.equal(arch.status, 200);
    const missingPub = await req(`/api/products/${createdProductId}`);
    assert.equal(missingPub.status, 404);

    const restore = await req(`/api/admin/products/${createdProductId}/restore`, { method: 'POST', token: adminToken });
    assert.equal(restore.status, 200);
  });

  it('recalculates cart server-side, applies coupons, prevents overselling, and handles idempotent checkout', async () => {
    const coupon = await req('/api/admin/coupons', {
      method: 'POST',
      token: adminToken,
      body: { code: 'SAVE10', type: 'percent', value: 10, minOrderAmount: 400 }
    });
    assert.equal(coupon.status, 201);

    const productRes = await req(`/api/products/${createdProductId}`);
    const variantId = productRes.data.variants[0].id;

    // Cart validation ignores tampered price and uses server price (450 * 2 = 900, 10% = 90, discounted = 810 < 999 -> shipping 60 -> total 870)
    const cartVal = await req('/api/cart/validate', {
      method: 'POST',
      body: {
        items: [{ productId: createdProductId, variantId, price: 1, quantity: 2 }],
        couponCode: 'SAVE10'
      }
    });
    assert.equal(cartVal.status, 200);
    assert.equal(cartVal.data.subtotal, 900);
    assert.equal(cartVal.data.discountTotal, 90);
    assert.equal(cartVal.data.shipping, 60);
    assert.equal(cartVal.data.total, 870);

    // Overselling prevention
    const oversell = await req('/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        items: [{ productId: createdProductId, variantId, quantity: 25 }],
        shippingAddress: {
          fullName: 'Asha Rao', phone: '9876543210', line1: '12 MG Road',
          city: 'Bengaluru', state: 'Karnataka', postalCode: '560001'
        },
        paymentMethod: 'COD'
      }
    });
    assert.equal(oversell.status, 409);

    // Idempotent checkout
    const idemKey = 'checkout-idem-12345';
    const orderPayload = {
      items: [{ productId: createdProductId, variantId, quantity: 2 }],
      shippingAddress: {
        fullName: 'Asha Rao', phone: '9876543210', line1: '12 MG Road',
        city: 'Bengaluru', state: 'Karnataka', postalCode: '560001'
      },
      paymentMethod: 'COD',
      couponCode: 'SAVE10'
    };

    const first = await req('/api/orders', {
      method: 'POST',
      token: customerToken,
      headers: { 'Idempotency-Key': idemKey },
      body: orderPayload
    });
    assert.equal(first.status, 201);
    createdOrderId = first.data.order.id;
    assert.equal(first.data.order.total, 870);

    // Retry with same idempotency key returns existing order without deducting stock twice
    const retry = await req('/api/orders', {
      method: 'POST',
      token: customerToken,
      headers: { 'Idempotency-Key': idemKey },
      body: orderPayload
    });
    assert.equal(retry.status, 200);
    assert.equal(retry.data.replayed, true);
    assert.equal(retry.data.order.id, createdOrderId);

    const afterOrderProd = await req(`/api/products/${createdProductId}`);
    assert.equal(afterOrderProd.data.variants[0].stock, 8); // 10 - 2 = 8 (not 6)
  });

  it('restores stock safely once on cancellation and prevents double restoration', async () => {
    const cancel1 = await req(`/api/orders/${createdOrderId}/cancel`, {
      method: 'POST',
      token: customerToken,
      body: { reason: 'Ordered wrong pack' }
    });
    assert.equal(cancel1.status, 200);
    assert.equal(cancel1.data.order.status, 'Cancelled');
    assert.equal(cancel1.data.order.stockRestored, true);

    // Admin updating the already cancelled order must NOT restore stock a second time
    const adminTouch = await req(`/api/admin/orders/${createdOrderId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'Cancelled', internalNotes: 'Customer cancelled before dispatch' }
    });
    assert.equal(adminTouch.status, 200);

    const prodAfterCancel = await req(`/api/products/${createdProductId}`);
    assert.equal(prodAfterCancel.data.variants[0].stock, 10);
  });

  it('verifies Razorpay HMAC payment signatures and idempotent webhook handling', async () => {
    const productRes = await req(`/api/products/${createdProductId}`);
    const variantId = productRes.data.variants[0].id;

    const ord = await req('/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        items: [{ productId: createdProductId, variantId, quantity: 1 }],
        shippingAddress: {
          fullName: 'Asha Rao', phone: '9876543210', line1: '12 MG Road',
          city: 'Bengaluru', state: 'Karnataka', postalCode: '560001'
        },
        paymentMethod: 'RAZORPAY'
      }
    });
    assert.equal(ord.status, 201);
    const rpStoreOrder = storeManager.store.orders.find(o => o.id === ord.data.order.id);
    rpStoreOrder.paymentDetails = { provider: 'razorpay', razorpayOrderId: 'order_rp_test_99' };
    await storeManager.save();

    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update('order_rp_test_99|pay_rp_test_77')
      .digest('hex');

    const verify = await req('/api/payments/razorpay/verify', {
      method: 'POST',
      token: customerToken,
      body: {
        orderId: ord.data.order.id,
        razorpay_order_id: 'order_rp_test_99',
        razorpay_payment_id: 'pay_rp_test_77',
        razorpay_signature: sig
      }
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.data.order.paymentStatus, 'Paid');
    assert.equal(verify.data.order.status, 'Confirmed');

    // Webhook idempotency
    const whBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_rp_test_77', order_id: 'order_rp_test_99' } } }
    });
    const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(whBody).digest('hex');
    const wh1 = await req('/api/payments/razorpay/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig, 'x-razorpay-event-id': 'evt_1' },
      body: whBody
    });
    assert.equal(wh1.status, 200);
    assert.equal(wh1.data.status, 'processed');

    const wh2 = await req('/api/payments/razorpay/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig, 'x-razorpay-event-id': 'evt_1' },
      body: whBody
    });
    assert.equal(wh2.status, 200);
    assert.equal(wh2.data.status, 'already_processed');

    // End-to-end: Admin delivers order, customer posts review, admin approves review
    const deliv = await req(`/api/admin/orders/${ord.data.order.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'Delivered', carrier: 'BlueDart', trackingNumber: 'BD123456' }
    });
    assert.equal(deliv.status, 200);

    const rev = await req(`/api/products/${createdProductId}/reviews`, {
      method: 'POST',
      token: customerToken,
      body: { rating: 5, comment: 'Crisp and fresh cashews!' }
    });
    assert.equal(rev.status, 201);
    assert.equal(rev.data.review.verifiedPurchase, true);
    assert.equal(rev.data.review.status, 'Pending');

    // Pending review must NOT appear publicly yet
    const beforeApprove = await req(`/api/products/${createdProductId}`);
    assert.equal(beforeApprove.data.reviews.length, 0);

    const approve = await req(`/api/admin/reviews/${rev.data.review.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'Approved' }
    });
    assert.equal(approve.status, 200);

    const afterApprove = await req(`/api/products/${createdProductId}`);
    assert.equal(afterApprove.data.reviews.length, 1);
    assert.equal(afterApprove.data.averageRating, 5);
  });

  it('handles bulk enquiries, settings validation, inventory adjustments, and CSV export', async () => {
    const bulk = await req('/api/bulk-enquiries', {
      method: 'POST',
      body: { name: 'Ramesh', email: 'ramesh@corp.in', phone: '9876543210', quantity: '100 boxes', message: 'Diwali corporate gifts' }
    });
    assert.equal(bulk.status, 201);

    const badSettings = await req('/api/admin/settings', {
      method: 'PATCH',
      token: adminToken,
      body: { shippingFee: -10 }
    });
    assert.equal(badSettings.status, 400);

    const goodSettings = await req('/api/admin/settings', {
      method: 'PATCH',
      token: adminToken,
      body: { serviceablePincodes: '560001, 560*' }
    });
    assert.equal(goodSettings.status, 200);

    const pinBad = await req('/api/serviceability?postalCode=110001');
    assert.equal(pinBad.data.serviceable, false);
    const pinOk = await req('/api/serviceability?postalCode=560034');
    assert.equal(pinOk.data.serviceable, true);

    const invAdj = await req('/api/admin/inventory/adjust', {
      method: 'POST',
      token: adminToken,
      body: { productId: createdProductId, delta: 5, reason: 'Restock', note: 'Batch #42' }
    });
    assert.equal(invAdj.status, 200);

    const csv = await req('/api/admin/reports/orders.csv', { token: adminToken });
    assert.equal(csv.status, 200);
    assert.ok(csv.data.includes('Order Number'));
  });

  it('seeds >= 60 products with 7 pack sizes, wishlist, server cart persistence, and order tracking', async () => {
    const allProds = await req('/api/products');
    assert.equal(allProds.status, 200);
    assert.ok(allProds.data.length >= 78, `Expected >= 78 seeded products, got ${allProds.data.length}`);

    const almond = allProds.data.find(p => p.sku === 'DKY-ALM-CAL');
    assert.ok(almond);
    assert.equal(almond.variants.length, 7); // 100g, 200g, 250g, 500g, 1kg, 2kg, 5kg

    // Wishlist CRUD
    const wlAdd = await req(`/api/account/wishlist/${almond.id}`, { method: 'POST', token: customerToken });
    assert.equal(wlAdd.status, 201);
    const wlGet = await req('/api/account/wishlist', { token: customerToken });
    assert.equal(wlGet.status, 200);
    assert.equal(wlGet.data.length, 1);

    // Server cart persistence
    const cartSave = await req('/api/account/cart', {
      method: 'PUT',
      token: customerToken,
      body: { items: [{ productId: almond.id, variantId: almond.variants[0].id, quantity: 2 }] }
    });
    assert.equal(cartSave.status, 200);
    const cartGet = await req('/api/account/cart', { token: customerToken });
    assert.equal(cartGet.data.items.length, 1);

    // Order tracking requires matching contact
    const myOrders = await req('/api/orders/my', { token: customerToken });
    const orderNum = myOrders.data[0].orderNumber;
    const trackBad = await req(`/api/orders/track?orderNumber=${orderNum}&contact=wrong@example.com`);
    assert.equal(trackBad.status, 404);
    const trackOk = await req(`/api/orders/track?orderNumber=${orderNum}&contact=9876543210`);
    assert.equal(trackOk.status, 200);
    assert.equal(trackOk.data.orderNumber, orderNum);
  });

  it('supports Market Price Intelligence, admin price approval workflow, and RBAC on price approvals', async () => {
    const allProds = await req('/api/products');
    const almond = allProds.data.find(p => p.sku === 'DKY-ALM-CAL');

    const marketDash = await req('/api/admin/market-prices', { token: adminToken });
    assert.equal(marketDash.status, 200);
    assert.equal(marketDash.data.liveFeedConfigured, false);
    assert.ok(marketDash.data.sources.length >= 3);

    // Log a reference price observation
    const entry = await req('/api/admin/market-prices/entries', {
      method: 'POST',
      token: adminToken,
      body: {
        productId: almond.id,
        sourceName: 'Chau Foods',
        priceType: 'retail',
        packWeightKg: 0.5,
        observedPackPrice: 500
      }
    });
    assert.equal(entry.status, 201);
    assert.equal(entry.data.pricePerKg, 1000);

    // Staff cannot approve customer-facing price changes (admin only)
    const staffApprove = await req('/api/admin/market-prices/approve-price', {
      method: 'POST',
      token: staffToken,
      body: { productId: almond.id, newPricePerKg: 980 }
    });
    assert.equal(staffApprove.status, 403);

    // Admin approves ₹1000/kg -> all 7 pack sizes recalculate accurately
    const adminApprove = await req('/api/admin/market-prices/approve-price', {
      method: 'POST',
      token: adminToken,
      body: { productId: almond.id, newPricePerKg: 1000, reason: 'Aligned to verified benchmark' }
    });
    assert.equal(adminApprove.status, 200);
    const kgVariant = adminApprove.data.product.variants.find(v => v.weightKg === 1);
    const halfKgVariant = adminApprove.data.product.variants.find(v => v.weightKg === 0.5);
    assert.equal(kgVariant.price, 1000);
    assert.equal(halfKgVariant.price, 500);
  });

  it('supports wholesale buyer registration, quotation builder, admin approval, and bulk order conversion', async () => {
    const b2bReg = await req('/api/b2b/register', {
      method: 'POST',
      body: {
        name: 'Vikram Traders',
        companyName: 'Vikram Dry Fruits Co',
        gstin: '29ABCDE1234F1Z5',
        phone: '9876501234',
        email: 'vikram@b2b.in',
        password: 'WholesalePassword123!'
      }
    });
    assert.equal(b2bReg.status, 201);
    assert.equal(b2bReg.data.user.role, 'wholesale');
    const b2bToken = b2bReg.data.token;

    const catalog = await req('/api/b2b/catalog');
    const almond = catalog.data.find(p => p.sku === 'DKY-ALM-CAL');

    // Submit 25kg quotation (qualifies for 6% volume tier discount)
    const quote = await req('/api/b2b/quotations', {
      method: 'POST',
      token: b2bToken,
      body: { items: [{ productId: almond.id, quantityKg: 25 }], notes: '5kg vacuum packs' }
    });
    assert.equal(quote.status, 201);
    assert.equal(quote.data.quotation.tierDiscountPercent, 6);
    const quoteId = quote.data.quotation.id;

    // Admin approves wholesale buyer and quotation
    const approveBuyer = await req(`/api/b2b/admin/wholesale-users/${b2bReg.data.user.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { approved: true }
    });
    assert.equal(approveBuyer.status, 200);
    assert.equal(approveBuyer.data.businessProfile.approved, true);

    const approveQuote = await req(`/api/b2b/admin/quotations/${quoteId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'Approved', adminNotes: 'Approved for dispatch' }
    });
    assert.equal(approveQuote.status, 200);

    // Wholesale buyer confirms quotation into bulk order
    const confirm = await req(`/api/b2b/quotations/${quoteId}/confirm`, {
      method: 'POST',
      token: b2bToken,
      body: {
        shippingAddress: { line1: 'APMC Yard', city: 'Bengaluru', state: 'Karnataka', postalCode: '560022' }
      }
    });
    assert.equal(confirm.status, 201);
    assert.equal(confirm.data.order.orderType, 'wholesale');
  });

  it('serves SEO sitemap.xml, robots.txt, and 12-widget admin overview analytics', async () => {
    const robots = await req('/robots.txt');
    assert.equal(robots.status, 200);
    assert.ok(robots.data.includes('Sitemap:'));

    const sitemap = await req('/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.ok(sitemap.data.includes('<urlset'));

    const overview = await req('/api/admin/overview', { token: adminToken });
    assert.equal(overview.status, 200);
    assert.ok('todaySales' in overview.data.metrics);
    assert.ok('monthlySales' in overview.data.metrics);
    assert.ok('completedOrders' in overview.data.metrics);
    assert.ok('outOfStockCount' in overview.data.metrics);
    assert.equal(overview.data.categorySales.length, 6);
  });

  it('enforces studio catalog images, IMAGE_REQUIRED fallback, Media Library CSV SKU assignment, and Category Management', async () => {
    const initialCfg = await req('/api/config');
    assert.equal(initialCfg.data.categories.length, 6);
    assert.ok(initialCfg.data.categories.every(c => c.imageUrl && c.imageUrl.startsWith('/catalog/')));
    assert.ok(initialCfg.data.banners.homepage.url.startsWith('/catalog/'));

    const allProds = await req('/api/products');
    assert.ok(allProds.data.length >= 80, `Expected >= 80 products, got ${allProds.data.length}`);
    const almond = allProds.data.find(p => p.sku === 'DKY-ALM-CAL');
    assert.equal(almond.imageStatus, 'READY');
    assert.ok(almond.images[0].startsWith('/catalog/'));
    assert.equal(almond.emoji, '');
    assert.equal(almond.price, almond.variants[0].price);
    assert.equal(almond.weight, almond.variants[0].label);

    // Newly created product without image enforces IMAGE_REQUIRED
    const newNoImg = await req('/api/admin/products', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Sample Unphotographed Pecan',
        sku: 'DKY-TST-NOIMG',
        categoryId: 'nuts-dry-fruits',
        price: 300,
        stock: 5
      }
    });
    assert.equal(newNoImg.status, 201);
    assert.equal(newNoImg.data.imageStatus, 'IMAGE_REQUIRED');

    // Upload authorised PNG image into Media Library (initially unassigned)
    const pngBytes = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
    const dataUrl = `data:image/png;base64,${pngBytes.toString('base64')}`;

    const up = await req('/api/admin/media/upload', {
      method: 'POST',
      token: adminToken,
      body: {
        files: [
          { originalName: 'pecan-main.png', dataUrl, role: 'PRIMARY PRODUCT IMAGE', sourceType: 'Original Dakshayini Photo', altText: 'Pecans' },
          { originalName: 'home-banner.png', dataUrl, role: 'HOMEPAGE BANNER', sourceType: 'Original Dakshayini Photo', altText: 'Banner' }
        ]
      }
    });
    assert.equal(up.status, 201);
    assert.equal(up.data.count, 2);
    const mediaId = up.data.uploaded[0].id;

    // Assign via CSV mapping template
    const csvMap = await req('/api/admin/media/assign-csv', {
      method: 'POST',
      token: adminToken,
      body: {
        csvText: 'filename,sku,role,altText,sourceType,rightsInfo\npecan-main.png,DKY-TST-NOIMG,PRIMARY PRODUCT IMAGE,Sample Pecan Pack,Original Dakshayini Photo,Studio shot'
      }
    });
    assert.equal(csvMap.status, 200);
    assert.equal(csvMap.data.updatedCount, 1);

    const noImgAfter = await req(`/api/products/${newNoImg.data.id}`);
    assert.equal(noImgAfter.data.imageStatus, 'READY');
    assert.equal(noImgAfter.data.images.length, 1);

    // Public config reflects HOMEPAGE BANNER
    const cfg = await req('/api/config');
    assert.ok(cfg.data.banners.homepage.url.startsWith('/uploads/'));

    // Delete media reverts product back to IMAGE_REQUIRED
    const delMedia = await req(`/api/admin/media/${mediaId}`, { method: 'DELETE', token: adminToken });
    assert.equal(delMedia.status, 200);
    const noImgReverted = await req(`/api/products/${newNoImg.data.id}`);
    assert.equal(noImgReverted.data.imageStatus, 'IMAGE_REQUIRED');

    // Category CRUD & non-empty protection
    const catCreate = await req('/api/admin/categories', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Roasted Snacks', code: 'RSN', description: 'Savory roasted snacks' }
    });
    assert.equal(catCreate.status, 201);
    const catDel = await req(`/api/admin/categories/${catCreate.data.id}`, { method: 'DELETE', token: adminToken });
    assert.equal(catDel.status, 200);
    const nonEmptyDel = await req('/api/admin/categories/dates', { method: 'DELETE', token: adminToken });
    assert.equal(nonEmptyDel.status, 400);
  });

  it('supports Market Price CSV import and median/freshness calculations', async () => {
    const csvRes = await req('/api/admin/market-prices/import', {
      method: 'POST',
      token: adminToken,
      body: {
        csvText: 'sku,sourceName,sourceUrl,priceType,variety,grade,origin,packSizeLabel,packWeightKg,mrp,observedPackPrice,availability,dataFreshness\nDKY-CAS-320,BigBasket,https://www.bigbasket.com,retail,W320,Grade A,India,500 g,0.5,800,600,In Stock,RECENT REFERENCE PRICE'
      }
    });
    assert.equal(csvRes.status, 201);
    assert.equal(csvRes.data.imported, 1);

    const dash = await req('/api/admin/market-prices', { token: adminToken });
    const casRow = dash.data.comparison.find(c => c.sku === 'DKY-CAS-320');
    assert.ok(casRow.retailStats.median > 0);
    assert.equal(casRow.freshness, 'RECENT REFERENCE PRICE');
  });

  it('exposes database connectivity in /api/health, centralized runtime-config.js, and PostgresStoreRepository round-trip', async () => {
    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.equal(health.data.database.connected, true);
    assert.equal(health.data.database.engine, 'json');
    assert.ok(health.data.database.productsCount >= 60);

    const rc = await req('/runtime-config.js');
    assert.equal(rc.status, 200);
    assert.ok(String(rc.data).includes('window.__DAKSHAYINI_CONFIG__'));

    // Verify PostgresStoreRepository healthCheck, save(), and load() across Prisma client interface
    const { PostgresStoreRepository } = require('../src/db/postgres');
    const calls = [];
    const makeTableStub = () => ({
      findMany: async () => [],
      findUnique: async () => null,
      count: async () => 0,
      upsert: async args => { calls.push(args?.where || 'upsert'); return { id: 'stub-id', ...args?.create }; },
      create: async args => { calls.push('create'); return { id: 'stub-id', ...args?.data }; },
      deleteMany: async () => ({ count: 0 })
    });
    const fakePrisma = {
      $connect: async () => {},
      $disconnect: async () => {},
      $queryRawUnsafe: async () => [{ '?column?': 1 }],
      $transaction: async fn => fn(fakePrisma),
      role: makeTableStub(),
      storeSetting: {
        ...makeTableStub(),
        findMany: async () => [
          { id: 'default', data: { storeName: 'Dakshayini PG Test', currency: 'INR' } },
          { id: 'auxiliary', data: { schemaVersion: 6, banners: {}, messages: [], newsletter: [], passwordResets: [], idempotencyRecords: [], processedWebhooks: [] } }
        ]
      },
      user: makeTableStub(),
      address: makeTableStub(),
      category: {
        ...makeTableStub(),
        findMany: async () => [{ id: 'nuts-dry-fruits', name: 'Nuts & Dry Fruits', code: 'N&D', imageUrl: '/catalog/cat-nuts.jpg', altText: 'Nuts', active: true }]
      },
      mediaAsset: makeTableStub(),
      product: { ...makeTableStub(), count: async () => 80 },
      productVariant: makeTableStub(),
      productImage: makeTableStub(),
      inventory: makeTableStub(),
      inventoryTransaction: makeTableStub(),
      cart: makeTableStub(),
      cartItem: makeTableStub(),
      wishlist: makeTableStub(),
      order: makeTableStub(),
      orderItem: makeTableStub(),
      payment: makeTableStub(),
      shipment: makeTableStub(),
      coupon: makeTableStub(),
      review: makeTableStub(),
      marketPriceSource: makeTableStub(),
      marketPrice: makeTableStub(),
      marketPriceHistory: makeTableStub(),
      bulkEnquiry: makeTableStub(),
      quotation: makeTableStub(),
      notification: makeTableStub(),
      auditLog: makeTableStub()
    };

    const repo = new PostgresStoreRepository({ prisma: fakePrisma });
    const pgHealth = await repo.healthCheck();
    assert.equal(pgHealth.engine, 'postgresql');
    assert.equal(pgHealth.connected, true);
    assert.equal(pgHealth.productsCount, 80);

    const loaded = await repo.load();
    assert.equal(loaded.settings.storeName, 'Dakshayini PG Test');
    assert.equal(loaded.categories[0].id, 'nuts-dry-fruits');

    await repo.save(storeManager.store);
    assert.ok(calls.length > 20, 'Postgres repository transaction should upsert normalized tables');
  });
});
