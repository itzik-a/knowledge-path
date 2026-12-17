/* Files dropped or pasted into a note (PLAN.md §44): a drop puts the cursor where the files land (a line shows
   where while dragging) and hands them to src/state/images.ts through lib/attach.ts: pictures become images, other
   files locked files. A paste with pictures on the clipboard (a screenshot, a copied photo) does the same at the
   cursor; text pastes as before (editor/paste.ts). */
import { dropCursor, EditorView } from "@codemirror/view";
import { addImagesTo } from "../../lib/attach";

const hasFiles = (dt: DataTransfer | null) => !!dt && [...dt.types].includes("Files");

export function fileInput(path: string | undefined) {
  if (!path) return [];
  return [
    dropCursor(),
    EditorView.domEventHandlers({
      dragover(e) {
        if (!hasFiles(e.dataTransfer)) return false;
        e.preventDefault();
        e.dataTransfer!.dropEffect = "copy";
        return false; // the drop cursor follows
      },
      drop(e, view) {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (!files.length) return false;
        e.preventDefault();
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.doc.length;
        view.dispatch({ selection: { anchor: pos } });
        view.focus();
        addImagesTo(path, files);
        return true;
      },
      paste(e) {
        const files = [...(e.clipboardData?.files ?? [])].filter((f) => /^image\//i.test(f.type) && !/svg/i.test(f.type));
        if (!files.length) return false;
        e.preventDefault();
        addImagesTo(path, files);
        return true;
      },
    }),
  ];
}
