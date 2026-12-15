import * as cheerio from "cheerio";
import { cleanLink, cleanText, clipSummary, isDateOnly, parseDate, uniqueStories, writesMonthFirst } from "./story.js";

// A list needs at least this many stories, so a few stray links aren't taken for one.
const MIN_STORIES = 3;
const MIN_AVERAGE_TITLE_LENGTH = 35;

// A link that only points to the story next to it: "Read more", "Learn more", "Read in German", "View details".
const READ_MORE = /^(read|learn|see|view|find out|discover|continue|more|details|full)\b/i;
const READ_MORE_MAX_WORDS = 4;

// The stories on a news page, found without selectors: the biggest group of links that
// sit in the same kind of block and read like headlines.
export function readPage(html, pageUrl) {
  const $ = cheerio.load(html);
  const pageLink = cleanLink(pageUrl);
  const groups = new Map();
  const readMoreLinks = [];

  $("a[href]").each((_, anchor) => {
    const $anchor = $(anchor);
    if (isSiteMenu($anchor)) return;

    const url = cleanLink($anchor.attr("href"), pageUrl);
    if (!url || url === pageLink) return;

    const title = findTitle($, $anchor);
    if (looksLikeHeadline(title)) return addTo(groups, blockKind($, anchor), { anchor, url, title });

    const card = isReadMore(cleanText($anchor.text())) && readMoreCard($, $anchor);
    if (card) readMoreLinks.push({ anchor, url, ...card });
  });

  // The cards' kind groups them, not the links': a card's links can sit in different wrappers.
  const cardGroups = new Map();
  for (const link of oneLinkPerCard($, readMoreLinks)) addTo(cardGroups, blockKind($, link.card), link);

  // Each text apart: the page's text() runs neighbouring blocks together ("2026" + "11/30/2026").
  const texts = $("body *:not(script, style)").contents().toArray().filter((node) => node.type === "text");
  const monthFirst = writesMonthFirst(texts.map((node) => node.data).join(" "));
  const read = (group) => uniqueStories(readStories($, group, monthFirst));
  // A list of "Read more" cards must be dated, so a row of teasers ("Learn more" about a product) isn't news.
  const lists = [
    ...[...groups.values()].map(read).filter(isStoryList),
    ...[...cardGroups.values()].map(read).filter((stories) => isStoryList(stories) && datedShare(stories) >= 0.5),
  ];
  lists.sort((a, b) => listScore(b) - listScore(a));
  return lists[0] ?? [];
}

function addTo(groups, key, link) {
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(link);
}

function readStories($, group, monthFirst) {
  const urlOf = new Map(group.map((link) => [link.anchor, link.url]));
  return group.map(({ anchor, url, title, summary }) => {
    const block = storyBlock($, anchor, urlOf);
    return {
      url,
      title,
      summary: findSummary($, block, title) ?? clipSummary(summary),
      published_at: findDate($, block, title, monthFirst),
    };
  });
}

function isReadMore(text) {
  return READ_MORE.test(text) && text.split(" ").length <= READ_MORE_MAX_WORDS;
}

// A "Read more" link's card: the smallest block around it that shows a headline which isn't a link.
// Its headline is its first heading, else its first text-only element that reads like one and isn't a date
// (the card's visible text: an aria-label can be escaped twice, "&amp;amp;"). The next long one is its summary.
function readMoreCard($, $anchor) {
  for (let card = $anchor.parent(); card.length && !card.is("body"); card = card.parent()) {
    const heading = card.find("h1, h2, h3, h4, h5, h6, [role=heading]").first();
    if (heading.length) {
      // A headline that's a link is a story of its own, found through that link.
      const isLink = heading.closest("a").length || heading.find("a").length;
      return isLink ? null : cardHeadline(card, [heading.text()]);
    }

    const texts = card
      .find("*")
      .toArray()
      .filter((element) => element.children.every((child) => child.type === "text") && !$(element).is("a, p, time, script, style"))
      .filter((element) => !$(element).closest("a").length)
      .map((element) => cleanText($(element).text()))
      .filter((text) => looksLikeHeadline(text) && !isDateOnly(text));
    if (texts.length) return cardHeadline(card, texts);
  }
  return null;
}

function cardHeadline(card, [title, ...rest]) {
  const headline = cleanText(title);
  if (!looksLikeHeadline(headline)) return null;
  return { card: card[0], title: headline, summary: rest.find((text) => text.length >= 40) ?? null };
}

// One story per card: its first link ("Read more", then "Read in German"). A card that holds another card
// is the list around them, reached from a card without a headline: it's left out.
function oneLinkPerCard($, links) {
  const cards = new Set(links.map((link) => link.card));
  return links.filter(
    (link, index) =>
      links.findIndex((other) => other.card === link.card) === index &&
      ![...cards].some((card) => card !== link.card && $.contains(link.card, card)),
  );
}

// Every link on the page, menus too: a feed whose stories the page links to belongs to it (read-source.js).
export function pageLinks(html, pageUrl) {
  const $ = cheerio.load(html);
  return $("a[href]")
    .map((_, anchor) => cleanLink($(anchor).attr("href"), pageUrl))
    .get()
    .filter(Boolean);
}

// Menus have short labels ("About us", "Media relations statements"): headlines are longer.
function isStoryList(stories) {
  return stories.length >= MIN_STORIES && averageTitleLength(stories) >= MIN_AVERAGE_TITLE_LENGTH;
}

// The page's story list is the one with the most, longest and dated headlines.
function listScore(stories) {
  return stories.length * averageTitleLength(stories) * (1 + datedShare(stories));
}

function datedShare(stories) {
  return stories.filter((story) => story.published_at).length / stories.length;
}

function averageTitleLength(stories) {
  return stories.reduce((total, story) => total + story.title.length, 0) / stories.length;
}

// Links in the site's menus, sidebars, header and footer aren't stories.
export function isSiteMenu($anchor) {
  if ($anchor.closest("nav, [role=navigation], aside").length) return true;
  const headerOrFooter = $anchor.closest("header, footer");
  return headerOrFooter.length > 0 && headerOrFooter.closest("main, article").length === 0;
}

// When the whole card is the link, its headline is its longest heading: a shorter one is often a label ("Opinion").
function findTitle($, $anchor) {
  const headings = $anchor
    .find("h1, h2, h3, h4, h5, h6")
    .toArray()
    .map((heading) => cleanText($(heading).text()));
  return headings.sort((a, b) => b.length - a.length)[0] || linkHeadline($anchor);
}

// Without a heading, the link's text can hold more than the headline: labels and a summary ("News Article
// Markel's summer…"), or the date ("December 3, 2026 | KKR Announces…"). Its title, when the card shows it,
// is the headline; else its text without the date and the separator next to it.
function linkHeadline($anchor) {
  const text = cleanText($anchor.text());
  const title = cleanText($anchor.attr("title"));
  if (looksLikeHeadline(title) && text.includes(title)) return title;

  const undated = $anchor.clone();
  undated.find('time, [class*="date" i]').remove();
  const headline = cleanText(undated.text()).replace(/^[|•·–—-]\s*|\s*[|•·–—-]$/g, "");
  return looksLikeHeadline(headline) ? headline : text;
}

function looksLikeHeadline(text) {
  return text.split(" ").length >= 3 && text.length >= 15 && text.length <= 250;
}

// The chain of tags and classes from the link up to <body>: links in the same list share it.
// Classes with numbers (post-1234) and odd/even/first/last differ per story, so they're left out.
function blockKind($, anchor) {
  return [anchor, ...$(anchor).parents().toArray()]
    .map((element) => {
      const classes = ($(element).attr("class") ?? "")
        .split(/\s+/)
        .filter((name) => name && !/\d/.test(name) && !/^(odd|even|first|last)$/i.test(name))
        .sort();
      return [element.tagName, ...classes].join(".");
    })
    .join(" < ");
}

// The story's block: the biggest element around its link that holds no other story.
function storyBlock($, anchor, urlOf) {
  const ownUrl = urlOf.get(anchor);
  let block = $(anchor);
  for (let parent = block.parent(); parent.length && !parent.is("body"); parent = parent.parent()) {
    const holdsAnotherStory = parent
      .find("a")
      .toArray()
      .some((other) => urlOf.has(other) && urlOf.get(other) !== ownUrl);
    if (holdsAnotherStory) break;
    block = parent;
  }
  return block;
}

function findDate($, block, title, monthFirst) {
  const time = block.find("time").first();
  const datetime = time.attr("datetime");
  if (datetime && !isNaN(new Date(datetime).getTime())) return new Date(datetime).toISOString();

  const dateText = time.text() || block.find('[class*="date" i]').first().text();
  // Without a marked date, look in the block's text, leaving out the headline: "Results for 30 June" isn't the date.
  return parseDate(dateText, monthFirst) ?? parseDate(cleanText(block.text()).replace(title, ""));
}

function findSummary($, block, title) {
  const paragraph = block
    .find("p")
    .toArray()
    .map((element) => cleanText($(element).text()))
    .find((text) => text.length >= 40 && text !== title);
  return clipSummary(paragraph);
}
