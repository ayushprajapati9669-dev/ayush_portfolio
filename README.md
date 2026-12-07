# Ayush Prajapati — Full-Stack Developer Portfolio & CMS

A full-stack portfolio web application featuring an animated public showcase and a protected Admin CMS for managing projects, case studies, certificates (image & multi-page PDF), skills, milestones, profile/resume, theme tokens, SEO metadata, analytics, and context-grounded AI workflows.

## Tech Stack

- **Frontend:** React 18, React Router v7, Vite 7, Tailwind CSS 3, Three.js (interactive particle portrait, mesh wave, 3D globe), GSAP + ScrollTrigger, Lenis smooth scroll, `marked` + `DOMPurify`.
- **Backend:** Native Node.js HTTP server (`server/src/index.js`) with explicit route dispatch, compression, CSRF + HttpOnly cookie session auth, scrypt password hashing, and sliding-window rate limiters.
- **Database & Media:** Local atomic JSON document store (`server/data/portfolio.json`) synchronized with MongoDB via Mongoose (`server/src/models/`), plus Cloudinary cloud storage (images and PDFs) with configurable local upload fallback.
- **AI Engine (Hybrid Grounded):** Google Gemini REST API (`gemini-3.5-flash-lite` default, no extra AI SDK required) paired with a deterministic local context engine—both strictly grounded in published/visible CMS records.
- **Optional Python Add-on:** `rembg` / `onnxruntime` / `Pillow` (`server/requirements.txt`) for admin hero-portrait background removal.

## Key Capabilities

### Public Website
- **Pages:** Home (`/`), About (`/about`), Journey & Milestones (`/journey`, `/achievements`), Skills (`/skills`), Projects & Case Studies (`/projects`, `/projects/:slug`), Certificates (`/certificates`), Contact (`/contact`, `/connect`, `/hire`).
- **Ask Ayush AI & JD Fit Matcher:** Floating chat drawer (`AskAyushAiWidget`) and Developer CLI (`Ctrl + ~` / `Cmd + ~`) grounded strictly in live visible Skills, published Projects, verified Certificates, Milestones, Education, and live LeetCode GraphQL metrics.
- **Certificate PDF & Image Viewing:** Embedded PDF previews, full Document vs. Page-1 zoom switcher, QR verification modals, and downloadable originals.
- **SEO & Accessibility:** Dynamic `<title>`, OpenGraph/Twitter tags, JSON-LD structured schemas, `sitemap.xml`, `robots.txt`, keyboard shortcuts, focus traps, and `prefers-reduced-motion` support.

### Admin CMS (`/admin`)
- **Portfolio Readiness Audit & AI Studio:** Live system/AI health status, AI portfolio readiness scoring (`overview_audit`), Skills-vs-Projects tech gap sync (`skills_assist`), project autofill & case study generator, certificate metadata extraction, milestone writing/grammar polish, WCAG-aware AI palette pairing (`appearance_suggest`), SEO metadata generation, message intent triage & reply drafting, analytics insights, and Web Speech voice navigation.
- **Full CRUD & Publishing Workflow:** Draft, Published, Archived, Archive/Restore, and Trash deletion across Projects; certificate PDF/image uploads; live theme appearance customization; site & maintenance toggles.

---

## Getting Started (Fresh Clone)

### Prerequisites
- **Node.js `>=20.19.0`** (or Node 22+; required by Vite 7) and **npm**
- **MongoDB** (optional for local development — automatically falls back to `server/data/portfolio.json` if unreachable)
- *(Optional)* Python 3 with `pip install -r server/requirements.txt` for portrait background removal

### 1. Clone and Install Dependencies
Install root, backend (`server`), and frontend (`client`) dependencies from the repository root:

```bash
git clone <your-repo-url>
cd ayush_portfolio_main
npm install
npm run install:all
```

(`npm run install:all` runs `npm --prefix server install && npm --prefix client install`.)

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (or copy `server/.env.example` to `server/.env`) and fill in any private credentials you want to enable:

```bash
cp .env.example .env
```

Minimal local defaults work out of the box on port `5000` (backend) and `5174` (Vite frontend). Set `GEMINI_API_KEY`, `MONGODB_URI`, and `CLOUDINARY_*` if you want live Gemini AI, MongoDB persistence, and Cloudinary uploads. See [docs/SETUP.md](./docs/SETUP.md) for the complete variable reference.

### 3. Create an Admin Account
Create your CMS administrator account (password must be at least 10 characters):

```bash
# PowerShell example:
$env:ADMIN_USERNAME="admin"; $env:ADMIN_PASSWORD="StrongPassword#2026"; npm run setup:admin

# macOS / Linux example:
ADMIN_USERNAME=admin ADMIN_PASSWORD="StrongPassword#2026" npm run setup:admin
```

### 4. Start Development Servers
Run the backend API server and the Vite frontend dev server in two separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
npm run dev:server

# Terminal 2 — Frontend Dev Server (http://localhost:5174)
npm run dev:client
```

Open **`http://localhost:5174`** in your browser. Vite proxies `/api/*` and `/uploads/*` requests to `http://127.0.0.1:5000` (or `VITE_API_TARGET`).

### 5. Production Build & Serve
Build the React client bundle and run the Node server (which serves both `/api/*` and `client/dist`):

```bash
npm run build:client
NODE_ENV=production SESSION_SECRET="replace-with-32-char-random-secret" npm start
```

---

## Verification & Scripts

| Command | Description |
| --- | --- |
| `npm run install:all` | Install both `server` and `client` npm dependencies |
| `npm run dev:server` | Start the Node backend on `PORT` (default `5000`) |
| `npm run dev:client` | Start Vite dev server on port `5174` |
| `npm run build:client` | Build production assets into `client/dist` |
| `npm run setup:admin` | Create or update the CMS admin user (`ADMIN_USERNAME`, `ADMIN_PASSWORD`) |
| `npm run seed` | Reset local portfolio data to starter seed template (`server/src/models/seedData.js`) |
| `npm run clean:demo` | Clean legacy demo items while keeping admin users |
| `npm test` | Run automated backend integration & regression tests |

## Documentation

- [Setup & Environment Guide](./docs/SETUP.md)
- [Architecture Overview](./docs/ARCHITECTURE.md)
- [API Reference](./docs/API.md)
- [Feature Overview](./docs/features.md)
- [Verification Report](./docs/VERIFICATION.md)

## Project Structure

```text
.env.example            Root full-stack environment template
package.json            Workspace scripts & Node engine constraints
client/                 React 18 + Vite 7 + Tailwind + Three.js frontend
  src/app/              App shell, router, AuthProvider, ThemeProvider
  src/components/       Layout, widgets (AskAyushAiWidget, CLI), lightbox, SEO
  src/pages/            Public pages & Admin CMS tabs
  src/services/         API client & minimal bootstrap fallback state
  src/utils/            Validation, SEO schemas, audio, PDF/image helpers
server/                 Native Node.js HTTP server & CMS persistence
  src/config/           Environment loader, MongoDB sync, Cloudinary setup
  src/controllers/      Auth, Public, and Admin HTTP handlers
  src/middleware/       Auth session/CSRF, rate limiters, security headers
  src/models/           Mongoose schemas & starter seed data
  src/repositories/     Atomic JSON store + MongoDB sync engine
  src/routes/           Explicit HTTP route dispatchers
  src/services/         AI (Gemini + local), LeetCode GraphQL, analytics, media
  scripts/              Admin CLI setup, seed, demo cleanup & remove_bg.py
  tests/                Isolated end-to-end backend test suite
docs/                   Project documentation
```
