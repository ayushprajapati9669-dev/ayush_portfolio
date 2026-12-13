# API Reference

## Base URLs & Conventions

- **Local Backend:** `http://localhost:5000` (overridable via `PORT`; port `6000` is blocked and defaults to `5000`)
- **Local Frontend Dev (Vite Proxy):** `http://localhost:5174` (proxies `/api/*` and `/uploads/*` to backend)
- All API endpoints consume and return `application/json` unless returning uploaded binary files or XML (`sitemap.xml`).

## Public Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Server uptime, environment, and storage health check |
| `GET` | `/api/public/bootstrap` | Hydrate public profile, published projects, visible skills, verified certificates, and safe public settings |
| `GET` | `/api/public/profile` | Read public profile summary |
| `GET` | `/api/public/settings` | Read public-safe theme, SEO, and site settings |
| `GET` | `/api/public/skills` | List visible skill categories & items |
| `GET` | `/api/public/certificates` | List published/verified public certificates |
| `GET` | `/api/public/projects` | List published projects (optional `?category=`) |
| `GET` | `/api/public/projects/:slug` | Fetch published project & full case study by slug |
| `GET` | `/api/public/leetcode-stats` | Fetch live LeetCode GraphQL metrics (cached + verified baseline fallback) |
| `POST` | `/api/public/telemetry` | Record visitor page/interaction analytics |
| `POST` | `/api/public/ask-ai` | Context-grounded Ask Ayush AI (strictly scoped to live visible Skills, published Projects, Certificates & Milestones) |
| `POST` | `/api/public/ai/contact-polish` | Rewrite rough visitor notes into a structured inquiry subject and message |
| `POST` | `/api/public/contact` | Validate, rate-limit, and save a public contact submission |
| `GET` | `/robots.txt`, `/api/public/sitemap.xml`, `/sitemap.xml` | Dynamic `robots.txt` and XML sitemap including published project slugs |
| `*` | `/api/v1/*` | Public API sandbox endpoints used for CLI/API demonstrations |

## Authentication Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Authenticate scrypt credentials and issue `argon_session` HttpOnly cookie + CSRF token |
| `POST` | `/api/auth/logout` | Clear session cookie and revoke active session |
| `GET` | `/api/auth/session` | Inspect session authentication state and refresh CSRF token |
| `POST` | `/api/auth/password` | Rotate authenticated admin password (`>=10` chars + complexity) |
| `POST` | `/api/auth/forgot-password/request-otp` | Request a 6-digit password reset OTP sent to the registered `ADMIN_EMAIL` |
| `POST` | `/api/auth/forgot-password/verify`, `/api/auth/reset-password` | Verify 6-digit OTP and reset admin password |

All mutating `/api/admin/*`, `/api/portfolio/sync`, and `/api/auth/password` requests require a valid authenticated session **and** matching `X-CSRF-Token` header.

## Admin Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/bootstrap` | Load full admin CMS state (drafts, archived, trash, inbox, settings) |
| `GET` | `/api/admin/summary` | Dashboard summary counters |
| `GET` | `/api/admin/analytics` | Full visitor telemetry & event log |
| `POST` | `/api/admin/analytics/reset` | Reset stored visitor telemetry |
| `GET` | `/api/admin/ai/status` | Check whether Gemini REST API is active or running in local grounded fallback |
| `POST` | `/api/admin/ai/assist` | Unified Admin AI Studio dispatcher (actions listed below) |
| `POST` | `/api/admin/generate-case-study` | Direct project case-study draft generator alias |
| `POST` | `/api/admin/remove-background` | Remove hero portrait background via `server/scripts/remove_bg.py` (`rembg`) |
| `PUT` | `/api/admin/profile` | Update profile fields, bio, education, milestones, or portrait |
| `GET`, `POST` | `/api/admin/projects` | List all or create a project (`draft` or `published`) |
| `GET` | `/api/admin/projects/preview/:idOrSlug` | Preview any project state (including drafts/archived) |
| `PUT`, `DELETE` | `/api/admin/projects/:id` | Update (`draft`, `published`, `archived`, `trash`) or permanently delete a project |
| `GET`, `POST`, `DELETE` | `/api/admin/certificates[/:id]` | Manage certificates |
| `GET`, `POST`, `DELETE` | `/api/admin/skills[/:id]` | Manage skill categories |
| `GET`, `POST` | `/api/admin/media` | Upload images/PDFs to Cloudinary (`resource_type: 'auto'`) or local fallback |
| `GET`, `PATCH`, `DELETE` | `/api/admin/messages[/:id]` | Manage contact inbox messages |
| `POST` | `/api/admin/messages/:id/reply` | Send transactional email reply to visitor inquiry & log reply thread |
| `GET`, `PUT`, `POST` | `/api/admin/settings` | Read or update SEO, theme appearance, and maintenance settings |
| `POST` | `/api/portfolio/sync` | Validate and synchronize full CMS state atomically (JSON + MongoDB) |

### Supported `POST /api/admin/ai/assist` Actions

- `overview_audit`: Portfolio readiness score & actionable CMS gap checks
- `skills_assist`: Diff live Projects & Certificates tech against Skills to recommend missing tags & notes
- `appearance_suggest`: WCAG-AA dark palette & typography pairing suggestion
- `project_autofill`: Project summary, problem, approach, features & tags grounded in supplied title/tech/notes
- `project_case_study`: Full architectural case study & tradeoffs draft
- `certificate_extract`: Multimodal (image/PDF) or text extraction for certificate title, issuer, category, skills & summary
- `milestone_categorize`, `milestone_description`, `milestone_summary`, `milestone_grammar`, `milestone_tags`: Milestone authoring helpers
- `profile_bio_polish`: Concise <=300-char executive bio tightening
- `seo_generate`: Grounded `siteTitle`, `seoTitle`, `seoDescription`, keywords & OpenGraph tags
- `hero_copy`: Multi-variant hero headline & CTA copy suggestions
- `message_assist`: Inbox message intent classification, priority, summary & tone-aware reply drafting
- `analytics_insights`: Executive insights over live telemetry metrics
- `voice_intent`: Spoken Admin CMS navigation/action intent classifier

Uploaded local files (when enabled) are served at `GET /uploads/:filename`. Missing static files return HTTP `404`.
