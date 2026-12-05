/* Finance's cards fold from their heading and can be put in another order, page by page (Overview, Investments, an
   investment's page, Projection). Which ones are folded is per device (localStorage FOLDS, like Home's cards); the
   order is one choice for all devices (`settings.cards`, synced in the encrypted gist), set in the Arrange sheet
   (drag by the handle, or ↑ ↓ on a focused handle). */
import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { setSettings } from "../state/actions";
import { useAppState } from "../state/store";
import { IconChevronDown, IconGrip, IconSliders } from "./Icons";
import { Sheet } from "./ui";

export type FinPage = "overview" | "investments" | "source" | "projection";
export interface CardDef { id: string; name: string }

// ── folds, per device ─────────────────────────────────────────

const FOLDS = "knowledgePath.finance.folds";
type Folds = Record<string, boolean>; // "page:id" → open
let folds: Folds = (() => { try { return JSON.parse(localStorage.getItem(FOLDS) || "{}") as Folds; } catch { return {}; } })();
const foldListeners = new Set<() => void>();
function setOpen(key: string, open: boolean, byDefault: boolean) {
  folds = { ...folds };
  if (open === byDefault) delete folds[key]; else folds[key] = open;
  try { localStorage.setItem(FOLDS, JSON.stringify(folds)); } catch { /* ignore */ }
  foldListeners.forEach((l) => l());
}
const useFolds = () => useSyncExternalStore((l) => { foldListeners.add(l); return () => { foldListeners.delete(l); }; }, () => folds);

/** A card whose heading folds it. `link` sits at the heading's end (a link or a button); `count` shows beside a
    folded title; `bare` is a section without the card's surface (a list of cards). */
export function FinCard({ page, id, title, link, count, defaultOpen = true, bare, className, children }: {
  page: FinPage; id: string; title: ReactNode; link?: ReactNode; count?: ReactNode; defaultOpen?: boolean; bare?: boolean; className?: string; children: ReactNode;
}) {
  const f = useFolds();
  const key = `${page}:${id}`;
  const open = f[key] ?? defaultOpen;
  return (
    <section className={`${bare ? "fin-section" : "card"} fin-card${open ? "" : " folded"}${className ? " " + className : ""}`}>
      <div className="card-head">
        <h2>
          <button type="button" className="fold-btn" aria-expanded={open} onClick={() => setOpen(key, !open, defaultOpen)}>
            <IconChevronDown className="fold-chev" />
            <span className="fold-title">{title}</span>
            {!open && count != null && <span className="muted small fold-count"> · {count}</span>}
          </button>
        </h2>
        {link}
      </div>
      {open && children}
    </section>
  );
}

// ── order, synced ─────────────────────────────────────────────

/** The page's cards in the chosen order: saved ids that still exist, in their order; others at their default place. */
export function orderOf(saved: string[] | undefined, ids: string[]): string[] {
  if (!saved?.length) return ids;
  const known = saved.filter((id) => ids.includes(id));
  const out = [...known];
  ids.forEach((id, i) => {
    if (out.includes(id)) return;
    const prev = ids.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, id);
  });
  return out;
}

export function useCardOrder(page: FinPage, ids: string[]): string[] {
  const s = useAppState();
  return orderOf(s.settings.cards?.[page], ids);
}

function saveOrder(page: FinPage, order: string[] | null) {
  setSettings((x) => {
    const c = { ...(x.cards ?? {}) };
    if (order) c[page] = order; else delete c[page];
    if (Object.keys(c).length) x.cards = c; else delete x.cards;
  });
}

/** Renders a page's cards in the chosen order (`cards`: id → element; ids with no element are skipped). */
export function Ordered({ page, cards }: { page: FinPage; cards: [string, ReactNode][] }) {
  const order = useCardOrder(page, cards.map(([id]) => id));
  const by = new Map(cards);
  return <>{order.map((id) => <Slot key={id}>{by.get(id)}</Slot>)}</>;
}
const Slot = ({ children }: { children: ReactNode }) => <>{children}</>;

/** The page header's button that opens the Arrange sheet. */
export function ArrangeButton({ page, cards, title }: { page: FinPage; cards: CardDef[]; title: string }) {
  const [open, setOpen] = useState(false);
  if (cards.length < 2) return null;
  return (
    <>
      <button type="button" className="icon-btn" aria-label={`Arrange the cards of ${title}`} title="Arrange cards" onClick={() => setOpen(true)}><IconSliders /></button>
      {open && <ArrangeSheet page={page} cards={cards} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The page's cards dragged by the handle into order (pointer events: a finger, the Pencil, the mouse; ↑ ↓ on a
    focused handle move one too). The list reorders as the card passes its neighbours' middles. Saved on release. */
function ArrangeSheet({ page, cards, title, onClose }: { page: FinPage; cards: CardDef[]; title: string; onClose: () => void }) {
  const ids = cards.map((c) => c.id);
  const order = useCardOrder(page, ids);
  const name = (id: string) => cards.find((c) => c.id === id)?.name ?? id;
  const [drag, setDrag] = useState<{ id: string; list: string[]; startY: number; dy: number } | null>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const list = drag?.list ?? order;
  const f = useFolds();
  const changed = order.join() !== ids.join();

  function onDown(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, list: order, startY: e.clientY, dy: 0 });
  }
  function onMove(e: PointerEvent<HTMLButtonElement>) {
    if (!drag) return;
    let { list: l, startY } = drag;
    const i = l.indexOf(drag.id);
    const me = rows.current.get(drag.id)?.getBoundingClientRect();
    const midOf = (id: string | undefined) => { const r = id ? rows.current.get(id)?.getBoundingClientRect() : undefined; return r && { mid: r.top + r.height / 2, h: r.height }; };
    if (me) {
      const mid = me.top - drag.dy + me.height / 2 + (e.clientY - startY);
      const next = midOf(l[i + 1]), prev = midOf(l[i - 1]);
      const to = next && mid > next.mid ? { j: i + 1, by: next.h } : prev && mid < prev.mid ? { j: i - 1, by: -prev.h } : null;
      if (to) { l = [...l]; [l[i], l[to.j]] = [l[to.j], l[i]]; startY += to.by; }
    }
    setDrag({ ...drag, list: l, startY, dy: e.clientY - startY });
  }
  function onUp() {
    if (drag && drag.list.join() !== order.join()) saveOrder(page, drag.list);
    setDrag(null);
  }
  function onKey(e: KeyboardEvent<HTMLButtonElement>, id: string) {
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    const i = order.indexOf(id), j = i + by;
    if (!by || j < 0 || j >= order.length) return;
    e.preventDefault();
    const l = [...order]; [l[i], l[j]] = [l[j], l[i]];
    saveOrder(page, l);
  }

  return (
    <Sheet title={`Arrange ${title}`} onClose={onClose}>
      <p className="muted small">Drag the cards by the handle into order; the same on every device. Tap a card's heading on the page to fold it (on this device).</p>
      <ul className={`home-cards${drag ? " dragging" : ""}`}>
        {list.map((id) => {
          const me = drag?.id === id;
          const folded = f[`${page}:${id}`] === false;
          return (
            <li key={id} ref={(el) => { if (el) rows.current.set(id, el); else rows.current.delete(id); }}
              className={me ? "lifted" : undefined} style={me ? { transform: `translateY(${drag.dy}px)` } : undefined}>
              <span className="grow">{name(id)}{folded && <span className="muted small"> · folded</span>}</span>
              <button type="button" className="icon-btn grip" aria-label={`Reorder ${name(id)} (drag, or use the arrow keys)`}
                onPointerDown={(e) => onDown(e, id)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
                onKeyDown={(e) => onKey(e, id)}><IconGrip /></button>
            </li>
          );
        })}
      </ul>
      {changed && <button type="button" className="text-btn" onClick={() => saveOrder(page, null)}>Back to the default order</button>}
    </Sheet>
  );
}
