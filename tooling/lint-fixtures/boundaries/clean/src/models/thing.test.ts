import { expect, it } from 'vitest';
import { thingName } from './thing.ts';
import { sample } from '../../tests/support/tripwires.ts';

it('reads the name', () => {
  expect(thingName({ name: sample })).toBe(sample);
});
