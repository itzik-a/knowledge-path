/* The preview pane beside the launcher's and ⌘K's rows (PLAN.md §28): the chosen row's page, or what a command
   does. ⌘P hides or shows it (per device). No store here: the launcher window has none, so the HTML comes ready. */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { LaunchItem, LaunchPreview } from "../../shared/launch.ts";
import { LaunchIconView } from "./LaunchRow";
import { LineIcon } from "./LineIcons";

const KEY = "knowledgePath.launchPreview";

/** Whether the pane is wanted (on unless turned off), and the toggle. */
export function usePreviewPref(): [boolean, () => void] {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } });
  const toggle = useCallback(() => setOn((v) => {
    try { localStorage.setItem(KEY, v ? "0" : "1"); } catch { /* private */ }
    return !v;
  }), []);
  return [on, toggle];
}

/** Whether `query` matches now (and again when it changes). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (l) => { const m = matchMedia(query); m.addEventListener("change", l); return () => m.removeEventListener("change", l); },
    () => matchMedia(query).matches,
  );
}

export const canPreview = (it?: LaunchItem) => !!it && (it.id.startsWith("doc:") || it.id.startsWith("topic:"));

/** `preview`: undefined while it's on its way, null when the row isn't a page. */
export function PreviewPane({ item, preview }: { item?: LaunchItem; preview: LaunchPreview | null | undefined }) {
  // keep the last page up for a moment while the next one comes, so the pane doesn't flash
  const [shown, setShown] = useState(preview);
  useEffect(() => {
    if (preview !== undefined) { setShown(preview); return; }
    const t = setTimeout(() => setShown(undefined), 250);
    return () => clearTimeout(t);
  }, [preview]);

  if (!item) return <aside className="launch-preview" aria-label="Preview" />;
  if (shown === undefined && canPreview(item)) return <aside className="launch-preview" aria-label="Preview"><p className="muted">…</p></aside>;
  if (!shown || !canPreview(item)) {
    return (
      <aside className="launch-preview cmd" aria-label="Preview">
        <span className="lp-icon"><LaunchIconView icon={item.icon} /></span>
        <h3 dir="auto">{item.title}</h3>
        {item.sub && <p className="muted" dir="auto">{item.sub}</p>}
        {item.verb && <p className="muted small">↩ {item.verb}</p>}
      </aside>
    );
  }
  return (
    <aside className="launch-preview" aria-label={`Preview of ${shown.title}`}>
      {shown.image && <img className="lp-image" src={shown.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
      <h3 dir="auto">{shown.title}</h3>
      {shown.meta && <p className="muted small lp-meta" dir="auto">{shown.meta}</p>}
      {shown.locked ? <p className="muted"><LineIcon name="lock" size={15} className="inline-glyph" /> Locked: open it in the app to read it.</p>
        : shown.html ? <div className="prose lp-body" dangerouslySetInnerHTML={{ __html: shown.html }} />
        : <p className="muted small">Nothing written yet.</p>}
    </aside>
  );
}
