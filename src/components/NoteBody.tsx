/* A file's body in the editor (notes, journal days, people, topic overviews and a saved link's notes are always in it,
   PLAN.md §32; recipes and the shopping list for their Edit as text). Saves as I type; a file that doesn't
   exist yet (today's journal entry) is created by the first keystroke. Until CodeMirror has loaded, the reading view
   stands in for it. */
import { registerEditor, registerGoto, registerWhere } from "../lib/insert";
import { getIndex } from "../state/store";
import { joinHighlights, splitHighlights } from "../lib/highlightsSection";
import { WordCount } from "./editor/outline";
import { setBodyOf } from "../state/actions";
import { exists, readFile, writeFile } from "../state/store";
import { bodyOf } from "../../shared/vault.ts";
import { Suspense } from "react";
import { lazyPart } from "../lib/lazy";
import { Markdown } from "./Markdown";

// CodeMirror is most of the app's code: load it the first time something is edited.
const Editor = lazyPart(() => import("./Editor").then((m) => ({ default: m.Editor })));

export function NoteBody({ path, body, placeholder, autoFocus, hideHighlights, onBlur, newFile, wordCount = true, formatBar }: {
  path: string; body: string; placeholder?: string; autoFocus?: boolean; onBlur?: () => void;
  /** the word count under it (notes, journal days and people have theirs in the ⓘ panel) */
  wordCount?: boolean;
  /** with a mouse, the format bar under it (the pages with the BIU button) */
  formatBar?: boolean;
  /** a saved link's notes: its `## Highlights` section stays out of the editor (its own card shows them) */
  hideHighlights?: boolean;
  /** How to create the file if it doesn't exist yet (default: just the body). */
  newFile?: (body: string) => string;
}) {
  const write = (b: string) => {
    // the Highlights section kept out of the editor goes back in, as it is in the file now
    const text = hideHighlights ? joinHighlights(b, splitHighlights(getIndex().docs.get(path)?.body ?? body).section) : b;
    if (exists(path)) setBodyOf(path, text, { lazy: true });
    else if (text.trim()) writeFile(path, newFile ? newFile(text) : text);
  };
  const show = (b: string) => (hideHighlights ? splitHighlights(b).rest : b);
  const fileNow = () => { const c = readFile(path); return c == null ? undefined : show(bodyOf(c)); };
  const shown = show(body);
  return (
    <Suspense fallback={shown.trim() ? <Markdown body={shown} from={path} className="editor-stand-in" /> : <div className="editor loading" aria-busy="true" />}>
      <Editor value={shown} fileNow={fileNow} onChange={write} placeholder={placeholder} autoFocus={autoFocus} onBlur={onBlur} path={path}
        onInsertReady={(insert) => registerEditor(path, insert)} onGotoReady={(g) => registerGoto(path, g)} onWhereReady={(w) => registerWhere(path, w)} formatBar={formatBar} />
      {wordCount && <WordCount body={body} />}
    </Suspense>
  );
}
