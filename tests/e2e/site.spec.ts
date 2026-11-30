import { expect, test } from '@playwright/test';
import { focusOutline, PAGES, paragraphText, site, tabToFirstLink } from './helpers.ts';

test.describe('the site', () => {
  test('home shows the name and intro from content', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page.locator('h1')).toHaveText(site.name);
    await expect(page.locator('main p')).toHaveText(site.intro.map(paragraphText));
    await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/KarimElkashef8236',
    );
  });

  test('title and description come from content', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(site.name);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', site.description);
  });

  for (const path of ['/nope', '/projects', '/index.htm', '/nope/deeper/']) {
    test(`an unknown path (${path}) gets the 404 page with status 404`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.locator('h1')).toHaveText(site.notFound.title);
      await expect(page).toHaveTitle(`${site.notFound.title} | ${site.name}`);
    });
  }

  test('the 404 page links back home', async ({ page }) => {
    await page.goto('/nope');
    await page.getByRole('link', { name: 'Back to the home page' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('h1')).toHaveText(site.name);
  });

  test('keyboard focus is visible on links', async ({ page, browserName }) => {
    await page.goto('/');
    await tabToFirstLink(page, browserName);
    await expect(page.locator(':focus')).toHaveText('GitHub');
    const outline = await focusOutline(page);
    expect(outline.visible).toBe(true);
    expect(outline.style).not.toBe('none');
    expect(outline.width).toBeGreaterThan(0);
  });

  test('the document is marked when JS runs', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-js', 'on');
  });

  test.describe('zoomed to 200%', () => {
    // 1280 CSS px at 200% zoom is a 640 px wide viewport at twice the pixel density
    test.use({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 });

    for (const { path, h1 } of PAGES) {
      test(`text stays on screen (${path})`, async ({ page }) => {
        await page.goto(path);
        await expect(page.locator('h1')).toHaveText(h1);
        const overflow = await page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          const out = [...document.querySelectorAll('h1, p')].filter((el) => {
            const box = el.getBoundingClientRect();
            return box.left < 0 || box.right > width;
          });
          return { scroll: document.documentElement.scrollWidth - width, out: out.length };
        });
        expect(overflow).toEqual({ scroll: 0, out: 0 });
      });
    }
  });
});
