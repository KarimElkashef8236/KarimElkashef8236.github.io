import { expect, test } from '@playwright/test';
import { focusOutline, PAGES, tabToFirstLink } from './helpers.ts';

// Layout checks at every width the site is reviewed at, plus 320 px for WCAG reflow, in each
// color scheme, with reduced motion on and off. Each width's full-page capture is attached to
// the report for a human look; nothing is compared pixel by pixel and no image goes into git.
const WIDTHS = [320, 390, 768, 1280, 1440];

for (const { path, h1 } of PAGES) {
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const reducedMotion of ['reduce', 'no-preference'] as const) {
      test(`${path} lays out at every width (${colorScheme}, motion ${reducedMotion})`, async ({
        page,
      }, testInfo) => {
        await page.emulateMedia({ colorScheme, reducedMotion });
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(path);
          await expect(page.locator('h1')).toHaveText(h1);

          const layout = await page.evaluate(() => {
            const viewport = document.documentElement.clientWidth;
            const offscreen = [...document.querySelectorAll('h1, p, a')].filter((el) => {
              const box = el.getBoundingClientRect();
              return box.left < 0 || box.right > viewport;
            });
            return {
              horizontalScroll: document.documentElement.scrollWidth > viewport,
              offscreen: offscreen.length,
              animations: document.getAnimations().length,
            };
          });
          expect(layout.horizontalScroll, `${String(width)} px scrolls sideways`).toBe(false);
          expect(layout.offscreen, `${String(width)} px pushes text off screen`).toBe(0);
          if (reducedMotion === 'reduce')
            expect(layout.animations, 'animations run under reduced motion').toBe(0);

          await testInfo.attach(
            `${path === '/' ? 'home' : '404'}-${colorScheme}-${reducedMotion}-${String(width)}.png`,
            {
              body: await page.screenshot({ fullPage: true }),
              contentType: 'image/png',
            },
          );
        }
      });
    }

    test(`${path} shows a focus outline (${colorScheme})`, async ({ page, browserName }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      await tabToFirstLink(page, browserName);
      const outline = await focusOutline(page);
      expect(outline.visible).toBe(true);
      expect(outline.style).not.toBe('none');
      expect(outline.width).toBeGreaterThan(0);
    });
  }
}
