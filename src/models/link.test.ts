import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CREDENTIALS_URL,
  DATA_HTML_URL,
  MIXED_CASE_SCRIPT_URL,
  SCRIPT_URL,
  USER_URL,
} from '../../tests/support/tripwires.ts';
import { fileNameProblem, hrefProblem, linkTarget } from './link.ts';

const ORIGIN = 'https://karimelkashef8236.github.io';

describe('hrefs', () => {
  it('accepts https, mailto and site paths', () => {
    for (const href of [
      'https://github.com/KarimElkashef8236',
      'https://example.com/a?b=c#d',
      'https://example.com',
      'https://example.com?q=1',
      'https://example.com#top',
      'https://Example.COM:8443/x',
      'https://sub-domain.example.co.uk/a_b~c/%20d',
      '/',
      '/projects/',
      '/resume/karim-elkashef-resume.pdf',
      '/#main',
      'mailto:someone@example.com',
    ]) {
      expect(hrefProblem(href), href).toBeNull();
    }
  });

  it('rejects unsafe or odd hrefs', () => {
    for (const href of [
      'http://example.com',
      SCRIPT_URL,
      ` ${MIXED_CASE_SCRIPT_URL}`,
      SCRIPT_URL.toUpperCase(),
      DATA_HTML_URL,
      'vbscript:x',
      'HTTPS://example.com',
      '//evil.example',
      '/\\evil.example',
      'https://example.com\\evil',
      CREDENTIALS_URL,
      USER_URL,
      'https://exa mple.com',
      'https://',
      'https:///path',
      'https://example',
      'https://-bad.example.com',
      'https://bad-.example.com',
      'https://example..com',
      'https://ex%61mple.com',
      'https://example.com:99999',
      'https://example.com:',
      'https://[::1]/',
      'https://example.com.',
      'mailto:a@example.com?bcc=b@example.org',
      'mailto:a@example.com,b@example.org',
      'mailto:',
      'mailto:nobody',
      'projects/',
      '#main',
      '',
      ' /x',
      '/x ',
      '/café',
    ]) {
      expect(hrefProblem(href), JSON.stringify(href)).not.toBeNull();
    }
  });

  it('anything not starting with https://, mailto: or a single slash is rejected', () => {
    fc.assert(
      fc.property(fc.string(), (href) => {
        fc.pre(!/^(https:\/\/|mailto:|\/(?!\/))/.test(href));
        expect(hrefProblem(href)).not.toBeNull();
      }),
    );
  });

  it('accepted hrefs never contain whitespace, control characters or non-ASCII', () => {
    const tail = fc.string({ unit: 'binary' });
    const prefix = fc.constantFrom('https://example.com/', 'mailto:', '/');
    fc.assert(
      fc.property(prefix, tail, (start, rest) => {
        const href = `${start}${rest}`;
        if (hrefProblem(href) === null) {
          expect(href).toMatch(/^[\x21-\x7e]+$/);
        }
      }),
    );
  });
});

describe('link targets', () => {
  it('classifies links against the origin', () => {
    expect(linkTarget('https://github.com/KarimElkashef8236', ORIGIN)).toBe('external');
    expect(linkTarget('https://karimelkashef8236.github.io/x/', ORIGIN)).toBe('internal');
    expect(linkTarget('/x/', ORIGIN)).toBe('internal');
    expect(linkTarget('mailto:someone@example.com', ORIGIN)).toBe('mailto');
  });

  it('host case and the default port make no difference', () => {
    expect(linkTarget('https://KarimElkashef8236.github.io/x/', ORIGIN)).toBe('internal');
    expect(linkTarget('https://karimelkashef8236.github.io:443/x/', ORIGIN)).toBe('internal');
    expect(linkTarget('https://karimelkashef8236.github.io:8443/x/', ORIGIN)).toBe('external');
  });

  it('a look-alike host is external', () => {
    expect(linkTarget('https://karimelkashef8236.github.io.example.com/', ORIGIN)).toBe('external');
  });
});

describe('download file names', () => {
  it('accepts plain file names', () => {
    expect(fileNameProblem('Karim_Elkashef_Resume.pdf')).toBeNull();
    expect(fileNameProblem('notes-2026.txt')).toBeNull();
  });

  it('rejects paths, hidden files and odd names', () => {
    for (const name of ['../x.pdf', 'a/b.pdf', 'a\\b.pdf', '.hidden', 'resume', 'my resume.pdf', '', 'x.']) {
      expect(fileNameProblem(name), name).not.toBeNull();
    }
  });
});
