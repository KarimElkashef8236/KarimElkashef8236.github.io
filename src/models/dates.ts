import * as v from 'valibot';

// Dates stay strings (YYYY-MM-DD or YYYY-MM). No Date objects, so no time zone can move a day.

export interface IsoDateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const daysIn = (year: number, month: number): number =>
  month === 2 ? (isLeap(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

export function splitIsoDate(value: string): IsoDateParts | null {
  const match = DAY.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) return null;
  return { year, month, day };
}

export const isValidIsoDate = (value: string): boolean => splitIsoDate(value) !== null;

export const isoDate = () =>
  v.pipe(
    v.string('must be a date written YYYY-MM-DD'),
    v.check(isValidIsoDate, 'must be a real calendar day written YYYY-MM-DD'),
  );

export const isoMonth = () =>
  v.pipe(v.string('must be a month written YYYY-MM'), v.regex(MONTH, 'must be a month written YYYY-MM'));
