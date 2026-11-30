import { argv } from 'node:process';
import { page } from './controllers/site/pages.ts';
import { readThing } from './platform/files.ts';

console.log(page(await readThing(argv[2] ?? 'thing.txt')));
