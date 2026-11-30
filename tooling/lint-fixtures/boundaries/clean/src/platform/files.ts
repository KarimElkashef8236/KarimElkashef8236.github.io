import { readFile } from 'node:fs/promises';
import type { Thing } from '../models/thing.ts';

export const readThing = async (path: string): Promise<Thing> => ({ name: await readFile(path, 'utf8') });
