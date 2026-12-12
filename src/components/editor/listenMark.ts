/* Listen in the editor (PLAN.md §31): a note's text is read from its lines (src/lib/listen.ts, `bodyBlocks`), so the
   paragraph being read is marked here, a line decoration on its lines, and scrolled into view when it's off screen. */
import { RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from "@codemirror/view";
import { getListen, onListenChange } from "../../lib/listen";

const setLines = StateEffect.define<[number, number] | null>();

const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(setLines)) continue;
      if (!e.value) return Decoration.none;
      const doc = tr.state.doc;
      const b = new RangeSetBuilder<Decoration>();
      const [a, z] = e.value;
      for (let n = Math.max(1, a + 1); n <= Math.min(doc.lines, z + 1); n++) b.add(doc.line(n).from, doc.line(n).from, Decoration.line({ class: "cm-listen" }));
      deco = b.finish();
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const theme = EditorView.baseTheme({
  ".cm-listen": { background: "color-mix(in srgb, var(--accent) 14%, transparent)", borderRadius: "4px", boxShadow: "-6px 0 0 color-mix(in srgb, var(--accent) 14%, transparent), 6px 0 0 color-mix(in srgb, var(--accent) 14%, transparent)" },
});

/** Marks the paragraph Listen is reading while it reads `path`. */
export function listenMark(path?: string) {
  const plugin = ViewPlugin.define((view) => {
    let last = "";
    const sync = () => {
      const s = getListen();
      const lines = path && s?.key === path ? s.blocks[s.i]?.lines ?? null : null;
      const id = lines ? lines.join(":") : "";
      if (id === last) return;
      last = id;
      view.dispatch({ effects: setLines.of(lines) });
      if (!lines || !s?.playing) return;
      const at = view.state.doc.line(Math.min(view.state.doc.lines, lines[0] + 1)).from;
      const c = view.coordsAtPos(at);
      if (!c || c.top < 80 || c.bottom > innerHeight - 160) view.dispatch({ effects: EditorView.scrollIntoView(at, { y: "center" }) });
    };
    // not inside CodeMirror's own update: a microtask later
    const off = onListenChange(() => queueMicrotask(sync));
    queueMicrotask(sync);
    return { destroy: off };
  });
  return [field, plugin, theme];
}
