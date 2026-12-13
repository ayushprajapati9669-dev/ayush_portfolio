# Setup and Verification Guide

## Requirements

- **Node.js `>=20.19.0`** (or Node 22+; required by Vite 7 and React build tooling)
- **npm**
- **MongoDB** *(optional for local development)* — When reachable at `MONGODB_URI`, the server syncs CMS state with MongoDB; if unavailable, the server logs a warning and continues using `server/data/portfolio.json`.
- **Python 3** *(optional)* — Only required if you want local AI background removal for the Hero Portrait (`pip install -r server/requirements.txt`).

## Install Dependencies

From the repository root, install root, server, and client dependencies:

```bash
npm install
npm run install:all
```

(`npm run install:all` executes `npm --prefix server install && npm --prefix client install`.)

## Environment Configuration

The backend loads `.env` from `server/.env` and the repository root `.env`. Tracked templates are provided at both [`.env.example`](../.env.example) and [`server/.env.example`](../server/.env.example). Defaults are parsed in `server/src/config/env.js`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5000` | Backend HTTP port (port `6000` is rejected and falls back to `5000`) |
| `NODE_ENV` | `development` | Runtime mode (`development` or `production`) |
| `CLIENT_ORIGIN` | `http://localhost:5174` | Comma-separated allowed CORS frontend origins |
| `PUBLIC_SITE_URL` | Empty | Public frontend URL fallback used by `/robots.txt`, `/sitemap.xml`, and contact emails when Admin `canonicalUrl` is blank |
| `TRUST_PROXY` | `false` in dev; `true` in prod | Trust reverse-proxy headers (`X-Forwarded-For` / HTTPS) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/ayush_portfolio` | MongoDB connection URI |
| `ALLOW_FILE_DB_FALLBACK` | `true` | Allow JSON file store fallback (`server/data/portfolio.json`) if MongoDB is unreachable; set `false` in production to fail fast |
| `SESSION_SECRET` / `JWT_SECRET` | Ephemeral local random secret | Cookie/token signing secret (required `>=16` chars in production) |
| `ADMIN_EMAIL` | Empty | Owner email address for Password Reset OTPs and instant contact inquiry notifications |
| `EMAIL_PROVIDER`, `MAIL_FROM`, `MAIL_FROM_NAME` | `auto` / Empty | Email provider routing (`auto \| brevo \| smtp \| resend`) and sender identity |
| `BREVO_API_KEY`, `SMTP_*`, `RESEND_API_KEY` | Empty | Transactional email credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`) |
| `COOKIE_SECURE` | `false` in dev; `true` in prod | Set `Secure` attribute on `argon_session` cookie |
| `COOKIE_SAMESITE` | `Strict` | Session cookie SameSite policy |
| `SESSION_TTL_HOURS` | `12` | Session expiry duration in hours |
| `ALLOW_LOCAL_UPLOAD_FALLBACK` | `false` | Allow local `server/uploads/` persistence in production if Cloudinary is unset |
| `MAX_UPLOAD_BYTES` | `5242880` (5 MiB) | Maximum decoded media payload size; JSON body limit scales proportionally |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Empty | Cloudinary credentials (images & PDFs) |
| `GEMINI_API_KEY` | Empty | Optional Google Gemini API key (falls back cleanly to deterministic rule engine if omitted) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Target Gemini model name |
| `AI_RATE_LIMIT_WINDOW_MS` / `AI_RATE_LIMIT_MAX` | `900000` / `25` | Public AI rate-limit window and request cap |
| `LOGIN_RATE_LIMIT_WINDOW_MS` / `LOGIN_RATE_LIMIT_MAX` | `900000` / `5` | Login attempt rate-limit window and cap |
| `OTP_RATE_LIMIT_WINDOW_MS` / `OTP_RATE_LIMIT_MAX` | `900000` / `5` | Password-reset OTP request window and cap |
| `CONTACT_RATE_LIMIT_WINDOW_MS` / `CONTACT_RATE_LIMIT_MAX` | `3600000` / `5` | Contact submission rate-limit window and cap |
| `DATA_DIR` / `UPLOADS_DIR` | `server/data` / `server/uploads` | Local JSON persistence (`portfolio.json` & `analytics.json`) and upload directories |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Empty | Inputs read by `npm run setup:admin` (password `>=10` chars) |
| `VITE_API_TARGET` | `http://127.0.0.1:5000` (or `server/.env` `PORT`) | Vite dev/preview proxy target |
| `VITE_API_BASE` | Empty (relative URLs) | Optional explicit API base URL for decoupled frontend deploys |

> **Note:** Set `ALLOW_FILE_DB_FALLBACK=false` alongside `MONGODB_URI` in production so MongoDB connection failures abort startup cleanly rather than silently serving stale container-local JSON. `MAX_UPLOAD_BYTES` is enforced across body sizing, media uploads, and project image validation.

## Create an Admin Account

Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` (>=10 characters, strong mixed complexity recommended), then run:

```bash
npm run setup:admin
```

On MongoDB-backed deployments, make sure MongoDB is reachable (`setup:admin` syncs directly to MongoDB `users` when `MONGODB_URI` is configured) or sign in and change credentials through Admin Security so the `users` collection stays synchronized.

## Production Split Deployment (Vercel Frontend + Render Backend)

When deploying frontend on **Vercel** and backend API on **Render** cleanly using environment variables alone:

1. **Render Web Service (Backend)**
   - **Root Directory:** `server` (avoids installing root/client dev dependencies such as Puppeteer)
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment Variables:**
     - `NODE_ENV=production`
     - `SESSION_SECRET=<32+ character random secret>`
     - `CLIENT_ORIGIN=https://<your-vercel-domain>.vercel.app` *(add comma-separated custom domain later, e.g. `https://your-site.vercel.app,https://yourdomain.com`)*
     - `PUBLIC_SITE_URL=https://<your-vercel-domain>.vercel.app`
     - `MONGODB_URI=<MongoDB Atlas SRV URI>` *(whitelist `0.0.0.0/0` in MongoDB Atlas Network Access for Render dynamic outbound IPs)*
     - `ALLOW_FILE_DB_FALLBACK=false`
     - `COOKIE_SAMESITE=None` and `COOKIE_SECURE=true` *(required for cross-origin Vercel <-> Render admin session cookies)*
     - `TRUST_PROXY=true`
     - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `ALLOW_LOCAL_UPLOAD_FALLBACK=false`
     - **Transactional Email (Recommended for Render):** Set `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY=<key>`, `ADMIN_EMAIL=<your-email>`, `MAIL_FROM=<verified-sender-email>`, `MAIL_FROM_NAME=Ayush Prajapati`. *(Brevo uses HTTPS port 443 and avoids Render outbound SMTP throttling/blocks without code changes; you can switch to `EMAIL_PROVIDER=smtp` + Gmail `SMTP_PORT=465` + `SMTP_SECURE=true` + 16-char App Password via `.env` anytime.)*
     - Optional: `GEMINI_API_KEY=<key>`

2. **Vercel Project (Frontend)**
   - **Root Directory:** `client` (`client/vercel.json` handles SPA rewrites so refreshes on `/about`, `/projects/:slug`, and `/admin` never return 404)
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Environment Variables:**
     - `VITE_API_BASE=https://<your-render-service>.onrender.com` *(no trailing slash; trigger a Vercel Redeploy after adding or updating `VITE_API_BASE`)*

## Run Locally

Start backend and frontend in two terminals from the repository root:

```bash
npm run dev:server
npm run dev:client
```

Open `http://localhost:5174`. Vite proxies `/api` and `/uploads` to `http://127.0.0.1:5000`.

When `server/data/portfolio.json` does not exist yet, it initializes automatically from `server/src/models/seedData.js`. `npm run seed` resets the portfolio store back to seed defaults (`users` cleared) — run only when intentionally resetting local data.

## Build & Verification

```bash
npm run build:client
npm test
```

`npm test` runs the isolated backend verification suite (`server/tests/run-tests.js`) inside temporary `DATA_DIR`/`UPLOADS_DIR` directories without mutating live `server/data/portfolio.json`.

## Available Root Scripts

| Command | Purpose |
| --- | --- |
| `npm run install:all` | Install both `server` and `client` dependencies |
| `npm start` | Start backend server (`node server/src/index.js`) |
| `npm run dev:server` | Start backend server for local dev |
| `npm run dev:client` | Start Vite frontend dev server (`:5174`) |
| `npm run build:client` | Build production assets into `client/dist` |
| `npm run setup:admin` | Create or update CMS admin credentials (`setup-admin` alias supported) |
| `npm run seed` | Reset store to `INITIAL_SEED_DATA` |
| `npm run clean:demo` | Clean legacy demo items while keeping admin accounts |
| `npm test` | Run isolated backend test suite |
