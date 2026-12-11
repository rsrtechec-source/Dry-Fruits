-- Forward idempotent migration adding username, category media metadata,
-- product catalog sync fields, uploaded media binary persistence, and extended market/order metadata.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_key" ON "users"("username") WHERE "username" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_users_username" ON "users"("username");

ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "code" TEXT;
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "altText" TEXT;
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "price" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "compareAtPrice" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "costPrice" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "weight" TEXT;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "tags" JSONB;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "highlights" JSONB;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "imageStatus" TEXT NOT NULL DEFAULT 'READY';

ALTER TABLE "product_images" ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'PRIMARY PRODUCT IMAGE';
ALTER TABLE "product_images" ADD COLUMN IF NOT EXISTS "altText" TEXT;
ALTER TABLE "product_images" ADD COLUMN IF NOT EXISTS "sourceType" TEXT;
ALTER TABLE "product_images" ADD COLUMN IF NOT EXISTS "rightsInfo" TEXT;

CREATE TABLE IF NOT EXISTS "media_assets" (
  "id" TEXT PRIMARY KEY,
  "filename" TEXT NOT NULL UNIQUE,
  "originalName" TEXT,
  "url" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'PRIMARY PRODUCT IMAGE',
  "altText" TEXT,
  "sourceType" TEXT,
  "rightsInfo" TEXT,
  "assignedSku" TEXT,
  "assignedCategoryId" TEXT,
  "mimeType" TEXT,
  "sizeBytes" INTEGER NOT NULL DEFAULT 0,
  "binaryData" BYTEA,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "idx_media_assets_sku" ON "media_assets"("assignedSku");
CREATE INDEX IF NOT EXISTS "idx_media_assets_cat" ON "media_assets"("assignedCategoryId");

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "statusHistory" JSONB;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "paymentDetails" JSONB;

ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "sku" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "variety" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "sourceName" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "packSizeLabel" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "mrp" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "offerPrice" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "pricePer100g" DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "availability" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "dataFreshness" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "label" TEXT;
ALTER TABLE "market_prices" ADD COLUMN IF NOT EXISTS "approvedBy" TEXT;

ALTER TABLE "bulk_enquiries" ADD COLUMN IF NOT EXISTS "notes" TEXT;
