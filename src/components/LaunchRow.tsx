/* One row of ⌘K and the Mac app's launcher (PLAN.md §26). No store here: the launcher window has none. */
import { useEffect, useState } from "react";
import { appIcon, iconNow } from "../lib/apps";
import { Glyph } from "./LineIcons";
import type { LaunchIcon, LaunchItem } from "../../shared/launch.ts";

/** A Mac app's own icon (PLAN.md §53); its place stays empty until it comes. */
function AppIcon({ path }: { path: string }) {
  const [src, setSrc] = useState(() => iconNow(path));
  useEffect(() => {
    if (src !== undefined) return;
    let on = true;
    void appIcon(path).then((s) => { if (on) setSrc(s); });
    return () => { on = false; };
  }, [path, src]);
  return src ? <img className="app-icon" src={src} alt="" draggable={false} /> : <span className="app-icon" aria-hidden="true" />;
}

export function LaunchIconView({ icon }: { icon: LaunchIcon }) {
  if (typeof icon === "object" && "app" in icon) return <AppIcon key={icon.app} path={icon.app} />;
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
