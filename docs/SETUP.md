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
| `CLIENT_ORIGIN` | `http://localhost:5174` | Allowed CORS frontend origin |
| `TRUST_PROXY` | `false` in dev; `true` in prod | Trust reverse-proxy headers (`X-Forwarded-For` / HTTPS) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/ayush_portfolio` | MongoDB connection URI |
| `SESSION_SECRET` / `JWT_SECRET` | Ephemeral local random secret | Cookie/token signing secret (required `>=16` chars in production) |
| `ADMIN_RECOVERY_KEY` | Empty | Optional key (`>=16` chars) enabling web password recovery |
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
| `CONTACT_RATE_LIMIT_WINDOW_MS` / `CONTACT_RATE_LIMIT_MAX` | `3600000` / `5` | Contact submission rate-limit window and cap |
| `DATA_DIR` / `UPLOADS_DIR` | `server/data` / `server/uploads` | Local JSON persistence and upload directories |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Empty | Inputs read by `npm run setup:admin` (password `>=10` chars) |
| `VITE_API_TARGET` | `http://127.0.0.1:5000` (or `server/.env` `PORT`) | Vite dev/preview proxy target |
| `VITE_API_BASE` | Empty (relative URLs) | Optional explicit API base URL for decoupled frontend deploys |

> **Note:** `ALLOW_FILE_DB_FALLBACK` is parsed by `env.js` for backward compatibility, while the current MongoDB connection layer always degrades gracefully to `server/data/portfolio.json` if MongoDB is unreachable. `MAX_UPLOAD_BYTES` **is** actively enforced by request body sizing and `portfolioValidators.js`.

## Create an Admin Account

Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` (>=10 characters, strong mixed complexity recommended), then run:

```bash
npm run setup:admin
```

On MongoDB-backed deployments, make sure MongoDB is reachable or sign in and change credentials through Admin Security so the `users` collection stays synchronized.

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
