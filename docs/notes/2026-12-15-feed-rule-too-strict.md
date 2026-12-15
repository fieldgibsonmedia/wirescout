# Note for the next session: the feed rule is too strict (v0.7.14)

From Opus, 2026-12-15, for Fable to plan. Fable plans only: it reads files and writes the plan, never edits, builds, tests, commits or pushes. Opus builds it after Ken says "approve".

Read first: `CLAUDE.md`, `docs/progress.md` (top entries), `docs/known-issues.md` ("Stories titled $name", "A guessed or linked feed can hold more than the page"), `src/scanner/read-source.js` (`readFromPage`, `feedMatchesPage`). Branch: `next-update`.

## Ken's rules for this job

- Fix the kind of problem, never the one source. Nothing in the code may name or special-case a site.
- For a bug, say two things first: here's the problem, here's how we fix it.

## Where things stand

- v0.7.13 (PR #37) is live since 2026-12-15 11:29 UTC. With no stories on the page, a feed is used only if the page links to at least half of its top 10 stories (`feedMatchesPage`, `pageLinks`).
- First live scan (12:17 UTC), against the run before (11:17, old code), 290 sources both times:
    - working: 206 → 194
    - read with the browser: 13 → 17
    - no stories: 84 → 96
    - new stories: 15 → 154 (a one-off: pages that switched from feed to page have new links)
    - no health email
- Ken listed the 9 sources that found stories in the last 7 days but none now (cloud SQL Editor). Opus read each public page with the old and the new code:
    - Rightly refused: `bhspecialty.com/press-releases/` (feed `/feed/` holds 2023–24 site pages, 0 of 10 linked); `mandgplc.com/news-and-media` and `.../press-releases/mandg-plc` (redirect to `group.mandg.com`; feed `/rss` holds one 2027 calendar entry on another host).
    - Wrongly refused, the bug: `sapiens.com/newsroom/` (its own feed `/newsroom/feed/`, 1 of 10 linked, all 10 under `/newsroom/`); `presse.macif.fr/` (its own feed `/feed`, 4 of 10 linked, all 10 on that press site).
    - Borderline: `icgn.org/news/` (the site-wide `/feed/`: news plus consultation responses at the site root, 4 of 10 linked).
    - Not from this change: `itpn.global/news-events/` (reads fine now), `partnerre.com/news/` (times out), `schroders.com/en/media-relations/` (no stories with the old code either).
    - `readPage` finds no stories on any of these 6 pages, rendered or not.

## The bug

The feed rule is too strict for a press section's own feed when its page shows only a few of the feed's stories. Sapiens and Macif show "No stories found" in the Sources tab and the digest until this is fixed. Their old stories stay.

## The fix Opus tested (plan it, or something better)

With no stories on the page, a feed story also counts as matching when its link sits under the page's own address: same host (www. or not), and its path starts with the page's path. Use the final address after redirects; the page itself doesn't count. Half of the top 10 must match, as now.

On the 7 pages above: Sapiens and Macif accepted; AXA (`/press-releases/rss`, stories under `/fast-fast-forward/`), BHSI, M&G, Capgemini (`/feed/`, stories under `/insights/`) and ICGN still refused.

A scan that finds no stories clears the source's `feed_url`. That's fine here: Sapiens' `feed` and Macif's `/feed` are among the guessed feeds, so they're tried again every hour.

## For the plan to decide

- A source at a site's home page (`presse.macif.fr/`) then accepts any feed on that host. The source is the whole site, so that seems right: say so or not.
- ICGN stays refused: say whether that's fine.
- Tests: a guessed feed accepted because its stories sit under the page's path though few are linked; one refused whose stories sit elsewhere on the same host; a page at the site's root. Every existing test still passes.
- Check again on the public pages above (old code vs new, with the hidden Chrome).

## Also in this update

- Version 0.7.14 and release notes (`src/app/lib/releaseNotes.ts`), in a journalist's words.
- Docs: `project.md` "How a scan works" step 2.4; `known-issues.md` (the $name entry: this follow-up); `progress.md`.
- Run everything under "Before a PR" in `docs/project.md`.
- Live impact: the hourly scanner and the Edge Functions `check-links` and `scan-new-sources`. Ken redeploys both before the merge (`npx supabase functions deploy check-links`, then `scan-new-sources`, repository root, on `next-update`). No schema change, nothing to delete.

Show Ken the plan in a few lines, and end with: Say "approve" to start building (in an Opus session).
