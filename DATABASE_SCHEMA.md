# Dakshayini Dry Fruits — PostgreSQL Database Schema (Phase 4)

The database schema is defined in [prisma/schema.prisma](prisma/schema.prisma) with forward SQL migrations in [prisma/migrations/](prisma/migrations/):

- `prisma/migrations/0001_init/migration.sql` — Base 26-table relational PostgreSQL schema.
- `prisma/migrations/0002_full_store_sync/migration.sql` — Adds `users.username`, `categories` media metadata, `products` pricing/weight/tags/imageStatus columns, `product_images` role/rights metadata, `media_assets` table (`binaryData BYTEA` cloud upload persistence), `orders` timeline/payment metadata, `market_prices` source/freshness fields, and `bulk_enquiries.notes`.

## Runtime Modes (`src/db/store.js`)

| Mode | Condition | Storage Engine |
| --- | --- | --- |
| **Production / Staging PostgreSQL** | `DATABASE_URL` set | `PostgresStoreRepository` (`src/db/postgres.js`) via `@prisma/client` inside `prisma.$transaction(...)` |
| **Local Dev / Test Mode** | `DATABASE_URL` empty | Atomic temp-file rename JSON store (`./data/store.json`) |

## Core Relational Tables (27 Models)

`roles`, `users`, `addresses`, `categories`, `products`, `product_variants`, `product_images`, `media_assets`, `inventory`, `inventory_transactions`, `carts`, `cart_items`, `wishlists`, `orders`, `order_items`, `payments`, `coupons`, `reviews`, `market_price_sources`, `market_prices`, `market_price_history`, `bulk_enquiries`, `quotations`, `shipments`, `notifications`, `store_settings`, `audit_logs`.
