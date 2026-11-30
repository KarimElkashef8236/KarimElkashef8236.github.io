import { describe, expect, it } from 'vitest';
import { CSP_POLICY, SITE_CSP, serializeCsp } from './csp.ts';

describe('Content Security Policy', () => {
  it('the site policy is exactly the reviewed one', () => {
    expect(SITE_CSP).toBe(
      [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self'",
        "font-src 'self'",
        "media-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "require-trusted-types-for 'script'",
        "trusted-types 'none'",
      ].join('; '),
    );
  });

  it('never allows inline code, eval, wildcards, data, blob or plain http', () => {
    for (const banned of ['unsafe-', '*', 'data:', 'blob:', 'http:', 'nonce-', 'sha256-']) {
      expect(SITE_CSP).not.toContain(banned);
    }
  });

  it('directives keep insertion order', () => {
    expect(serializeCsp({ b: ["'none'"], a: ["'self'", 'x'] })).toBe("b 'none'; a 'self' x");
  });

  it('the policy object is frozen', () => {
    expect(Object.isFrozen(CSP_POLICY)).toBe(true);
  });
});
