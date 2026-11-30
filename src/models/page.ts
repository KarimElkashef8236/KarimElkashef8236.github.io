// What the <head> of a page says about it.
export interface PageMeta {
  readonly title: string;
  readonly description: string;
  // absolute URL, or null for pages that shouldn't name one (the 404)
  readonly canonical: string | null;
  readonly robots: 'index' | 'noindex';
}
