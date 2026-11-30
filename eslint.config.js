// @ts-check
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const LAYERS_ADR = 'docs/adr/0003';
const SECURITY_ADR = 'docs/adr/0006';

// Each layer block also covers that layer's lint probe, so tests/tooling/lint-rules.test.ts
// proves the exact block the real code gets.
const PROBES = 'tooling/lint-fixtures/lint';
const layer = (path) => [`src/${path}/**/*.{ts,tsx}`, `${PROBES}/${path}/**/*.{ts,tsx}`];
const SRC = ['src/**/*.{ts,tsx}', `${PROBES}/**/*.{ts,tsx}`];
const TEST_FILES = ['**/*.test.{ts,tsx}'];
// the one view that may hold a <script> element (the page shell), and its probe
const DOCUMENT_VIEW = ['src/views/document.tsx', `${PROBES}/views/document.tsx`];

const ban = (selector, message, adr = SECURITY_ADR) => ({ selector, message: `${message} See ${adr}.` });

// HTML string sinks, however the property is written: a.b, a['b'] or a[`b`]
const SINKS = [
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'createContextualFragment',
  'setHTMLUnsafe',
  'parseHTMLUnsafe',
  'parseFromString',
  'srcdoc',
  'writeln',
];
const SINK = `/^(${SINKS.join('|')})$/`;
// JSX props and object keys can spell a sink in any case (srcDoc): attributes are case-insensitive
const SINK_ANY_CASE = `/^(${SINKS.join('|')})$/i`;
const SINK_MESSAGE = 'HTML string sinks are banned: render at build time or build nodes with the DOM API.';
const WRITE_MESSAGE = 'document.write is banned.';
const DANGEROUS_MESSAGE = 'dangerouslySetInnerHTML is banned: views render escaped text only.';

// setAttribute(name, ...) and setAttributeNS(namespace, name, ...) with srcdoc or an on... handler
// as the name, however the method and the name are written: el.setAttribute or el['setAttribute'],
// 'onclick' or `onclick`
const ACTIVE_ATTRIBUTE = '/^(srcdoc|on[a-z]+)$/i';
const SET_ATTRIBUTE_MESSAGE =
  'setAttribute with srcdoc or an event handler is banned: behavior lives in client controllers.';
const SET_ATTRIBUTE_SYNTAX = [
  ['setAttribute', 0],
  ['setAttributeNS', 1],
].flatMap(([method, index]) =>
  [`callee.property.name='${method}'`, `callee.property.value='${method}'`].flatMap((callee) => [
    ban(`CallExpression[${callee}][arguments.${index}.value=${ACTIVE_ATTRIBUTE}]`, SET_ATTRIBUTE_MESSAGE),
    ban(
      `CallExpression[${callee}][arguments.${index}.expressions.length=0][arguments.${index}.quasis.0.value.cooked=${ACTIVE_ATTRIBUTE}]`,
      SET_ATTRIBUTE_MESSAGE,
    ),
  ]),
);

const SECURITY_SYNTAX = [
  ban(`MemberExpression[computed=false][property.name=${SINK}]`, SINK_MESSAGE),
  ban(`MemberExpression[computed=true][property.value=${SINK}]`, SINK_MESSAGE),
  ban(
    `MemberExpression[computed=true][property.type='TemplateLiteral'][property.expressions.length=0][property.quasis.0.value.cooked=${SINK}]`,
    SINK_MESSAGE,
  ),
  // a sink name as an object key (Object.assign) or as a plain string (Reflect.set)
  ban(`Property[key.name=${SINK_ANY_CASE}]`, SINK_MESSAGE),
  ban(`Property[key.value=${SINK_ANY_CASE}]`, SINK_MESSAGE),
  ban(`Literal[value=${SINK}]`, SINK_MESSAGE),
  ban(`TemplateLiteral[expressions.length=0][quasis.0.value.cooked=${SINK}]`, SINK_MESSAGE),
  // a sink as a JSX attribute, as in <iframe srcdoc=...>
  ban(`JSXAttribute[name.name=${SINK_ANY_CASE}]`, SINK_MESSAGE),
  ...SET_ATTRIBUTE_SYNTAX,
  ban(`MemberExpression[object.name='document'][property.name='write']`, WRITE_MESSAGE),
  ban(`MemberExpression[object.name='document'][property.value='write']`, WRITE_MESSAGE),
  // reached through another object, as in window.document.write
  ban(`MemberExpression[object.property.name='document'][property.name='write']`, WRITE_MESSAGE),
  ban(`MemberExpression[object.property.name='document'][property.value='write']`, WRITE_MESSAGE),
  ban(`MemberExpression[object.property.name='ownerDocument'][property.name='write']`, WRITE_MESSAGE),
  ban(`Identifier[name='dangerouslySetInnerHTML']`, DANGEROUS_MESSAGE),
  ban(`JSXIdentifier[name='dangerouslySetInnerHTML']`, DANGEROUS_MESSAGE),
  ban(`Literal[value='dangerouslySetInnerHTML']`, DANGEROUS_MESSAGE),
];

const VIEW_SYNTAX = [
  ban(`JSXAttribute[name.name='style']`, 'No style attributes: styles live in the CSS files.'),
  ban(
    `JSXAttribute[name.name=/^on[A-Z]/]`,
    'No inline event handlers: behavior lives in client controllers.',
  ),
  ban(`JSXOpeningElement[name.name='style']`, 'No <style> elements: styles live in the CSS files.'),
];
const SCRIPT_ELEMENT = ban(
  `JSXOpeningElement[name.name='script']`,
  'A <script> element belongs only in src/views/document.tsx.',
);

const LISTENER_SYNTAX = ban(
  `CallExpression[callee.property.name='addEventListener'][arguments.length<3]`,
  'Pass { signal } as the third argument so the listener goes away with its controller.',
  LAYERS_ADR,
);

// The pure layers run at build time without a DOM and never touch Node: every browser or Node
// global that isn't part of the language is banned there, and so is globalThis, the way around
// that list. The compiler can't do this alone, because Preact's JSX types bring the DOM library
// into every program that renders JSX.
const LANGUAGE_GLOBALS = new Set(Object.keys(globals.es2024));
const PURE_GLOBALS = [
  ...[...new Set([...Object.keys(globals.browser), ...Object.keys(globals.node)])]
    .filter((name) => !LANGUAGE_GLOBALS.has(name))
    .sort(),
  'globalThis',
].map((name) => ({
  name,
  message: `Models, views and site controllers are pure: no ${name} here. See ${LAYERS_ADR}.`,
}));
// an ambient declaration (declare const document, declare function fetch) would bring a global
// back under a local name that the globals ban can't see
const PURE_SYNTAX = ban(
  '[declare=true]',
  'Models, views and site controllers are pure: no declare, which could bring a global back under its own name.',
  LAYERS_ADR,
);
const restrictImports = (outOfLayer) => [
  'error',
  {
    paths: builtinModules.map((name) => ({
      name,
      message: `Node APIs live in src/platform. See ${LAYERS_ADR}.`,
    })),
    patterns: [
      { regex: '^node:', message: `Node APIs live in src/platform. See ${LAYERS_ADR}.` },
      { regex: outOfLayer, message: `This layer can't import that one. See ${LAYERS_ADR}.` },
    ],
  },
];

// paths git is told to skip on this machine (its info/exclude file) aren't linted either
function localExcludes() {
  let text;
  try {
    text = readFileSync(new URL('.git/info/exclude', import.meta.url), 'utf8');
  } catch {
    return [];
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#') && !line.startsWith('!'))
    .map((pattern) => (pattern.startsWith('/') ? pattern.slice(1) : `**/${pattern}`));
}

export default [
  {
    ignores: [
      ...localExcludes(),
      'node_modules/',
      'dist/',
      'dist.next/',
      'dist.old/',
      '.build/',
      'coverage/',
      'playwright-report/',
      'test-results/',
      'blob-report/',
      'lighthouse-reports/',
      '.tools/',
      'tooling/lint-fixtures/',
    ],
  },
  js.configs.recommended,

  // TypeScript: strict for the site code, recommended for tests, tooling and configs
  ...tseslint.configs.strictTypeChecked.map((config) => ({ ...config, files: SRC })),
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: ['tests/**/*.{ts,tsx}', 'tooling/**/*.ts', '*.config.ts'],
  })),
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        project: [
          './tsconfig.pure.json',
          './tsconfig.client.json',
          './tsconfig.node.json',
          `./${PROBES}/tsconfig.json`,
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'separate-type-imports' },
      ],
      // dropping a key with a rest pattern is a normal way to build a test fixture
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    // plain JS config files: no type information, Node globals
    files: ['**/*.{js,cjs,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },

  // every file in src
  {
    files: SRC,
    rules: {
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'off',
      '@typescript-eslint/no-implied-eval': 'error',
      'no-script-url': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-restricted-syntax': ['error', ...SECURITY_SYNTAX],
    },
  },
  {
    files: layer('views'),
    ignores: DOCUMENT_VIEW,
    rules: { 'no-restricted-syntax': ['error', ...SECURITY_SYNTAX, ...VIEW_SYNTAX, SCRIPT_ELEMENT] },
  },
  {
    files: DOCUMENT_VIEW,
    rules: { 'no-restricted-syntax': ['error', ...SECURITY_SYNTAX, ...VIEW_SYNTAX] },
  },
  {
    files: layer('controllers/client'),
    rules: { 'no-restricted-syntax': ['error', ...SECURITY_SYNTAX, LISTENER_SYNTAX] },
  },

  // the pure layers
  {
    files: [...layer('models'), ...layer('views'), ...layer('controllers/site')],
    ignores: TEST_FILES,
    rules: { 'no-restricted-globals': ['error', ...PURE_GLOBALS] },
  },
  // the declare ban, with each layer's other bans repeated, since a later no-restricted-syntax
  // replaces the earlier list instead of adding to it
  {
    files: [...layer('models'), ...layer('controllers/site')],
    ignores: TEST_FILES,
    rules: { 'no-restricted-syntax': ['error', ...SECURITY_SYNTAX, PURE_SYNTAX] },
  },
  {
    files: layer('views'),
    ignores: [...TEST_FILES, ...DOCUMENT_VIEW],
    rules: {
      'no-restricted-syntax': ['error', ...SECURITY_SYNTAX, ...VIEW_SYNTAX, SCRIPT_ELEMENT, PURE_SYNTAX],
    },
  },
  {
    files: DOCUMENT_VIEW,
    rules: { 'no-restricted-syntax': ['error', ...SECURITY_SYNTAX, ...VIEW_SYNTAX, PURE_SYNTAX] },
  },
  {
    files: layer('models'),
    ignores: TEST_FILES,
    rules: { 'no-restricted-imports': restrictImports('(^|/)(views|controllers|platform)/|(^|/)main\\.ts$') },
  },
  {
    files: layer('views'),
    ignores: TEST_FILES,
    rules: { 'no-restricted-imports': restrictImports('(^|/)(controllers|platform)/|(^|/)main\\.ts$') },
  },
  {
    files: layer('controllers/site'),
    ignores: TEST_FILES,
    rules: { 'no-restricted-imports': restrictImports('(^|/)(platform|client)/|(^|/)main\\.ts$') },
  },
];
