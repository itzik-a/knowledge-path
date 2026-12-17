/* The note editor that's open, so something outside it can reach it: a new sketch put in at the cursor, the outline
   moving the cursor to a heading. */
/** `end`: after the last line instead of at the cursor; `focus`: focus the editor after. "¦" in the text is where the
    cursor goes. */
export interface InsertOpts { end?: boolean; focus?: boolean }
type Insert = (text: string, o?: InsertOpts) => void;
type Goto = (line: number) => void;

const open = new Map<string, Insert>();
const gotos = new Map<string, Goto>();
const wheres = new Map<string, () => number>();

/** Called by NoteBody when its editor mounts (with a function) and unmounts (with null). */
export function registerEditor(path: string, insert: Insert | null) {
  if (insert) open.set(path, insert); else open.delete(path);
}
export function registerGoto(path: string, goto: Goto | null) {
  if (goto) gotos.set(path, goto); else gotos.delete(path);
}

/** The notes whose editor is open, the latest opened last. */
export const openEditors = () => [...open.keys()];

/** Put text in the open editor of this note, on its own line at the cursor. False if it isn't open. */
export function insertInEditor(path: string, text: string, o?: InsertOpts): boolean {
  const f = open.get(path);
  if (!f) return false;
  f(text, o);
  return true;
}

/** Move the open editor's cursor to a line (0-based) of the body, at the top of the view. False if it isn't open. */
export function gotoInEditor(path: string, line: number): boolean {
  const f = gotos.get(path);
  if (!f) return false;
  f(line);
  return true;
}


/** Called by NoteBody: a function giving the body's line (0-based) at the top of the window, under the note's bar. */
export function registerWhere(path: string, where: (() => number) | null) {
  if (where) wheres.set(path, where); else wheres.delete(path);
}

/** The line (0-based) of this note's open editor at the top of the window, or null if it isn't open. */
export function whereInEditor(path: string): number | null {
  const f = wheres.get(path);
  return f ? f() : null;
}
