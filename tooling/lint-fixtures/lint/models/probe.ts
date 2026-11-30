// Lint probe for src/models. Each line marked "lint:" has to raise exactly the rules listed
// (with xN for repeats), and no other line may raise anything. See lint-rules.test.ts.
import 'node:fs'; // lint: no-restricted-imports
import 'fs'; // lint: no-restricted-imports
import '../views/page.tsx'; // lint: no-restricted-imports
import '../controllers/site/routes.ts'; // lint: no-restricted-imports
import '../platform/files.ts'; // lint: no-restricted-imports
import { Shape } from './shape.ts'; // lint: @typescript-eslint/consistent-type-imports

declare const el: Element; // lint: no-restricted-syntax
declare function load(): void; // lint: no-restricted-syntax
interface Sinks {
  createContextualFragment(html: string): void;
  setHTMLUnsafe(html: string): void;
  parseHTMLUnsafe(html: string): void;
  parseFromString(html: string, type: string): void;
  srcdoc: string;
  writeln(html: string): void;
  ownerDocument: { write(html: string): void };
}
declare const sinks: Sinks; // lint: no-restricted-syntax

export const globals = [document, window, navigator, location, self, process, Buffer, fetch]; // lint: no-restricted-globals x8
export const stored = localStorage.getItem('x'); // lint: no-restricted-globals
export const wide = matchMedia('(min-width: 1px)').matches; // lint: no-restricted-globals
export const reached = globalThis.document; // lint: no-restricted-globals
export const fine = [Math.max(1, 2), JSON.stringify({}), new Map(), load];

el.innerHTML = 'x'; // lint: no-restricted-syntax
el['outerHTML'] = 'x'; // lint: no-restricted-syntax x2
el[`insertAdjacentHTML`]('beforeend', 'x'); // lint: no-restricted-syntax x2
sinks.createContextualFragment('x'); // lint: no-restricted-syntax
sinks.setHTMLUnsafe('x'); // lint: no-restricted-syntax
sinks.parseHTMLUnsafe('x'); // lint: no-restricted-syntax
sinks.parseFromString('x', 'text/html'); // lint: no-restricted-syntax
sinks.srcdoc = 'x'; // lint: no-restricted-syntax
sinks.writeln('x'); // lint: no-restricted-syntax
sinks.ownerDocument.write('x'); // lint: no-restricted-syntax
export const props = { dangerouslySetInnerHTML: 'x' }; // lint: no-restricted-syntax

eval('1'); // lint: no-eval
export const made = new Function('return 1'); // lint: no-new-func, @typescript-eslint/no-implied-eval
setTimeout('1', 1); // lint: @typescript-eslint/no-implied-eval, no-restricted-globals
export const link = 'javascript:void(0)'; // lint: no-script-url
console.log('x'); // lint: no-console, no-restricted-globals
console.warn('fine elsewhere, not in a pure layer'); // lint: no-restricted-globals

export function area(shape: Shape): number {
  switch (
    shape // lint: @typescript-eslint/switch-exhaustiveness-check
  ) {
    case 'square':
      return 1;
  }
  return 0;
}
