/* "Attach a file" from places that shouldn't load the attachments' state themselves (the editor's slash
   commands and keyboard bar, which tests load without a browser): src/state/attachments.ts registers the
   picker at start. Call it from a tap, so the system's file picker may open. */
let picker: ((note: string) => void) | null = null;
export function registerAttach(f: (note: string) => void) { picker = f; }
export function attachTo(note: string) { picker?.(note); }
