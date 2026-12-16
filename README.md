<div align="center">
  <img src="./docs/assets/hero.svg" alt="My LinkedIn Studio" width="100%" />
</div>

<br />

<div align="center">

[![GitHub Stars](https://img.shields.io/github/stars/MRMANASRAKHOLIA/my-linkedin-studio?style=flat&color=38bdf8)](https://github.com/MRMANASRAKHOLIA/my-linkedin-studio/stargazers)
[![Last Commit](https://img.shields.io/github/last-commit/MRMANASRAKHOLIA/my-linkedin-studio?color=10b981)](https://github.com/MRMANASRAKHOLIA/my-linkedin-studio/commits/main)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)](https://nextjs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-RLS-3ecf8e?logo=supabase&logoColor=white)](https://supabase.com/)

</div>

# My LinkedIn Studio

A personal AI-powered LinkedIn content operating system — research, creation, planning, scheduling, publishing, and analytics for growing a professional LinkedIn presence.

Built as a complete content OS (not just an AI post generator), written from the perspective of a technically curious CSE + MBA student (Technology × Finance × Business × Leadership).

## Stack

- **Framework:** Next.js 16 (App Router), TypeScript, React 19
- **Styling:** Tailwind CSS v4, shadcn/ui-style primitives (Radix UI), Lucide icons, Framer Motion, Recharts
- **Database & Auth:** Supabase (PostgreSQL + Auth + Storage) with Row-Level Security
- **AI:** Provider abstraction (Google Gemini free tier by default, local templates without a key)
- **Research:** Live Google News RSS (free, no API key) scored against your pillars/profile
- **Scheduling:** DB-backed job queue + Vercel Cron
- **Publishing:** Provider abstraction (LinkedIn official OAuth, Manual fallback, Third-party extensible)
- **Deployment:** Vercel

## Project Structure

```
src/
  app/                 # Next.js App Router (pages + API routes)
  components/          # UI primitives (ui/), layout (sidebar/topbar), providers
  hooks/               # use-toast
  lib/                 # supabase clients, ai, publishing, research, queue, utils
  types/               # TypeScript types
  migrations/          # Supabase SQL schema
```

## Getting Started

### 1. Install dependencies

```bash
cd my-linkedin-studio
npm install
```

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill in the values:

```bash
cp .env.example .env.local
```

**Zero keys are required.** The app runs fully without any environment variables:

```bash
# Free AI drafts (recommended) — Google Gemini free tier, no credit card:
# https://aistudio.google.com/apikey
GEMINI_API_KEY=your-gemini-api-key

# Research: NO KEY NEEDED — live headlines from Google News RSS.

# Supabase (optional, free tier) — only for cross-device sync / multi-user auth
# NEXT_PUBLIC_SUPABASE_URL=...
# NEXT_PUBLIC_SUPABASE_ANON_KEY=...
# SUPABASE_SERVICE_ROLE_KEY=...

# LinkedIn (optional) — only for real publishing + real analytics numbers
# LINKEDIN_CLIENT_ID=...
# LINKEDIN_CLIENT_SECRET=...
# LINKEDIN_REDIRECT_URI=http://localhost:3000/api/integrations/linkedin/callback

# ENCRYPTION_KEY=your-32-char-encryption-key
# CRON_SECRET=your-cron-secret
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### 3. Database (optional)

Only needed if you configure Supabase. Run the migration in your Supabase project's SQL editor:

```bash
# migrations/001_initial_schema.sql
```

This creates all tables (`profiles`, `brand_profiles`, `content_pillars`, `source_references`, `research_topics`, `post_ideas`, `post_drafts`, `scheduled_posts`, `published_posts`, `post_analytics`, `integrations`, `publishing_logs`, `user_preferences`) with Row-Level Security policies for user-level isolation.

### 4. Run locally

```bash
npm run dev
```

Open http://localhost:3000. Sign up/in, then you're in the dashboard.

### 5. Build

```bash
npm run build
```

## Features

### Identity & Brand Settings
- Professional positioning (Technology × Finance × Business × Leadership)
- Education, stage, location, technical/career interests, leadership experiences
- Writing tone, liked/disliked topics, skill level, goals
- Editable content pillars with default weights (Tech & AI 30%, FinTech & Quant 25%, Business & Analytics 20%, Leadership & Building 15%, GIFT City 10%)
- Profile-fit scoring (0–100) on every draft before recommendation

### Research Engine
- Pulls **live headlines from Google News RSS** (free, no API key) for your pillars: fintech/UPI, AI, GIFT City, funding, careers
- Stores source, URL, date, category, summary, why trending, why relevant, suggested angle, evidence, claim type (verified/reported)
- Scores topics (trend, profile relevance, freshness, composite) and ranks them
- Manual "Run research" button; auto-runs on first visit so trending data is never stale
- Nothing is seeded — every topic shown comes from a real feed

### Content Ideas
- Ideas are **computed from live research topics** on every read (deterministic ids, so your selections/rejections survive refresh)
- Six rotating angles per topic: educational, student learning, contrarian, question-led, career implications, industry analysis
- "Select" creates real drafts from the idea in one click

### AI Writer
- Generates 3 distinct drafts per topic across 9 approaches (educational, personal observation, contrarian, industry analysis, student learning, business/tech/career implications, question-led)
- **Gemini free tier** when `GEMINI_API_KEY` is set; deterministic local templates otherwise (never silently faked as AI)
- Human-first writing rules (no clichés, no fake expertise, sparing emojis/hashtags)
- Profile-fit scoring; reject/flag misaligned drafts
- Edit drafts, approve/reject, schedule

### Calendar
- Monthly grid view (IST), daily panel
- Schedule posts weeks in advance, edit/reschedule/delete
- Publishing frequency defaults: 3 posts/week, 12/month

### Publishing Queue
- Scheduled / published / failed / cancelled statuses
- Retry failed posts safely (no duplicates)
- Publish logs
- Manual/demo fallback when LinkedIn isn't connected

### LinkedIn Integration
- Official OAuth (`w_member_social` member-posting scope)
- Server-side publishing only; tokens never in browser
- Token refresh, disconnect option
- Provider abstraction for adding other compliant providers
- Clearly falls back to manual mode if member-posting permission isn't approved

### Approval Workflow
- Default: human approval (Research → AI analysis → Draft → Preview → Approve → Schedule → Publish → Analytics)
- Three modes: Manual, Assisted, Automatic
- Automatic mode guardrails: topic exclusions, max posts/week, restricted subjects, fact-check, emergency pause, publish logs, duplicate prevention, publish notifications

### Analytics
- Posts published, impressions, reactions, comments, reposts, engagement rate, follower growth
- Best-performing topics, pillars, hooks; performance over time
- Weekly AI recommendations (what worked / didn't / test next week)
- Unavailable data clearly labeled (no fabrication)

## Local mode (zero setup)

The app ships with a **fully functional local mode that needs zero setup and zero paid APIs** — just run it (or visit the deployed site) and sign in with any email:

- **No Supabase required:** when `NEXT_PUBLIC_SUPABASE_URL` is not configured, a localStorage-backed backend serves every feature — auth, drafts, calendar, queue, published posts, analytics, brand settings and preferences all persist in your browser.
- **Live research, no key:** topics come from real Google News RSS headlines, scored against your pillars on every run. Ideas are computed from those live topics. Nothing is seeded with sample content.
- **AI drafts:** add `GEMINI_API_KEY` (free tier) for original Gemini-written drafts; without it you get deterministic local templates — clearly labelled as such in the toast.
- **Honest analytics:** impressions/engagement show zeros with a clear "LinkedIn not connected" label instead of fabricated numbers. Your own publishing log (queue → mark published) is tracked for real.
- **LinkedIn:** connect button explains the required `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`; publishing falls back to manual mode.

Once you add real environment variables and rebuild, the app automatically switches to the real Supabase/Gemini/LinkedIn providers — no code changes needed.

## Which keys do I need?

| Key | Cost | What it unlocks |
| --- | --- | --- |
| *(none)* | free | Everything except AI-original drafts and cross-device sync |
| `GEMINI_API_KEY` | **free tier** (no card) | Original AI drafts + AI scoring/recommendations |
| Supabase URL + anon + service keys | **free tier** | Cross-device persistence, real sign-in, multi-user |
| `LINKEDIN_CLIENT_ID/SECRET` | free, approval required by LinkedIn | Real publishing and real impressions/engagement metrics |

Get a Gemini key at https://aistudio.google.com/apikey — it is free and does not require a credit card.

## Testing Checklist

- [ ] New user registration & sign-in
- [ ] Brand profile setup (identity + pillars)
- [ ] Research & topic selection
- [ ] Post generation & editing
- [ ] Approval workflow (approve/reject)
- [ ] Scheduling & IST timezone handling
- [ ] LinkedIn connection (if credentials provided)
- [ ] Duplicate prevention on retry
- [ ] Analytics & error handling

## Security

- Row-Level Security on all database tables (user_id isolation)
- OAuth tokens encrypted at rest
- Server-side publishing only
- Input validation (Zod schemas)
- No secrets in client code or logs
- Rate-limit and error handling

## License

Private — built for personal professional brand building.

---

## Star History

<div align="center">
  <a href="https://star-history.com/#MRMANASRAKHOLIA/my-linkedin-studio&Date">
    <img src="https://api.star-history.com/svg?repos=MRMANASRAKHOLIA/my-linkedin-studio&type=Date" alt="Star History Chart" width="100%" />
  </a>
</div>