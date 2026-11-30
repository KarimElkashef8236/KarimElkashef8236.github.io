import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FileSystemConfigLoader, HtmlValidate } from 'html-validate';
import { describe, expect, it } from 'vitest';
import type { ClientAssets } from '../../models/assets.ts';
import type { Content } from '../../models/content.ts';
import { assembleSite } from './assemble.ts';
import { SITE_CSP } from './csp.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const validator = new HtmlValidate(new FileSystemConfigLoader());

const content: Content = {
  site: {
    name: 'Karim Elkashef',
    origin: 'https://karimelkashef8236.github.io',
    lang: 'en',
    description: 'A description.',
    intro: [
      ['Hello.'],
      ['Code on ', { text: 'GitHub', href: 'https://github.com/KarimElkashef8236', target: 'external' }, '.'],
    ],
    notFound: {
      title: 'Page not found',
      body: [["There's nothing here. ", { text: 'Home', href: '/', target: 'internal' }, '.']],
    },
  },
};
const assets: ClientAssets = {
  css: [{ href: '/assets/site-abc.css', integrity: 'sha384-Y3Nz' }],
  js: { href: '/assets/app-def.js', integrity: 'sha384-anM=' },
};

async function problems(html: string): Promise<string[]> {
  const report = await validator.validateString(html, join(root, 'page.html'));
  return report.results.flatMap((result) =>
    result.messages.map((m) => `${m.ruleId}: ${m.message} (line ${String(m.line)})`),
  );
}

describe('assembleSite', () => {
  const files = assembleSite(content, assets);

  it('writes the home page and the 404', () => {
    expect(files.map((file) => file.path)).toEqual(['index.html', '404.html']);
  });

  it('every page starts with the doctype and ends with a newline', () => {
    for (const file of files) {
      expect(file.contents.startsWith('<!doctype html>\n<html lang="en">')).toBe(true);
      expect(file.contents.endsWith('</html>\n')).toBe(true);
    }
  });

  it('every page carries the site CSP', () => {
    for (const file of files) {
      expect(file.contents).toContain(`<meta http-equiv="Content-Security-Policy" content="${SITE_CSP}"/>`);
    }
  });

  it('every page passes html-validate with the repo config', async () => {
    for (const file of files) {
      expect(await problems(file.contents), file.path).toEqual([]);
    }
  });

  it('html-validate catches inline script, inline style and a style attribute', async () => {
    const page = files[0]?.contents ?? '';
    const inline = page
      .replace('<main>', '<main><script>window.x = 1</script><style>p{}</style>')
      .replace('<h1>', '<h1 style="color: red">');
    const found = (await problems(inline)).join('\n');
    expect(found).toContain('require-csp-nonce');
    expect(found).toContain('no-inline-style');
  });

  it('html-validate catches a stylesheet without integrity', async () => {
    const page = (files[0]?.contents ?? '').replace(/ integrity="[^"]+"/, '');
    expect((await problems(page)).join('\n')).toContain('require-sri');
  });
});
