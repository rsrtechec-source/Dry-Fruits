const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');

const CATEGORIES = [
  { id: 'nuts-dry-fruits', name: 'Nuts & Dry Fruits', icon: '🥜', description: 'Everyday favourites and premium nuts.' },
  { id: 'dates', name: 'Dates', icon: '🌴', description: 'Naturally sweet dates for every day.' },
  { id: 'exclusives', name: 'Dakshayini Exclusives', icon: '✨', description: 'Curated mixes and signature selections.' },
  { id: 'berries', name: 'Berries', icon: '🍒', description: 'Colourful, delicious dried berries.' },
  { id: 'seeds-more', name: 'Seeds & More', icon: '🌱', description: 'Seeds, breakfast mixes and more.' },
  { id: 'gift-boxes', name: 'Gift Boxes', icon: '🎁', description: 'Thoughtful hampers for special moments.' }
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
    throw new Error('Set JWT_SECRET to a random secret of at least 32 characters in production.');
  }
  return {
    rootDir: ROOT_DIR,
    publicDir: path.join(ROOT_DIR, 'public'),
    dbFile: path.resolve(ROOT_DIR, process.env.DB_FILE || './data/store.json'),
    uploadsDir: path.resolve(ROOT_DIR, process.env.UPLOADS_DIR || './data/uploads'),
    port: Number(process.env.PORT || 3000),
    isProd,
    jwtSecret,
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    corsOrigins: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean) : [],
    razorpayKeyId: clean(process.env.RAZORPAY_KEY_ID || '', 120),
    razorpayKeySecret: clean(process.env.RAZORPAY_KEY_SECRET || '', 160),
    razorpayWebhookSecret: clean(process.env.RAZORPAY_WEBHOOK_SECRET || '', 160),
    emailProviderConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER)
  };
}

module.exports = {
  ROOT_DIR,
  CATEGORIES,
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
