// A content file (or several) failed validation. Every issue is one line that starts with the
// file and the dotted key path, so the build can print the message as it is.
export class ContentError extends Error {
  readonly source: string;
  readonly issues: readonly string[];

  constructor(source: string, issues: readonly string[]) {
    super(issues.join('\n'));
    this.name = 'ContentError';
    this.source = source;
    this.issues = issues;
  }
}
