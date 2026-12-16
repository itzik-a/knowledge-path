/* Opening a book's page at one of its highlights (#books/highlights): the key of the highlight to show is kept here
   for the page to take when it draws its Highlights (DocPage), which scrolls to it and marks it a moment. */
let wanted: { path: string; key: string } | null = null;

export function jumpToHighlight(path: string, key: string) { wanted = { path, key }; }

/** The highlight to show on `path`, once. */
export function takeHighlight(path: string): string | undefined {
  if (!wanted || wanted.path !== path) return undefined;
  const k = wanted.key;
  wanted = null;
  return k;
}
