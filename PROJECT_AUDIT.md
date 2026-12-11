# Dakshayini Dry Fruits — Full-Stack Project Audit (Phase 1)

**Audit Date:** 2026-12-11  
**Workspace:** `c:\Users\HarishRuler\Downloads\Dakshayini_Dry_Fruits_Ecommerce_Source\dakshayini-dry-fruits`

---

## 1. Existing Stack Identified

| Layer | Technology | Entry Files |
| --- | --- | --- |
| **Frontend** | HTML5 + CSS3 + Vanilla JS SPA (26 hash routes) | `public/index.html`, `public/styles.css`, `public/app.js`, `public/pages.js`, `public/admin.js` |
| **Backend** | Node.js (`>=20`) + Express (`4.21.2`) modular REST API | `server.js`, `src/app.js`, `src/config.js`, `src/routes/*`, `src/services/*`, `src/middleware/*` |
| **Database (Prior)** | Atomic JSON file (`data/store.json`, schema v6) | `src/db/store.js`, `src/db/catalogSeed.js` |
| **ORM / SQL Schema (Prior)** | Disconnected Prisma 26-table schema (packages not yet installed) | `prisma/schema.prisma`, `prisma/migrations/0001_init/migration.sql` |
| **Security** | `helmet`, `cors`, `express-rate-limit`, `bcryptjs` (cost 12), JWT (`jsonwebtoken`), HttpOnly cookie + CSRF double-submit | `src/middleware/auth.js`, `src/middleware/security.js` |
| **Payments** | Razorpay order creation, HMAC-SHA256 verification, idempotent webhook verification, COD, Manual UPI | `src/routes/payments.js`, `src/services/payments.js` |
| **Deployment** | Render Blueprint (`render.yaml`) | `render.yaml` |

---

## 2. Module & Feature Inventory

- **Customer Storefront (26 Routes):** Home, Shop All, 6 Categories (`Nuts & Dry Fruits`, `Dates`, `Dakshayini Exclusives`, `Berries`, `Seeds & More`, `Gift Boxes`), Product Detail (`100g`–`5kg` variants + gift box sizes), Search, Cart Drawer & Cart Page, Checkout (Idempotency-Key + PIN check + coupon + payment flow), Login/Register, Account Dashboard, Order History, Order Tracking, Wishlist, Bulk & Wholesale Portal, About Us, Contact Us, FAQ, Privacy/Return/Shipping/Terms Policies.
- **API Modules:**
  - Auth (`src/routes/auth.js`): register, login (email or username), logout, profile `/me`, password reset & token revocation (`tokenVersion`).
  - Public (`src/routes/public.js`): health check, config, categories, paginated/filtered/sorted products, reviews, PIN serviceability, public order tracking, bulk enquiries, contact, newsletter, `sitemap.xml`, `robots.txt`.
  - Account (`src/routes/account.js`): profile, saved addresses, server-synced wishlist, server-synced cart.
  - Orders & Payments (`src/routes/orders.js`, `src/routes/payments.js`): cart validation, idempotent order creation, atomic stock deduction/restoration, Razorpay order/verify/webhook.
  - Wholesale B2B (`src/routes/b2b.js`): GSTIN registration, tiered `₹/kg` catalog, quotation request/review/conversion to bulk order.
  - Admin, Media & Market Intelligence (`src/routes/admin.js`, `src/routes/media.js`, `src/routes/market.js`): 12-widget dashboard overview, CRUD for products/categories/coupons/staff, inventory movements ledger, Media Library (`9` roles, WebP/crop, CSV SKU mapping, `IMAGE REQUIRED` enforcement), Market Price Intelligence (`9` Indian sources, median computation, CSV import, admin price approval).
- **Local Image Assets (`public/catalog/`):**
  - 45+ curated/attributed studio & open-licensed dry-fruit photographs serving all 6 categories, hero/story/gift banners, and 80 catalog products cleanly with zero broken links.

---

## 3. Critical Gaps Found During Audit & Targeted Fixes

1. **PostgreSQL Runtime Connection Missing (`CRITICAL`):**
   - `prisma/schema.prisma` and `prisma/migrations/0001_init/migration.sql` existed, and `render.yaml` declared a `dakshayini-db` PostgreSQL instance, **but** `@prisma/client`, `pg`, and `prisma` were not installed in `package.json`, and `src/db/store.js` never connected to `DATABASE_URL` (it always read/wrote `./data/store.json`).
   - **Fix (Phase 4):** Install `@prisma/client`, `pg`, and `prisma`; extend `prisma/schema.prisma` + add migration `0002_full_store_sync` (`User.username`, `Category.code/imageUrl/altText/active`, `ProductImage` metadata, `MediaAsset` table with optional binary persistence); implement `src/db/postgres.js` (`PostgresRepository`) using parameterized Prisma transactions across all normalized PostgreSQL tables; make `src/db/store.js` use PostgreSQL whenever `DATABASE_URL` is configured (and JSON only in local dev without PostgreSQL).
2. **`GET /api/health` Missing Database Connectivity Check (`Phase 8`):**
   - `/api/health` previously returned static JSON `{ status: 'ok' }` without verifying database connectivity or reporting environment.
   - **Fix:** Add `storeManager.healthCheck()` running `SELECT 1` against PostgreSQL (when configured) and returning `{ status, service, environment, database, timestamp }` (HTTP `503` if unhealthy).
3. **Centralized Frontend API Config & Cross-Origin Support (`Phase 2 & 3`):**
   - `public/app.js` used bare relative `/api/...` URLs without an explicit centralized API base config hook for split Static Site + Web Service deployments.
   - **Fix:** Add `public/runtime-config.js` (plus dynamic `/runtime-config.js` Express handler reading `BACKEND_URL`) and centralized `API_BASE_URL` / `resolveAssetUrl` in `public/app.js`.
4. **Render Blueprint & Cloud Image Persistence (`Phase 8 & 9`):**
   - `render.yaml` tied the web service to a paid `starter` disk (`DB_FILE: /var/data/store.json`) and omitted `npx prisma generate && npx prisma migrate deploy`.
   - **Fix:** Update `render.yaml` for Free-tier compatible PostgreSQL + Web Service (`buildCommand` running Prisma generate & migrate deploy) with uploaded Media Library binary fallback stored in PostgreSQL `media_assets` so no uploads vanish on container restarts.
5. **Local Tooling Constraints (Honest Status):**
   - Local Windows environment has Node.js (`v24`), `npx`, and authenticated GitHub CLI (`gh`), **but does not have PostgreSQL (`psql`), Docker, or the Render CLI/browser account session**. Therefore PostgreSQL connection, migrations, and Render live cloud services require a live Render PostgreSQL & Web Service deployment authorized by the store owner.
