# Dakshayini Dry Fruits — Full-Stack E-Commerce Store

A Node.js + Express + vanilla HTML/CSS/JavaScript e-commerce application for **Dakshayini Dry Fruits**, featuring a responsive customer storefront, customer accounts, pack variants, coupons, server-validated checkout, order lifecycle management, bulk enquiries, inventory ledger, Razorpay-ready payments, and a role-based store dashboard.

> **Important before launch:** The starter catalogue items, prices, stock counts, contact details, and policy templates are sample placeholders. Review and replace them with Dakshayini's verified business details, product photography, tax/GST registration, shipping rules, and approved legal policies in **Store Settings** (`#admin`) before accepting live customer orders.

## 1. Technology & Architecture

- **Runtime:** Node.js 20+ (verified on Node v24)
- **Backend:** Express REST API modularized under `src/` (`config.js`, `db/store.js`, `middleware/auth.js`, `middleware/security.js`, `services/`, `routes/`, `app.js`)
- **Database:** Dual-mode persistence (`src/db/store.js` + `src/db/postgres.js`): **PostgreSQL via Prisma ORM** (`@prisma/client` / `pg` across 27 normalized tables) when `DATABASE_URL` is configured, and atomic JSON file persistence (`data/store.json`) for local dev without PostgreSQL.
- **Security:**
  - `bcrypt` (`bcryptjs`, cost 12) password hashing
  - JWT authentication with `HttpOnly`, `SameSite=Lax` cookies + double-submit `X-CSRF-Token` verification (plus `Authorization: Bearer` support)
  - `tokenVersion` revocation on password reset/change
  - Helmet CSP & security headers, CORS allowlist, per-route rate limiting & per-account login throttling
  - Server-side price, coupon, tax, shipping, PIN-code serviceability, and stock recalculation + checkout `Idempotency-Key` support
  - Magic-byte validated image uploads stored outside `public/` in `data/uploads/`

> **Scaling to PostgreSQL:** The JSON store is designed for single-process local development or small deployments on a persistent disk. Before multi-instance production scaling, replace `src/db/store.js` with a PostgreSQL repository using parameterized queries, database transactions, row-level locking on inventory updates, and automated backups.

## 2. Local Setup (Windows / PowerShell)

1. Open the `dakshayini-dry-fruits` folder.
2. Copy the environment file:
   ```powershell
   Copy-Item .env.example .env
   ```
3. Edit `.env` to set a strong `JWT_SECRET` (32+ chars in production), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and verified store details.
4. Install dependencies:
   ```powershell
   npm install
   ```
5. Verify syntax and run the automated test suite:
   ```powershell
   npm run check
   npm test
   ```
6. Start the server:
   ```powershell
   npm start
   ```
7. Open in your browser:
   - **Customer storefront:** `http://localhost:3000`
   - **Store admin / staff dashboard:** `http://localhost:3000/#admin`

## 3. Environment Variables

| Variable | Description | Default / Example |
| --- | --- | --- |
| `PORT` | HTTP server port | `3000` |
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `JWT_SECRET` | Random secret (min 32 chars in production) | Required in production |
| `JWT_EXPIRES_IN` | Session JWT lifetime | `7d` |
| `DB_FILE` | Path to JSON database file | `./data/store.json` |
| `UPLOADS_DIR` | Directory for uploaded product images | `./data/uploads` |
| `CORS_ORIGIN` | Comma-separated allowed origins | Empty (same-origin) |
| `ADMIN_NAME` | Initial admin display name | `Store Administrator` |
| `ADMIN_EMAIL` | Initial admin email seeded on first run | `admin@dakshayini.local` |
| `ADMIN_PASSWORD` | Initial admin password (min 12 chars in prod) | `ChangeThisAdminPassword123!` |
| `STORE_NAME` / `STORE_PHONE` / `STORE_EMAIL` / `STORE_ADDRESS` | Initial store contact settings | Placeholders |
| `WHATSAPP_NUMBER` | Country code + digits (e.g. `919876543210`) | Optional |
| `UPI_ID` | Store UPI ID for manual UPI orders | Optional |
| `SELLER_LEGAL_NAME` / `GST_NUMBER` | Seller details printed on packing slips | Optional |
| `FREE_SHIPPING_THRESHOLD` / `SHIPPING_FEE` | Default shipping rules in INR | `999` / `60` |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Razorpay API credentials | Optional |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook signing secret | Optional |

## 4. Admin & Payment Configuration

### Admin & Staff Roles
- **Admin / Owner:** Full access to overview, products, inventory, orders, coupons, customers, enquiries/reviews, CSV reports, staff management, audit logs, and store settings.
- **Staff:** Access to overview, products, inventory adjustments, orders, coupons, customers, enquiries/reviews, and reports; cannot modify store settings or staff roles.
- An explicit **Launch checklist** banner in the admin Overview lists any placeholder contact details, sample products, unverified policies, or unconfigured payment gateways.

### Payments
- **Cash on Delivery (COD):** Configurable enabled flag and maximum order amount.
- **Manual UPI:** Only active when enabled and `UPI_ID` is configured. Orders start as `Pending Verification` until staff verify payment receipt.
- **Razorpay:** Enabled automatically when `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are set in `.env`. Orders create a Razorpay order server-side (`POST /api/payments/razorpay/order`), verify the HMAC-SHA256 payment signature (`POST /api/payments/razorpay/verify`), and support idempotent webhook processing (`POST /api/payments/razorpay/webhook`).

## 5. Backups & Deployment

- **Render:** `render.yaml` configures a Node web service with a persistent disk mounted at `/var/data`. Ensure `DB_FILE=/var/data/store.json` and `UPLOADS_DIR=/var/data/uploads`.
- **Backups:** Periodically copy `data/store.json` and `data/uploads/` to secure off-host storage and test restoring them into a staging instance.

## 6. Troubleshooting

- **Resetting local demo data:** Stop the server, delete `data/store.json` (and `data/uploads/` if needed), and restart `npm start`.
- **Admin password changed in `.env` after first start:** `.env` only seeds the admin user if the database does not already contain that email. Use **Profile & password** in Account or reset `data/store.json` for local dev.
- **Health check:** Visit `http://localhost:3000/api/health` and confirm `"status":"ok"`.

## 7. Project Documentation & CSV Templates

- [PROJECT_AUDIT.md](PROJECT_AUDIT.md) — Phase 1 architecture & gap audit.
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) — Complete Render Blueprint & PostgreSQL deployment guide.
- [GITHUB_SETUP.md](GITHUB_SETUP.md) — GitHub workflow, exclusions, and pre-push checks.
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) — 27-table PostgreSQL / Prisma schema reference (`prisma/schema.prisma`, `prisma/migrations/`).
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md) — Complete REST endpoint reference.
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) — Module status, testing summary, and owner action items.
- [MARKET_AND_UX_RESEARCH.md](MARKET_AND_UX_RESEARCH.md) — Indian dry-fruit e-commerce UX & reference pricing research.
- `templates/` — Import templates for products (`products-import-template.csv`), Media Library SKU-to-image mapping (`media-sku-mapping-template.csv`), and market prices (`market-prices-import-template.csv`).

