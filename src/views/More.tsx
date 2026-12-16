/* #more: the iPhone's More tab. Everything the sidebar has that isn't in this device's tab bar (src/lib/nav.ts), as a
   grid to see at a glance, then Pinned, Training and Finance; Edit tabs chooses the tab bar (src/state/tabs.ts). */
import { useState } from "react";
import { pinnedDocs } from "../../shared/index.ts";
import { DEFAULT_TABS, DEST, DESTS, MAX_TABS, type Dest, type DestId } from "../lib/nav";
import { docHref, tagHref } from "../lib/route";
import { useIndex } from "../state/store";
import { usePinnedTags } from "../state/tagpins";
import { addTab, moveTab, removeTab, setTabs, useTabs } from "../state/tabs";
import { docIcon, docLabel } from "../components/bits";
import { LineIcon } from "../components/LineIcons";
import { useMedia } from "../components/ui";
import { IconChevronDown, IconMinus, IconMore, IconPlus } from "../components/Icons";
import { TRAIN_SECTIONS, TrainSettingsIcon, trainHref } from "../workout/nav";
import { FIN_SECTIONS, FinSettingsIcon, finHref } from "../finance/nav";

/** Counts shown beside a place (the Inbox, cards due, reminders to clear, things to buy). */
export type NavCounts = Partial<Record<DestId, number>>;
/** The counts that ask for attention: the More tab shows a dot when one of these is waiting behind it. */
export const ATTENTION: DestId[] = ["inbox", "review", "reminders"];

export function More({ counts }: { counts: NavCounts }) {
  const tabs = useTabs();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className="page-head row-head">
        <h1 className="display">More</h1>
        <div className="head-actions">
          <button type="button" className={`btn sm${editing ? " primary" : ""}`} onClick={() => setEditing((e) => !e)} aria-pressed={editing}>
            {editing ? "Done" : "Edit tabs"}
          </button>
        </div>
      </div>
      {editing ? <EditTabs tabs={tabs} /> : <Places tabs={tabs} counts={counts} />}
    </>
  );
}

function Places({ tabs, counts }: { tabs: DestId[]; counts: NavCounts }) {
  const ix = useIndex();
  const pinned = pinnedDocs(ix);
  const pinnedTags = usePinnedTags();
  const left = (group: Dest["group"]) => DESTS.filter((d) => d.group === group && !tabs.includes(d.id));
  const main = left("main"), more = left("more");
  return (
    <div className="more-page">
      {main.length > 0 && <Grid label="Sections" items={main} counts={counts} />}
      {more.length > 0 && <Grid label="More" title="More" items={more} counts={counts} />}
      {(pinned.length > 0 || pinnedTags.length > 0) && (
        <section aria-label="Pinned" className="more-group">
          <h2 className="settings-group-title">Pinned</h2>
          <ul className="settings-list">
            {pinned.map((d) => (
              <li key={d.path}>
                <a className="settings-row more-row" href={docHref(d.path)}>
                  <span className="settings-icon"><LineIcon name={docIcon(d)} size={19} /></span>
                  <span className="grow clamp1" dir="auto">{docLabel(d)}</span>
                </a>
              </li>
            ))}
            {pinnedTags.map((tag) => (
              <li key={"#" + tag}>
                <a className="settings-row more-row" href={tagHref(tag)}>
                  <span className="settings-icon" aria-hidden="true">#</span>
                  <span className="grow clamp1" dir="auto">{tag}</span>
                  <span className="side-count">{ix.tags.get(tag)?.length ?? 0}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Area title="Training" links={[
        ...TRAIN_SECTIONS.map(({ id, label, Icon }) => ({ key: id || "today", href: trainHref(id), label, Icon })),
        { key: "settings", href: trainHref("settings"), label: "Settings", Icon: TrainSettingsIcon },
      ]} />
      <Area title="Finance" links={[
        ...FIN_SECTIONS.map(({ id, label, Icon }) => ({ key: id || "overview", href: finHref(id), label, Icon })),
        { key: "settings", href: finHref("settings"), label: "Settings", Icon: FinSettingsIcon },
      ]} />
    </div>
  );
}

function Grid({ label, title, items, counts }: { label: string; title?: string; items: Dest[]; counts: NavCounts }) {
  return (
    <section aria-label={label} className="more-group">
      {title && <h2 className="settings-group-title">{title}</h2>}
      <div className="more-grid">
        {items.map(({ id, label, href, Icon }) => {
          const n = counts[id] ?? 0;
          return (
            <a key={id} className="more-tile" href={href} aria-label={n ? `${label} (${n})` : undefined}>
              <Icon width={24} height={24} />
              <span>{label}</span>
              {n > 0 && <span className="badge">{n}</span>}
            </a>
          );
        })}
      </div>
    </section>
  );
}

function Area({ title, links }: { title: string; links: { key: string; href: string; label: string; Icon: Dest["Icon"] }[] }) {
  return (
    <section aria-label={title} className="more-group">
      <h2 className="settings-group-title">{title}</h2>
      <div className="more-grid">
        {links.map(({ key, href, label, Icon }) => (
          <a key={key} className="more-tile" href={href}><Icon width={24} height={24} /><span>{label}</span></a>
        ))}
      </div>
    </section>
  );
}

function EditTabs({ tabs }: { tabs: DestId[] }) {
  const wide = useMedia("(min-width: 768px)");
  const full = tabs.length >= MAX_TABS;
  const rest = DESTS.filter((d) => !tabs.includes(d.id));
  const usual = tabs.join() === DEFAULT_TABS.join();
  return (
    <div className="more-page">
      <p className="muted small">
        The tab bar on this device: up to {MAX_TABS} tabs, then More.{wide && " It shows when the window is narrow, as on the iPhone."}
      </p>
      <section aria-label="In the tab bar" className="more-group">
        <h2 className="settings-group-title">In the tab bar</h2>
        <ul className="settings-list">
          {tabs.map((id, i) => {
            const { label, Icon } = DEST[id];
            return (
              <li key={id}>
                <div className="settings-row more-row">
                  <span className="settings-icon"><Icon width={20} height={20} /></span>
                  <span className="grow">{label}</span>
                  <button type="button" className="icon-btn subtle" disabled={i === 0} onClick={() => moveTab(tabs, id, -1)} aria-label={`Move ${label} left`}>
                    <IconChevronDown width={18} height={18} style={{ rotate: "90deg" }} />
                  </button>
                  <button type="button" className="icon-btn subtle" disabled={i === tabs.length - 1} onClick={() => moveTab(tabs, id, 1)} aria-label={`Move ${label} right`}>
                    <IconChevronDown width={18} height={18} style={{ rotate: "-90deg" }} />
                  </button>
                  <button type="button" className="icon-btn subtle danger" disabled={tabs.length <= 1} onClick={() => removeTab(tabs, id)} aria-label={`Remove ${label} from the tab bar`}>
                    <IconMinus width={18} height={18} />
                  </button>
                </div>
              </li>
            );
          })}
          <li>
            <div className="settings-row more-row muted">
              <span className="settings-icon"><IconMore width={20} height={20} /></span>
              <span className="grow">More</span><span className="small muted">Always last</span>
            </div>
          </li>
        </ul>
        {!usual && <button type="button" className="text-btn more-reset" onClick={() => setTabs(DEFAULT_TABS)}>Back to Home, Topics, Library and Notes</button>}
      </section>
      <section aria-label="Add a tab" className="more-group">
        <h2 className="settings-group-title">Add a tab</h2>
        {full && <p className="muted small">The tab bar is full: remove one to add another.</p>}
        <div className="more-grid">
          {rest.map(({ id, label, Icon }) => (
            <button key={id} type="button" className="more-tile" disabled={full} onClick={() => addTab(tabs, id)} aria-label={`Add ${label} to the tab bar`}>
              <Icon width={24} height={24} />
              <span>{label}</span>
              <IconPlus className="more-add" width={16} height={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
