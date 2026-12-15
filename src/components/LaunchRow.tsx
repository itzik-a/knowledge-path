/* One row of ⌘K and the Mac app's launcher (PLAN.md §26). No store here: the launcher window has none. */
import { Glyph } from "./LineIcons";
import type { LaunchIcon, LaunchItem } from "../../shared/launch.ts";

export function LaunchIconView({ icon }: { icon: LaunchIcon }) {
  return typeof icon === "string" ? <span aria-hidden="true"><Glyph value={icon} size={19} /></span> : <span className="swatch" style={{ background: icon.color }} />;
}

export function LaunchRow({ item, i, sel, onPick, onHover, prefix }: {
  item: LaunchItem; i: number; sel: boolean; prefix: string;
  onPick: (it: LaunchItem) => void; onHover: (i: number) => void;
}) {
  return (
    <li id={`${prefix}-${i}`} role="option" aria-selected={sel}>
      <a href={item.href ?? item.url ?? "#"} onClick={(e) => { e.preventDefault(); onPick(item); }} onMouseMove={() => { if (!sel) onHover(i); }}>
        <span className="sr-icon"><LaunchIconView icon={item.icon} /></span>
        <span className="item-main">
          <span className="item-title" dir="auto">{item.title}</span>
          {item.sub && <span className="item-meta clamp" dir="auto">{item.sub}</span>}
        </span>
        {sel && item.verb && <span className="sr-verb">{item.verb} ↩</span>}
      </a>
    </li>
  );
}
