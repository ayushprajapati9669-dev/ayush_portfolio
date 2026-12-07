# Architecture Overview

## Repository Layout

```text
.env.example                Root full-stack environment variable template
client/
  public/                   Static public assets (favicon, og-image, robots.txt)
  src/app/                  Application shell, React Router setup, Auth & Theme providers
  src/components/           Shared layout, modals, AskAyushAiWidget, DeveloperCliDrawer, SEO
  src/hooks/                Reusable React hooks (intersection observer, scroll animation, reduced motion)
  src/pages/                Public routes and modular Admin CMS panels
  src/services/             API fetch client + minimal offline fallback skeleton
  src/styles/               Modular CSS, Tailwind tokens, and page themes
  src/utils/                Validation, JSON-LD SEO helpers, Web Audio engine, cert media PDF/image resolution
  src/workers/              Web workers for Three.js particle transformations
  vite.config.js            Vite 7 config with chunk splitting, static 404 guard & API proxy
server/
  .env.example              Backend environment template
  src/config/               Env parser, MongoDB sync engine, Cloudinary SDK setup
  src/controllers/          Auth, Public, and Admin HTTP handlers
  src/middleware/           Auth session/CSRF validation, rate limiters, CSP & security headers
  src/models/               11 Mongoose schemas and starter INITIAL_SEED_DATA
  src/repositories/         Atomic JSON persistence (`PortfolioDataStore`) + normalization
  src/routes/               Explicit URL method/path route tables
  src/services/             AI Assistant (Gemini REST + grounded rule engine), LeetCode GraphQL, analytics, media
  scripts/                  Admin CLI setup, seed, demo cleanup, and optional `remove_bg.py`
  tests/                    Isolated integration & unit test suite
docs/                       Project documentation
```

## Frontend Architecture

- **Framework:** React 18, React Router v7, Vite 7, Tailwind CSS 3, Three.js, GSAP + ScrollTrigger, Lenis smooth scrolling, `marked`, and `DOMPurify`.
- **Routes (`client/src/app/router.jsx`):**
  - Public: `/`, `/about`, `/journey`, `/achievements`, `/skills`, `/projects`, `/projects/:slug`, `/certificates`, `/contact`, `/connect`, `/hire`
  - Admin: `/login`, `/admin`, `/admin/guide`, `/admin/api-docs`, `/admin/*`
- **State & Persistence:**
  - `ThemeProvider` initializes from cached browser storage / minimal skeleton and immediately hydrates from `/api/public/bootstrap` (or `/api/admin/bootstrap` when signed in).
  - `AuthProvider` manages HttpOnly cookie session state + CSRF token validation (`X-CSRF-Token`) across mutations.
  - `defaultPortfolioState.js` contains only a minimal bootstrap structure (`projects: []`, `certificates: []`, `skills: []`) so stale or uncreated items are never fabricated offline.

## Backend Architecture

- **HTTP Server (`server/src/app.js` & `server/src/index.js`):** Native Node.js `http` server with gzip/brotli static asset delivery, explicit 404s for missing static files/uploads (never falling back missing assets to SPA HTML), CSP/HSTS/security headers, and dynamic OpenGraph SSR injection for public routes.
- **Persistence:** `PortfolioDataStore` (`server/src/repositories/portfolioRepository.js`) uses atomic temp-file writes to `server/data/portfolio.json`. When MongoDB (`MONGODB_URI`) connects cleanly, startup hydrates collections (`server/src/config/db.js`) and CMS edits flush cleanly to MongoDB models without slug collisions; if MongoDB is unreachable, it logs a warning and continues on the JSON store.
- **Grounded Hybrid AI (`server/src/services/aiAssistantService.js`):**
  - `buildPortfolioContextSummary()` filters strictly to **visible skills (`isVisible !== false`)**, **published projects**, **verified/published certificates**, and **published milestones**, isolating `skillsByCategory` from `projectTechNotInSkills`.
  - When `GEMINI_API_KEY` is configured, calls Google Gemini REST API (`geminiClient.js`) using low temperature (`0.15` for Ask Ayush AI) and strict non-fabrication instructions. When omitted or unreachable, falls back cleanly to the deterministic rule engine grounded in live CMS state.

## Authentication Boundary

- Admin sessions are issued as HMAC-signed HttpOnly cookies (`argon_session`, or signed bearer fallback) backed by scrypt-hashed `User` records (`cryptoService.js`).
- All mutating Admin endpoints require a matching `X-CSRF-Token` header verified server-side.
- Production (`NODE_ENV=production`) requires `SESSION_SECRET` / `JWT_SECRET` of at least 16 characters.

See [API.md](./API.md) for endpoint details and [SETUP.md](./SETUP.md) for local setup.
