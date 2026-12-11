# Dakshayini Dry Fruits — Development Status

**Last Updated:** 2026-12-10

## 1. Completed Modules

- **Storefront & 26 Customer Pages (`public/index.html`, `public/styles.css`, `public/app.js`, `public/pages.js`):**
  - Home, About Us (`#/about`), Shop All (`#/shop`), 6 Category Pages (`#/category/:id`), Product Detail (`#/product/:id`), Search Results (`#/search`), Shopping Cart (`#/cart` + drawer + mobile sticky cart bar), Checkout (`#/checkout`), Login (`#/login`), Registration (`#/register`), My Account (`#/account`), My Orders (`#/orders`), Order Tracking (`#/track-order`), Wishlist (`#/wishlist`), Wholesale & Bulk Portal (`#/bulk`), Contact Us (`#/contact`), FAQ (`#/faq`), Privacy Policy (`#/privacy-policy`), Return & Refund Policy (`#/return-policy`), Shipping Policy (`#/shipping-policy`), Terms & Conditions (`#/terms`).
- **Product Catalogue & Pack Pricing (`src/db/catalogSeed.js`, `src/services/pricing.js`):**
  - 78 initial sample products across all 6 categories (`nuts-dry-fruits`, `dates`, `exclusives`, `berries`, `seeds-more`, `gift-boxes`).
  - Standard pack sizes (`100 g`, `200 g`, `250 g`, `500 g`, `1 kg`, `2 kg`, `5 kg`) calculated from approved `₹/kg` rates (plus Gift Box standard/deluxe variants).
  - Server-side price, coupon, tax, shipping, PIN-code serviceability, and stock validation.
- **Market Price Intelligence (`src/routes/market.js`, `public/admin.js`):**
  - Reference sources (`Chau Foods`, `Mana Dry Fruits`, `KNS Commodity Rate Updates`, custom sources).
  - Retail and wholesale `₹/kg` normalization, min/max/average comparison, bulk import, price history & visual trend bars.
  - Displays `"Reference Price – Last Verified [Date]"` and never modifies customer-facing prices without explicit administrator approval.
- **Wholesale & Bulk B2B Portal (`src/routes/b2b.js`, `public/pages.js`):**
  - Wholesale buyer registration (with GSTIN validation), tiered `₹/kg` wholesale catalog (`10kg+`, `25kg+`, `50kg+`), quotation builder, printable quotation view, admin quotation approval, and conversion into tracked bulk orders.
- **Orders, Inventory, Payments & Security (`src/services/orders.js`, `src/services/payments.js`, `src/middleware/auth.js`, `src/middleware/security.js`):**
  - `bcryptjs` (cost 12) password hashing, JWT in `HttpOnly` `SameSite=Lax` cookie + `X-CSRF-Token` verification (plus Bearer token compatibility), `tokenVersion` revocation, per-account login throttling, Helmet CSP, rate limiting.
  - Idempotent checkout (`Idempotency-Key`), immutable order-line snapshots, one-time stock restoration on cancellation/refund, stock movement ledger, and audit logs.
  - Razorpay order creation, HMAC-SHA256 payment verification, and idempotent webhook processing (activated when `RAZORPAY_*` env vars are set), plus Cash on Delivery and Manual UPI (`Pending Verification`).
- **SEO & Analytics (`src/app.js`, `src/routes/admin.js`):**
  - Dynamic `/sitemap.xml`, `/robots.txt`, dynamic `<title>` / meta descriptions, and JSON-LD `schema.org/Product` markup.
  - 12-widget admin overview (`Total Revenue`, `Today's Sales`, `Monthly Sales`, `Total Orders`, `Pending Orders`, `Completed Orders`, `Customers`, `Products`, `Low Stock`, `Out of Stock`, `Bulk Enquiries / Quotations`, `Recent Transactions`), category-wise sales bars, recorded-cost margin summary, and CSV exports.
- **PostgreSQL Schema & Deployment Blueprint (`prisma/schema.prisma`, `prisma/migrations/0001_init/migration.sql`, `render.yaml`):**
  - Complete 26-table PostgreSQL schema and initial SQL migration authored alongside Render web + PostgreSQL blueprint.

## 2. Pending / Owner & Environment Configuration

- **PostgreSQL Runtime Connection:** Local host does not have PostgreSQL (`psql`) or Docker installed, so local execution runs on atomic JSON persistence (`src/db/store.js`). Production deployment requires provisioning the PostgreSQL service (`DATABASE_URL`) and running migrations against PostgreSQL, plus connecting a Prisma/pg repository layer in `src/db/`.
- **Frontend Stack Note:** Implemented as a modular vanilla HTML/CSS/JS SPA inside `public/` (extending the supplied starter cleanly without a separate Vite/React build pipeline).
- **External Integrations Pending Owner Credentials:**
  - Razorpay test/live credentials (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).
  - SMTP/Transactional Email provider (`SMTP_HOST`, `SMTP_USER`, etc.) — notification log honestly marks emails `Not Sent (Email Provider Not Configured)` until configured.
  - Real business contact info, verified store address/locations, GSTIN/legal name, approved legal policies, and owner product photographs in `#admin` → **Store settings**.

## 3. API Endpoints Summary

- **Public:** `GET /api/health`, `/api/config`, `/api/categories`, `/api/products`, `/api/products/:id`, `/api/products/:id/reviews`, `/api/serviceability`, `/api/orders/track`, `POST /api/bulk-enquiries`, `/api/contact`, `/api/newsletter`, `GET /sitemap.xml`, `/robots.txt`
- **Auth:** `POST /api/auth/register`, `/login`, `/logout`, `/forgot-password`, `/reset-password`, `/change-password`, `GET /api/auth/me`
- **Customer Account & Cart:** `GET/PATCH /api/account/profile`, `GET/POST/PATCH/DELETE /api/account/addresses`, `GET/POST/DELETE /api/account/wishlist`, `GET/PUT /api/account/cart`, `POST /api/cart/validate`, `GET /api/orders/my`, `GET /api/orders/:id`, `POST /api/orders`, `POST /api/orders/:id/cancel`, `POST /api/products/:id/reviews`
- **Payments:** `POST /api/payments/razorpay/order`, `/verify`, `/webhook`
- **B2B / Wholesale:** `POST /api/b2b/register`, `GET /api/b2b/catalog`, `POST /api/b2b/quotations`, `GET /api/b2b/quotations/my`, `POST /api/b2b/quotations/:id/confirm`, Admin: `GET/PATCH /api/b2b/admin/quotations`, `PATCH /api/b2b/admin/wholesale-users/:id`
- **Admin / Staff:** `/api/admin/overview`, `/products`, `/uploads`, `/inventory/movements`, `/inventory/adjust`, `/orders`, `/coupons`, `/customers`, `/enquiries`, `/reviews`, `/newsletter`, `/notifications`, `/staff`, `/audit-logs`, `/reports/orders.csv`, `/reports/inventory.csv`, `/settings`, `/market-prices`

## 4. Testing & Deployment Status

- **Automated Tests:** Verified via `npm run check` and `npm test` (`test/store.test.js`).
- **Deployment Status:** Configured in `render.yaml` (Node web service + Render PostgreSQL + persistent disk). Not yet deployed to a remote Render account.
