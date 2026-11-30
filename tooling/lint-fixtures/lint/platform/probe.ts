// Lint probe for src/platform. Node is fine here; the security bans still apply.
// Each line marked "lint:" has to raise exactly the rules listed. See lint-rules.test.ts.
import { readFile } from 'node:fs/promises';

declare const el: Element;

export const read = readFile;
export const cwd = process.cwd();

el.innerHTML = 'x'; // lint: no-restricted-syntax
el['insertAdjacentHTML']('beforeend', 'x'); // lint: no-restricted-syntax x2
eval('1'); // lint: no-eval
export const made = new Function('return 1'); // lint: no-new-func, @typescript-eslint/no-implied-eval
console.log('x'); // lint: no-console
console.error('allowed');
