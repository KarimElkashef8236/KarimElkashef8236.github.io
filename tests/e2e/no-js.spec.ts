import { expect, test } from '@playwright/test';
import { PAGES, paragraphText } from './helpers.ts';

for (const { path, h1, paragraphs } of PAGES) {
  test(`content is complete without JavaScript (${path})`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveText(h1);
    await expect(page.locator('main p')).toHaveText(paragraphs.map(paragraphText));
    await expect(page.locator('main a')).not.toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-js', /.*/);
  });
}
