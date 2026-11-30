import { describe, expect, it } from 'vitest';
import {
  ATTRIBUTION_TRAILER,
  EM_DASH,
  EN_DASH,
  GENERATED_LINE,
  LOCAL_PATHS,
  MINIFIED_REGEX_KEY,
  PLAIN_TRAILER,
  SOURCE_MAP_COMMENT,
  WEB_HOME_URLS,
  char,
  noreplyIdentity,
} from '../support/tripwires.ts';
import { commitMessageLeaks, findLeaks, identityProblems, run } from '../../tooling/leak-check.ts';

const kinds = (text: string, dist = false): string[] =>
  findLeaks(text, 'file.txt', { dist }).map((leak) => leak.kind);

describe('running a command', () => {
  it("a child that exits without reading a large input isn't an error", async () => {
    // the broken pipe shows up after the child exits (EPIPE on Linux, EOF on Windows), and with
    // no listener it becomes an uncaught exception
    const uncaught: unknown[] = [];
    const record = (error: unknown): void => {
      uncaught.push(error);
    };
    process.on('uncaughtException', record);
    try {
      await expect(run(process.execPath, ['-e', ''], 'x'.repeat(8 * 1024 * 1024))).resolves.toBe('');
      await new Promise((resolve) => setTimeout(resolve, 200));
    } finally {
      process.off('uncaughtException', record);
    }
    expect(uncaught).toEqual([]);
  });

  it('a command that fails still rejects', async () => {
    await expect(run(process.execPath, ['-e', 'process.exit(3)'], 'x')).rejects.toThrow('failed');
  });

  it('a command without input still runs', async () => {
    await expect(run(process.execPath, ['-e', 'process.stdout.write("ok")'])).resolves.toBe('ok');
  });
});

describe('findLeaks', () => {
  it('a clean file passes', () => {
    expect(
      findLeaks('A plain line.\nAnother one, with a hyphen-word and https://example.com/a.\n', 'a.md', {
        dist: false,
      }),
    ).toEqual([]);
  });

  it('flags the dash family', () => {
    expect(kinds(`one${EM_DASH}two`)).toEqual(['dash']);
    expect(kinds(`one${EN_DASH}two`)).toEqual(['dash']);
    expect(kinds(`one${char(0x2015)}two`)).toEqual(['dash']);
  });

  it('flags hidden and bidi characters', () => {
    expect(kinds(`a${char(0x200b)}b`)).toEqual(['hidden']);
    expect(kinds(`a${char(0x202e)}b`)).toEqual(['hidden']);
    expect(kinds(`a${char(0xe0041)}b`)).toEqual(['hidden']);
  });

  it('flags C1 control characters, as the content model does', () => {
    for (const codePoint of [0x80, 0x85, 0x9f]) expect(kinds(`a${char(codePoint)}b`)).toEqual(['hidden']);
    expect(kinds('a\tb\r')).toEqual([]);
  });

  it.each(Object.entries(LOCAL_PATHS))('flags a %s', (_kind, path) => {
    expect(kinds(`see ${path} for details`)).toEqual(['path']);
  });

  it('minified code is not mistaken for a local path', () => {
    expect(kinds('var r={a:/^x$/,b:1};')).toEqual([]);
    expect(kinds(String.raw`e?t:/\s+/g`)).toEqual([]);
    expect(kinds('const r={pattern:/foo/i};')).toEqual([]);
  });

  const drive = LOCAL_PATHS['drive path, forward slashes'] ?? '';

  it('a drive letter after a slash, comma, colon or semicolon counts in repo text', () => {
    for (const before of ['/', ',', ':', ';']) expect(kinds(`x${before}${drive}`)).toEqual(['path']);
  });

  it('built script keeps the narrow rule, since a key after a comma is ordinary there', () => {
    const script = (text: string): string[] =>
      findLeaks(text, 'dist/assets/app.js', { dist: true }).map((leak) => leak.kind);
    expect(script(MINIFIED_REGEX_KEY)).toEqual([]);
    expect(script(`x="${drive}"`)).toEqual(['path']);
    expect(kinds(MINIFIED_REGEX_KEY)).toEqual(['path']);
  });

  it('the path and query of a web address are still checked', () => {
    for (const url of WEB_HOME_URLS) expect(kinds(`"href": "${url}"`)).toEqual(['path']);
    expect(kinds(`https://example.com/find?q=${encodeURIComponent(LOCAL_PATHS['unix home'] ?? '')}`)).toEqual(
      ['path'],
    );
    expect(kinds(`https://example.com/?file=${drive}`)).toEqual(['path']);
    expect(kinds('https://example.com/about/ and https://example.org/docs/start?page=2')).toEqual([]);
  });

  it('a dev server address is checked whole, /@fs/ paths included', () => {
    expect(kinds(`http://localhost:5173/@fs/${drive}/app.ts`)).toEqual(['path']);
    expect(kinds(`http://127.0.0.1:5173/@fs/${drive}`)).toEqual(['path']);
  });

  it('regex escapes in source are not mistaken for a network share', () => {
    expect(kinds(String.raw`const TEST_FILE = '\\.test\\.tsx?$';`)).toEqual([]);
  });

  it('flags source map references', () => {
    expect(kinds(`x();\n${SOURCE_MAP_COMMENT}`)).toEqual(['source-map']);
  });

  it('flags HTML comments and generator meta only in dist mode', () => {
    const html = '<p>x</p><!-- note --><meta name="generator" content="x">';
    expect(kinds(html, false)).toEqual([]);
    expect(kinds(html, true)).toEqual(['html-comment', 'generator-meta']);
  });

  it('reports the line, never the matched text', () => {
    const path = LOCAL_PATHS['unix home'] ?? '';
    const [leak] = findLeaks(`line one\nline two ${path}\n`, 'notes.txt', { dist: false });
    expect(leak).toEqual({ source: 'notes.txt', line: 2, kind: 'path' });
    expect(JSON.stringify(leak)).not.toContain(path);
  });

  it('one leak per kind per line', () => {
    expect(kinds(`${EM_DASH}${EM_DASH}${EM_DASH}`)).toEqual(['dash']);
  });
});

describe('commit messages', () => {
  it('a plain message passes', async () => {
    expect(await commitMessageLeaks('feat: a thing\n\nWhy it matters, in a sentence.\n', 'abc123')).toEqual(
      [],
    );
  });

  it('flags an attribution trailer', async () => {
    expect(await commitMessageLeaks(`feat: x\n\n${ATTRIBUTION_TRAILER}\n`, 'abc123')).toEqual([
      { source: 'commit abc123', line: 0, kind: 'trailer' },
    ]);
  });

  it('flags any trailer at all', async () => {
    expect((await commitMessageLeaks(`fix: y\n\n${PLAIN_TRAILER}\n`, 'abc123')).map((l) => l.kind)).toEqual([
      'trailer',
    ]);
  });

  it('reads trailers past a three-dash line, not just before it', async () => {
    expect(
      (await commitMessageLeaks(`fix: y\n\n---\n\n${PLAIN_TRAILER}\n`, 'abc123')).map((l) => l.kind),
    ).toEqual(['trailer']);
  });

  it("flags a trailer-like line in the last paragraph that git wouldn't call a trailer", async () => {
    const message = `feat: x\n\nSome words first.\n${ATTRIBUTION_TRAILER}\n`;
    expect((await commitMessageLeaks(message, 'abc123')).map((l) => l.kind)).toEqual(['trailer-like']);
  });

  it('a key and colon in the subject or a middle paragraph is fine', async () => {
    expect(await commitMessageLeaks('fix: a thing\n\nNote: this part.\n\nMore words.\n', 'abc123')).toEqual(
      [],
    );
  });

  it('a plain one-word key and colon closing the message is prose, not a trailer', async () => {
    const message = 'fix: a thing\n\nSome words.\nNote: this part matters.\nWhy: because.\n';
    expect(await commitMessageLeaks(message, 'abc123')).toEqual([]);
  });

  const leakKinds = async (message: string): Promise<string[]> =>
    (await commitMessageLeaks(message, 'abc123')).map((l) => l.kind);
  const [, ATTRIBUTION_VALUE = ''] = ATTRIBUTION_TRAILER.split(': ');

  it('a hyphenated key closing the message is trailer-like, with or without a space before the colon', async () => {
    expect(await leakKinds('feat: x\n\nSome words.\nSeen-by: someone\n')).toEqual(['trailer-like']);
    expect(await leakKinds('feat: x\n\nSome words.\nSeen-by : someone\n')).toEqual(['trailer-like']);
  });

  it('any key with a bracketed email address closing the message is trailer-like', async () => {
    expect(await leakKinds(`feat: x\n\nSome words.\nThanks: ${ATTRIBUTION_VALUE}\n`)).toEqual([
      'trailer-like',
    ]);
  });

  it('a dated line closing the message is prose, not a trailer', async () => {
    expect(await leakKinds('fix: x\n\nWords.\n2026-11-30: shipped the first part\n')).toEqual([]);
  });

  it('a key and a bracketed email anywhere after the subject is trailer-like', async () => {
    expect(await leakKinds(`feat: x\n\nThanks: ${ATTRIBUTION_VALUE}\n\nMore words.\n`)).toEqual([
      'trailer-like',
    ]);
    expect(await leakKinds(`feat: x\n\nWords.\nHelped out by: ${ATTRIBUTION_VALUE}\n`)).toEqual([
      'trailer-like',
    ]);
  });

  it('a long sentence that happens to hold a colon and an email is prose', async () => {
    const sentence = `A sentence well past forty characters before its colon: ${ATTRIBUTION_VALUE}`;
    expect(await leakKinds(`feat: x\n\n${sentence}\n\nMore words.\n`)).toEqual([]);
  });

  it('a long line of at signs is checked quickly', async () => {
    const message = `feat: x\n\nWords.\nThanks: <${'a@'.repeat(100_000)}\n`;
    const started = performance.now();
    await commitMessageLeaks(message, 'abc123');
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('a subject followed straight by a trailer line counts as having a body', async () => {
    expect(await leakKinds(`feat: x\n${ATTRIBUTION_TRAILER}\n`)).toEqual(['trailer-like']);
    expect(await leakKinds('feat: x\nNote: plain words.\n')).toEqual([]);
  });

  it('flags a generated-with line', async () => {
    expect((await commitMessageLeaks(`docs: z\n\n${GENERATED_LINE}\n`, 'abc123')).map((l) => l.kind)).toEqual(
      ['generated-line'],
    );
  });

  it('flags a generated-with line behind an emoji or other non-letters', async () => {
    for (const prefix of [`${char(0x1f916)} `, '- ', '> ']) {
      const message = `docs: z\n\n${prefix}${GENERATED_LINE}\n`;
      expect((await commitMessageLeaks(message, 'abc123')).map((l) => l.kind)).toEqual(['generated-line']);
    }
  });

  it('the words mid-line or inside a longer word are fine', async () => {
    const lower = GENERATED_LINE.toLowerCase();
    expect(await commitMessageLeaks(`docs: z\n\nIds are ${lower}.\nRe${lower}.\n`, 'abc123')).toEqual([]);
  });

  it('flags dashes in a message too', async () => {
    expect((await commitMessageLeaks(`docs: one${EM_DASH}two\n`, 'abc123')).map((l) => l.kind)).toEqual([
      'dash',
    ]);
  });
});

describe('commit identities', () => {
  const me = noreplyIdentity('Someone', 123);

  it('one noreply identity for author and committer passes', () => {
    expect(identityProblems([{ hash: 'a1', author: me, committer: me }])).toEqual([]);
  });

  it('a second identity fails', () => {
    const other = noreplyIdentity('Other', 456);
    expect(
      identityProblems([
        { hash: 'a1', author: me, committer: me },
        { hash: 'b2', author: me, committer: other },
      ]),
    ).toEqual(['commit b2: committer differs from the first commit']);
  });

  it('an address that is not a noreply one fails, without echoing it', () => {
    const plain = ['Someone <someone', 'example.com>'].join('@');
    const problems = identityProblems([{ hash: 'a1', author: plain, committer: plain }]);
    expect(problems).toEqual([
      'commit a1: author email is not a GitHub noreply address',
      'commit a1: committer email is not a GitHub noreply address',
    ]);
    expect(problems.join('\n')).not.toContain('someone@');
  });
});
