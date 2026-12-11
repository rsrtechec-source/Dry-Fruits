# Dakshayini Dry Fruits — Development Status

**Last Updated:** 2026-12-11

## 1. Completed Modules

- **Competitor & Market Research (`MARKET_AND_UX_RESEARCH.md`):**
  - Documented UX patterns, pack-size conventions, and observed INR retail price benchmarks across `dryfruithouse.com`, `happilo.com`, `nutraj.com`, `farmley.com`, `bigbasket.com`, and `zepto.com`.
- **Media Library & Authorised Photography Enforcement (`src/routes/media.js`, `public/admin.js`):**
  - Removed all product and category emoji stand-ins; unphotographed SKUs explicitly display `IMAGE REQUIRED`.
  - Admin Media Library supports drag-and-drop multi-upload, client-side WebP conversion/optimization, interactive canvas Crop/Rotate/Brightness editing, image replacement & deletion, 9 image roles (`PRIMARY PRODUCT IMAGE`, `PRODUCT GALLERY`, `PRODUCT PACKAGING`, `NUTRITION LABEL`, `CATEGORY IMAGE`, `HOMEPAGE BANNER`, `GIFT BOX IMAGE`, `PROMOTIONAL BANNER`, `BRAND STORY IMAGE`), rights/source tracking, SKU assignment, and CSV SKU-to-filename mapping.
- **80-Product Catalogue & Category / Gift Box Management (`src/db/catalogSeed.js`, `src/routes/admin.js`):**
  - 80 initial sample products across all 6 categories (`Nuts & Dry Fruits`, `Dates`, `Dakshayini Exclusives`, `Berries`, `Seeds & More`, `Gift Boxes`), including `Omani Dates` and `Breakfast Collection`.
  - 7 pack sizes (`100 g` to `5 kg`) computed from approved `₹/kg` rates, plus Admin Category Management (`GET/POST/PATCH/DELETE /api/admin/categories`) and dedicated Gift Boxes view.
- **Market Price Intelligence (`src/routes/market.js`, `public/admin.js`):**
  - Tracks Indian reference sources (`Happilo`, `Nutraj`, `Farmley`, `BigBasket`, `Zepto`, `Dry Fruit House`, `Chau Foods`, `Mana Dry Fruits`, `KNS Commodity Rate Updates`).
  - Computes lowest, highest, average, and **median** comparable `₹/kg` prices, tracks freshness (`LIVE SOURCE DATA`, `RECENT REFERENCE PRICE`, `STALE REFERENCE PRICE`, `MANUALLY ENTERED PRICE`), supports CSV bulk import, and requires explicit administrator approval before changing customer-facing prices.
- **Customer Storefront (26 Pages), Cart, Checkout, Razorpay & B2B Portal (`public/index.html`, `public/app.js`, `public/pages.js`, `src/routes/b2b.js`):**
  - All 26 routed customer pages, wishlist persistence, server-side cart persistence, PIN-code checks, idempotent checkout, Razorpay HMAC verification & webhooks, order tracking, and B2B wholesale portal with GSTIN registration, tiered `₹/kg` pricing, and printable quotations.
- **PostgreSQL Schema, Templates & API Docs:**
  - 26-table Prisma schema (`prisma/schema.prisma`), SQL migration (`prisma/migrations/0001_init/migration.sql`), CSV templates (`templates/`), `API_DOCUMENTATION.md`, and `render.yaml`.

## 2. Pending / Architecture & Owner Sign-Off Items

- **Frontend Framework Note:** Implemented as a modular vanilla HTML/CSS/JS SPA inside `public/` (reusing and upgrading the supplied starter codebase) rather than migrating to a separate React/TypeScript/Tailwind build pipeline.
- **PostgreSQL Runtime Connection:** Local machine does not have PostgreSQL (`psql`) or Docker installed, so local runtime uses atomic JSON persistence (`src/db/store.js` schema v4). Production deployment on Render provisions PostgreSQL (`render.yaml`) and requires connecting the repository layer (`src/db/`) to PostgreSQL + running `0001_init/migration.sql`.
- **Owner Inputs Required Before Launch:**
  - Upload authorised photographs in `#admin` → **Media Library** for all 80 `IMAGE REQUIRED` SKUs and categories/banners.
  - Verify contact details, store address, GSTIN, approved legal policies, Razorpay live/test keys, and SMTP credentials.

## 3. Verification Status

- `npm run check`: Syntax checks pass across `server.js`, `public/app.js`, `public/pages.js`, `public/admin.js`.
- `npm test`: All **15/15** tests in `test/store.test.js` pass.
