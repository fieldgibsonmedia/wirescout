import { readDocuments } from "./documents.js";
import { findFeedLinks, readFeed } from "./feed.js";
import { pageLinks, readPage } from "./page.js";

const TIMEOUT_MS = 20_000;

// A browser's User-Agent: some sites turn away anything else.
export const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

// A bot check shown instead of the page, though the site answered 200: Radware (CDP), F5 (TAQA's /TSPD/),
// Cloudflare, Imperva, DataDome. Only looked for when a page shows nothing: F5 also adds /TSPD/ to pages that work.
const BOT_CHECK =
  /validate\.perfdrive\.com|<title>\s*(Radware Bot Manager|Just a moment\.\.\.|Attention Required! \| Cloudflare)|\/TSPD\/|_Incapsula_Resource|captcha-delivery\.com/i;

// Common feed addresses, tried only when the page itself shows no stories (e.g. it's built with JavaScript).
const GUESSED_FEEDS = ["feed", "rss", "/feed", "/rss"];

// Reads a source's stories: from its feed when it has one that matches the page, else from the page itself.
// A feed matches when the page shows its stories (feedMatchesPage): a guessed or linked feed can hold another part of the site.
// Returns { stories, readFrom: "feed" | "page" | null, feedUrl, rendered }. Throws if the page can't be fetched.
// signal (optional) stops every fetch at once, e.g. when a link check runs out of time.
// renderPage (optional, the hourly scanner's hidden Chrome, browser.js) reads a page that's empty without a browser.
export async function readSource(source, signal, renderPage) {
  // A documents list's source: the PDFs on the page, never a feed.
  if (source.kind === "documents") {
    const page = await fetchText(source.url, signal);
    const stories = readDocuments(page.text, page.url);
    if (!stories.length) throwIfBotCheck(page);
    return { stories, readFrom: "page", feedUrl: null };
  }

  // The address is itself a feed: nothing to compare it with.
  if (source.feed_url === source.url) {
    const stories = await tryFeed(source.feed_url, signal);
    if (stories) return { stories, readFrom: "feed", feedUrl: source.feed_url };
  }

  const page = await fetchText(source.url, signal);

  const ownFeed = readFeed(page.text, page.url);
  if (ownFeed?.length) return { stories: ownFeed, readFrom: "feed", feedUrl: source.url };

  // When the page shows no stories (e.g. it's built with JavaScript): the feed found last time, then a guess.
  // "feed" is next to the page (news/feed), "/feed" at the site's root. A trailing slash makes the first kind work.
  const base = page.url.endsWith("/") ? page.url : page.url + "/";
  const otherFeeds = [source.feed_url, ...GUESSED_FEEDS.map((guess) => new URL(guess, base).toString())];
  // Each feed is fetched once, though it can be compared with the page and then with the page in the browser.
  const feeds = new Map();
  const feedStories = (feedUrl) => {
    if (!feeds.has(feedUrl)) feeds.set(feedUrl, tryFeed(feedUrl, signal));
    return feeds.get(feedUrl);
  };

  const read = await readFromPage(page, otherFeeds, feedStories);
  if (read) return read;

  throwIfBotCheck(page);

  // Last, the page as a browser shows it: some build their story list with JavaScript, or out of other tags
  // than links. Never for a bot check (above): a site that turns Wirescout away stays "blocked".
  if (renderPage) {
    const rendered = await renderPage(page.url).catch(() => null);
    const readRendered = rendered && (await readFromPage(rendered, otherFeeds, feedStories));
    if (readRendered) return { ...readRendered, rendered: true };
  }

  return { stories: [], readFrom: null, feedUrl: null };
}

// The page's stories, or a feed that matches the page, or null. A feed the page names can be the whole site's
// (blog posts next to press releases): checked every time. otherFeeds are tried only when the page shows no stories.
async function readFromPage(page, otherFeeds, feedStories) {
  const pageStories = readPage(page.text, page.url);
  const links = pageStories.length ? [] : pageLinks(page.text, page.url);
  const feedUrls = [...findFeedLinks(page.text, page.url), ...(pageStories.length ? [] : otherFeeds)];
  for (const feedUrl of new Set(feedUrls.filter(Boolean))) {
    const stories = await feedStories(feedUrl);
    if (stories && feedMatchesPage(stories, pageStories, links)) return { stories, readFrom: "feed", feedUrl };
  }
  return pageStories.length ? { stories: pageStories, readFrom: "page", feedUrl: null } : null;
}

// A page that's a bot check counts as the site turning Wirescout away (readProblem: "blocked"), not as a page without
// stories.
function throwIfBotCheck(page) {
  if (BOT_CHECK.test(page.url) || BOT_CHECK.test(page.text)) {
    throw Object.assign(new Error("Bot check"), { status: 403 });
  }
}

// A feed matches the page when at least half of the page's top stories are in it. A page that shows no stories
// of its own must link to at least half of the feed's top stories (pageLinks): else the feed is another part
// of the site, or junk.
const STORIES_COMPARED = 10;

export function feedMatchesPage(feedStories, pageStories, pageLinks = []) {
  if (pageStories.length === 0) return halfIn(feedStories, pageLinks);
  return halfIn(pageStories, feedStories.map((story) => story.url));
}

// Whether at least half of the top stories' links are among the links.
function halfIn(stories, links) {
  const linked = new Set(links.map(sameLink));
  const compared = stories.slice(0, STORIES_COMPARED);
  return compared.filter((story) => linked.has(sameLink(story.url))).length * 2 >= compared.length;
}

// Feeds and pages often write the same link differently: http or https, www. or not, a trailing slash,
// tracking after the "?" (BBC's feed adds ?at_medium=RSS). On a site that tells stories apart only by
// the "?" part, every link looks alike and the feed is kept, as before.
function sameLink(url) {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/$/, "");
}

// Links opened at the same time while checking a source's new stories, and how long each may take.
const LINK_CHECKS_PARALLEL = 8;
const LINK_TIMEOUT_MS = 5_000;

// The stories whose link opens, in the same order: a link the site says doesn't exist (404, 410) is left out.
// A site that blocks the check or is slow still counts: the page itself links to it.
export async function withoutBrokenLinks(stories) {
  const opens = [];
  let next = 0;
  async function worker() {
    while (next < stories.length) {
      const index = next++;
      opens[index] = await linkOpens(stories[index].url);
    }
  }
  await Promise.all(Array.from({ length: LINK_CHECKS_PARALLEL }, worker));
  return stories.filter((_, index) => opens[index]);
}

async function linkOpens(url) {
  try {
    const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(LINK_TIMEOUT_MS) });
    // Only the answer matters: a PDF isn't downloaded.
    await response.body?.cancel();
    return ![404, 410].includes(response.status);
  } catch {
    return true;
  }
}

// Why a source couldn't be read, from the error readSource threw, for the app to show:
// "not_found", "blocked", "unreachable", or null for anything else.
export function readProblem(error) {
  if ([404, 410].includes(error.status)) return "not_found";
  if ([401, 403, 429].includes(error.status)) return "blocked";
  // fetch fails with a TypeError on connection and certificate errors (Node and Deno alike),
  // and with a TimeoutError when the site is too slow.
  if (error.status >= 500 || error instanceof TypeError || error.name === "TimeoutError") return "unreachable";
  return null;
}

// The feed's stories, or null if it can't be fetched, isn't a feed, or is empty.
async function tryFeed(feedUrl, signal) {
  try {
    const feed = await fetchText(feedUrl, signal);
    const stories = readFeed(feed.text, feed.url);
    return stories?.length ? stories : null;
  } catch {
    return null;
  }
}

// The text and final address (after redirects), which relative links are read against.
async function fetchText(url, signal) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
  return { text: await response.text(), url: response.url };
}
