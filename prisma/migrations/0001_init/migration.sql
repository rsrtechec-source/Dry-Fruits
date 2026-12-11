-- Initial PostgreSQL migration for Dakshayini Dry Fruits E-Commerce Platform (26 tables)

CREATE TABLE IF NOT EXISTS "roles" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "description" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "users" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "phone" TEXT,
  "passwordHash" TEXT NOT NULL,
  "roleId" TEXT NOT NULL REFERENCES "roles"("id"),
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "tokenVersion" INTEGER NOT NULL DEFAULT 1,
  "companyName" TEXT,
  "gstin" TEXT,
  "wholesaleApproved" BOOLEAN NOT NULL DEFAULT FALSE,
  "supportNotes" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_users_email" ON "users"("email");

CREATE TABLE IF NOT EXISTS "addresses" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "label" TEXT NOT NULL DEFAULT 'Home',
  "fullName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "city" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "postalCode" TEXT NOT NULL,
  "landmark" TEXT,
  "isDefault" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_addresses_user" ON "addresses"("userId");
CREATE INDEX IF NOT EXISTS "idx_addresses_pin" ON "addresses"("postalCode");

CREATE TABLE IF NOT EXISTS "categories" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "icon" TEXT,
  "description" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "products" (
  "id" TEXT PRIMARY KEY,
  "sku" TEXT NOT NULL UNIQUE,
  "barcode" TEXT,
  "name" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL REFERENCES "categories"("id"),
  "brand" TEXT NOT NULL DEFAULT 'Dakshayini Dry Fruits',
  "origin" TEXT,
  "varietyGrade" TEXT,
  "qualityClass" TEXT,
  "pricePerKg" DECIMAL(10,2) NOT NULL,
  "mrpPerKg" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "wholesalePricePerKg" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "costPricePerKg" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "minOrderQuantityKg" DECIMAL(10,2) NOT NULL DEFAULT 5,
  "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 5,
  "description" TEXT NOT NULL,
  "ingredients" TEXT,
  "storageInstructions" TEXT,
  "allergenInfo" TEXT,
  "bestBefore" TEXT,
  "nutritionalInfo" TEXT,
  "featured" BOOLEAN NOT NULL DEFAULT FALSE,
  "newArrival" BOOLEAN NOT NULL DEFAULT FALSE,
  "bestSeller" BOOLEAN NOT NULL DEFAULT FALSE,
  "status" TEXT NOT NULL DEFAULT 'active',
  "isSampleData" BOOLEAN NOT NULL DEFAULT FALSE,
  "seoTitle" TEXT,
  "seoDescription" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_products_cat_status" ON "products"("categoryId", "status");

CREATE TABLE IF NOT EXISTS "product_variants" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "label" TEXT NOT NULL,
  "weightKg" DECIMAL(10,3) NOT NULL,
  "sku" TEXT NOT NULL UNIQUE,
  "price" DECIMAL(10,2) NOT NULL,
  "compareAtPrice" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "costPrice" DECIMAL(10,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "idx_variants_product" ON "product_variants"("productId");

CREATE TABLE IF NOT EXISTS "product_images" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "url" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "inventory" (
  "id" TEXT PRIMARY KEY,
  "variantId" TEXT NOT NULL UNIQUE REFERENCES "product_variants"("id") ON DELETE CASCADE,
  "stock" INTEGER NOT NULL DEFAULT 0,
  "lowStockThreshold" INTEGER NOT NULL DEFAULT 5,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "inventory_transactions" (
  "id" TEXT PRIMARY KEY,
  "variantId" TEXT NOT NULL REFERENCES "product_variants"("id") ON DELETE CASCADE,
  "delta" INTEGER NOT NULL,
  "previousStock" INTEGER NOT NULL,
  "newStock" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "note" TEXT,
  "orderId" TEXT,
  "actorId" TEXT REFERENCES "users"("id"),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_inv_tx_variant" ON "inventory_transactions"("variantId", "createdAt");

CREATE TABLE IF NOT EXISTS "carts" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "cart_items" (
  "id" TEXT PRIMARY KEY,
  "cartId" TEXT NOT NULL REFERENCES "carts"("id") ON DELETE CASCADE,
  "variantId" TEXT NOT NULL REFERENCES "product_variants"("id") ON DELETE CASCADE,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  UNIQUE("cartId", "variantId")
);

CREATE TABLE IF NOT EXISTS "wishlists" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "productId" TEXT NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE("userId", "productId")
);

CREATE TABLE IF NOT EXISTS "orders" (
  "id" TEXT PRIMARY KEY,
  "orderNumber" TEXT NOT NULL UNIQUE,
  "userId" TEXT NOT NULL REFERENCES "users"("id"),
  "orderType" TEXT NOT NULL DEFAULT 'retail',
  "shippingAddress" JSONB NOT NULL,
  "subtotal" DECIMAL(10,2) NOT NULL,
  "discountTotal" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "taxTotal" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "shipping" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "total" DECIMAL(10,2) NOT NULL,
  "couponCode" TEXT,
  "paymentMethod" TEXT NOT NULL,
  "paymentStatus" TEXT NOT NULL DEFAULT 'Pending',
  "status" TEXT NOT NULL DEFAULT 'Placed',
  "stockRestored" BOOLEAN NOT NULL DEFAULT FALSE,
  "notes" TEXT,
  "internalNotes" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_orders_user" ON "orders"("userId", "createdAt");

CREATE TABLE IF NOT EXISTS "order_items" (
  "id" TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
  "variantId" TEXT REFERENCES "product_variants"("id"),
  "sku" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "weight" TEXT NOT NULL,
  "unitPrice" DECIMAL(10,2) NOT NULL,
  "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "taxAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "quantity" INTEGER NOT NULL,
  "lineTotal" DECIMAL(10,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS "payments" (
  "id" TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
  "provider" TEXT NOT NULL,
  "providerOrderId" TEXT,
  "providerPaymentId" TEXT,
  "amount" DECIMAL(10,2) NOT NULL,
  "status" TEXT NOT NULL,
  "rawMeta" JSONB,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "coupons" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "type" TEXT NOT NULL,
  "value" DECIMAL(10,2) NOT NULL,
  "minOrderAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "maxDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "usageLimit" INTEGER NOT NULL DEFAULT 0,
  "usedCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMPTZ,
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "reviews" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "rating" INTEGER NOT NULL,
  "comment" TEXT NOT NULL,
  "verifiedPurchase" BOOLEAN NOT NULL DEFAULT FALSE,
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "market_price_sources" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL UNIQUE,
  "websiteUrl" TEXT,
  "accessMethod" TEXT NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "market_prices" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "sourceId" TEXT NOT NULL REFERENCES "market_price_sources"("id"),
  "priceType" TEXT NOT NULL,
  "grade" TEXT,
  "origin" TEXT,
  "packWeightKg" DECIMAL(10,3) NOT NULL,
  "observedPackPrice" DECIMAL(10,2) NOT NULL,
  "pricePerKg" DECIMAL(10,2) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Verified Reference',
  "collectedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "market_price_history" (
  "id" TEXT PRIMARY KEY,
  "productId" TEXT NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "oldPricePerKg" DECIMAL(10,2) NOT NULL,
  "newPricePerKg" DECIMAL(10,2) NOT NULL,
  "reason" TEXT NOT NULL,
  "approvedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "bulk_enquiries" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "businessName" TEXT,
  "quantity" TEXT,
  "requirement" TEXT,
  "message" TEXT,
  "status" TEXT NOT NULL DEFAULT 'New',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "quotations" (
  "id" TEXT PRIMARY KEY,
  "quotationNumber" TEXT NOT NULL UNIQUE,
  "userId" TEXT REFERENCES "users"("id"),
  "companyName" TEXT NOT NULL,
  "gstin" TEXT,
  "contactName" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "items" JSONB NOT NULL,
  "totalEstimated" DECIMAL(10,2) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'Requested',
  "notes" TEXT,
  "adminNotes" TEXT,
  "orderId" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "shipments" (
  "id" TEXT PRIMARY KEY,
  "orderId" TEXT NOT NULL REFERENCES "orders"("id") ON DELETE CASCADE,
  "carrier" TEXT,
  "trackingNumber" TEXT,
  "status" TEXT NOT NULL DEFAULT 'Pending',
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "notifications" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT REFERENCES "users"("id"),
  "channel" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "orderId" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "store_settings" (
  "id" TEXT PRIMARY KEY DEFAULT 'default',
  "data" JSONB NOT NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT REFERENCES "users"("id"),
  "actorEmail" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "meta" JSONB,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_audit_created" ON "audit_logs"("createdAt");
