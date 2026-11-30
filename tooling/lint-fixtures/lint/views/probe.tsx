// Lint probe for src/views. Each line marked "lint:" has to raise exactly the rules listed
// (with xN for repeats), and no other line may raise anything. See lint-rules.test.ts.
import 'node:path'; // lint: no-restricted-imports
import '../controllers/site/routes.ts'; // lint: no-restricted-imports
import '../platform/files.ts'; // lint: no-restricted-imports

declare const el: Element; // lint: no-restricted-syntax

export const globals = [document, window, navigator, location, self, process, Buffer, fetch]; // lint: no-restricted-globals x8
export const stored = localStorage.getItem('x'); // lint: no-restricted-globals
export const wide = matchMedia('(min-width: 1px)').matches; // lint: no-restricted-globals
export const reached = globalThis.document; // lint: no-restricted-globals

el.innerHTML = 'x'; // lint: no-restricted-syntax
el['outerHTML'] = 'x'; // lint: no-restricted-syntax x2
export const props = { dangerouslySetInnerHTML: 'x' }; // lint: no-restricted-syntax
eval('1'); // lint: no-eval
export const link = 'javascript:void(0)'; // lint: no-script-url

export const styled = <p style="color: red">x</p>; // lint: no-restricted-syntax
export const clicky = <button onClick={() => undefined}>x</button>; // lint: no-restricted-syntax
export const sheet = <style>{'p { margin: 0 }'}</style>; // lint: no-restricted-syntax
export const script = <script src="/x.js"></script>; // lint: no-restricted-syntax
export const raw = <div dangerouslySetInnerHTML={{ __html: 'x' }} />; // lint: no-restricted-syntax
export const framed = <iframe title="x" srcdoc="<b>x</b>" />; // lint: no-restricted-syntax
export const camel = <iframe title="x" srcDoc={'<b>x</b>'} />; // lint: no-restricted-syntax
export const keyed = { srcDoc: '<b>x</b>' }; // lint: no-restricted-syntax
export const fine = <a href="/">home</a>;
