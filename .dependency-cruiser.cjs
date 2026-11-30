// Layer rules for src, see docs/adr/0003. tests/tooling/boundaries.test.ts proves each rule
// with its own fixture tree under tooling/lint-fixtures/boundaries.

const TEST_FILE = '\\.test\\.tsx?$';
const WHY = 'See docs/adr/0003.';

// an npm package path, with or without pnpm's .pnpm/<id>/node_modules/ hop
// (written as (x|) because depcruise's safe-regex check rejects (x)?)
const pkg = (name) =>
  `^node_modules/(\\.pnpm/[^/]+/node_modules/|)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`;

// a layer may only reach the paths and packages on its allowlist; dev dependencies and Node
// builtins have rules of their own, and test files are covered by the test rules below
const layer = (name, from, allowed) => ({
  name: `layer-${name}`,
  comment: `${from} may only import ${allowed.join(', ')}. ${WHY}`,
  severity: 'error',
  from: { path: from, pathNot: TEST_FILE },
  to: { path: '^(src|node_modules)/', pathNot: allowed, dependencyTypesNot: ['npm-dev'] },
});

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    layer('models', '^src/models/', ['^src/models/', pkg('valibot')]),
    layer('views', '^src/views/', ['^src/views/', '^src/models/', pkg('preact')]),
    layer('controllers-site', '^src/controllers/site/', [
      '^src/controllers/site/',
      '^src/models/',
      '^src/views/',
      pkg('preact'),
      pkg('preact-render-to-string'),
    ]),
    layer('controllers-client', '^src/controllers/client/', ['^src/controllers/client/']),
    layer('platform', '^src/platform/', ['^src/platform/', '^src/models/']),
    layer('main', '^src/main\\.ts$', ['^src/(models|controllers/site|platform)/']),
    {
      name: 'views-see-models-as-types-only',
      comment: `Views get data as props and only import model types. ${WHY}`,
      severity: 'error',
      from: { path: '^src/views/', pathNot: TEST_FILE },
      to: { path: '^src/models/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'platform-sees-models-as-types-only',
      comment: `Platform code moves bytes and only imports model types. ${WHY}`,
      severity: 'error',
      from: { path: '^src/platform/', pathNot: TEST_FILE },
      to: { path: '^src/models/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'src-never-imports-tests-or-tooling',
      comment: `Site code never depends on tests or tooling. ${WHY}`,
      severity: 'error',
      from: { path: '^src/', pathNot: TEST_FILE },
      to: { path: '^(tests|tooling)/' },
    },
    {
      name: 'src-tests-only-import-test-support',
      comment: `Unit tests next to the code may share helpers from tests/support only. ${WHY}`,
      severity: 'error',
      from: { path: `^src/.+${TEST_FILE}` },
      to: { path: '^(tests|tooling)/', pathNot: '^tests/support/' },
    },
    {
      name: 'nothing-imports-test-files',
      comment: `Test files are leaves. ${WHY}`,
      severity: 'error',
      from: { pathNot: TEST_FILE },
      to: { path: TEST_FILE },
    },
    {
      name: 'no-cycles',
      comment: `Import cycles make the layers hard to follow. ${WHY}`,
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-unresolvable',
      comment: `Every import has to resolve. ${WHY}`,
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-dev-deps-in-src',
      comment: `Site code can't use dev dependencies, only tests can. ${WHY}`,
      severity: 'error',
      from: { path: '^src/', pathNot: TEST_FILE },
      to: { dependencyTypes: ['npm-dev'] },
    },
    {
      name: 'node-builtins-only-in-platform',
      comment: `File system and other Node APIs live in src/platform and src/main.ts. ${WHY}`,
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/platform/', '^src/main\\.ts$', TEST_FILE] },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'no-orphans',
      comment: `A module nothing imports is dead code, apart from the entry points and tests. ${WHY}`,
      severity: 'error',
      from: {
        orphan: true,
        path: '^src/',
        pathNot: [TEST_FILE, '\\.d\\.ts$', '^src/main\\.ts$', '^src/controllers/client/main\\.ts$'],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.node.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'types', 'default'],
      extensions: ['.ts', '.tsx', '.js'],
    },
  },
};
