import fc from 'fast-check';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { char, EM_DASH, EN_DASH } from '../../tests/support/tripwires.ts';
import { BANNED_CHARACTERS, plainText, textProblem } from './text.ts';

const parse = (input: unknown, max?: number) => v.safeParse(plainText(max), input);

describe('plain text', () => {
  it('rejects empty and blank text', () => {
    expect(parse('').success).toBe(false);
    expect(parse('   ').success).toBe(false);
  });

  it('trims surrounding spaces', () => {
    expect(parse('  hello  ').output).toBe('hello');
  });

  it('enforces the length limit after trimming', () => {
    expect(parse('abcd', 4).success).toBe(true);
    expect(parse(' abcd ', 4).success).toBe(true);
    expect(parse('abcde', 4).success).toBe(false);
  });

  it('defaults to 400 characters', () => {
    expect(parse('a'.repeat(400)).success).toBe(true);
    expect(parse('a'.repeat(401)).success).toBe(false);
  });

  it('rejects control characters', () => {
    expect(textProblem(`a${char(0x07)}b`)).toContain('U+0007');
    expect(textProblem(`a${char(0x7f)}b`)).toContain('U+007F');
    expect(parse(`line one${char(0x0a)}line two`).success).toBe(false);
  });

  it('rejects bidi overrides and isolates', () => {
    expect(textProblem(`a${char(0x202e)}b`)).toContain('U+202E');
    expect(textProblem(`a${char(0x2066)}b`)).toContain('U+2066');
  });

  it('rejects hidden characters', () => {
    expect(textProblem(`a${char(0x200b)}b`)).toContain('U+200B');
    expect(textProblem(`a${char(0x00ad)}b`)).toContain('U+00AD');
    expect(textProblem(`a${char(0xe0041)}b`)).toContain('U+E0041');
  });

  it.each([
    ['U+0085', 'control'],
    ['U+009F', 'control'],
    ['U+061C', 'bidi'],
    ['U+2028', 'separator'],
    ['U+2029', 'separator'],
    ['U+FE0F', 'variation selector'],
    ['U+E0100', 'variation selector'],
    ['U+2012', 'figure dash'],
    ['U+FE32', 'dash'],
  ])('rejects %s (%s)', (label, name) => {
    const problem = textProblem(`a${char(Number.parseInt(label.slice(2), 16))}b`);
    expect(problem).toContain(name);
    expect(problem).toContain(label);
  });

  it('rejects the dash family with a house style message', () => {
    const problem = textProblem(`a${EM_DASH}b`);
    expect(problem).toContain('em dash');
    expect(problem).toContain('U+2014');
    expect(problem).toContain('house style');
    expect(textProblem(`a${EN_DASH}b`)).toContain('en dash');
  });

  it('names the offending character and where it is', () => {
    expect(textProblem(`abc${EM_DASH}`)).toContain('position 4');
  });

  it('keeps markup characters verbatim', () => {
    const markup = '<script>alert(1)</script> & co "quoted" \'single\'';
    expect(textProblem(markup)).toBeNull();
    expect(parse(markup).output).toBe(markup);
  });

  it('accepts ordinary punctuation, accents and a plain hyphen', () => {
    expect(textProblem("Karim's site: projects, demos and a well-known resume. Café, naïve.")).toBeNull();
  });

  it("rejects values that aren't strings", () => {
    expect(parse(42).success).toBe(false);
    expect(parse(null).success).toBe(false);
  });

  it('any banned character anywhere is rejected', () => {
    const banned = fc.constantFrom(...BANNED_CHARACTERS.flatMap((entry) => entry.codePoints));
    fc.assert(
      fc.property(fc.string(), fc.string(), banned, (before, after, codePoint) => {
        expect(textProblem(`${before}${char(codePoint)}${after}`)).not.toBeNull();
        expect(parse(`x${before}${char(codePoint)}${after}x`).success).toBe(false);
      }),
    );
  });

  it('text made of allowed characters passes', () => {
    const allowed = fc.string({ unit: fc.constantFrom(...'abcXYZ 019.,;:!?\'"()&<>/-_'.split('')) });
    fc.assert(
      fc.property(allowed, (text) => {
        expect(textProblem(text)).toBeNull();
      }),
    );
  });
});
