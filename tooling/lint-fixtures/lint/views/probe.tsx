// Lint probe for src/views. Each line marked "lint:" has to raise exactly the rules listed
// (with xN for repeats), and no other line may raise anything. See lint-rules.test.ts.
import 'node:path'; // lint: no-restricted-imports
import '../controllers/site/routes.ts'; // lint: no-restricted-imports
import '../platform/files.ts'; // lint: no-restricted-imports

declare const el: Element;

export const globals = [document, window, navigator, location, self, process, Buffer, fetch]; // lint: no-restricted-globals x8

el.innerHTML = 'x'; // lint: no-restricted-syntax
el['outerHTML'] = 'x'; // lint: no-restricted-syntax
export const props = { dangerouslySetInnerHTML: 'x' }; // lint: no-restricted-syntax
eval('1'); // lint: no-eval
export const link = 'javascript:void(0)'; // lint: no-script-url
