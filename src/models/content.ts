import { ContentError } from './content-error.ts';
import { isValidIsoDate } from './dates.ts';
import { parseSite, type Site } from './site.ts';

// Everything the site says, validated. Later milestones add projects, the resume and the log.
export interface Content {
  readonly site: Site;
}

interface Parsed {
  site?: Site;
}

interface Parser {
  readonly pattern: RegExp;
  readonly parse: (raw: unknown, source: string, into: Parsed) => void;
}

// one entry per kind of content file, keyed by its path under content/
const PARSERS: readonly Parser[] = [
  {
    pattern: /^content\/site\.json$/,
    parse: (raw, source, into) => {
      into.site = parseSite(raw, source);
    },
  },
];

const SITE_FILE = 'content/site.json';

// files: path (with forward slashes, from the repo root) to parsed JSON or raw text.
// buildDate (YYYY-MM-DD) is passed in so the models never read a clock.
export function parseContent(files: ReadonlyMap<string, unknown>, buildDate: string): Content {
  const issues: string[] = [];
  if (!isValidIsoDate(buildDate)) issues.push(`build date ${JSON.stringify(buildDate)} is not YYYY-MM-DD`);

  const parsed: Parsed = {};
  for (const [path, raw] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const parser = PARSERS.find((candidate) => candidate.pattern.test(path));
    if (!parser) {
      issues.push(`${path}: no parser handles this file`);
      continue;
    }
    try {
      parser.parse(raw, path, parsed);
    } catch (error) {
      if (!(error instanceof ContentError)) throw error;
      issues.push(...error.issues);
    }
  }

  if (!files.has(SITE_FILE)) issues.push(`${SITE_FILE}: missing, the site can't build without it`);

  // cross-file checks go here once there's more than one file
  if (issues.length > 0 || !parsed.site) throw new ContentError('content', issues);
  return { site: parsed.site };
}
