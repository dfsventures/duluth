# Local visual-check toolkit

Screenshots the admin pages (old and new look, light and dark, three screen sizes) from a
local copy of Molly filled with placeholder data, so a change can be looked at before anyone
else sees it. Nothing here touches production, the network, or any real data.

## Commands (run from the repo root)

1. `npx tsx scripts/visual/setup.ts` creates the tables in the local database `molly_local` and
   fills it with placeholder data (Acme, Globex, "Sam Admin", example.com ...). Safe to re-run: it wipes first.
   It wipes data, so it stays a command Joseph runs; it has no npm script on purpose.
2. `npm run shoot -- [options]` starts `next dev` on port 3100, signs in as the seeded admin,
   takes the screenshots, and stops the server it started. It only reads the database.
   Agents use the npm script, not `npx tsx scripts/visual/shoot.ts`. It runs without a request to Joseph
   only when the words after `--` are plain (letters, digits and . _ : , = + @ -): no quotes, slashes or paths.
3. `npm run shoot:mock -- <mockup-name>` (for example `memo-page-v1`) screenshots docs/design/<mockup-name>.html
   into `.visual/mock-<mockup-name>/`.
4. `npm run shoot:mock -- emails` renders every email type from `src/lib/email.ts` with placeholder data
   (`render-emails.ts`; nothing is sent, the network is never called) and screenshots each at 375 and 680 wide,
   light and dark, plus a Gmail-forward imitation (no `<style>`, 12px margin). Output in `.visual/emails/`:
   the pictures, the HTML, `widths.txt` (text column, button size, which wordmark shows, sideways scroll),
   `sizes.txt` (bytes, for Gmail's ~102KB clip) and `wording-check.txt` (visible words compared with the
   pre-B-429 templates). The samples live in `src/lib/__tests__/fixtures/email-samples.ts`.
5. `npm run shoot:mock -- email-wordmark` re-exports the transparent email wordmark pair
   (`public/brand/molly-email-wordmark-light.png` and `-dark.png`, 176 x 56) from the v3 brand SVG.

6. `npm run serve:local-prod` builds the production version and runs it on port 3780 against `molly_local`
   with the same local-only settings, then opens a browser window already signed in as Sam Admin
   (`-- --as founder` signs in as the seeded founder instead; `-- --no-build` reuses the last build).
   For hands-on checks of the real build. Close the window or press Ctrl-C to stop it. Nothing can be
   sent or uploaded (inserting an image fails on purpose: storage is off). `-- --smoke` opens no window:
   it runs scripted checks headless (pages load; update editor type, bold, link box, paste, save as
   draft; memo section type, paste, save; post a comment), prints the results with any browser
   console and server warnings, then stops. It writes a draft update, a memo edit and a comment to
   `molly_local`. Placeholder accounts have no passwords; the window is signed in by a minted cookie.
7. `npm run shoot -- --prod ...` takes the screenshots from a production build (`next build` + `next start`)
   instead of `next dev`.

Narrow a run with `--pages companies,approvals` (see PAGES in shoot.ts; `company`, `update`, `memo`, `fund`, `deal` open a single record),
`--looks new` (new, old), `--viewports desktop,phone` (desktop 1440x900, wide 1920x1080, phone 390x844),
`--out <dir>`, and `--no-states` (skips the open-pane, hover and command-palette pictures).

## One-time setup (outside the repo)

Playwright is kept out of the repo, in `~/.cache/molly-visual` (your home folder; both scripts look there):
`mkdir -p ~/.cache/molly-visual && cd ~/.cache/molly-visual && npm init -y && npm install playwright`, then `npx playwright install chromium`.
The database needs to exist once: `createdb molly_local`.

## Safety guard

Both scripts refuse to run (exit 1) unless the database URL is on `127.0.0.1` or `localhost` and the
database is named `molly_local`. `setup.ts` uses `prisma db push --accept-data-loss`, which is acceptable
only because of that guard. All settings live in `env.ts` and are passed explicitly (no `.env` file is read);
every outside service (email, AI, Slack, Google, Granola, storage, Marge) is set to empty so nothing can be sent or called.
The session secret in `env.ts` is a fixed local-only string, not a secret.

## Where the pictures go

`.visual/<timestamp>/` inside the repo (git-ignored; `--out` must also be inside the repo), named like `companies__new-light__desktop.png`. Extra states:
`companies-pane__...`, `companies-hover__...`, `approvals-pane__...`, `palette__...` (new look, first requested size).
The run exits non-zero if any page redirects to `/login` or shows an error page; browser console errors are printed.

Notes: the dev server shares the repo's `.next` folder, so do not run another `next dev` or `next build` in the repo at the same time.
