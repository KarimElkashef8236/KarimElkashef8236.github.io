// Lint probe for src/controllers/client. Each line marked "lint:" has to raise exactly the rules
// listed (with xN for repeats), and no other line may raise anything. See lint-rules.test.ts.
declare const el: HTMLElement;
declare const signal: AbortSignal;

export const title = document.title;

el.innerHTML = 'x'; // lint: no-restricted-syntax
el.outerHTML = 'x'; // lint: no-restricted-syntax
el.insertAdjacentHTML('beforeend', 'x'); // lint: no-restricted-syntax
document.write('x'); // lint: no-restricted-syntax, @typescript-eslint/no-deprecated
document['write']('x'); // lint: no-restricted-syntax, @typescript-eslint/no-deprecated
el.ownerDocument.write('x'); // lint: no-restricted-syntax, @typescript-eslint/no-deprecated
window.document.write('x'); // lint: no-restricted-syntax, @typescript-eslint/no-deprecated
globalThis.document['write']('x'); // lint: no-restricted-syntax, @typescript-eslint/no-deprecated
new DOMParser().parseFromString('x', 'text/html'); // lint: no-restricted-syntax
eval('1'); // lint: no-eval
setTimeout('1', 1); // lint: @typescript-eslint/no-implied-eval

el.addEventListener('click', () => undefined); // lint: no-restricted-syntax
el.addEventListener('click', () => undefined, { signal });

// sinks reached without member access
Reflect.set(el, 'innerHTML', 'x'); // lint: no-restricted-syntax
Reflect.set(el, `outerHTML`, 'x'); // lint: no-restricted-syntax
Object.assign(el, { innerHTML: 'x' }); // lint: no-restricted-syntax
Object.assign(el, { srcdoc: 'x' }); // lint: no-restricted-syntax
// prettier-ignore
Object.assign(el, { 'srcdoc': 'x' }); // lint: no-restricted-syntax x2
el.setAttribute('onclick', 'go()'); // lint: no-restricted-syntax
el.setAttribute('srcdoc', 'x'); // lint: no-restricted-syntax x2
el.setAttribute(`onclick`, 'go()'); // lint: no-restricted-syntax
el['setAttribute']('onclick', 'go()'); // lint: no-restricted-syntax
el.setAttributeNS(null, 'onclick', 'go()'); // lint: no-restricted-syntax
el.setAttributeNS(null, `onload`, 'go()'); // lint: no-restricted-syntax
el.setAttributeNS(null, 'srcdoc', 'x'); // lint: no-restricted-syntax x2
el.setAttribute('title', 'fine');
el.setAttributeNS(null, 'title', 'fine');

// the pure-layer bans don't reach the client layer
declare const extra: string;
export const used = [extra, globalThis.location.href];
