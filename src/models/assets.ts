// A built file the page links to, with its Subresource Integrity hash.
export interface AssetRef {
  readonly href: string;
  readonly integrity: string;
}

// The bundled client code and stylesheets every page loads. css is a list so the build can add
// a generated stylesheet (per-project colors, say) next to the main one later.
export interface ClientAssets {
  readonly css: readonly AssetRef[];
  readonly js: AssetRef;
}
