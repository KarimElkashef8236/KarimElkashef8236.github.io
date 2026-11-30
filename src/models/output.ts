// A file the build writes into dist, by its path relative to dist.
export interface OutputFile {
  readonly path: string;
  readonly contents: string;
}
