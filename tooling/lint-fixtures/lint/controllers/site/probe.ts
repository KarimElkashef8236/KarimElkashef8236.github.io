// Lint probe for src/controllers/site. Each line marked "lint:" has to raise exactly the rules
// listed (with xN for repeats), and no other line may raise anything. See lint-rules.test.ts.
import 'node:fs/promises'; // lint: no-restricted-imports
import '../../platform/files.ts'; // lint: no-restricted-imports
import '../client/main.ts'; // lint: no-restricted-imports

declare const el: Element; // lint: no-restricted-syntax

export const globals = [document, window, navigator, location, self, process, Buffer, fetch]; // lint: no-restricted-globals x8
export const stored = localStorage.getItem('x'); // lint: no-restricted-globals
export const wide = matchMedia('(min-width: 1px)').matches; // lint: no-restricted-globals
export const reached = globalThis.document; // lint: no-restricted-globals

el.innerHTML = 'x'; // lint: no-restricted-syntax
el[`outerHTML`] = 'x'; // lint: no-restricted-syntax x2
export const props = { dangerouslySetInnerHTML: 'x' }; // lint: no-restricted-syntax
eval('1'); // lint: no-eval
export const link = 'javascript:void(0)'; // lint: no-script-url
console.info('x'); // lint: no-console, no-restricted-globals
