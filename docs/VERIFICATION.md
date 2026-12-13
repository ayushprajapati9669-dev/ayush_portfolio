# Verification Notes

Last verified against the repository on **2026-12-07**.

## Scope Verified

1. **AI Grounding & Non-Hallucination (`aiAssistantService.js`, `publicController.js`):**
   - `flattenSkillNames()` filters visible skills (`isVisible !== false`).
   - `getPublishedCertificates()` and `getPublishedMilestones()` exclude drafts, archived items, and unpublished entries.
   - `buildPortfolioContextSummary()` cleanly separates `skillsByCategory` / `allSkillNames` (Skills section truth) from `projectTechNotInSkills` (project card technologies not added to Skills), and removes hardcoded fake PII, skills (`Next.js`, `Tailwind CSS`), projects (`Stock Trading`, `ChatGPT Clone`), or certificate defaults.
   - `extractTagsFromText()` uses full token boundaries so substrings like `NoSQL` never false-match `MySQL`.
   - `milestone_grammar` local linter now applies spacing and standalone capitalization fixes cleanly to text nodes without corrupting HTML attributes.
   - Added 3 grounded Admin AI Assist actions (`skills_assist`, `overview_audit`, `appearance_suggest`) plus `tone` support on `message_assist` and real `siteTitle` persistence in `AdminSeo`.
2. **Client UI, Documentation & Fresh-Clone Readiness:**
   - Updated `README.md`, `docs/SETUP.md`, `docs/ARCHITECTURE.md`, `docs/features.md`, `docs/API.md`, `.env.example` (root + server), and `package.json` (`install:all`).
   - Updated `client/src/services/defaultPortfolioState.js` and `server/src/models/seedData.js` to remove contradictory placeholder projects/skills/credentials.
   - Verified rendered Markdown formatting in `AskAyushAiWidget`, `audio.js` `mute` behavior, `MilestoneSpotlightSlider` gallery wrapping & proof download links, `Toast` severity mapping, and Admin Overview/Skills/Appearance AI panels.

## Automated & Browser Verification Results

| Check | Result |
| --- | --- |
| `npm test` (`server/tests/run-tests.js`) | Passed: **44/44** isolated backend, security, PDF certificate, Ask Ayush AI, and pre-deployment hardening tests |
| `npm run build:client` (`vite build`) | Passed: production bundle built into `client/dist/` |
| Pre-Deployment Browser & Responsive Audit | Passed (`0` overflows, `0` console/page errors, `0` broken images): verified 7 responsive widths (`320`–`1440`), prompt FontAwesome & floating widget loading, `/journey` Spotlight (`375px` & `1440px`), accessible `/certificates` PDF dialog, live footer clock, and all 15 Admin CMS tabs |

For local setup and environment variable documentation, see [SETUP.md](./SETUP.md). For endpoints, see [API.md](./API.md).
