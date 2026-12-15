import * as chrono from "chrono-node";

// Stories kept per source and check: the newest ones on its feed or page.
export const MAX_STORIES = 50;

const MAX_SUMMARY_LENGTH = 300;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// The story's full web address, without the #part and utm_ tracking, so the same story isn't saved twice.
// Returns null for anything that isn't a web page (mailto:, javascript:, …).
export function cleanLink(href, baseUrl) {
  if (!href || !URL.canParse(href.trim(), baseUrl)) return null;
  const url = new URL(href.trim(), baseUrl);
  if (!["http:", "https:"].includes(url.protocol)) return null;

  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (key.startsWith("utm_")) url.searchParams.delete(key);
  }
  return url.toString();
}

export function cleanText(text) {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

// Long summaries are cut at a word, so the watch list stays easy to scan.
export function clipSummary(text) {
  const summary = cleanText(text);
  if (!summary) return null;
  if (summary.length <= MAX_SUMMARY_LENGTH) return summary;
  return summary.slice(0, MAX_SUMMARY_LENGTH).replace(/\s+\S*$/, "") + "…";
}

// A date written with slashes: 27/10/2026 (day first, UK) or 10/27/2026 (month first, US).
const SLASHED_DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;

// Whether a page writes its slashed dates month first: one of them can only be read that way (11/30/2026),
// and none can only be read day first (30/11/2026). Pages that don't tell are read day first, as before.
export function writesMonthFirst(text) {
  const dates = [...text.matchAll(SLASHED_DATE)].map(([, first, second]) => [Number(first), Number(second)]);
  return dates.some(([first, second]) => second > 12 && first <= 12) && !dates.some(([first]) => first > 12);
}

// A date written on a page, as an ISO string, or null if there's none.
// monthFirst: the page writes slashed dates month first (writesMonthFirst).
export function parseDate(text, monthFirst = false) {
  const clean = cleanText(text);
  if (!clean) return null;

  // A slashed date on its own: chrono would always read it month first.
  const slashed = clean.match(new RegExp(`^${SLASHED_DATE.source}$`));
  if (slashed) {
    const [first, second, year] = slashed.slice(1).map(Number);
    const [day, month] = monthFirst ? [second, first] : [first, second];
    const date = new Date(Date.UTC(year, month - 1, day));
    // An impossible date (month 30) would roll over into another year: it's no date.
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString() : null;
  }

  // Strict: only full dates, so "Q3" or "Monday" in a headline isn't taken for one.
  // A date in the future is an event's date, not the story's.
  const parsed = chrono.strict.parseDate(clean);
  return parsed && parsed <= Date.now() + ONE_DAY_MS ? parsed.toISOString() : null;
}

// Whether the text is only a date ("December 9, 2026", "Published 9 Dec 2026"), not a headline that names one.
export function isDateOnly(text) {
  const clean = cleanText(text);
  const [found] = chrono.strict.parse(clean);
  return Boolean(found) && clean.replace(found.text, "").split(" ").filter(Boolean).length <= 1;
}

// A title on this many different links is no headline ("$name", "Untitled", "Read more"): all of them are left out.
const REPEATED_TITLE_LINKS = 3;

// Keeps the first story for each link, up to MAX_STORIES.
export function uniqueStories(stories) {
  const repeated = repeatedTitles(stories);
  const seen = new Set();
  return stories
    .filter((story) => {
      if (!story.url || !story.title || seen.has(story.url) || repeated.has(story.title)) return false;
      seen.add(story.url);
      return true;
    })
    .slice(0, MAX_STORIES)
    .map((story) => (repeatsTitle(story) ? { ...story, summary: null } : story));
}

function repeatedTitles(stories) {
  const linksOf = new Map();
  for (const { url, title } of stories) {
    if (!linksOf.has(title)) linksOf.set(title, new Set());
    linksOf.get(title).add(url);
  }
  return new Set([...linksOf].filter(([, links]) => links.size >= REPEATED_TITLE_LINKS).map(([title]) => title));
}

// Some sites use the headline (or its start, cut with "…") as the summary: that adds nothing.
function repeatsTitle({ title, summary }) {
  const core = (text) => text.replace(/[\s.…?!:]+$/, "").toLowerCase();
  return summary !== null && core(title).startsWith(core(summary));
}
