/* The text in an editor against the text in its file (PLAN.md §55, finding 7). The page's own text runs up to 400 ms
   behind typing (the store's index is lazy), so an older text of mine coming back from it says nothing. Until 2026-12-25
   the editor kept the last 30 texts I'd typed and ignored each of them whenever it came: an earlier version put back, or
   an Undo, was in the file but not in the editor, and the next key wrote over it. What counts is the file: as it was
   after the last key, nothing happened; anything else came from elsewhere, and is taken. Pure; tests/editor-file.test.ts. */

export interface FileText {
  /** After a key, once it's written: the file's text now (undefined: there's no file yet). */
  typed(now: string | undefined): void;
  /** When the page is drawn again: the text to put in the editor, or null to leave it as it is. */
  take(now: string | undefined, shown: () => string): string | null;
}

export function fileText(start: string): FileText {
  let had: string | undefined = start;
  return {
    typed(now) { had = now; },
    take(now, shown) {
      if (now === had) return null;
      had = now;
      const text = now ?? "";
      return text === shown() ? null : text;
    },
  };
}
