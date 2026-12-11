# Molly Portfolio Platform — Setup Guide

This guide walks you through getting the platform running from scratch.

## Prerequisites

- **Node.js** 22 or later (Vercel no longer builds new deployments on Node 20)
- **PostgreSQL** 15+ (no extensions needed)
- **npm** (comes with Node.js)

Forking Molly for your own firm? Read **Fork Configuration** in `README.md` first: a handful of environment variables rename the organisation, the admin email domain and the logos, and the README lists what still needs a source edit.

## 1. Install dependencies

```bash
npm install
```

This will also run `prisma generate` automatically to create the database client.

## 2. Set up environment variables

Copy the example file and fill in your values:

```bash
cp .env.example .env.local
```

Then edit `.env.local` with the details below.

### Database (required)

You need a PostgreSQL database. Two easy options:

**Option A — Neon (free, hosted):**
1. Go to [neon.tech](https://neon.tech) and create a free account.
2. Create a new project.
3. Copy the connection string into `DATABASE_URL`.

**Option B — Local Postgres:**
1. Install PostgreSQL locally.
2. Create a database: `createdb molly`
3. Set `DATABASE_URL=postgresql://youruser:yourpassword@localhost:5432/molly`

### Auth secret (required)

Generate a random secret for session encryption:

```bash
openssl rand -base64 32
```

Paste the result into `AUTH_SECRET`.

Set `NEXTAUTH_URL=http://localhost:3000` for local development. In production set it to your canonical URL: links in emails, Slack posts, Marge replies and webhook addresses are built from it.

Set `CRON_SECRET` to another random value (`openssl rand -hex 32`). Vercel Cron sends it as `Authorization: Bearer <value>` to the daily jobs in `vercel.json` (reminders, metric alerts, scheduled publishing, the optional sheet syncs and the Granola sweep); without it those jobs refuse to run.

### Google OAuth (required for admin login)

This lets your team sign in with Google accounts on your admin email domain. Set that domain in `NEXT_PUBLIC_ADMIN_EMAIL_DOMAIN` (no `@`; comma-separate several). Unset, it defaults to DFS's own domain, so a fork must set it.

1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Create a new project (or use an existing one).
3. Go to **APIs & Services > Credentials > Create Credentials > OAuth Client ID**.
4. Application type: **Web application**.
5. Add authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
6. Copy the **Client ID** into `GOOGLE_CLIENT_ID`.
7. Copy the **Client Secret** into `GOOGLE_CLIENT_SECRET`.

For production, add your production URL as an additional redirect URI.

### S3-compatible storage (required for file uploads)

For storing uploaded documents and logos. Works with AWS S3, Cloudflare R2, or MinIO.

**Cloudflare R2 (recommended — free egress):**
1. Go to [Cloudflare dashboard](https://dash.cloudflare.com) > R2.
2. Create a bucket (any name, for example `molly-uploads`).
3. Create an API token with read/write access to the bucket.
4. Fill in `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_BUCKET` (always set the bucket name: the code's fallback is DFS's own bucket name).

**AWS S3:**
1. Create an S3 bucket.
2. Create an IAM user with S3 access.
3. Fill in the same variables. Set `S3_ENDPOINT` to `https://s3.amazonaws.com`.

### Configure CORS (required — browser uploads will silently fail without this)

Document uploads happen directly from the browser to your bucket via a presigned URL. Without a CORS policy, the
browser blocks the upload with a generic network error that gives no indication CORS is the cause — credentials can
be completely valid and uploads will still fail.

**Cloudflare R2:**
1. In the bucket's Settings, find **CORS Policy** and add a rule allowing `GET`, `PUT`, and `HEAD` from your app's
   origin(s) — both your local dev URL (e.g. `http://localhost:3000`) and your production domain.

**AWS S3:**
1. In the bucket's **Permissions** tab, edit **Cross-origin resource sharing (CORS)** and add an equivalent policy
   allowing `GET`/`PUT`/`HEAD` from the same origin(s).

Once your app is deployed, use the **"Send Test Upload"** button on `/admin/settings?tab=storage` (Settings, Storage tab) to confirm
credentials and CORS are both actually working — it exercises the exact same browser→bucket path a real document
upload takes.

> **If you ever change the domain your app is served from, update this CORS policy in the same
> change.** Document uploads go directly from the browser to your bucket, so the bucket allowlists
> your app's origin by name. A new domain that is not in the policy means every upload is blocked
> at the browser — with no server-side error, no log line, and nothing in the app to indicate a
> problem. This has happened in production: a domain migration on one day, four silently failed
> founder document uploads the next, discovered three days later by accident. After any domain
> change, add the new origin here and confirm with **"Send Test Upload"** on `/admin/settings?tab=storage`.

### Google Sheets sync (optional)

Molly can sync from Google Sheets in two independent, one-way directions — both optional, and both no-op
cleanly (cron skips, admin panel shows "not configured") when their env vars are absent:

- **Deals sync** (`SHEETS_SPREADSHEET_ID`) — imports/updates deal rows from a "All Deals"-style tracker sheet.
- **Fund-metrics sync** (`FUND_METRICS_SPREADSHEET_ID`) — reads a fund-level summary block (Gross MOIC, Net TVPI,
  Net IRR, Net NAV) from a **second, separate spreadsheet** and writes it onto the matching `Fund` rows.

Both share the same read-only service account (`GOOGLE_SA_EMAIL` / `GOOGLE_SA_PRIVATE_KEY`) — share each
spreadsheet with that service account's email address individually. See `.env.example` for the full list of
variables and what each one does.

`SHEETS_SYNC_APPLY_ENABLED` gates real writes from the **deals** sync the same way: unset, the deals sync runs dry-run previews only. It was added after a sync created duplicate deal rows; set it to `"true"` only once the sheet's stable-ID column is linked to every existing deal (see the comment in `src/lib/sheet-sync-runner.ts`).

> **The two spreadsheets can have nearly identical file names in Drive.** Always identify and configure them
> by their ID (the long token in the URL between `/d/` and `/edit`), never by title — pasting the wrong ID into
> the wrong variable silently points one sync at the other sheet's data.

> **`FUND_METRICS_SYNC_APPLY_ENABLED` is a deliberate, permanent safety gate — leave it unset when you first
> configure `FUND_METRICS_SPREADSHEET_ID`.** With it unset, dry-run previews work immediately in the admin
> panel (`/admin/funds?tab=sync`) but real writes are refused with a clear error. Read at least one dry run —
> check that the matched funds, the ignored roll-up columns, and the Net IRR magnitudes all look right — before
> setting this to `"true"`. Its first real apply overwrites any existing manually-entered Gross MOIC / Net TVPI
> values with whatever the sheet says, so this is not a formality.

### Email — Resend (required for approval emails)

1. Go to [resend.com](https://resend.com) and create a free account.
2. Verify your sending domain (or use Resend's test domain for development).
3. Create an API key and paste it into `RESEND_API_KEY`.
4. Set `EMAIL_FROM` to your verified sender address (for example `Molly <noreply@yourdomain.com>`). Unset, Molly sends from DFS's own address, which Resend will refuse for any other account.
5. Set `TEAM_EMAIL` to the inbox that receives team notifications (new applications, published updates). If unset, Molly falls back to a placeholder address, so set it in every real deployment.
6. Optional: choose who gets a `[Copy]` of every portfolio broadcast on Settings → Email → Broadcast copies (every admin is ticked by default). `BROADCAST_COPY_EMAIL` adds one more inbox (or several, separated by commas), with the recipient count (sent on the first send only, never on retries). Broadcasts go out as "<first name> at <ORG_NAME>" from the address in `BROADCAST_EMAIL_FROM` (default: DFS's own `hello@` address, so a fork must set it), with replies to the sender and `TEAM_EMAIL`; `BROADCAST_EMAIL_FROM` is the whole sender only when the admin has no name.
7. Set `SUPPORT_EMAIL` to the contact address shown on the public `/investors` page, the set-password page and the rejection email (default: DFS's support address).

### Anthropic (optional — AI drafting)

1. Create an API key at [console.anthropic.com](https://console.anthropic.com) and paste it into `ANTHROPIC_API_KEY`.
2. It powers the weekly digest draft (from pasted notes or Granola calls) and, when `TEXT_FIGURES` is set, reading figures out of an update's text. Without the key, drafting a digest fails with an error and "Find figures" never appears; everything else works.
3. `TEXT_FIGURES` (optional, off by default): `admins` lets admins use "Find figures" on updates written in Molly and see the figures list after publishing; `on` also offers it to founders after they publish. Unset or anything else = off. Each read is one small Claude call.

### Metric alerts (optional tuning)

The daily alerts job flags a metric that moved by 20% or more since its previous value. Set `METRIC_ALERT_CHANGE_PCT` (a number, for example `30`) to change the threshold.

### Optional integrations

Both integrations below are off until their environment variables are set. Leaving them unset changes nothing else in Molly. After changing any variable, redeploy, then check **Admin > Settings > Integrations** (`/admin/settings?tab=integrations`), which shows each one as Configured or Not set (values are never displayed).

**Granola (automatic call intake, Part 37)**

1. Requires a Granola plan that includes API access (Business or higher). Create an API key in Granola and set `GRANOLA_API_KEY`. A personal key only sees notes shared with its owner; a workspace key sees folders with API access enabled.
2. Put the calls Molly should read in one dedicated Granola folder and set `GRANOLA_FOLDER_ID` to its id (`fol_` plus 14 characters; `GET https://public-api.granola.ai/v1/folders` lists them).
3. Register the webhook with Granola's Create Webhook Endpoint API (`POST https://public-api.granola.ai/v1/webhook-endpoints`) using the URL on Settings, Integrations tab (`/admin/settings?tab=integrations`), which is `<your canonical host>/api/webhooks/granola`. Use the canonical host (the one in `NEXTAUTH_URL`), not an alias that redirects: Granola never follows redirects and treats a 3xx as a permanent failure. Subscribe to `note.generated` and `note.access_granted`, and pass your folder in `folder_ids`.
4. **The signing secret is generated by Granola, not chosen by you.** The create response contains a `signing_secret` (`whsec_...`) that is shown exactly once and cannot be retrieved later. Copy it into `GRANOLA_WEBHOOK_SECRET` and redeploy. If you lose it, delete the endpoint and create a new one.
5. Test with a throwaway test folder first, and only then point `GRANOLA_FOLDER_ID` (and the endpoint's `folder_ids`, via the update endpoint) at the real one. Granola-created digests are always drafts; nothing is emailed or posted until an admin sends it. A daily sweep also picks up any call the webhook missed. Granola retries failed deliveries for about four days, then disables the endpoint and emails its creator (re-enable under Settings, Connectors, Webhooks).

**Slack (post a digest's open items when it is sent)**

1. Create a Slack app (api.slack.com/apps), enable **Incoming Webhooks**, and add a webhook to an **internal** channel. Try a private test channel first.
2. Set `SLACK_DIGEST_WEBHOOK_URL` to that webhook URL. Treat it as a secret: anyone who has it can post to the channel. Molly never logs it or shows it.
3. Redeploy, open **Admin > Settings > Integrations**, and click **Send test post**.
4. Each digest posts once. Resending a digest re-emails but does not re-post to Slack. A failed post is retried on the next send. The free Slack plan limits a workspace to 10 app integrations (unconfirmed officially).

**Marge (the Slack assistant reads Molly and drafts board work, Part 39)**

1. Optional and off by default. With `MARGE_MCP_MODE` unset, `POST /api/mcp/marge` answers 404 and does nothing.
2. Marge signs a 60-second, single-use assertion for the teammate who asked; Molly verifies it with the public key(s) in `MARGE_ASSERTION_JWKS` (a JWKS with Ed25519 keys; Molly holds only public keys, so there is no secret to leak from Molly). Generate the key pair on your own machine, put the public JWKS in Molly's `MARGE_ASSERTION_JWKS` and the private key in Marge's environment as a Sensitive variable. Never commit either.
3. `MARGE_MCP_MODE=read` lets Marge read and show previews. `write` also lets a change that the requester confirmed with a Slack button be applied; it can only create or edit board cards and draft broadcasts. Sending, publishing, deleting and anything about LPs or fund figures are not available to Marge in either mode.
4. Marge only acts for a person who is an approved admin in Molly. To cut someone off, set `users.status = 'REJECTED'` (or remove the `ADMIN` role) in the database: Marge reads this on every call, so it takes effect at once. Deleting the user does not work, because an admin-domain Google sign-in recreates them. (Molly's own web session for that person lasts until it expires; that is a separate, known gap.)
5. Memo tools (Part 40, optional, off by default): set `MARGE_MEMO_TOOLS=on` as well to let Marge list and read the memos the asking admin can see, and draft or edit the asking admin's own memos (always a private Draft, always after a Slack confirmation, only in a DM). With the variable unset Marge sees exactly the tools it had before. `MARGE_MCP_MODE` stays the master switch: `off` disables everything, `read` shows previews but refuses memo applies. Turning memo tools on also raises the request-size limit from 64,000 to 400,000 characters. Off switch for memos only: unset `MARGE_MEMO_TOOLS` and redeploy.
5a. Founder-update tools (Part 45, optional, off by default): `MARGE_PORTCO_TOOLS=on` lets Marge list a company's updates and metrics, match a company name, and file a founder's emailed update into Molly as that company's sent update (dated to the email, marked "From email · via Marge", figures tagged with the founder's words), or set one figure. Every write is a DM-only, confirmed action; nobody is emailed. `MARGE_COMPANY_CREATE=on` as well (it does nothing alone) lets Marge create a company with no founder yet when Molly has no page for it; `MARGE_COMPANY_CREATE_PER_DAY` caps creations per 24 hours (default 60). Off switch: unset `MARGE_PORTCO_TOOLS` and redeploy.
6. Metric filter (Part 46, optional, off by default): `MARGE_METRIC_FILTER` stops Marge's `update_create` and `metric_value_set` from creating a metric whose name an admin marked as not tracked (for that company or every company) or that looks like fundraising (amount raised, round size, valuation and the like). The update is still filed with the figure in its text; Marge's preview says "not recorded" and why; `metric_value_set` refuses such a figure. A figure for a metric the company already has is never skipped. Values: unset, empty or `off` = no filter (the earlier behaviour); `on` = filter for everyone; or a comma-separated list of Molly user emails (for example `you@example.com,colleague@example.com`) = filter only when Marge acts for one of those people, to try it on yourself first. Read on every call; change it and redeploy.
7. Pipeline drops (B-173, optional, off by default): `MARGE_DROP_TOOLS` lets Marge add the company of a pitch deck dropped in the team channel to **Pipeline** (Evaluating, shared with the team), or tell the dropper it is already in the pipeline or the portfolio; Marge can also take back a drop nobody has touched yet. Values: unset, empty or `off` = off (Marge sees exactly the tools it had before); `admins` = drops by Molly admins only, each entry owned by the admin who dropped it; `everyone` = also drops by people who aren't in Molly, from the team channel only. Those entries are owned by `PIPELINE_DEFAULT_OWNER` and the card says "Brought by <name>". `PIPELINE_DEFAULT_OWNER` is the email of one approved Molly admin (for example `owner@example.com`); it is checked on every call, and if it is unset or that person is no longer an approved admin, such drops are refused and nothing is added. Set `PIPELINE_DEFAULT_OWNER` first, then `MARGE_DROP_TOOLS`, and redeploy. Set both in Vercel only, never in the repo. Off switch: unset `MARGE_DROP_TOOLS` and redeploy.
8. Kill switch: unset `MARGE_MCP_MODE` and redeploy. See **Admin > Settings > Integrations** for the current mode and the last call, and **Admin > Audit Log > Via Marge** for everything Marge did, shown against the person who asked.

## 3. Set up the database

Push the schema to your database:

```bash
npm run db:push
```

This creates all the tables. To explore your data visually:

```bash
npm run db:studio
```

## 4. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## 5. Create your first admin account

1. Go to `http://localhost:3000/login`.
2. Click "Sign in with Google" using an account on your admin email domain (`NEXT_PUBLIC_ADMIN_EMAIL_DOMAIN`).
3. The system will automatically create your admin account.

Optional: `npx tsx prisma/seed.ts` adds the service-provider categories and a few placeholder providers (Acme ...) so the Providers directory is not empty. (`npm run db:seed` calls `ts-node`, which is not installed; use the `tsx` line instead.)

Admins sign in with Google only; password sign-in is refused for any account with the ADMIN role. There is no dev bootstrap route or seeded admin password. Local dev needs a Google OAuth client and an account on your admin email domain.

## 5b. LP Fund-Report Portal (optional — one-time import)

The LP portal (`/lp`) needs no setup to run — its tables are dormant until an admin creates a fund via `/admin/funds`. If you're bootstrapping DFS's own data (or a fork's equivalent investment tracker), there's a one-time importer:

```bash
# Dry-run (default) — parses, validates, and prints what WOULD be written. Touches nothing.
npx tsx scripts/import-investment-tracker.ts ~/Downloads/"Your Investment Tracker.xlsx" --vehicles=A,B,C

# Real run — pass --write once the dry-run report looks right, with the counts it printed.
DATABASE_URL="<your DATABASE_URL>" npx tsx scripts/import-investment-tracker.ts <path> --vehicles=A,B,C --expect-deals=N --expect-companies=N --write
```

`--vehicles` is your deployment's actual fund-vehicle slugs (comma-separated, matching the spreadsheet's column headers) — pass them at run time only, never commit them. Omitting the flag falls back to a generic illustrative default that won't match a real spreadsheet.

`--expect-deals=N --expect-companies=N` are a safety check: the import stops if the sheet holds a different number of deals or companies than you expect. A real run (`--write`) refuses to start without both. The dry run works without them and prints the counts it found, so use those on the real run. Passing only one of the two is an error. Like the fund slugs, keep the numbers out of committed files.

**Confidentiality note (this repo is public/MIT):** the importer takes the spreadsheet path as a CLI argument pointing *outside* the repo — never commit the source file, a fixture derived from it, its dry-run terminal output (which prints real valuations), or the real `--vehicles` value. `*.xlsx` is already in `.gitignore` as a defensive backstop. The importer is idempotent (safe to re-run; it upserts funds/companies and only creates a deal row if an identical one doesn't already exist), so a partial failure can simply be re-run with `--write` again.

No new environment variables are required for the LP portal or the importer — it reuses `DATABASE_URL` and the existing Resend configuration (for the OTP email LPs receive when signing in at `/lp`).

## 6. Test the founder flow

1. Go to `http://localhost:3000/signup`.
2. Fill in a test founder name, email, and company name.
3. In the admin dashboard (`/admin/approvals`), approve the sign-up.
4. Check the founder's email (or the Resend dashboard) for the password-set link.
5. Set a password and log in as the founder.

## 7. Set up the confidentiality guardrail (recommended, one-time per clone)

This repo is public/MIT — a local pre-commit hook blocks commits that add a term from your own gitignored blocklist (real company/fund/LP/vendor names):

```bash
git config core.hooksPath scripts/hooks
cp .confidential-terms.example .confidential-terms   # then edit in your real terms
```

The copied file has no active terms (the examples are commented out), so the hook blocks nothing until you add your own lines. Matching is whole-word and case-insensitive (start a line with `=` to match that exact case only), on added lines, staged file names and commit messages; each hit prints where it is. Don't list the placeholders themselves (Acme, example.com, FUND1) or plain English words.

See the "Confidentiality & synthetic-data convention" at the top of `docs/IMPLEMENTATION_PLAN.md` for the full rule, and `scripts/hooks/pre-commit` and `scripts/hooks/commit-msg` for what the hooks check. `.confidential-terms` never gets committed; a false positive can be bypassed with `git commit --no-verify`.

---

## Deployment

### Vercel (recommended)

1. Push your code to GitHub.
2. Import the repo in [vercel.com](https://vercel.com).
3. Add all environment variables from `.env.local` to the Vercel project settings.
4. Set `NEXTAUTH_URL` to your production URL (e.g. `https://portfolio.example.com`).
5. Update your Google OAuth redirect URI to include the production callback URL.
6. Deploy.

> **Changing this domain later?** Also update your storage bucket's CORS policy to allow the new
> origin — see the CORS warning under [S3-compatible storage](#s3-compatible-storage-required-for-file-uploads)
> above. Missing this step blocks every document upload with no visible error.

### Estimated costs for ~100 portfolio companies

| Service | Cost |
|---------|------|
| Vercel (Pro) | $20/mo |
| Neon Postgres (free tier) | $0 |
| Cloudflare R2 | ~$1-5/mo |
| Resend (free tier, 3k emails/mo) | $0 |
| Anthropic API (pay-as-you-go, digest drafting) | low single digits/mo |
| **Total** | **~$21-30/mo** |

Optional Granola intake needs a Granola plan with API access; Slack and Marge add no cost on Molly's side.

---

## Project structure

```
src/
  app/                    # Next.js App Router pages and API routes
    api/                  # Backend API routes
      auth/               # Auth endpoints (signup, set-password, NextAuth)
      companies/          # Company CRUD + metrics + updates
      updates/            # Update CRUD + comments + PDF
      documents/          # File upload/download
      admin/              # Admin-only endpoints (approvals, dashboard, digest, funds, settings)
      cron/               # Daily jobs called by Vercel Cron (see vercel.json)
      lp/                 # LP portal sign-in (one-time email code)
      mcp/marge/          # Optional Marge connection (off unless MARGE_MCP_MODE is set)
      webhooks/granola/   # Optional Granola call intake
    login/                # Login page
    signup/               # Founder sign-up page
    set-password/         # Password setup page
    setup-wizard/         # Post-approval onboarding wizard
    dashboard/            # Founder dashboard
    company/              # Founder company profile + metrics pages
    updates/              # Founder update pages (create, view, download)
    admin/                # Admin pages (home, approvals, companies, memos = Pipeline, board, funds, settings ...)
    lp/                   # LP portal (library and report pages)
    share/                # Investor share links (no sign-in)
  components/
    ui/                   # Reusable UI components (Button, Input, Card, etc.)
    layout/               # Layout components (Sidebar, AppShell, PageHeader)
  lib/                    # Shared utilities
    auth.ts               # NextAuth configuration
    auth-guard.ts         # API route auth helpers
    db.ts                 # Prisma client
    email.ts              # Email sending (Resend)
    s3.ts                 # S3 file storage
    org.ts                # Fork configuration (organisation name, admin domain, logo)
    digest-extraction.ts  # Anthropic digest drafting
    pdf.ts                # Investor update PDF/HTML generation
    utils.ts              # General utilities
  types/                  # TypeScript type definitions
prisma/
  schema.prisma           # Database schema
```
