const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');

const CATEGORIES = [
  { id: 'nuts-dry-fruits', name: 'Nuts & Dry Fruits', code: 'N&D', icon: 'N&D', imageUrl: '/catalog/cat-nuts.jpg', altText: 'Assorted California almonds, whole cashews, pistachios and walnut kernels in ceramic bowl', description: 'Everyday favourites and premium nuts.' },
  { id: 'dates', name: 'Dates', code: 'DAT', icon: 'DAT', imageUrl: '/catalog/cat-dates.jpg', altText: 'Medinah Ajwa and Royal Medjool dates in brass-rimmed ceramic dish', description: 'Naturally sweet dates for every day.' },
  { id: 'exclusives', name: 'Dakshayini Exclusives', code: 'EXC', icon: 'EXC', imageUrl: '/catalog/cat-exclusives.jpg', altText: 'Dakshayini signature curated nuts, dates, figs and berries platter', description: 'Curated mixes and signature selections.' },
  { id: 'berries', name: 'Berries', code: 'BER', icon: 'BER', imageUrl: '/catalog/cat-berries.jpg', altText: 'Whole dried ruby cranberries in handcrafted brass bowl', description: 'Colourful, delicious dried berries.' },
  { id: 'seeds-more', name: 'Seeds & More', code: 'SED', icon: 'SED', imageUrl: '/catalog/cat-seeds.jpg', altText: 'Pumpkin seeds, sunflower seeds, chia seeds and phool makhana bowls', description: 'Seeds, breakfast mixes and more.' },
  { id: 'gift-boxes', name: 'Gift Boxes', code: 'GFT', icon: 'GFT', imageUrl: '/catalog/cat-gifts.jpg', altText: 'Dakshayini maroon and gold 6-compartment dry fruit gift box', description: 'Thoughtful hampers for special moments.' }
];

const IMAGE_ROLES = [
  'PRIMARY PRODUCT IMAGE',
  'PRODUCT GALLERY',
  'PRODUCT PACKAGING',
  'NUTRITION LABEL',
  'CATEGORY IMAGE',
  'HOMEPAGE BANNER',
  'GIFT BOX IMAGE',
  'PROMOTIONAL BANNER',
  'BRAND STORY IMAGE'
];

const IMAGE_RIGHTS_SOURCES = [
  'Original Dakshayini Photo',
  'Authorised Supplier',
  'Licensed Commercial',
  'Explicit Permission'
];

const MARKET_FRESHNESS = [
  'LIVE SOURCE DATA',
  'RECENT REFERENCE PRICE',
  'STALE REFERENCE PRICE',
  'MANUALLY ENTERED PRICE'
];

const ORDER_STATUSES = ['Placed', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'];
const PAYMENT_STATUSES = ['Pending', 'Pending Verification', 'Paid', 'Failed', 'Refunded'];
const STAFF_ROLES = ['owner', 'admin', 'staff'];
const ALL_ROLES = ['customer', 'wholesale', 'staff', 'admin', 'owner'];
const ENQUIRY_STATUSES = ['New', 'Contacted', 'Quoted', 'Converted', 'Closed'];
const QUOTATION_STATUSES = ['Requested', 'Quoted', 'Approved', 'Converted', 'Rejected'];
const REVIEW_STATUSES = ['Pending', 'Approved', 'Rejected'];

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const clean = (value, max = 300) => String(value ?? '').trim().replace(/[<>]/g, '').slice(0, max);
const cleanMultiline = (value, max = 2000) => String(value ?? '').trim().replace(/[<>]/g, '').slice(0, max);
const emailNorm = value => clean(value, 200).toLowerCase();
const asNumber = (value, fallback = 0) => {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const money = value => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
const isValidEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
const isValidPincode = pin => /^\d{6}$/.test(String(pin || '').trim());
const normaliseIndianPhone = phone => String(phone || '').replace(/\D/g, '').slice(-10);
const isValidIndianPhone = phone => /^[6-9]\d{9}$/.test(normaliseIndianPhone(phone));

const safeUser = user => ({
  id: user.id,
  name: user.name,
  username: user.username || '',
  email: user.email,
  phone: user.phone || '',
  role: user.role,
  active: user.active !== false,
  addresses: Array.isArray(user.addresses) ? user.addresses : [],
  businessProfile: user.businessProfile || null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt || user.createdAt
});

const adminSafeCustomer = user => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  role: user.role,
  active: user.active !== false,
  addresses: Array.isArray(user.addresses) ? user.addresses : [],
  businessProfile: user.businessProfile || null,
  supportNotes: user.supportNotes || '',
  createdAt: user.createdAt,
  updatedAt: user.updatedAt || user.createdAt
});

function getConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  const jwtSecret = process.env.JWT_SECRET || 'development-only-change-this-secret';
  if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
    throw new Error('Set JWT_SECRET to a random secret of at least 32 characters in production (Render Dashboard -> Environment -> Add JWT_SECRET).');
  }
  const rawCors = process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean) : [];
  const frontendUrl = clean(process.env.FRONTEND_URL || '', 300);
  if (frontendUrl && !rawCors.includes(frontendUrl)) {
    rawCors.push(frontendUrl);
  }
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  const smtpHost = clean(process.env.EMAIL_HOST || process.env.SMTP_HOST || '', 200);
  const smtpUser = clean(process.env.EMAIL_USER || process.env.SMTP_USER || '', 200);
  return {
    rootDir: ROOT_DIR,
    publicDir: path.join(ROOT_DIR, 'public'),
    dbFile: path.resolve(ROOT_DIR, process.env.DB_FILE || './data/store.json'),
    uploadsDir: path.resolve(ROOT_DIR, process.env.UPLOADS_DIR || './data/uploads'),
    databaseUrl,
    usePostgres: Boolean(databaseUrl),
    port: Number(process.env.PORT || 3000),
    isProd,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    corsOrigins: rawCors,
    frontendUrl,
    backendUrl: clean(process.env.BACKEND_URL || '', 300),
    razorpayKeyId: clean(process.env.RAZORPAY_KEY_ID || '', 120),
    razorpayKeySecret: clean(process.env.RAZORPAY_KEY_SECRET || '', 160),
    razorpayWebhookSecret: clean(process.env.RAZORPAY_WEBHOOK_SECRET || '', 160),
    emailProviderConfigured: Boolean(smtpHost && smtpUser)
  };
}

module.exports = {
  ROOT_DIR,
  CATEGORIES,
  IMAGE_ROLES,
  IMAGE_RIGHTS_SOURCES,
  MARKET_FRESHNESS,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  STAFF_ROLES,
  ALL_ROLES,
  ENQUIRY_STATUSES,
  QUOTATION_STATUSES,
  REVIEW_STATUSES,
  uid,
  now,
  clean,
  cleanMultiline,
  emailNorm,
  asNumber,
  money,
  isValidEmail,
  isValidPincode,
  normaliseIndianPhone,
  isValidIndianPhone,
  safeUser,
  adminSafeCustomer,
  getConfig
};
