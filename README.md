# Molly Portfolio Platform

A web application to manage portfolio company updates, metrics, and documents — and for portfolio company founders to submit investor updates.

Built by [DFS](https://www.dfs.vc) and open source under MIT so other investment teams can fork it and run their own instance. Brand colors, the wordmark, and email styling are centralized (CSS variables, a single `LogoMark` component, one token object in `src/lib/email.ts`) to keep re-theming a fork straightforward.

## Overview

**Two user groups:**

- **Portfolio company founders** sign up with their company email, get approved by Molly, then use the platform to maintain their company profile, track key metrics, and send investor updates.
- **Admins** log in with Google accounts on an allow-listed domain (`NEXT_PUBLIC_ADMIN_EMAIL_DOMAIN`, defaults to `dfs.vc` — see Fork Configuration below) to review the full portfolio — approving sign-ups, tracking update cadence, viewing metrics trends, and assembling the team's weekly digest.

## Key Features

### For Founders
- Sign up and get approved by Molly
- Set up company profile (name, logo, sector, geography, funding stage)
- Define and track key metrics (MRR, active users, revenue, etc.)
- Create investor updates with narrative text, metric snapshots, and file attachments
- Publish updates with a confirmation step — the admin team is notified by email on publish
- Receive email notifications when an admin leaves a comment on an update
- Generate shareable read-only links for investors with configurable expiry (7 days to never)
- Download a formatted PDF of each update
- Invite teammates by email (Owner, Editor, Viewer roles) — new users get an account automatically
- Manage team access: change roles, remove members
- Browse the service-provider directory; submit and endorse providers

### For Molly Admins
- Approve or reject founder sign-up requests
- Global dashboard showing update cadence across all portfolio companies
- Company detail pages with full update history, metrics trends, and documents
- Create companies and add members by email — new users are created and invited automatically
- Comment on updates to communicate with founders — founders are notified by email; admins are notified when founders reply
- Create shareable LP links covering one or multiple portfolio companies for a given period
- Compose and send a weekly team digest — AI-assisted drafting (Anthropic Claude) from pasted meeting notes or transcript links
- Keep internal notes on each company, with revision history
- Manage a service-provider directory: founders submit and endorse providers, admins vet them
- Configure per-company update reminder frequency (weekly, bi-weekly, monthly, quarterly)
- Run the investment **Pipeline**: every company the team is talking to, by stage (Evaluating, Writing memo, Invested, Later, Passed), with memos written, revised and shared inside Molly
- Track team work on a **Team Board** (optionally fed from Granola meeting notes, with a Slack post of each digest's open items)
- Email portfolio companies a **broadcast**, and manage their contact lists
- Run pre-investment **due diligence** intake (checklist, documents, written answers) before promoting a company to the portfolio
- Clean up a company's metrics: say why a metric was removed ("not a metric we track", "same as …"), with a portfolio-wide "Not tracked as metrics" list in Settings

Founders also get a document library (`/company/documents`) and a dilution planner (`/planner`); the app has light and dark themes and a keyboard command palette for admins.

### Marge connection (optional)
Molly can let the Marge Slack assistant read company, update, board and broadcast data and draft board cards and broadcast drafts, always as the admin who asked and only after that admin confirms a change with a button. It is off unless `MARGE_MCP_MODE` and `MARGE_ASSERTION_JWKS` are set (kill switch: unset `MARGE_MCP_MODE`). Every call is audited under the asking admin with `via: marge` (**Admin > Audit Log > Via Marge**). To cut a teammate off, set their `users.status` to `REJECTED`; Marge checks on every call. Sending, publishing, deleting and LP or fund figures are never available to Marge. Investment memos (Part 40) are written and shared inside Molly; with `MARGE_MEMO_TOOLS=on` Marge can also draft a memo into the asking admin's own private drafts (DM only; unset the variable to turn this off while keeping the rest of Marge). Further optional switches, each off by default: `MARGE_PORTCO_TOOLS` (file founders' emailed updates; `MARGE_COMPANY_CREATE` to create a company with no founder yet), `MARGE_METRIC_FILTER` (don't create metrics an admin marked as not tracked, or fundraising figures), and `MARGE_DROP_TOOLS` with `PIPELINE_DEFAULT_OWNER` (a deck dropped in the team channel adds its company to the Pipeline). Setup is in `SETUP.md` under "Optional integrations".

### LP Fund-Report Portal
A separate, third audience alongside founders/admins and investor-link recipients: **limited partners** of the funds an admin has configured. Admins manage funds, portfolio companies, and per-fund deals/valuations (imported once from a spreadsheet, then Molly is the source of truth — see `scripts/import-investment-tracker.ts` in SETUP.md), and author letter-style reports per fund with an explicit `@`-mention picker for portfolio companies. Publishing **freezes** valuation snapshots into the report (the LP-facing numbers never silently drift after the fact); re-publishing after an edit re-freezes fresh ones.

LPs have no account and no NextAuth session. They authenticate at `/lp` with a one-time, 6-digit email code (10-minute validity, fail-closed attempt cap) and land on a ~30-day session; from there they see a library of every published report across the funds they belong to, and each report page renders portfolio-company mentions as hover/tap cards showing the multiple and dollar detail since the fund's first check. The whole `/lp` surface is public at the routing layer (`PUBLIC_PREFIXES` in `src/lib/route-access.ts`) by design — the `lp_session` cookie is the real, separate gate, checked directly by Server Components rather than by any client-side API fetch. **No new env vars or paid services are needed** — reuses the existing Resend integration and the Postgres-backed rate limiter.

Forks: the LP tables (`Fund`, `PortfolioCompany`, `Deal`, `LimitedPartner`, `LpSession`, `LpOtpCode`, `FundReport`, `FundReportMention`) are entirely additive and dormant until an admin creates a fund — no migration risk to running an unmodified instance without ever using this feature. The importer is a one-time CLI script; it never runs automatically and never reads or writes anything outside the path you give it.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 14 (App Router) + TypeScript |
| Styling | Tailwind CSS |
| Database | PostgreSQL + Prisma ORM |
| Auth | NextAuth (Google OAuth for admins, email/password for founders) |
| File Storage | S3-compatible (AWS S3 / Cloudflare R2) |
| Email | Resend |
| AI | Anthropic Claude (AI-assisted weekly digest drafting) |
| Design System | App: Molly's own design (Inter, neutral greys, Sky accent, light and dark themes; spec `docs/design/redesign-v1.md`). Investor share pages, `/investors` and emails: DFS brand (Paper/Bone/Obsidian/Sky, Space Grotesk / IBM Plex Sans / JetBrains Mono, light only) |

## Getting Started

```bash
# Install dependencies
npm install

# Copy environment variables and fill in your values
cp .env.example .env.local

# Push database schema
npm run db:push

# Start development server
npm run dev
```

See **[SETUP.md](./SETUP.md)** for detailed configuration instructions for each service (database, Google OAuth, S3, email, Anthropic, and the optional Granola, Slack and Marge integrations).

## Project Structure

```
src/
  app/                    # Pages and API routes (Next.js App Router)
    api/                  # Backend API
      auth/               # Sign-up, password setup, NextAuth
      companies/          # Company CRUD, metrics, updates
      updates/            # Update CRUD, comments, PDF generation
      documents/          # File upload and download
      admin/              # Approvals, dashboard, company management, digest
      providers/          # Service-provider directory
      lp/                 # LP portal auth (request/verify/logout OTP endpoints)
    login/                # Login page
    signup/               # Founder sign-up
    dashboard/            # Founder dashboard
    admin/                # Admin dashboard, approvals, companies, digest, settings
    lp/                   # LP portal (library + report pages, its own layout)
  components/             # Reusable UI and layout components
  lib/                    # Server-side utilities (auth, db, email, S3, lp-auth)
  types/                  # TypeScript type definitions
prisma/
  schema.prisma           # Database schema
scripts/
  import-investment-tracker.ts   # One-time LP fund/deal spreadsheet importer (see SETUP.md)
```

## Deployment

Recommended stack for ~100 portfolio companies at roughly **$21–30/month**:

- **Vercel** for hosting ($20/mo)
- **Neon** for PostgreSQL (free tier)
- **Cloudflare R2** for file storage (~$1–5/mo)
- **Resend** for transactional email (free tier)
- **Anthropic** API pay-as-you-go for digest drafting (low single digits/mo)

## License

MIT — free to use, fork, and modify. See [LICENSE](./LICENSE) for details.

### Fork Configuration

A fork can rename the deployment with env vars only — no source edits needed for these five:

- `NEXT_PUBLIC_ORG_NAME` — organization display name in UI copy, page titles, and emails (default `"DFS"`)
- `NEXT_PUBLIC_ADMIN_EMAIL_DOMAIN` — email domain(s) granted admin access via Google OAuth, no leading `@`, comma-separate several (default `"dfs.vc"`)
- `EMAIL_LOGO_PATH` — path under `public/` to the logo shown in transactional email headers (default `"/brand/molly-email-wordmark.png"`; a single opaque image, 158×58 shown at 79×29 — a fork's replacement should match those proportions to avoid letterboxing). Keep it under `public/brand/`: email clients fetch it with no session.
- `ORG_LOGO_PATH` — path under `public/` to the logo shown in the LP portal header (default `"/brand/dfs-logo-primary.png"`). Server-side only (the LP layout is a Server Component), so no `NEXT_PUBLIC_` prefix and no rebuild needed — drop your own file in `public/brand/` and point this at it.
- `SUPPORT_EMAIL` — contact address on the public `/investors` page and the rejection email's reply-to (default `"support@dfs.vc"`)

`NEXT_PUBLIC_*` vars are inlined into the client bundle at build time, so changing them requires a redeploy, not just an env edit. With none of the above set, a deploy behaves byte-identically to unconfigured DFS defaults.

A fork must also set these, because their fallbacks are DFS's own addresses and names (see SETUP.md): `EMAIL_FROM`, `BROADCAST_EMAIL_FROM`, `S3_BUCKET`. Set `NEXTAUTH_URL` and `TEAM_EMAIL` too (their fallbacks are `localhost` and a placeholder inbox).

Still DFS-specific in source (a fork edits these by hand today):
- `src/app/layout.tsx` — `metadataBase` is DFS's Molly URL, so link previews (Open Graph cards) of a fork point at DFS's host.
- `src/lib/memo-render.ts` — `INTERNAL_HOSTS` lists DFS's Molly hosts; add your own host so links to your instance are hidden on memo share pages.
- `src/lib/digest-extraction.ts` — the digest drafting prompt and its section guide are written for DFS's team ("DFS's own funds", research and programmes).
- `src/components/layout/sidebar.tsx` and `src/app/from-dfs/` — the founder menu item "From DFS" and its `/from-dfs` URL (the page title already uses the org name).
- A few admin strings name DFS directly: the memo sharing panel ("Every DFS admin…", "Links for people outside DFS") and the broadcast subject placeholder.
- `src/app/api/mcp/marge/route.ts` and `src/lib/marge-tools/types.ts` — Marge's error text and URL fallback name DFS's Molly host (only matters if you run Marge).
- `src/lib/pdf.ts`, `src/lib/email.ts` and `src/app/globals.css` — DFS brand colours and fonts for update PDFs, emails, share links and the LP portal.

Theming stays a source edit by design (not yet runtime-configurable):
- Replace `public/brand/*` assets and `public/favicon.ico` with your own
- Replace the CSS theme tokens (colors, fonts) in `src/app/globals.css`
- The `LogoMark` component (`src/components/ui/logo-mark.tsx`) and the color token object at the top of `src/lib/email.ts` are the two places brand colors are centralized if you want to re-theme beyond swapping CSS variables

See the Fork Configuration item in [ROADMAP.md](./ROADMAP.md) for the full history of this work.

Before committing anything (fork or upstream), read the **"Confidentiality & synthetic-data convention"** at the top of `docs/IMPLEMENTATION_PLAN.md` and set up the local pre-commit guardrail — see [Confidentiality guardrail](#confidentiality-guardrail) below.

## Confidentiality guardrail

A local pre-commit hook (`scripts/hooks/pre-commit`) blocks a commit whose staged additions or file names contain a term from your own gitignored `.confidential-terms` blocklist (portfolio-company names, fund/vehicle names, LP names, vendor contacts, etc.) — see the "Confidentiality & synthetic-data convention" at the top of `docs/IMPLEMENTATION_PLAN.md` for the full rule. One-time setup per clone:

```bash
git config core.hooksPath scripts/hooks
cp .confidential-terms.example .confidential-terms   # then edit in your real terms
```

`core.hooksPath` is local repo config, not committed, so this runs once per clone. `.confidential-terms` is gitignored — the real list never ships. The hook no-ops with a note if `.confidential-terms` doesn't exist yet, and the copied example has no active terms until you add your own. Matching is case-insensitive and whole-word (a line starting with `=` matches that exact case only) on added lines and staged file names, and a companion `scripts/hooks/commit-msg` hook checks commit messages against the same list; each hit prints its file and line. A genuine false positive can be bypassed with `git commit --no-verify`; set `CONFIDENTIAL_WARN_ONLY=1` to downgrade the hook to warn-only.
