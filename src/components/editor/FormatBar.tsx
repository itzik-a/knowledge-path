/* The format bar under a note with a mouse (PLAN.md §33), Bear's floating capsule: heading and list as small menus,
   checkbox, bold, italic, highlight, link, table, a file or a sketch, and more. It sticks to the bottom of the window
   while the note goes on below it, centred on the note. Touch screens have the keyboard bar (Toolbar.tsx) instead.
   Its buttons keep the editor's selection (no focus taken on press). */
import { EditorView } from "@codemirror/view";
import type { ReactNode } from "react";
import { addImageOrFileTo, attachTo } from "../../lib/attach";
import { openSheet } from "../../lib/sheets";
import { IconCheckbox, IconImage, IconLink, IconList, IconMore, IconPaperclip, IconSketch } from "../Icons";
import { Menu, type MenuItem } from "../ui";
import { linkSel, toggleTask, wrap } from "./commands";
import { setHeading } from "./livePreview";
import { SLASH } from "./slash";

/** Run a slash command at the cursor, as if "/name" had been typed there and chosen. */
const slash = (name: string, path?: string) => (v: EditorView) => {
  const c = SLASH.find((x) => x.names.includes(name));
  const at = v.state.selection.main.head;
  c?.run(v, at, at, { path });
};

export function FormatBar({ view, path }: { view: EditorView; path?: string }) {
  const run = (f: (v: EditorView) => unknown) => () => { f(view); view.focus(); };
  const b = (label: string, f: (v: EditorView) => unknown, icon: ReactNode) => (
    <button type="button" className="fmt-btn" aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={run(f)}>{icon}</button>
  );
  const item = (label: string, f: (v: EditorView) => unknown): MenuItem => ({ label, run: run(f) });
  const head = (level: number) => (v: EditorView) => setHeading(v, v.state.selection.main.head, level);
  return (
    <div className="fmt-bar" role="toolbar" aria-label="Formatting" onMouseDown={(e) => { if ((e.target as HTMLElement).closest("button")) e.preventDefault(); }}>
      <Menu label="Heading" up className="fmt-menu" icon={<span className="fmt-txt">H<small>▾</small></span>} items={[
        item("Heading 1", head(1)), item("Heading 2", head(2)), item("Heading 3", head(3)), item("Text", head(0)),
      ]} />
      {b("Checkbox (⌘↩)", toggleTask, <IconCheckbox width={19} height={19} />)}
      <Menu label="List" up className="fmt-menu" icon={<span className="fmt-ic"><IconList width={19} height={19} /><small>▾</small></span>} items={[
        item("Bullet list", slash("list")), item("Numbered list", slash("num")), item("Quote", slash("quote")), item("Callout", slash("callout")),
      ]} />
      <span className="fmt-sep" aria-hidden="true" />
      {b("Bold (⌘B)", wrap("**"), <span className="fmt-txt b">B</span>)}
      {b("Italic (⌘I)", wrap("*"), <span className="fmt-txt i">I</span>)}
      {b("Highlight (⌘⇧H)", wrap("=="), <span className="fmt-txt hl">H</span>)}
      <span className="fmt-sep" aria-hidden="true" />
      {b("Link a note (⌘K)", linkSel, <IconLink width={18} height={18} />)}
      {b("Table", slash("table"), <span className="fmt-txt tbl" aria-hidden="true">▦</span>)}
      {path && b("Image/File", () => addImageOrFileTo(path), <IconImage width={18} height={18} />)}
      {path && b("Attach a file (encrypted)", () => attachTo(path), <IconPaperclip width={18} height={18} />)}
      {path && b("Sketch", () => openSheet({ kind: "sketch", note: path }), <IconSketch width={18} height={18} />)}
      <Menu label="More formatting" up className="fmt-menu" icon={<IconMore width={18} height={18} />} items={[
        item("Strikethrough (⌘⇧X)", wrap("~~")), item("Inline code", wrap("`")), item("Code block", slash("code")),
        item("Divider", slash("divider")), item("Footnote", slash("footnote", path)), "-",
        { label: "All slash commands…", run: () => openSheet({ kind: "shortcuts" }) },
      ]} />
    </div>
  );
}
