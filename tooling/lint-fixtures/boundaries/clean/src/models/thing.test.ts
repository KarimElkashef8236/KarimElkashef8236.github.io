import fc from 'fast-check';
import { expect, it } from 'vitest';
import { thingName } from './thing.ts';
import { sample } from '../../tests/support/tripwires.ts';

it('reads the name', () => {
  expect(thingName({ name: sample })).toBe(sample);
  fc.assert(fc.property(fc.string(), (name) => thingName({ name }) === name));
});
