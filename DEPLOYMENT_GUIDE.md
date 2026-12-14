# Dakshayini Dry Fruits — Render Cloud Deployment Guide (Phases 8–10)

## 1. Architecture on Render

`render.yaml` configures a production-ready Blueprint:

1. **`dakshayini-db` (Render PostgreSQL — `plan: free`)**
   - Database: `dakshayini`, User: `dakshayini`
   - Internal `connectionString` is wired automatically to `DATABASE_URL` on the web service.
2. **`dakshayini-dry-fruits` (Render Web Service — `runtime: node`, `plan: free`)**
   - Serves both the Express REST API (`/api/*`) and the responsive customer/admin storefront (`public/`) on a single HTTPS origin (`SameSite=Lax` HttpOnly cookies + CSRF work seamlessly with zero cross-origin cookie blocking).
   - **Build Command:** `npm ci --include=dev && npx prisma generate`
   - **Start Command:** `npx prisma migrate deploy && npm start` (runs forward Prisma migrations cleanly on startup on Render's Free plan)
   - **Health Check Path:** `/api/health` (verifies `SELECT 1` + product count against PostgreSQL)
   - **Catalog Photos & Uploads:** All 45+ catalog & category photos under `public/catalog/` are committed cleanly in Git, and uploaded admin Media Library images also store `binaryData` in PostgreSQL `media_assets` so images persist across container restarts even without a paid Render disk.

> **Optional Split Static Site:** `public/runtime-config.js` and `<meta name="dakshayini-api-url">` support pointing a separate Render Static Site (`publishDirectory: public`) at the Web Service URL if you ever split hosting. Set `CORS_ORIGIN` / `FRONTEND_URL` to allow the static origin.

---

## 2. Environment Variables to Enter in Render Dashboard

Values marked `sync: false` in `render.yaml` are never committed to Git and must be entered in the **Render Dashboard → Environment** when applying the Blueprint:

| Variable | Description | Example / Notes |
| --- | --- | --- |
| `ADMIN_EMAIL` | Production administrator login email | `owner@dakshayinidryfruits.in` |
| `ADMIN_PASSWORD` | Strong administrator password (min 8 chars in production) | Change from local dev password! |
| `CORS_ORIGIN` | Allowed storefront HTTPS origin(s), comma-separated | `https://dakshayini-dry-fruits.onrender.com` |
| `FRONTEND_URL` | Public storefront URL | `https://dakshayini-dry-fruits.onrender.com` |
| `BACKEND_URL` | Public backend API URL (leave blank for unified origin) | Optional |
| `STORE_PHONE` | Verified store contact phone | Your verified phone |
| `STORE_EMAIL` | Verified store support email | Your verified email |
| `STORE_ADDRESS` | Verified shop / warehouse address | Your verified address |
| `WHATSAPP_NUMBER` | Digits with country code | e.g. `919876543210` |
| `UPI_ID` | Optional manual UPI VPA | e.g. `merchant@upi` |
| `SELLER_LEGAL_NAME` / `GST_NUMBER` | Packing slip legal entity & GSTIN | Your verified GST details |
| `RAZORPAY_KEY_ID` | Razorpay Test/Live Key ID | `rzp_test_...` / `rzp_live_...` |
| `RAZORPAY_KEY_SECRET` | Razorpay Key Secret | Secret key from Razorpay Dashboard |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook signing secret | Match Render webhook URL secret |
| `EMAIL_HOST` / `EMAIL_USER` / `EMAIL_PASSWORD` | Optional SMTP provider credentials | Optional |

*(Generated automatically by Render Blueprint: `DATABASE_URL` and 32+ char `JWT_SECRET`.)*

---

## 3. Step-by-Step Deployment Instructions (Owner Action Required)

1. Sign in to **https://dashboard.render.com/** with your GitHub account (`rsrtechec-source` or collaborator `Harishsiddgonda`).
2. Click **New + → Blueprint** and connect repository **`rsrtechec-source/Dry-Fruits`** (`branch: main`).
3. Render automatically reads `render.yaml` and shows:
   - PostgreSQL database: `dakshayini-db`
   - Web service: `dakshayini-dry-fruits`
4. Fill in the `sync: false` environment variables prompted during Blueprint creation (at minimum `ADMIN_EMAIL`, a strong `ADMIN_PASSWORD`, `FRONTEND_URL`, `CORS_ORIGIN`, and verified store details).
5. Click **Apply** and wait for the build (`npm ci --include=dev && npx prisma generate`) and startup migration (`npx prisma migrate deploy && npm start`) to complete cleanly.
6. Verify your live deployment:
   - Open `https://<your-render-service>.onrender.com/api/health` and confirm `"status":"ok"` and `"database":{"engine":"postgresql","connected":true}`.
   - Open `https://<your-render-service>.onrender.com` to browse categories, product photography, search, cart, and checkout.
   - Open `https://<your-render-service>.onrender.com/#admin` and sign in with `admin` (or your configured `ADMIN_EMAIL`) and your production `ADMIN_PASSWORD`.

---

## 4. Database Migrations & Safe Upgrades

- Production uses forward-only Prisma migrations under `prisma/migrations/` (`0001_init`, `0002_full_store_sync`).
- Never run `prisma migrate reset` on production.
- Before applying schema changes manually: create a PostgreSQL snapshot from Render Dashboard → `dakshayini-db` → **Backups / Recovery**.
