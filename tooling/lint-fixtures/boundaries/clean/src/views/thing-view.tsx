import type { Thing } from '../models/thing.ts';

export const thingLabel = (thing: Thing): string => `thing ${thing.name}`;
