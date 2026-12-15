# Project facts

## What Wirescout is

An internal Field Gibson Media tool for journalists, in production since 2026-11-03. It watches a curated list of news sources and alerts them about new stories, like Google Alerts limited to the sources they choose.

## Stack

- Scanner: Node.js 22 (ES modules), no framework.
    - `cheerio` reads feeds and pages, `chrono-node` reads dates written on pages.
    - `@supabase/supabase-js` saves stories and source status with the secret key (`SUPABASE_*` variables). In the cloud it's the key named `wirescout_scanner` (Project Settings → API Keys), saved in the GitHub secret `SUPABASE_SECRET_KEY`.
    - `nodemailer` sends the health email to a developer over SMTP (`EMAIL_*`, `ADMIN_EMAIL`).
    - `playwright-core` opens a page in a hidden Google Chrome when it shows no stories without one (built with JavaScript). Only the hourly scanner: it uses the Chrome already installed (GitHub's Ubuntu runner has one; locally, the Mac's own).
    - `@anthropic-ai/sdk` labels the PDFs of documents lists with Claude Haiku 5.5 (`ANTHROPIC_API_KEY`).
    - GitHub Actions runs it every hour (`.github/workflows/scanner.yml`), installing only the runtime packages (`npm ci --omit=dev`).
- Daily digest: Node.js 22, same packages as the scanner. GitHub Actions runs it every 15 minutes (`.github/workflows/digest.yml`).
- Admin emails: the same again, every hour (`.github/workflows/admin.yml`).
- The database starts all three at their times (`pg_cron`, `public.start_workflow`, GitHub's "run now" with the token `github_actions_token` in the cloud project's Vault): since 2026-11-28 GitHub starts few scheduled runs. Their own schedule is the backup. The local database has no token, so it never starts them. See the last calls: `select * from net._http_response order by created desc limit 5;` (SQL Editor; 204 means the run started).
- Git: GitHub (`fieldgibsonmedia/wirescout`), public. `main` is live; each update is built on its own branch and merged into `main` through a PR.

The MVP stack is decided in `docs/mvp-plan.md`. Built so far:

- Supabase (Postgres 17 + Auth), developed locally with the Supabase CLI (`npx supabase`, a dev dependency) in Docker. The cloud project sends account emails through Brevo (SMTP, as `no-reply@wirescout.app`), set in its dashboard. The digest, admin and scanner emails go through Brevo too (the `EMAIL_*` secrets), sending as `no-reply@wirescout.app` (`EMAIL_FROM`, a plain value in their workflows).
- Web app: Vue 3 + TypeScript, Vite, Tailwind + DaisyUI, Reka UI, Vue Router, `@supabase/supabase-js`, `read-excel-file` (bulk source upload; a documents list takes each link's issuer name from its row's first cell), `posthog-js` (usage analytics), `jspdf` (the Analytics screen's report). It talks to Supabase directly; access is protected by row-level security. Published on GitHub Pages at `wirescout.app` (custom domain, DNS at Namecheap).

## Layout

All code lives in `src/`: the web app in `src/app/`, the scanner in `src/scanner/`, the daily digest in `src/digest/`, the admin emails in `src/admin/`.

- `index.html`, `vite.config.ts`, `tsconfig.json`: the web app's entry page and build settings.
- `public/`: files the web app publishes as they are. `brand-icon.png` is the robot for emails, `favicon.svg`, `favicon-32.png` and `apple-touch-icon.png` the browser tab and home screen icon (`docs/mvp-plan.md`, Decisions, "Brand").
- `src/app/`: the web app. `pages/` (one file per screen), `components/` (`ui/` holds the shared building blocks, copied from hub), `layouts/`, `lib/supabase.ts` (the connection), `router.ts`.
- `src/app/lib/database.types.ts`: generated from the local database with `npm run types`. Regenerate after a schema change.
- `.env.development`: the web app's connection to the local Supabase (public demo values, safe to commit).
- `.env.production`: the live app's connection to the cloud Supabase project (public URL and publishable key, safe to commit).
- `.github/workflows/deploy-app.yml`: builds the web app and publishes it to GitHub Pages on every push to `main`.
- `.github/workflows/scanner.yml`: runs the scanner every hour, at :17.
- `.github/workflows/digest.yml`: sends the due daily digests every 15 minutes (:05, :20, :35, :50).
- `.github/workflows/admin.yml`: emails `ADMIN_EMAIL` new access requests, every hour at :40.
- `src/admin/index.js`: the access request emails (below). `emails.js` writes them. Tests next to it.
- `src/app/lib/analytics.ts`: sends usage to PostHog (pages, main features, errors, replays). `pages/AnalyticsPage.vue` shows it; `lib/usagePdf.ts` makes its PDF.
- `src/app/lib/seenStories.ts`: a story stays New until its card has been on screen for a second, or it's opened (`seen_stories`); "Mark all as read" moves `watch_lists.last_viewed_at` (`mark_all_read`). The view `watch_list_articles.is_new` is the one rule for the marks and every count.
- `src/app/lib/magazines.ts`: the magazines, the user's connections and who already sent which story (`story_sends`), for Settings → Channels, the Share menu and the Send dialog (`components/SendDraftDialog.vue`).
- `src/app/lib/releaseNotes.ts`: the dashboard's "What's new". Add notes with each release. Its newest entry and the side nav take the version from `package.json`. Every job that changes what users get raises the version (`docs/mvp-plan.md`, Decisions).
- `src/digest/index.js`: the digest (below). `due.js` decides who gets one, `email.js` writes it. Tests next to them.
- `src/scanner/index.js`: the scan (below). `check-source.js` checks one source and saves its stories and status, `read-source.js` picks feed or page, `feed.js` and `page.js` read them, `documents.js` reads a documents source's PDFs and `label-documents.js` labels them, `health.js` decides whether the scanner looks broken and writes the health email, `browser.js` opens pages in the hidden Chrome. Tests next to them (`*.test.js`).
- `supabase/config.toml`: local Supabase settings (sign-ups on for allowed emails, the sign-up check, email templates).
- `supabase/launcher/`: a small container that starts the local Supabase when it starts and stops it when it stops, so the Docker app's buttons work (below).
- `supabase/templates/`: the account emails (confirm account, new password, email change). The cloud project needs the same templates pasted into its dashboard.
- `supabase/migrations/`: the database schema and access rules, one SQL file per change.
- `supabase/functions/check-links/`: an Edge Function that checks links before they're added, with the scanner's own code (`src/scanner/check-link.js`); for a documents list, that the page shows PDFs. The app sends one link per call (the free plan's 2 seconds of processing per call); signed-in users only.
- `supabase/functions/delete-account/`: deletes the signed-in user's own account (Account settings), ending their MODX sessions first. The database deletes the rest with the profile, and PostHog what it recorded about them.
- `supabase/functions/analytics/`: Manager → Analytics, for super admins. Reads PostHog with the personal API key, adds names and story titles from the database. Its code is in `src/analytics/posthog.js` (tests next to it).
- `supabase/functions/scan-new-sources/`: reads a source just added, once, and saves its stories and status with the scanner's own code (`src/scanner/check-source.js`), so a new list shows stories right away. One source per call, only the user's own sources that were never checked or failed their last check.
- `supabase/functions/magazine-connect/`, `post-draft/`, `draft-text/`: posting drafts to the magazines' MODX (`docs/post-to-modx-plan.md`), with `_shared/magazines.ts`. Their code lives in `src/publish/`: `modx.js` (the MODX connector), `session-crypto.js` (locks the stored sessions), `draft.js` (the suggested draft text). Tests next to them. `modx-staging-test.js` is the proven reference for the connector calls.
- `supabase/tests/database/`: access tests (pgTAP).
- `supabase/seed.sql`: made-up sources and articles, loaded into the local database on every reset.

## How a scan works

1. Take every source that at least one watch list follows.
2. Read its stories (the newest 50), first match wins (a documents source: every PDF on the page instead, with its section heading, step 6):
    1. The address itself, if it's a feed.
    2. A feed the page names in its `<head>`, if at least half of the page's top 10 stories are in it.
    3. The page itself: the biggest list of similar links that read like headlines, or of dated cards whose only links say "Read more" (the headline then comes from the card, one story per card).
    4. The page shows no stories: a feed it names, the feed found last time, then a guessed feed (`feed`, `rss` next to the page, then `/feed`, `/rss`), only if the page links to at least half of the feed's top 10 stories. Else it's another part of the site, or junk.
    5. The page as a hidden Chrome shows it, for pages built with JavaScript, read as in 2 to 4. Never for a page that's a bot check (it stays blocked). Only in the hourly scan: a source added in the app shows its stories after the next one.
3. Save the stories whose link is new for that source and opens: each new link is opened once, and one the site says doesn't exist (404, 410) waits for the next scan. Blocked or slow links are saved. A headline on 3 or more links in one read ("$name", "Untitled") is no headline: those stories are left out. Stories are never deleted.
4. Record the source's status: last checked, stories found, feed or page.
5. If the scanner itself looks broken (at least half of the sources that found stories last time find none, and at least 3), email `ADMIN_EMAIL`. Once per break, not every hour. One failing source emails nobody: the journalist sees it in the digest and the Sources tab.
6. Documents lists (`docs/mvp-plan.md`, "Document lists for bond alerts"): the PDFs on a source's page at its first check are kept but aren't new (`articles.found_on_first_check`); a source added with a broken link has its first check when it first finds PDFs. Claude Haiku 5.5 labels each PDF (`articles.document_kind`: allocation report, impact report, framework, SPO, new bond issue, or other), up to 2,000 a run; what's left, or failed, is labelled next run. Unlabelled PDFs are shown. A page without PDF links is also searched for PDF addresses in its own data (pages built with JavaScript). Only bond documents count as new (`watch_list_articles.counts_as_new`). A PDF with the same title, section and file name, apart from its numbers, as one already saved from that source is a re-upload (`articles.is_reupload`): shown, never new.

The logs show only totals: the repo is public, and which sources people follow is theirs.

## How the daily digest works

1. Take every user whose digest is due: Monday to Friday in their time zone, their time has passed, and none yet today. A skipped run is caught up later the same day.
2. For each watch list: the stories found since their last digest (at most 7 days back), through the keywords (`watch_list_articles`), and the failing sources.
3. Email up to 5 stories per list, each linking to its page in the app (`/lists/<list>/stories/<story>`), never to the source site. Failing sources link to the list's Sources tab. A documents list: its new bond documents (`counts_as_new`), up to 50, each with its label.
4. No new stories in any list: no email. Either way, `profiles.last_digest_at` records that today's digest is done.

## Usage analytics and admin emails

- The app sends usage to PostHog (EU, project 334525), only while someone is signed in, tied to their user id: the screens they open, the main features (sources added, stories shared, drafts sent, searches, stories saved, digest links opened, settings changed, Load more, stories filtered by source, Mark all as read), errors, and replays with typed text hidden. Nothing is kept in the browser (no cookies). Locally there's no key, so nothing is sent.
- Super admins read it in Manager → Analytics, over 1 Day, 1 Week, 1 Month, 6 Months, 1 Year or All, and download the numbers as a PDF. Features used in documents lists are their own rows (`list_kind`).
- New accounts must agree to the privacy policy at sign-up; `profiles.privacy_accepted_at` records when (empty for accounts made before v0.5.0).
- Ad blockers (e.g. Privacy Badger, uBlock Origin) block PostHog's own addresses, so their users aren't counted yet. Fix planned: PostHog's managed reverse proxy (`docs/mvp-plan.md`).
- The old usage tables (`active_days`, `usage_events`, `usage_reports`) stay with their data, but nothing writes to them since v0.5.0.
- Every hour, `admin.yml` emails `ADMIN_EMAIL` new access requests, once each (`access_requests.notified_at`).

## Install

```bash
npm ci
```

## Run the scanner (dev environment)

- Start the local Supabase (below) and follow some sources in a local watch list.
- Copy `.env.example` to `.env`, with the local secret key from `npx supabase status`.
- Point `EMAIL_*` at Mailpit (host `127.0.0.1`, port `54325`, no user or password) and `ADMIN_EMAIL` at a made-up address.
- Optional: `ANTHROPIC_API_KEY`, to label documents lists' PDFs. Without it they stay unlabelled.
- Google Chrome installed, to read pages built with JavaScript. Without it the scan logs that it didn't start, and those pages show no stories.
- `npm run scan`, then see the stories in the app and any health email in Mailpit.
- `npm test`: the scanner's, the digest's and the admin emails' tests.

## Run the daily digest (dev environment)

- Same `.env` as the scanner, plus `APP_URL=http://127.0.0.1:3000`, with `EMAIL_*` pointing at Mailpit.
- `npm run digest`: emails every local user whose digest is due. See them in Mailpit.
- To send one again today, clear `last_digest_at` on the user's profile in Studio.

## Run the admin emails (dev environment)

- Same `.env` as the scanner, with `ADMIN_EMAIL` at a made-up address and `EMAIL_*` pointing at Mailpit.
- `npm run admin`: sends new access requests. See them in Mailpit.

## Run the web app (dev environment)

1. Start the local Supabase (below).
2. `npm run dev`, then open http://127.0.0.1:3000.
3. Sign in as the local dev account: `dev@fieldgibsonmedia.com`, password `wirescout-dev` (from `supabase/seed.sql`, back after every `npx supabase db reset`; local only). It's a super admin, with ready-made data: "Regulators" (2 new stories, 2 saved) and "Wire" (120 new stories, 1 failing source).
    - Optional, to send a draft: start the magazine's local copy (`docs/modx-staging-test.md`) and the functions (below), then Settings → Channels → Add magazine with its `wirescout-test` account.

## Admin tasks (in Studio, or the cloud dashboard)

- **Super admins:** see Manager in the app's side nav. Set the first one with `update public.profiles set is_super_admin = true where email = '<address>';` (SQL Editor). After that, super admins add and remove each other in Manager → System settings → System admins. Wirescout always keeps at least one: the database refuses to remove or delete the last one.
- **Let someone sign up:** Manager → System settings → Platform access → Add, with a domain (`example.com`) or one full address. Or Table Editor → `allowed_email_domains` → Insert row, lower case.
- **Access requests:** emailed to `ADMIN_EMAIL`, listed in Table Editor → `access_requests`. Add the address in Manager → System settings → Platform access, reply by email, then set `handled_at` to now.
- **A magazine for a user:** nothing to do. Every magazine is offered to everyone; the journalist adds it with their own MODX account (Settings → Channels).
- **A leaver:** they can delete their own account (Account settings → Delete account). Otherwise it stays until you delete it: Authentication → Users → the user → Delete. Their watch lists go with it (their MODX sessions then simply expire).
- **Leave a developer out of analytics:** `update auth.users set raw_app_meta_data = raw_app_meta_data || '{"exclude_from_analytics": true}' where email = '<address>';` (SQL Editor). The app then sends nothing to PostHog for them, from their next sign-in. Their past data: PostHog → Persons → their user id → Delete person, with its events and recordings.

## Local Supabase

- Docker Desktop must be running.
- Start: `npx supabase start`. Stop: `npx supabase stop`.
- Or with the Docker app's start and stop buttons, after a one-time setup:
    1. In the repository root: `docker compose -f supabase/launcher/compose.yaml up -d --build`. It starts the local Supabase.
    2. In the Docker app, Containers → `wirescout`: stop stops the local Supabase (its data is kept), start starts it again.
    - It uses this folder's path, so run step 1 again after moving the repository, and after a change in `supabase/launcher/` or the Supabase CLI version in `package.json` (also set it in `supabase/launcher/Dockerfile`).
    - The `npx supabase` commands still work alongside it. After `npx supabase stop`, the button shows running: stop and start it to bring the Supabase back.
- Local URLs and demo keys: `npx supabase status`. Local emails (account and password emails) go to Mailpit at http://127.0.0.1:54324.
- New schema change: `npx supabase migration new <name>`, then `npx supabase db reset` to rebuild the local database.
- Edge Functions run with the local Supabase. If it was started before a function existed, run `npx supabase functions serve --env-file supabase/functions/.env`.
    - The posting functions need `MAGAZINE_SESSION_KEY` in `supabase/functions/.env` (never committed; any `openssl rand -base64 32`). `ANTHROPIC_API_KEY` is optional: without it the Send dialog uses the story's own text. `POSTHOG_PERSONAL_API_KEY` and `POSTHOG_PROJECT_ID` are optional: without them Analytics says it isn't set up (never point them at the real PostHog locally).
    - They reach the local magazine copies on their own ports (`http://host.docker.internal:8081` to `8084`, set in the seed): inside Docker the `.test` names point at the container itself. The magazine's web container must be running.

## Before a PR

```bash
npx supabase test db
npx supabase db lint
npm test
npm run type-check
npm run build
```

- Run `npx supabase db reset` first: the tests expect only the seeded dev account.
- Web app changes: click through the changed screens with `npm run dev`.
- Scanner changes: run `npm run scan` against the local Supabase, with email going to Mailpit.
