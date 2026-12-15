# Known issues

Bugs found while working on something else. One entry each: date, what, where, how to see it.

## 2026-10-30: GitHub starts scheduled runs late

- The scanner, set for :17, ran at 09:58 and 10:54 UTC on 2026-10-30: about 40 minutes late. The digest's first scheduled run (11:19) didn't happen at all after the merge; Ken started it by hand.
- So a digest can arrive 30–60 minutes after the chosen time.
- 2026-11-03: the digest, set for every 15 minutes, ran only about once an hour on 2–3 November (35 runs in 35 hours). If that's too late, a more punctual trigger (an outside scheduler starting the workflow) is an option.
- 2026-11-05: the digest ran at 11:20 and then 12:29 UTC (4 runs skipped): Ken's 11:30 digest arrived an hour late.
- Fix built and postponed (2026-11-05): the database starts the digest itself, on branch `digest-on-time` (`docs/mvp-plan.md`, "Daily digest on time").
- Fixed in v0.7.12, live since 2026-12-10: the database starts all three jobs (`docs/mvp-plan.md`, "Scheduled jobs on time"). First on-time runs: scanner 11:17:01 UTC, digest 11:20:01. GitHub's own schedule stays as the backup.
- 2026-12-08: much worse since 28 November, around midday UTC. The scanner went from about 20 runs a day to 1–3, the digest to 1–4 (of 96), the admin emails to 1–3. The runs that start take about a minute and pass. GitHub just doesn't start the rest; the workflows are active and nothing was pushed then.
- See it: GitHub → Actions → a workflow's runs, against its cron times.

## 2026-12-15: Stories titled "$name" from a feed that isn't the page's

- Reported by a journalist: a watch list showed many stories titled "$name" from axaxl.com.
- Cause: the scanner couldn't read the press page (headlines in plain blocks, links that only say "Read More"), so it took the guessed feed `/press-releases/rss` unchecked. That feed holds other articles, 31 of its 50 titled `$name`.
- Fixed in v0.7.13 (2026-12-15, live once released), for any site: "Read more" cards are read (`readMoreCard`, `src/scanner/page.js`); with no stories on the page, a feed counts only if the page links to its stories (`feedMatchesPage`, `src/scanner/read-source.js`); a headline on 3 or more links is no headline (`uniqueStories`, `src/scanner/story.js`).
- The saved "$name" stories stay until Ken deletes them (`docs/progress.md`). The real articles saved from that feed stay as old stories.
- See it: `readSource` on `https://axaxl.com/press-releases` before v0.7.13 returns the feed.

## 2026-12-08: US dates (MM/DD/YYYY) are read as UK dates

- Fixed in v0.7.10 (2026-12-08, live once released): a page with a date that can only be month first (11/30/2026) has all its slashed dates read month first, and an impossible date is no date (`writesMonthFirst`, `src/scanner/story.js`).

- `parseDate` (`src/scanner/story.js`) reads every `12/07/2026` as day/month. US sites write month/day: 7 December becomes 12 July, and `11/18/2026` (no month 18) rolls over into 2027.
- Found on `ir.ares.com` (rendered in a browser): stories dated 2027 and 2028. Today the scanner can't read that page at all (built with JavaScript), so no wrong dates are saved from it yet.
- See it: `parseDate("11/18/2026")` returns a date in 2027.

## 2026-12-08: Some headlines carry the card's other text

- When the whole card is one link and has no heading, the headline is the link's whole text: KKR's read "December 3, 2026 | KKR Announces New Managing Directors", Markel's news page "News Article Markel's summer internship program An opportunity for…".
- Where: `findTitle`, `src/scanner/page.js`.
- Fixed in v0.7.11 (2026-12-08, live once released): a link without a heading takes its `title` when the card shows it, else its text without the date (`linkHeadline`). Stories saved before keep their headline.
- See it: `media.kkr.com` or `markel.com/about-us/news-and-press` read with the hidden Chrome (v0.7.10).

## 2026-11-05: The daily digest lands in Outlook's Junk folder

- Ken's digest (Outlook, 2026-11-05) went to Junk, although SPF, DKIM and DMARC all passed (`Authentication-Results`: `dmarc=pass`, `compauth=pass`). Brevo and the `wirescout.app` DNS records are set up right.
- Cause, most likely: `wirescout.app` is a few days old and has sent few emails, so Microsoft's filter trusts it little. It improves as people mark it "Not junk".
- For now (Ken, 2026-11-05): each person marks it "Not junk" and "Always trust email from…".
- Better, for everyone at once: the company's Microsoft 365 admin allows `wirescout.app` as a sender. Open: who runs it, and whether the other allowed domains use the same system.
- See it: the digest's headers in Outlook (File → Properties), lines `Authentication-Results` and `X-MS-Exchange-Organization-SCL`.

## 2026-10-29: 10 of the 23 old sources can't be read without a browser

- Munich Re, Lloyd's, Hannover Re, Bank of England, Gallagher Re, Zurich, AIG (global), Tokio Marine, BaFin, Geneva Association: their pages build the story list with JavaScript, or turn away anything that isn't a browser. (Count from 2026-10-29; BaFin and Munich Re have stories only in menus.)
- The scanner shows them as "No stories found" and the health email lists them on their first check.
- Waiting on the AI fallback decision (`docs/mvp-plan.md`, "Scanning without selectors"), once we know how many sources journalists add fail.
- Count on live, 2026-11-05: none of the sources in watch lists shows "No stories found"; 8 of 71 are blocked. The browser fix is shelved (`docs/mvp-plan.md`, "Pages built with JavaScript").
- Fixed in v0.7.10 (2026-12-08, live once released) for pages built with JavaScript: the hourly scan opens them in a hidden Chrome. Sites that turn away robots stay blocked.

## 2026-10-29: A guessed or linked feed can hold more than the page

- Fixed on 2026-11-05 when the page shows its own stories: a feed it names is used only if it matches them (`feedMatchesPage`, `src/scanner/read-source.js`).
- Still open when the scanner can't read the page's own stories (e.g. built with JavaScript): any feed the page names, or a guessed `/feed`, is used, and can hold more than the page. Capgemini (`/news/press-releases/`) still reads the site-wide `/feed/` (checked 2026-11-05; why not checked).
- Fixed in v0.7.13 (2026-12-15, live once released) for pages without stories too: a feed counts only if the page, or the page in the hidden Chrome, links to at least half of its top 10 stories. Retested 2026-12-15: Capgemini refuses `/feed/` and reads its 10 press releases in the hidden Chrome (hourly scan only; the link check in the app finds none).
- See it: the source's `feed_url` in Table Editor → `sources`.

## 2026-10-29: An email change isn't checked against the allowed list

- The sign-up check (`hook_before_user_created`) only runs when an account is created.
- A signed-in user can change their email to any address in Account settings, after confirming from both addresses.
- Low risk for an internal tool: they already had an allowed email.
- Fixed in v0.6.2 (2026-11-05, live once released): the database refuses the change, and Account settings says why (`docs/mvp-plan.md`, "Email change must pass the allowed list").
