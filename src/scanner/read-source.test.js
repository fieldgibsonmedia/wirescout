import assert from "node:assert/strict";
import { test } from "node:test";
import { feedMatchesPage, readProblem, readSource, withoutBrokenLinks } from "./read-source.js";

const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

test("tells why a source couldn't be read", () => {
  assert.equal(readProblem(httpError(404)), "not_found");
  assert.equal(readProblem(httpError(410)), "not_found");
  assert.equal(readProblem(httpError(401)), "blocked");
  assert.equal(readProblem(httpError(403)), "blocked");
  assert.equal(readProblem(httpError(429)), "blocked");
  assert.equal(readProblem(httpError(500)), "unreachable");
  assert.equal(readProblem(httpError(503)), "unreachable");
});

test("a site that's down or too slow can't be reached", () => {
  const certificateError = new TypeError("fetch failed", { cause: Object.assign(new Error(), { code: "CERT_HAS_EXPIRED" }) });
  assert.equal(readProblem(certificateError), "unreachable");
  // Deno, where the check-links function runs, gives no cause.
  assert.equal(readProblem(new TypeError("error sending request: invalid peer certificate: Expired")), "unreachable");
  assert.equal(readProblem(new DOMException("The operation was aborted due to timeout", "TimeoutError")), "unreachable");
});

test("other errors have no reason", () => {
  assert.equal(readProblem(httpError(400)), null);
  assert.equal(readProblem(new Error("Something else")), null);
});

// A press page with 4 stories, naming a feed in its <head>.
const PAGE_URL = "https://www.example.com/press";
const PRESS_PAGE = `<html><head><link rel="alternate" type="application/rss+xml" href="/feed"></head><body><main>
  ${[1, 2, 3, 4].map((n) => `<article><h2><a href="/press/${n}">Press release number ${n} about the quarterly results</a></h2></article>`).join("")}
</main></body></html>`;

const feedOf = (paths) => `<rss><channel>${paths
  .map((path) => `<item><title>Story at ${path}</title><link>http://example.com${path}</link></item>`)
  .join("")}</channel></rss>`;

// Answers each address from a fixed list, like the sites would.
function withSites(sites, run) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const response = url in sites ? new Response(sites[url]) : new Response("Not found", { status: 404 });
    // A real answer carries its address (after redirects).
    return Object.defineProperty(response, "url", { value: url });
  };
  return run().finally(() => {
    globalThis.fetch = realFetch;
  });
}

test("a site-wide feed that doesn't match the page is left out: the page is read", () =>
  withSites({ [PAGE_URL]: PRESS_PAGE, "https://www.example.com/feed": feedOf(["/blog/1", "/blog/2", "/press/1"]) }, async () => {
    const result = await readSource({ url: PAGE_URL, feed_url: "https://www.example.com/feed" });
    assert.equal(result.readFrom, "page");
    assert.equal(result.feedUrl, null);
    assert.equal(result.stories.length, 4);
  }));

test("a feed that matches the page is read, links written differently or not", () =>
  withSites({ [PAGE_URL]: PRESS_PAGE, "https://www.example.com/feed": feedOf(["/press/1", "/press/2/", "/press/3"]) }, async () => {
    const result = await readSource({ url: PAGE_URL, feed_url: null });
    assert.equal(result.readFrom, "feed");
    assert.equal(result.feedUrl, "https://www.example.com/feed");
  }));

test("a feed matches when at least half of the page's top stories are in it", () => {
  const stories = (paths) => paths.map((path) => ({ url: `https://example.com${path}` }));
  assert.equal(feedMatchesPage(stories(["/a", "/b"]), stories(["/a", "/b", "/c", "/d"])), true);
  assert.equal(feedMatchesPage(stories(["/a"]), stories(["/a", "/b", "/c", "/d"])), false);
  // Only the page's top 10 count: older stories may have left the feed.
  const page = stories(["/1", "/2", "/3", "/4", "/5", "/6", "/7", "/8", "/9", "/10", "/11", "/12", "/13", "/14", "/15"]);
  assert.equal(feedMatchesPage(stories(["/1", "/2", "/3", "/4", "/5"]), page), true);
  // A page with no stories of its own takes any feed.
  assert.equal(feedMatchesPage(stories(["/a"]), []), true);
});

test("a documents source reads the PDFs on the page, never the feed it names", () =>
  withSites(
    {
      [PAGE_URL]: PRESS_PAGE.replace("</main>", '<a href="/files/green-bond-report-2025.pdf">Green bond report 2025</a></main>'),
      "https://www.example.com/feed": feedOf(["/press/1", "/press/2", "/press/3"]),
    },
    async () => {
      const result = await readSource({ url: PAGE_URL, kind: "documents", feed_url: null });
      assert.equal(result.readFrom, "page");
      assert.equal(result.feedUrl, null);
      assert.deepEqual(result.stories.map((story) => story.url), ["https://www.example.com/files/green-bond-report-2025.pdf"]);
    },
  ));

test("a bot check instead of the page counts as blocked, for news and documents", async () => {
  const radware = `<html><head><title>Radware Bot Manager Captcha</title></head><body>Please verify</body></html>`;
  const f5 = `<html><head><script>window["bobcmn"] = "1";</script><script src="/TSPD/08628e3686?type=10"></script></head><body></body></html>`;
  await withSites({ [PAGE_URL]: radware }, async () => {
    for (const kind of ["news", "documents"]) {
      const error = await readSource({ url: PAGE_URL, kind, feed_url: null }).catch((thrown) => thrown);
      assert.equal(readProblem(error), "blocked");
    }
  });
  await withSites({ [PAGE_URL]: f5 }, async () => {
    const error = await readSource({ url: PAGE_URL, kind: "documents" }).catch((thrown) => thrown);
    assert.equal(readProblem(error), "blocked");
  });
  // A page that works may carry the same script: its stories are read as usual.
  await withSites({ [PAGE_URL]: PRESS_PAGE.replace("</head>", '<script src="/TSPD/08628e3686?type=10"></script></head>') }, async () => {
    const result = await readSource({ url: PAGE_URL, feed_url: null });
    assert.equal(result.stories.length, 4);
  });
});

test("a new link the site says doesn't exist is left out; blocked or slow ones stay", async () => {
  const realFetch = globalThis.fetch;
  const answers = {
    // Gothenburg serves its PDFs only with the query after ".pdf".
    "https://goteborg.example/pricing-supplement.pdf?MOD=AJPERES": 200,
    "https://goteborg.example/pricing-supplement.pdf": 404,
    "https://issuer.example/old-report.pdf": 410,
    "https://issuer.example/members-only.pdf": 403,
  };
  globalThis.fetch = async (url) => {
    if (!(url in answers)) throw new TypeError("fetch failed");
    return new Response("%PDF", { status: answers[url] });
  };
  try {
    const stories = [...Object.keys(answers), "https://slow.example/report.pdf"].map((url) => ({ url }));
    assert.deepEqual(
      (await withoutBrokenLinks(stories)).map((story) => story.url),
      ["https://goteborg.example/pricing-supplement.pdf?MOD=AJPERES", "https://issuer.example/members-only.pdf", "https://slow.example/report.pdf"],
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

// A page built with JavaScript: empty until a browser runs it.
const EMPTY_PAGE = `<html><head><script src="/app.js"></script></head><body><div id="app"></div></body></html>`;

test("a page that's empty without a browser is read as the browser shows it", () =>
  withSites({ [PAGE_URL]: EMPTY_PAGE }, async () => {
    const renderPage = async (url) => ({ text: PRESS_PAGE, url });
    const result = await readSource({ url: PAGE_URL, feed_url: null }, undefined, renderPage);
    assert.equal(result.readFrom, "page");
    assert.equal(result.rendered, true);
    assert.equal(result.stories.length, 4);

    // Without a browser (the Edge Functions), or when it fails: no stories, as before.
    assert.equal((await readSource({ url: PAGE_URL, feed_url: null })).stories.length, 0);
    const failing = async () => {
      throw new Error("Chrome crashed");
    };
    assert.equal((await readSource({ url: PAGE_URL, feed_url: null }, undefined, failing)).stories.length, 0);
  }));

test("a page with its own stories, or a bot check, is never opened in the browser", async () => {
  let opened = 0;
  const renderPage = async (url) => {
    opened++;
    return { text: PRESS_PAGE, url };
  };
  await withSites({ [PAGE_URL]: PRESS_PAGE }, () => readSource({ url: PAGE_URL, feed_url: null }, undefined, renderPage));
  const cloudflare = `<html><head><title>Just a moment...</title></head><body></body></html>`;
  await withSites({ [PAGE_URL]: cloudflare }, async () => {
    const error = await readSource({ url: PAGE_URL, feed_url: null }, undefined, renderPage).catch((thrown) => thrown);
    assert.equal(readProblem(error), "blocked");
  });
  assert.equal(opened, 0);
});
