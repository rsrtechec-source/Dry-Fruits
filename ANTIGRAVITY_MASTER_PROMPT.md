# Google Antigravity Master Prompt — Dakshayini Dry Fruits E-commerce

Act as a senior full-stack engineer, solution architect, UI/UX designer, QA engineer and application security reviewer. Work directly in the existing project folder. The project is **Dakshayini Dry Fruits**, an independent Indian dry-fruits e-commerce business. Build on the supplied starter code; do not throw it away and regenerate a disconnected demo.

## Primary objective

Turn this starter into a polished, reliable, mobile-first e-commerce application for real customers and a store owner. Customers must be able to discover products, create an account, place an order and check order status. Store staff must be able to manage the catalogue, inventory, enquiries, customers and orders through a protected admin workspace.

Use the supplied reference screenshots as visual direction: deep maroon/burgundy accents, warm cream/white backgrounds, restrained gold details, a clear top contact strip, prominent brand/navigation, a large premium hero banner, a six-category grid, featured product cards, a gifting section, service/quality messages and a substantial footer. Create an original identity for **Dakshayini Dry Fruits**. Do not copy the Dry Fruit House logo, exact text, proprietary images, testimonials, business address or phone numbers. Use only photos supplied by the business or images it has permission to use.

## First action: inspect before editing

1. Read the complete project and run `npm run check`.
2. Start the app with `npm start` and inspect the actual storefront, browser console and API responses.
3. Inventory all existing routes, forms, buttons, role checks, data fields and working interactions.
4. Keep working functionality. Do not remove or silently replace current features.
5. Create a short implementation checklist and then implement it. Do not stop after writing a plan.

## Brand, pages and storefront

Build a responsive, accessible storefront for the following categories:

1. Nuts & Dry Fruits
2. Dates
3. Dakshayini Exclusives
4. Berries
5. Seeds & More
6. Gift Boxes

Include:

- Home page with editable hero, value proposition, category cards, featured products, new arrivals, best sellers, gift-box collection, trust/service highlights, customer reviews (only real approved reviews), newsletter/offer area, contact CTA and footer.
- Product listing pages or equivalent category-filtered views, sorting, search, pagination or load-more, product availability and stock messages.
- Product details with multiple owner-supplied photos, description, ingredients where applicable, pack-size/variant selection, price, offer price, SKU, inventory availability, storage instructions, allergen declarations and shipping/return information. Do not invent nutritional, health, organic, country-of-origin or certification claims.
- Cart with quantity changes, remove item, coupon validation, stock re-check, item subtotal, shipping, taxes if configured, discount and final total.
- Checkout with customer details, address, PIN-code/serviceability checks, delivery note, order summary and payment selection.
- Customer registration/login, password reset flow, profile/address management, order history, order details, cancellations subject to policy, and support link.
- About, Contact, Bulk/Corporate Orders, Locations (only verified locations), FAQ, Privacy, Terms, Shipping, Returns/Refunds and Cancellation pages.
- Mobile-first navigation, accessible labels, keyboard support, empty/loading/error states, clear toast/confirmation messages and responsive tablet/desktop layouts.

Use INR formatting and Indian address conventions. Do not show dollar signs. Keep language clear and friendly.

## Product catalogue and content integrity

The current sample products, prices, inventory, phone, email, address and policy text are starter placeholders only. Do not present them as verified business facts. Create admin workflows to replace them. The business owner must provide the actual catalogue, variants, pricing, stock, photos, tax details, packaging information, legal policies and delivery rules. If a required value is unavailable, show an explicit “to be configured” state to administrators and do not publish false claims to customers.

Use product categories, tags, SKU, barcode/QR identifier (optional), variants, weight/pack size, regular price, sale price, cost price (admin only), tax class, stock, low-stock threshold, featured flag, active/draft status, images, descriptions and SEO fields. Validate all values on the server. Do not allow negative price/stock or a sale price higher than regular price without an explicit override.

## Customer, cart and order requirements

- All cart totals and discounts must be recalculated on the server from current product data; never trust price or stock supplied by the browser.
- Recheck stock when adding to cart where appropriate and again immediately before order creation.
- Prevent overselling and duplicate order creation. Add idempotency support for checkout.
- Store an immutable order-line snapshot (product name, SKU, quantity, unit price, tax and discount at purchase time).
- Use clear statuses such as Placed, Confirmed, Processing, Packed, Shipped, Delivered, Cancelled and Refunded. Keep payment status separate from fulfilment status.
- Restore stock safely when a cancellation/refund workflow requires it. Prevent double restoration.
- Send order confirmation and status emails only after email provider configuration; do not show a “sent” success state when no email was sent.
- Add invoice/packing-slip PDF generation only after tax and seller details have been verified.

## Payments and shipping

Implement a payment provider integration only after configuration is available. For Razorpay (or another chosen provider): create payment orders on the server, verify payment signatures server-side, validate webhooks, store payment IDs, handle success/failure/pending/refund states, and make webhook handling idempotent. Never treat a client-side callback alone as proof of payment. Keep Cash on Delivery as a configurable option. If UPI is manual, label it clearly as manual and keep the order payment status pending until staff verify the payment.

Implement configurable shipping fee, free-shipping threshold, supported PIN codes/regions, dispatch rules, estimated delivery copy and tracking number/carrier fields. Do not promise a delivery time or service area until the owner has configured it.

## Admin / owner dashboard

Create a professional, responsive admin panel with role-based authorization and these modules:

- Overview: sales/orders by day/week/month, average order value, pending orders, conversion data only when real analytics exist, low-stock alerts and recent activity.
- Product catalogue: add/edit/archive/restore products, categories, images, pack variants, prices, tax fields, SKU, stock and featured content.
- Inventory: stock adjustments with reason, stock movement history, low-stock threshold, damaged/expired stock workflow and audit trail.
- Orders: search/filter/sort, order detail, address, item snapshot, payment status, fulfilment status, internal notes, shipping/tracking, cancellation/refund workflow and printable packing slip.
- Customers: customer profiles, order history and support notes. Do not expose password hashes, tokens or sensitive payment data.
- Bulk orders: quote enquiries, quantities, customisation notes, follow-up statuses and optional quote conversion into an order.
- Content/settings: store name, verified contact details, logo, business hours, locations, social links, shipping rules, policies, tax settings, UPI ID and payment gateway configuration.
- Staff access: owner/admin/staff roles with least privilege, secure staff invites and audit logs.
- Reports: date filters, CSV exports and clear totals; do not call gross sales “profit”.

Never expose admin routes to customer accounts. Enforce authorization on every admin API endpoint, not only by hiding UI elements.

## Backend and database

The supplied JSON-file storage is a local MVP. Assess its limits. Before multi-user production deployment, migrate to a managed relational database such as PostgreSQL with migrations, constraints, indexes, transactions and backups. Use a clear separation between routes/controllers, business services, validation, database/repository code and configuration. Add structured error handling and request validation. Use parameterized database queries. Keep secrets in environment variables only.

Suggested target architecture if you migrate: React/Next.js frontend, Node.js/Express or Next.js API backend, PostgreSQL, private object storage for product images, transactional email provider, payment gateway, and a managed deployment platform. Do not introduce a new framework unless the migration is complete and tested. Keep the supplied implementation runnable until the replacement is ready.

## Security and privacy checklist

- Hash passwords with a strong password-hashing algorithm; never store plaintext passwords.
- Use secure, HttpOnly, SameSite cookies for browser sessions where feasible; protect cookie-based state changes against CSRF. If retaining bearer tokens, define short expirations, safe storage, refresh/revocation strategy and XSS protections.
- Enforce server-side validation, output encoding, rate limits, login throttling, secure headers and request-size limits.
- Prevent broken access control, IDOR, mass assignment, injection, XSS, CSRF, insecure file upload, open redirects and sensitive-data leakage.
- Never log passwords, authentication tokens, full payment credentials or unnecessary personal data.
- Validate image file type/size and store uploads outside the public executable path; generate safe filenames.
- Add audit records for admin product, inventory, order and settings changes.
- Use HTTPS in production, rotate secrets, restrict CORS to the actual domain and configure backups/restore tests.
- Add privacy-conscious logging and documented data retention/deletion practices.

## UI/UX quality bar

- Preserve the warm maroon, cream, white and muted-gold direction, but keep contrast accessible.
- Use consistent spacing, typography, product-card dimensions, form controls, buttons, badges and status colours.
- Use owner-supplied product imagery, correct aspect ratios and image fallbacks. Avoid generic repeated placeholder imagery when real catalogue photos are available.
- Do not use non-functional buttons, dead links, fake social profiles, fake testimonials, fake product reviews or fake live metrics.
- Show skeleton/loading, empty, validation, success and error states for every asynchronous action.
- Add confirmation for destructive admin actions.
- Ensure all navigation and controls work on mobile and keyboard-only use.

## Testing and acceptance criteria

Add automated tests for authentication, customer/admin authorization, product filtering, stock validation, server-side price calculation, order creation, order status updates, cancellation stock restoration, enquiry submission and settings validation. Add an end-to-end test for a customer buying a product and an admin processing that order.

Before finishing:
1. Run lint/type/syntax checks and the full test suite.
2. Start the server and verify `/api/health`.
3. Verify customer registration/login, category filters, search, cart, checkout, order history, admin login, product edit, stock changes, order status, enquiries and settings.
4. Check desktop, tablet and mobile layouts.
5. Check browser console and server logs for errors.
6. Verify no sample placeholder contact/policy/catalogue data is presented as real business information.
7. Update README with exact local setup, environment variables, database setup, deployment, admin setup, payment configuration, backups and troubleshooting.
8. Summarise changed files, completed features, tests actually run, known limitations and owner inputs still required.

## Work discipline

Make the changes directly in this project. Prefer small, coherent changes and keep the application runnable after each phase. Do not claim a feature is complete unless it is implemented and tested. Do not fabricate business details, payment credentials, API results, inventory, customer reviews or legal language. If a required external account/key is unavailable, complete the integration safely behind environment configuration and explain exactly what the owner must configure.
