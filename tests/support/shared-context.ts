import { test as base, type BrowserContext } from "@playwright/test";

// Every Playwright test normally gets a fresh browser context, and with
// it an empty HTTP cache, so each test downloads the whole game again.
// A sweep of many short runs against the live site does that often
// enough that GitHub Pages starts answering "429 Too Many Requests".
//
// This test object shares one context per worker instead. The site
// sends Cache-Control: max-age=600, so after the first run the game's
// files come from the browser's cache. localStorage is shared too, so
// it is cleared before every page loads to keep runs independent.

export const test = base.extend<{}, { sharedContext: BrowserContext }>({
  sharedContext: [
    async ({ browser }, use) => {
      const context = await browser.newContext();
      await use(context);
      await context.close();
    },
    { scope: "worker" },
  ],

  page: async ({ sharedContext }, use) => {
    const page = await sharedContext.newPage();
    await page.addInitScript(() => localStorage.clear());
    await use(page);
    await page.close();
  },
});

export { expect } from "@playwright/test";
