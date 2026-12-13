# Feature Overview

This document summarizes the live capabilities across the public portfolio and the Admin CMS.

## Public Portfolio

- **Editorial Landing & About:** Dynamic hero section, animated particle portrait, interactive 3D mesh wave, academic education cards, and direct contact actions.
- **Interactive Skills Matrix:** Category filtering (`Languages`, `Frontend`, `Backend`, `Databases`, `Tools & Workflow`, `Problem Solving`), visibility toggles synced from CMS, and Devicon / custom SVG icons.
- **Projects & Case Studies (`/projects`, `/projects/:slug`):** Category filtering, rendered markdown architecture case studies, screenshots gallery, live demo / repository links, and direct "Ask AI about this project" handoff.
- **Verified Certificates (`/certificates`):** Dual image and multi-page PDF support (`CertificateMediaThumbnail`, `CertificateDocumentStage`) with full PDF viewer + Page-1 Zoom mode switcher, external verification links, QR code share modal, and direct download.
- **Journey & Algorithmic Telemetry (`/journey`, `/achievements`):** Interactive Spotlight Milestone slider, proof viewer, timeline, and live LeetCode GraphQL metrics badge.
- **Ask Ayush AI & Developer CLI:** Floating drawer (`AskAyushAiWidget`) with Markdown rendering, route-aware prompts, JD Role-Fit prompt helper, and Unix-style terminal overlay (`Ctrl + ~`).
- **Contact Form (`/contact`):** Client + server input validation, rate limiting, and optional **AI Polish Draft** helper (`/api/public/ai/contact-polish`).

## Admin CMS (`/admin`)

- **Overview:** Real-time project/certificate/message metrics, live `/api/health` + AI engine status indicator, recent activity filters, and **AI Portfolio Readiness Audit** (`overview_audit`) highlighting actionable gaps.
- **Projects Studio:** 5-step creation/editing wizard supporting `draft`, `published`, `archived`, `trash`, restore (to `draft` or `archived`), permanent deletion, and **AI Autofill** + **AI Case Study Generator**.
- **Certificates Manager:** Image & PDF upload pipeline (Cloudinary `resource_type: 'auto'` + derived `pg_1` preview JPG or local fallback), verification status filters, and **AI Extract** (supports text & attached files via Gemini multimodal).
- **Skills Manager:** Category creation, Devicon autocomplete, drag/sort visibility toggles, and **AI Skill Sync & Gaps** (`skills_assist`) comparing live Projects & Certificates against listed Skills for 1-click syncing.
- **Milestones Studio:** Rich-text timeline editor, spotlight configuration, and **AI Description**, **Grammar**, **Summary**, and **Tag Extraction**.
- **Appearance & SEO:** Live accent/background/typography preview, WCAG contrast checker + **AI Palette Pairing** (`appearance_suggest`), editable `siteTitle`, **AI SEO Metadata Generator** (`seo_generate`), and live Google/Social preview cards.
- **Inbox & Analytics:** Message search, status/star filters, conversation thread replies, **AI Analyze & Reply** with selectable tone, and live visitor telemetry dashboard with **AI Insights** & stream pause/resume toggle.
- **Voice Assistant & Security:** Web Speech API command navigation (`voice_intent`) across all Admin tabs/wizards, password rotation, and Email OTP password reset via Brevo, SMTP, or Resend.
