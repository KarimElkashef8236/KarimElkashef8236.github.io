import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { isoDate, isoMonth, splitIsoDate } from './dates.ts';

describe('dates are strings, never Date objects', () => {
  it('accepts real calendar days', () => {
    for (const day of ['2026-11-29', '2024-02-29', '2000-02-29', '1999-12-31', '2026-01-01']) {
      expect(v.safeParse(isoDate(), day).success, day).toBe(true);
    }
  });

  it('rejects impossible or loosely written days', () => {
    for (const day of [
      '2026-02-29',
      '1900-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-11-00',
      '2026-1-1',
      '26-11-29',
      '2026-11-29T00:00',
      ' 2026-11-29',
      '',
    ]) {
      expect(v.safeParse(isoDate(), day).success, day).toBe(false);
    }
  });

  it('accepts and rejects months', () => {
    expect(v.safeParse(isoMonth(), '2026-11').success).toBe(true);
    for (const month of ['2026-00', '2026-13', '2026-1', '2026-11-01', '']) {
      expect(v.safeParse(isoMonth(), month).success, month).toBe(false);
    }
  });

  it('splits a day without any time zone', () => {
    expect(splitIsoDate('2026-11-29')).toEqual({ year: 2026, month: 11, day: 29 });
  });
});
