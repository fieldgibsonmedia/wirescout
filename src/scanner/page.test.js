import assert from "node:assert/strict";
import { test } from "node:test";
import { readPage } from "./page.js";

const PAGE_URL = "https://news.example.com/press";

test("finds the list of stories and leaves out the menus", () => {
  const html = `<html><body>
    <header><nav>
      <a href="/about">About the example company</a>
      <a href="/careers">Careers at the example company</a>
      <a href="/contact">Contact the example press office</a>
      <a href="/investors">Investor relations and reports</a>
    </nav></header>
    <main>
      <article class="post post-101">
        <h2><a href="/press/1">Insurer posts record first-half results</a></h2>
        <time datetime="2026-10-28T09:30:00Z">28 October 2026</time>
        <p>Gross premiums rose 12% on strong property demand in Europe.</p>
      </article>
      <article class="post post-102">
        <h2><a href="/press/2">New chief risk officer appointed today</a></h2>
        <span class="news-date">27/10/2026</span>
      </article>
      <article class="post post-103">
        <h2><a href="/press/3">Green bond issuance passes its target</a></h2>
        <p>Short.</p>
      </article>
    </main>
    <footer>
      <a href="/privacy">Privacy and cookie policy</a>
      <a href="/terms">Terms and conditions of use</a>
      <a href="/slavery">Modern slavery act statement</a>
      <a href="/accessibility">Accessibility of this website</a>
    </footer>
  </body></html>`;

  assert.deepEqual(readPage(html, PAGE_URL), [
    {
      url: "https://news.example.com/press/1",
      title: "Insurer posts record first-half results",
      summary: "Gross premiums rose 12% on strong property demand in Europe.",
      published_at: "2026-10-28T09:30:00.000Z",
    },
    {
      url: "https://news.example.com/press/2",
      title: "New chief risk officer appointed today",
      summary: null,
      published_at: "2026-10-27T00:00:00.000Z",
    },
    {
      url: "https://news.example.com/press/3",
      title: "Green bond issuance passes its target",
      summary: null,
      published_at: null,
    },
  ]);
});

test("reads cards where the whole card is the link", () => {
  const html = `<html><body><div class="list">
    <a class="card" href="/press/1"><h3>Quarterly results beat analyst forecasts</h3><span>12 October 2026</span></a>
    <a class="card" href="/press/2"><h3>New underwriting office opens in Dublin</h3><span>5 October 2026</span></a>
    <a class="card" href="/press/3"><h3>Annual report published for investors</h3><span>1 October 2026</span></a>
  </div></body></html>`;

  const stories = readPage(html, PAGE_URL);
  assert.deepEqual(
    stories.map((story) => story.title),
    ["Quarterly results beat analyst forecasts", "New underwriting office opens in Dublin", "Annual report published for investors"],
  );
  assert.ok(stories.every((story) => story.published_at?.startsWith("2026-10")));
});

test("finds nothing on a page without a list of stories", () => {
  const html = `<html><body><p>Our press office is open from 9 to 5.</p><a href="/contact">Contact the press office</a></body></html>`;
  assert.deepEqual(readPage(html, PAGE_URL), []);
});

test("reads a US page's slashed dates month first, and a UK page's day first", () => {
  const pageWith = (dates) => `<html><body><main>${dates
    .map((date, n) => `<article><h2><a href="/press/${n}">Press release number ${n} about the results</a></h2><span class="date">${date}</span></article>`)
    .join("")}</main></body></html>`;
  const datesOf = (html) => readPage(html, PAGE_URL).map((story) => story.published_at.slice(0, 10));

  // 11/30/2026 can only be month first: so 12/07/2026 is 7 December, not 12 July.
  assert.deepEqual(datesOf(pageWith(["12/07/2026", "11/30/2026", "11/17/2026"])), ["2026-12-07", "2026-11-30", "2026-11-17"]);
  // 30/11/2026 can only be day first; a page that doesn't tell is read day first, as before.
  assert.deepEqual(datesOf(pageWith(["07/12/2026", "30/11/2026", "17/11/2026"])), ["2026-12-07", "2026-11-30", "2026-11-17"]);
  assert.deepEqual(datesOf(pageWith(["07/12/2026", "06/12/2026", "05/12/2026"])), ["2026-12-07", "2026-12-06", "2026-12-05"]);
});

test("a headline leaves out the date and labels the link also holds", () => {
  // KKR: the date sits inside the link, before the headline.
  const dated = (n) =>
    `<li><a href="/news/${n}"><span class="press--date">December ${n}, 2026</span> <span>|</span> KKR announces press release number ${n}</a></li>`;
  assert.deepEqual(
    readPage(`<html><body><main><ul>${[3, 2, 1].map(dated).join("")}</ul></main></body></html>`, PAGE_URL).map((story) => [story.title, story.published_at.slice(0, 10)]),
    [["KKR announces press release number 3", "2026-12-03"], ["KKR announces press release number 2", "2026-12-02"], ["KKR announces press release number 1", "2026-12-01"]],
  );

  // Markel: the whole card is the link, with labels and a summary but no heading; its title names the headline.
  const card = (n) => `<a class="card" href="/news/${n}" title="Markel news number ${n} for the press and the brokers">
    <ul><li>News</li><li>Article</li></ul><span class="h4">Markel news number ${n} for the press and the brokers</span>
    <div>An opportunity for college students to gain real-world experience.</div></a>`;
  assert.deepEqual(
    readPage(`<html><body><main>${[1, 2, 3].map(card).join("")}</main></body></html>`, PAGE_URL).map((story) => story.title),
    [1, 2, 3].map((n) => `Markel news number ${n} for the press and the brokers`),
  );
});

// A card whose headline isn't a link: its date, headline and summary sit in plain blocks, then links that only
// say "Read More" or "Read in German", each in its own wrapper or none.
const readMoreCard = (n, day) => `<div class="result-card">
  <div class="card-body">
    <div class="card-date">December ${day}, 2026</div>
    <div class="card-heading" aria-label="Example Re appoints head of marine number ${n} &amp;amp; more">Example Re appoints head of marine number ${n} &amp; more</div>
    <div class="card-text">Example Re today announced the appointment of a new head of marine for its European business.</div>
    ${n === 1 ? "" : '<div class="link-wrap">'}<a class="more" href="/press/${n}">Read More</a>${n === 1 ? "" : "</div>"}
    <div class="link-wrap"><a class="more" href="/de/press/${n}">Read in German</a></div>
  </div>
</div>`;

test("reads cards whose only links say Read more: one story per card, with its headline, date and summary", () => {
  const html = `<html><body><main><div id="results">${[[1, 9], [2, 3], [3, 1]].map(([n, day]) => readMoreCard(n, day)).join("")}</div></main></body></html>`;
  assert.deepEqual(
    readPage(html, PAGE_URL).map((story) => ({ ...story, published_at: story.published_at?.slice(0, 10) })),
    [[1, 9], [2, 3], [3, 1]].map(([n, day]) => ({
      url: `https://news.example.com/press/${n}`,
      title: `Example Re appoints head of marine number ${n} & more`,
      summary: "Example Re today announced the appointment of a new head of marine for its European business.",
      published_at: `2026-12-0${day}`,
    })),
  );
});

test("a Read more link next to a linked headline adds nothing: the headline's link is the story", () => {
  const html = `<html><body><main>${[1, 2, 3]
    .map((n) => `<article><h2><a href="/press/${n}">Insurer press release number ${n} on results</a></h2><span class="date">${n} December 2026</span><a href="/press/${n}">Read more</a></article>`)
    .join("")}</main></body></html>`;
  assert.deepEqual(
    readPage(html, PAGE_URL).map((story) => story.title),
    [1, 2, 3].map((n) => `Insurer press release number ${n} on results`),
  );
});

test("stray Contact us and Learn more links next to ordinary text are no stories", () => {
  const html = `<html><body><main>
    <div class="block"><div>Our press office answers questions from journalists every working day.</div><a href="/contact">Contact us</a></div>
    <div class="block"><div>We insure ships, cargo and ports in more than 40 countries.</div><a href="/marine">Learn more</a></div>
  </main></body></html>`;
  assert.deepEqual(readPage(html, PAGE_URL), []);

  // A row of undated product teasers, each with Learn more, isn't a list of news either.
  const teasers = ["Marine insurance for fleets of every size", "Property cover for offices and factories", "Cyber cover for small and large businesses"];
  const row = `<html><body><main>${teasers
    .map((teaser, n) => `<div class="teaser"><div class="teaser-title">${teaser}</div><a href="/products/${n}">Learn more</a></div>`)
    .join("")}</main></body></html>`;
  assert.deepEqual(readPage(row, PAGE_URL), []);
});
