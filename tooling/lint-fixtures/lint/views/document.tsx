// Lint probe for src/views/document.tsx: the one view allowed a <script> element. The other
// view bans still apply. Each line marked "lint:" has to raise exactly the rules listed.
export const script = <script type="module" src="/x.js"></script>;
export const sheet = <style>{'p { margin: 0 }'}</style>; // lint: no-restricted-syntax
export const styled = <p style="color: red">x</p>; // lint: no-restricted-syntax
export const globalName = document.title; // lint: no-restricted-globals
declare const shell: string; // lint: no-restricted-syntax
export const shellName = shell;
