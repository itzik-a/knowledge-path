/* "Attach a file" from places that shouldn't load the attachments' state themselves (the editor's slash
   commands and keyboard bar, which tests load without a browser): src/state/attachments.ts registers the
   picker at start. Call it from a tap, so the system's file picker may open. */
let picker: ((note: string) => void) | null = null;
export function registerAttach(f: (note: string) => void) { picker = f; }
export function attachTo(note: string) { picker?.(note); }

/* Pictures the same way (src/state/images.ts registers it at start): `files` from a drop or a paste, or null for
   the picker (call that from a tap). `end`: after the note's last line instead of at the cursor. `any`: the picker
   offers every file, not only pictures (pictures become images, anything else a locked file, as a drop does). */
type AddImages = (note: string, files: File[] | null, o?: { end?: boolean; any?: boolean }) => void;
let images: AddImages | null = null;
export function registerImages(f: AddImages) { images = f; }
export function addImagesTo(note: string, files: File[] | null = null, o?: { end?: boolean; any?: boolean }) { images?.(note, files, o); }
/** The format bar's and keyboard bar's Image/File button: the picker with every file. Call from a tap. */
export const addImageOrFileTo = (note: string) => addImagesTo(note, null, { any: true });
