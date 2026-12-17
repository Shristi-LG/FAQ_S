# Feature Gap Report: crowd-source-faq → FAQ_S

**Source:** [vicharanashala/crowd-source-faq](https://github.com/vicharanashala/crowd-source-faq) (commit `3f7d3de`), a TypeScript monorepo of about 153k lines (Express 4 + Mongoose 8 + React 18/Vite)
**Target:** this repo (FAQ_S), about 3.6k lines of JS (Express 5 + Mongoose 9 + React 19/Vite + Zustand)
**Date:** 2026-12-17

This report lists every feature area in crowd-source-faq, compares it with what FAQ_S already has, and proposes an order for porting. Status key:

- ✅ **Have**: FAQ_S already covers it in an equivalent form
- 🟡 **Partial**: FAQ_S has a basic or stubbed version
- ❌ **Missing**: not in FAQ_S

---

## 1. What FAQ_S already has

| Area | FAQ_S implementation |
|---|---|
| Student auth | JWT in a cookie (`JWT_STUDENT_SECRET`), login/logout/me, change password, forced password reset (`routes/auth.js`) |
| Admin auth | Separate JWT secret, login/logout/me (`routes/admin.auth.js`) |
| Admin user management | List, create, and update users (`routes/admin.queries.js`) |
| Public FAQ | List, "helpful" counter, categories, accordion UI, fuzzy search (Fuse.js), module/section numbering, popular badge, gap score |
| Categories | Admin CRUD (`routes/categories.js`) |
| Raise query / forum | Create, edit, and delete your own queries, screenshot URL, "not satisfied", status tracker (`routes/queries.js`, `p2/RaiseQuery.jsx`) |
| Duplicate detection | Jaccard + Levenshtein layers. The MiniLM semantic layer is a **stub that returns 0** (`services/similarity.js`) |
| Query cache | Top 5, search, unanswered, upvote/flag, auto-hide, TTL expiry (`routes/cache.js`) |
| Peer answers + trust | `confidenceScore`. Users at 3 or above post "trusted" answers; 3+ flags give −1 and notify the answerer (`routes/answers.js`) |
| Admin query queue | Mark in-progress, answer, reject, approve trusted, override, promote to FAQ, delete |
| Drafts | Autosaved query draft per user (`routes/drafts.js`) |
| Email | Nodemailer notifications (`services/email.js`) |
| Hardening | Helmet, CORS allow-list, per-route rate limits, env validation |
| Chatbot widget | 🟡 **UI button only.** No backend behind it (`components/ChatbotWidget.jsx`) |

---

## 2. Feature-by-feature gap

### 2.1 Search & discovery

| Feature (source) | Status | Notes |
|---|---|---|
| Hybrid search: vector (Atlas Vector Search, 768-dim local embeddings via `@xenova/transformers`) + `$text`, merged with Reciprocal Rank Fusion (`modules/search`) | 🟡 | FAQ_S has client-side Fuse.js plus Jaccard/Levenshtein only. Filling the MiniLM stub with Xenova embeddings is the natural first step |
| Semantic suggestions while typing (`/api/search/suggest`) | ❌ | |
| Related FAQs on each FAQ (`faq/related.controller.ts`) | ❌ | |
| Search logging + analytics (top queries, zero-result rate, latency) (`search-log.model.ts`, `analytics.controller.ts`) | ❌ | Matches the "Gap Tracker" in FAQ_S's PRD §12 |
| "Report missing FAQ" on zero results → admin queue → promote to FAQ (`unresolved-search.*`, `/admin/unresolved-search`) | ❌ | |
| Optional Redis (Upstash) + LRU search cache | ❌ | |
| FAQ detail page `/faq/:id` (shareable link) | ❌ | |

### 2.2 Community Q&A

| Feature | Status | Notes |
|---|---|---|
| Community posts: create, edit, delete, Zod validation, normalised tags | 🟡 | FAQ_S "queries" cover create/edit/delete. No tags, no schema validation library |
| Duplicate check against the FAQ base while typing (banner + block) | 🟡 | FAQ_S has `/api/similarity/scan` + `SimilarityPanel`. Semantic layer still missing |
| Nested comment threads with optimistic UI | ❌ | FAQ_S has one answer per query |
| Comment voting (`comment-vote.controller.ts`) | ❌ | |
| Accept answer (locks verified/expert comments from edits) | 🟡 | FAQ_S has asker "satisfied / not satisfied" but no accepted-answer marker |
| Post upvotes with anti-farming (reversed on removal) | 🟡 | Cache votes exist. Reputation reversal does not |
| Bookmarks / saved page (`/saved`) | ❌ | |
| Share via clipboard | ❌ | |
| Report post + "flag as outdated" | 🟡 | Flags exist on cached answers only |
| Image attachments (Cloudinary/GCS upload, `modules/upload`) | 🟡 | FAQ_S stores a `screenshotUrl` string. No upload endpoint |
| Community stats + community search | ❌ | |
| Post → escalation to support (`escalation.controller.ts`) | 🟡 | FAQ_S PRD plans a 72-hour escalation page. Not built |

### 2.3 Reputation & gamification

| Feature | Status | Notes |
|---|---|---|
| Reputation points (+2 upvote, +5 accepted, −2/−5 on removal) with `ReputationLog` audit | 🟡 | FAQ_S has a single `confidenceScore` with no log |
| Badges at thresholds (`badge.model.ts`) | ❌ | |
| Expert promotion by peer vote | 🟡 | FAQ_S tiers trusted/expert from score only |
| Public leaderboard (`/leaderboard`) + admin leaderboard | ❌ | |
| Per-program reputation | ❌ | Only relevant if multi-program support (§2.10) is adopted |

### 2.4 Golden Ticket: Spurti Points escalation

| Feature | Status | Notes |
|---|---|---|
| Users spend Spurti Points (SP) to bump a query; higher SP gives higher priority | ❌ | Listed in FAQ_S README roadmap item 2 ("token engine") |
| SP consumed atomically on submit; 48-hour cooldown | ❌ | Needs Mongo transactions (README asks for "transaction safety") |
| Live escalation queue sorted by SP, anonymous to non-admins (`/golden`) | ❌ | |
| Admin resolve/reject + Golden Ticket logs (`/admin/golden-tickets`, `/admin/golden-logs`) | ❌ | |
| Feature-flag toggle | ❌ | See §2.11 |

### 2.5 Support tickets

| Feature | Status | Notes |
|---|---|---|
| Support request flow: troubleshoot → submit → admin triage → resolve (`/support`, `/support/new`, `/support/:id`) | ❌ | |
| Support categories (internet, camera, mic, device, power, other) with **admin-editable context-field schemas** (text/textarea/number/date/boolean/dropdown) rendered dynamically | ❌ | |
| Self-help guidance per category (`support-guidance`, `attendance-guidance`) | ❌ | |
| Follow-ups on tickets | ❌ | |
| Admin support inbox + support analytics | ❌ | |

### 2.6 FAQ quality lifecycle

| Feature | Status | Notes |
|---|---|---|
| Freshness tiers (`evergreen` / `seasonal` / `volatile`) with per-tier review interval | ❌ | |
| Daily cron flags stale FAQs; peer votes `still_accurate` / `needs_update` auto-verify or escalate (`freshness.controller.ts`, `FaqReview` page) | ❌ | FAQ_S PRD §9 plans cron jobs. None exist yet |
| `FreshnessBadge` on public FAQ cards | ❌ | |
| AI FAQ audit every 6 hours: correct / drift / contradiction / stale verdicts (`faq-audit.controller.ts`) | ❌ | Needs AI (§2.7) |
| Promote FAQs between batches | ❌ | Needs batches (§2.10) |

### 2.7 AI features

| Feature | Status | Notes |
|---|---|---|
| RAG "Ask AI" assistant (`/api/ask-ai`) with cited sources, 5/day anonymous quota, unlimited when logged in | 🟡 | FAQ_S has only the chatbot button UI |
| Image and file attachments to Ask AI (max 4 × 10 MB; images as vision input) | ❌ | |
| Auto-answer pipeline: cron every 24 hours + "Run AI" button; ≥0.85 auto-post, 0.60–0.84 human review, <0.60 escalate | ❌ | |
| Multi-provider AI client (Anthropic / OpenAI / xAI / MiniMax), per-pipeline override (`ai-client.service.ts`, `/admin/settings/ai`) | ❌ | |
| AI API call logs (`/admin/ai-logs`) + `PipelineResult` (30-day TTL) | ❌ | |
| Knowledge base: document upload + indexing, web-page ingestion, document insights → promote to FAQ (`modules/knowledge`, `/admin/knowledge`, `/admin/document-insights`, `/admin/context-sources`) | ❌ | |
| Admin "Train" / reindex | ❌ | |

### 2.8 Zoom integration

| Feature | Status | Notes |
|---|---|---|
| Per-user Zoom OAuth (encrypted tokens), webhook transcript download, VTT parsing, AI Q&A extraction → `ZoomInsight` + `TranscriptKnowledge` | ❌ | FAQ_S README roadmap item 1 |
| Retry + dead-letter queue, historical backfill, circuit breaker, health endpoint | ❌ | |
| Manual `.vtt` / `.txt` upload from `/account` | ❌ | Cheapest Zoom-related win: no OAuth needed |
| Zoom assessments (in-session quizzes, attempts) + Zoom questions page | ❌ | |

### 2.9 Notifications

| Feature | Status | Notes |
|---|---|---|
| In-app bell + notification list | ❌ | |
| "SpillTheTea" event stream (`post_answered`, `post_deleted`, …) | ❌ | |
| Per-event-type user settings | 🟡 | FAQ_S has a per-query `notifyEmail` flag |
| Email delivery | ✅ | Nodemailer |
| SMS delivery (Twilio) | ❌ | |
| Notification outbox (reliable delivery) | ❌ | |
| Real-time push | ❌ | FAQ_S PRD §13 plans Socket.io |

### 2.10 Programs, batches & onboarding

| Feature | Status | Notes |
|---|---|---|
| Batches (cohorts) that scope FAQs, categories, and analytics; guest batch picker `/explore/select` | ❌ | |
| Programs + enrollments + program-scoped middleware, program portal pages | ❌ | Large. Only needed if FAQ_S serves more than one cohort |
| Courses, category clusters, dynamic categories | 🟡 | FAQ_S has flat categories |
| Registration control (open/close sign-ups) | ❌ | |
| Welcome package: onboarding resources, journey tracks with progress, orientation | ❌ | |
| Mentors, projects, schedule/timeline (`/admin/projects`, `/admin/schedule`) | ❌ | |
| "Sign My Tee" designer/share/sign pages (`/tee`) | ❌ | Event-specific novelty. Recommend skipping |

### 2.11 Admin & operations

| Feature | Status | Notes |
|---|---|---|
| Admin dashboard telemetry: live stats, FAQ growth, top categories, user activity charts (Recharts), activity feed | 🟡 | FAQ_S has a queue-focused dashboard with no charts |
| Admin FAQ management page | 🟡 | FAQs are seeded via scripts. "Promote to FAQ" exists |
| Moderation: ban / suspend / warn with `ModerationLog` (`/admin/moderation`) | ❌ | FAQ_S has a user `active` flag only |
| Admin audit log + audit broadcast | ❌ | |
| Soft delete with anonymisation (name → "Deleted User", email scrubbed, password randomised, history kept) | ❌ | FAQ_S hard-deletes |
| Feature flags (global + per program) (`/admin/features`) | ❌ | |
| App settings / admin config (runtime-editable) | ❌ | |
| Cron manager with run history + schedule overrides | ❌ | |
| Admin 2FA (TOTP, AES-256-GCM-encrypted secret) | ❌ | |
| Refresh tokens + token revocation list | ❌ | FAQ_S issues one-shot JWTs |
| SSO bridge (HMAC-signed exchange from samagama.in) | ❌ | Org-specific. Skip unless FAQ_S joins that SSO |
| Discord bot (`/ask`, `/search`, `/status`, `/help`; admin `/tickets`, `/resolve`, `/ban`, `/broadcast`; auto-notifications) | ❌ | Optional; starts only if a token is set |
| Sentry error tracking, Prometheus `/api/metrics`, health + build-info endpoints | ❌ | |
| CI (lint, test, CodeQL), Docker, staging/prod deploy workflows | ❌ | FAQ_S has no tests or CI |
| Test suite (Vitest) | ❌ | |

---

## 3. Summary

| Area | Have | Partial | Missing |
|---|---|---|---|
| Search & discovery | 0 | 1 | 6 |
| Community Q&A | 0 | 7 | 5 |
| Reputation | 0 | 2 | 3 |
| Golden Ticket | 0 | 0 | 5 |
| Support tickets | 0 | 0 | 5 |
| FAQ lifecycle | 0 | 0 | 5 |
| AI | 0 | 1 | 6 |
| Zoom | 0 | 0 | 4 |
| Notifications | 1 | 1 | 5 |
| Programs & onboarding | 0 | 1 | 6 |
| Admin & ops | 0 | 2 | 13 |

FAQ_S covers the core triage loop (FAQ → forum → admin queue) well, and some of its ideas are absent from the source: the asker "not satisfied" loop, drafts, and the TTL query cache. Almost every other source capability is missing.

---

## 4. Recommended porting order

Ordered by value to a single-cohort FAQ portal and by dependencies. Effort is a rough guess for one developer.

| # | Phase | Contents | Depends on | Effort |
|---|---|---|---|---|
| 1 | **Foundations** | Zod validation, soft delete + anonymisation, moderation log (ban/warn), admin audit log, refresh tokens, health endpoint, Vitest + CI | none | M |
| 2 | **Semantic search** | Replace MiniLM stub with `@xenova/transformers` embeddings; store vectors on FAQ/Query; Atlas Vector Search or in-memory cosine + `$text` + RRF; `/suggest`; related FAQs | none | M |
| 3 | **Search analytics** | Search log, zero-result tracking, "report missing FAQ" → admin promote; dashboard charts (Recharts) | 2 | S–M |
| 4 | **Community depth** | Comments (nested), comment votes, accept answer, tags, bookmarks + `/saved`, image upload endpoint | 1 | L |
| 5 | **Reputation** | `ReputationLog`, point rules with reversal, badges, leaderboard; migrate `confidenceScore` | 4 | M |
| 6 | **Notifications** | In-app notifications + bell, per-event settings, event stream; keep Nodemailer; Socket.io push | 4 | M |
| 7 | **Golden Ticket** | SP balance (earned via reputation), transactional spend, 48-hour cooldown, priority queue, admin resolve/reject + logs, feature flag | 5, 1 | M |
| 8 | **FAQ freshness** | Freshness tiers, daily cron, peer review votes, `FreshnessBadge`, admin review page | 1 | M |
| 9 | **AI layer** | Multi-provider AI client + call logs; wire `ChatbotWidget` to RAG Ask AI; auto-answer cron with confidence bands; FAQ audit cron | 2 | L |
| 10 | **Support tickets** | Categories with schema-driven fields, guidance, inbox, analytics | 1 | L |
| 11 | **Knowledge ingestion** | Document upload/index, manual transcript upload, then Zoom OAuth + webhooks | 9 | L–XL |
| 12 | **Optional** | Batches/programs, onboarding journeys, Discord bot, admin 2FA, Sentry/metrics, Docker | varies | varies |

**Recommend skipping:** Sign My Tee, the samagama SSO bridge, Zoom assessments, and mentors/projects/schedule. They are tied to the source organisation's events and infrastructure.

---

## 5. Notes on porting

- **Language:** the source is TypeScript/ESM; FAQ_S backend is CommonJS JS. Port logic, not files. Most controllers translate directly once you remove the types.
- **Express 5 vs 4:** FAQ_S is on Express 5 (async errors propagate automatically). Drop the source's `try/catch → res.status(500)` boilerplate where it adds nothing.
- **Auth model differs:** the source uses one `User` with roles; FAQ_S has separate `User` and `Admin` collections and JWT secrets. Keep the FAQ_S split or merge them in phase 1. Every later phase assumes one or the other.
- **Vector search:** Atlas Vector Search needs MongoDB Atlas (not a local `mongod`). For local development, an in-memory cosine fallback over a few thousand FAQs is fast enough.
- **Licence:** the source is MIT. Keep its copyright notice in any substantially copied code.
