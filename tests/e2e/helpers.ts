import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { parseSite, type Paragraph } from '../../src/models/site.ts';

// the real content, so the tests check what the build was given rather than a copy of it
export const site = parseSite(
  JSON.parse(readFileSync(new URL('../../content/site.json', import.meta.url), 'utf8')) as unknown,
  'content/site.json',
);

export const paragraphText = (paragraph: Paragraph): string =>
  paragraph.map((piece) => (typeof piece === 'string' ? piece : piece.text)).join('');

export interface SitePage {
  readonly path: string;
  readonly status: number;
  readonly h1: string;
  readonly paragraphs: readonly Paragraph[];
}

export const PAGES: readonly SitePage[] = [
  { path: '/', status: 200, h1: site.name, paragraphs: site.intro },
  { path: '/nope', status: 404, h1: site.notFound.title, paragraphs: site.notFound.body },
];

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

// Collects CSP violations, page errors, failed subresources and console errors or warnings.
// On the 404 page the browser logs the document's own 404 status; that one echo is expected
// as long as nothing else on the page failed.
export async function watchProblems(page: Page): Promise<() => Promise<string[]>> {
  const problems: string[] = [];
  const consoleNotFound: string[] = [];
  let documentNotFound = false;
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations?.push(`${event.violatedDirective} blocked ${event.blockedURI}`);
    });
  });
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() < 400) return;
    if (response.request().isNavigationRequest() && response.status() === 404) documentNotFound = true;
    else problems.push(`${String(response.status())} for ${response.url()}`);
  });
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    const text = `console ${type}: ${message.text()}`;
    if (/status of 404/.test(message.text())) consoleNotFound.push(text);
    else problems.push(text);
  });
  return async () => {
    const violations = await page.evaluate(() => window.__cspViolations ?? []);
    const echoes = documentNotFound ? consoleNotFound.slice(1) : consoleNotFound;
    return [...problems, ...echoes, ...violations.map((v) => `CSP violation: ${v}`)];
  };
}

// Moves focus to the first link with the keyboard. WebKit leaves links out of the Tab order by
// default (Safari's "press Tab to highlight each item" setting), so only there is the link focused
// directly; WebKit still treats that as :focus-visible, which is the style under test. In every
// other engine Tab itself has to land on the link.
export async function tabToFirstLink(page: Page, browserName: string): Promise<void> {
  await page.keyboard.press('Tab');
  const onLink = await page.evaluate(() => document.activeElement?.tagName === 'A');
  if (onLink) return;
  if (browserName !== 'webkit') throw new Error(`Tab didn't move focus to a link in ${browserName}`);
  await page.locator('main a').first().focus();
}

// the focused element's outline, and whether the :focus-visible rule applies to it
export const focusOutline = (page: Page): Promise<{ visible: boolean; style: string; width: number }> =>
  page.locator(':focus').evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      visible: el.matches(':focus-visible'),
      style: style.outlineStyle,
      width: Number.parseFloat(style.outlineWidth),
    };
  });
