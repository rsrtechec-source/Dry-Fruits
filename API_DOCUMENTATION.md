# Dakshayini Dry Fruits — REST API Documentation

Base URL: `http://localhost:3000/api` (or your Render production origin).

Authentication supports both `HttpOnly` cookie (`dky_session` + `X-CSRF-Token` header for mutations) and `Authorization: Bearer <jwt>`.

## 1. Public Endpoints

- `GET /api/health` — Service health, runtime environment, PostgreSQL/JSON database connectivity status, latency, and active catalogue count (returns `503` if unhealthy).
- `GET /runtime-config.js` — Centralized frontend runtime configuration injecting `BACKEND_URL` cleanly when split across origins.
- `GET /api/config` — Public store configuration, active categories, payment flags, banners, FAQs, locations, policies.
- `GET /api/categories` — Active categories list.
- `GET /api/products?category=&search=&tag=&featured=&newArrival=&bestSeller=&inStock=&sort=&page=&limit=` — Active catalogue with pack variants and `imageStatus` (`READY` | `IMAGE_REQUIRED`).
- `GET /api/products/:id` — Product detail + approved reviews.
- `GET /api/products/:id/reviews` — Approved customer reviews only.
- `GET /api/serviceability?postalCode=560001` — PIN-code delivery serviceability check.
- `GET /api/orders/track?orderNumber=&contact=` — Public order status & tracking timeline (requires matching email or 10-digit mobile).
- `POST /api/bulk-enquiries` — Submit corporate/bulk enquiry.
- `POST /api/contact` — Submit contact message.
- `POST /api/newsletter` — Subscribe to store updates.
- `GET /sitemap.xml` & `GET /robots.txt` — Dynamic SEO endpoints.

## 2. Authentication

- `POST /api/auth/register` — Register retail customer (`name`, `email`, `phone`, `password`).
- `POST /api/auth/login` — Authenticate user; sets `dky_session` + `dky_csrf` cookies and returns `{ token, csrfToken, user }`.
- `POST /api/auth/logout` — Clears session cookies.
- `GET /api/auth/me` — Current authenticated user profile.
- `POST /api/auth/forgot-password` — Creates hashed 30-min reset token (honestly reports when SMTP email is unconfigured).
- `POST /api/auth/reset-password` — Applies new password and invalidates prior sessions (`tokenVersion`).
- `POST /api/auth/change-password` — Changes password for signed-in user.

## 3. Customer Account, Wishlist, Cart & Orders

- `GET /api/account/profile`, `PATCH /api/account/profile`
- `GET /api/account/addresses`, `POST /api/account/addresses`, `PATCH /api/account/addresses/:id`, `DELETE /api/account/addresses/:id`
- `GET /api/account/wishlist`, `POST /api/account/wishlist/:productId`, `DELETE /api/account/wishlist/:productId`
- `GET /api/account/cart`, `PUT /api/account/cart` — Persistent server-side cart.
- `POST /api/cart/validate` — Authoritative server-side subtotal, coupon discount, tax, shipping, and stock validation.
- `GET /api/orders/my`, `GET /api/orders/:id`
- `POST /api/orders` — Idempotent checkout (`Idempotency-Key` header).
- `POST /api/orders/:id/cancel` — Cancels `Placed`/`Confirmed` order and restores stock once.
- `POST /api/products/:id/reviews` — Submits review in `Pending` moderation status.

## 4. Payments (Razorpay)

- `POST /api/payments/razorpay/order` — Creates Razorpay order from server order total.
- `POST /api/payments/razorpay/verify` — Verifies HMAC-SHA256 signature before marking `Paid`.
- `POST /api/payments/razorpay/webhook` — Verifies `x-razorpay-signature` on raw body with event-ID idempotency.

## 5. Wholesale & Bulk B2B Portal

- `POST /api/b2b/register` — Wholesale buyer registration (`companyName`, `gstin`, `businessType`, `phone`, `email`, `password`).
- `GET /api/b2b/catalog` — Wholesale `₹/kg` catalog with MOQs and tiered volume discounts (`10kg+`, `25kg+`, `50kg+`).
- `POST /api/b2b/quotations` — Submit B2B quotation request.
- `GET /api/b2b/quotations/my` — Customer's quotations.
- `POST /api/b2b/quotations/:id/confirm` — Convert `Quoted`/`Approved` quotation into a tracked wholesale order.
- `GET /api/b2b/admin/quotations`, `PATCH /api/b2b/admin/quotations/:id`, `PATCH /api/b2b/admin/wholesale-users/:id` (Staff/Admin).

## 6. Admin & Staff APIs

- `GET /api/admin/overview?period=all|day|week|month` — 12 dashboard widgets, category sales, margin on costed items, launch checklist.
- `GET/POST /api/admin/products`, `PATCH/DELETE /api/admin/products/:id`, `POST /api/admin/products/:id/restore`, `GET /api/admin/products/template.csv`
- `GET/POST /api/admin/categories`, `PATCH/DELETE /api/admin/categories/:id`
- `GET /api/admin/media`, `POST /api/admin/media/upload`, `PATCH/DELETE /api/admin/media/:id`, `GET /api/admin/media/template.csv`, `POST /api/admin/media/assign-csv`
- `GET /api/admin/inventory/movements`, `POST /api/admin/inventory/adjust`
- `GET /api/admin/orders`, `GET/PATCH /api/admin/orders/:id`
- `GET/POST /api/admin/coupons`, `PATCH/DELETE /api/admin/coupons/:id`
- `GET /api/admin/customers`, `GET /api/admin/customers/:id`, `PATCH /api/admin/customers/:id/notes`
- `GET /api/admin/enquiries`, `PATCH /api/admin/enquiries/:id`, `GET/PATCH /api/admin/reviews/:id`, `GET /api/admin/newsletter`, `GET /api/admin/notifications`
- `GET/POST/PATCH /api/admin/staff`, `GET /api/admin/audit-logs`
- `GET /api/admin/reports/orders.csv`, `GET /api/admin/reports/inventory.csv`
- `GET/PATCH /api/admin/settings`
- `GET /api/admin/market-prices`, `GET /api/admin/market-prices/template.csv`, `POST /api/admin/market-prices/sources`, `POST /api/admin/market-prices/entries`, `POST /api/admin/market-prices/import`, `POST /api/admin/market-prices/approve-price`
