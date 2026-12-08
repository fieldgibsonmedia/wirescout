// A hidden Chrome, for pages that show their stories only once a browser has run their JavaScript.
// Only the hourly scanner uses it: the Edge Functions that share the scanner's code can't run a browser.
// It drives the Google Chrome already installed: GitHub's Ubuntu runner has one, and so does a developer's Mac.
import { chromium } from "playwright-core";
import { USER_AGENT } from "./read-source.js";

// How long a page may take to load and go quiet. Past it, whatever has loaded is read.
const RENDER_TIMEOUT_MS = 20_000;

// Returns { renderPage, close }. Chrome starts on the first page that needs it, so a run without such pages
// never starts it. If Chrome can't start, renderPage returns null and the scan goes on without it.
export function openBrowser() {
  let starting = null;

  async function renderPage(url) {
    starting ??= chromium.launch({ channel: "chrome", headless: true }).catch((error) => {
      console.error(`Chrome didn't start, so pages built with JavaScript weren't read: ${error.message}`);
      return null;
    });
    const browser = await starting;
    if (!browser) return null;

    const context = await browser.newContext({ userAgent: USER_AGENT });
    try {
      const page = await context.newPage();
      try {
        await page.goto(url, { waitUntil: "networkidle", timeout: RENDER_TIMEOUT_MS });
      } catch (error) {
        // A page that never goes quiet (ads, live tickers) has usually shown its stories by then.
        if (error.name !== "TimeoutError") throw error;
      }
      return { text: await page.content(), url: page.url() };
    } finally {
      await context.close();
    }
  }

  async function close() {
    const browser = await starting;
    await browser?.close();
  }

  return { renderPage, close };
}
