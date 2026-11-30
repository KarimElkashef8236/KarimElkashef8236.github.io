import { expect, test } from '@playwright/test';
import { SITE_CSP } from '../../src/controllers/site/csp.ts';
import { PAGES, watchProblems } from './helpers.ts';

test.describe('security', () => {
  for (const { path, status } of PAGES) {
    test(`no CSP violations, errors or warnings (${path})`, async ({ page }) => {
      const problems = await watchProblems(page);
      const response = await page.goto(path);
      expect(response?.status()).toBe(status);
      await page.waitForLoadState('load');
      expect(await problems()).toEqual([]);
    });

    test(`every request stays on the origin (${path})`, async ({ page, baseURL }) => {
      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      await page.goto(path);
      await page.waitForLoadState('load');
      const origin = new URL(baseURL ?? '').origin;
      expect(requests.length).toBeGreaterThan(1);
      expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
    });

    test(`the CSP meta is the second element in head (${path})`, async ({ page }) => {
      await page.goto(path);
      const head = await page.evaluate(() =>
        [...document.head.children].slice(0, 3).map((el) => ({
          tag: el.tagName.toLowerCase(),
          charset: el.getAttribute('charset'),
          httpEquiv: el.getAttribute('http-equiv'),
          content: el.getAttribute('content'),
        })),
      );
      expect(head[0]).toMatchObject({ tag: 'meta', charset: 'utf-8' });
      expect(head[1]).toMatchObject({ tag: 'meta', httpEquiv: 'Content-Security-Policy', content: SITE_CSP });
      expect(head[2]).toMatchObject({ tag: 'meta', content: 'no-referrer' });
    });
  }

  test('Trusted Types blocks string HTML sinks (skipped where the engine has no Trusted Types)', async ({
    page,
  }) => {
    await page.goto('/');
    const supported = await page.evaluate(() => 'trustedTypes' in window);
    test.skip(!supported, 'this engine has no Trusted Types');
    const outcome = await page.evaluate(() => {
      try {
        document.body.innerHTML = '<b>x</b>';
        return 'assigned';
      } catch (error) {
        return error instanceof Error ? error.name : 'unknown';
      }
    });
    expect(outcome).toBe('TypeError');
  });
});
