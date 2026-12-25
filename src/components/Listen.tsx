/* Listen's button and dock (src/lib/listen.ts does the reading). The button reads the element it's given (an article,
   a chapter, a note, a summary); the dock shows what's being read anywhere in the app: back a paragraph, play / pause,
   next, the speed, and stop; a tap on the title goes back to the page. A locked page is read by this device's own
   voice only, whichever button starts it. */
import { useEffect, type RefObject } from "react";
import { attachListen, canListen, placeOf, RATES, restartListen, setListenRate, startListen, stepListen, stopListen, textBlocks, toggleListen, useListen, collectBlocks } from "../lib/listen";
import { showToast } from "../lib/toast";
import { go } from "../lib/route";
import { isLocked } from "../state/store";
import { IconClose, IconListen, IconPause, IconPlay, IconSkipBack, IconSkipNext } from "./Icons";

const IOS_NOTE = "knowledgePath.listenNoted";

/** `root`: the element whose drawn text is read; `body`: a note's text, read from the text (the editor's pages). */
type ListenTarget = { root?: RefObject<HTMLElement | null>; body?: string; listenKey: string; title: string; href: string };

/** Start reading aloud, or pause / go on when it's the one being read. */
function startOrToggle({ root, body, listenKey, title, href }: ListenTarget, mine: boolean) {
  if (mine) return toggleListen();
  const el = root?.current;
  if (body == null && !el) return;
  const n = (body != null ? textBlocks(body) : collectBlocks(el!)).blocks.length;
  const from = placeOf(listenKey, n);
  if (!startListen({ key: listenKey, title, href, root: el, body, onDevice: isLocked(listenKey.replace(/#summary$/, "")) })) { showToast("Nothing to read here yet"); return; }
  if (from != null) showToast(`Picking up at paragraph ${from + 1} of ${n}`, { label: "From the start", run: restartListen });
  else if (matchMedia("(pointer: coarse)").matches && !localStorage.getItem(IOS_NOTE)) {
    localStorage.setItem(IOS_NOTE, "1");
    showToast("Reading stops if the screen locks or you leave the app");
  }
}

/** While it's this page being read, mark the paragraph on a copy drawn again (back on the page, a new render). */
function useListenMark(t: ListenTarget, on = true) {
  const s = useListen();
  const mine = s?.key === t.listenKey;
  useEffect(() => { if (on && mine && t.root?.current) attachListen(t.listenKey, t.root.current); });
  return { mine, playing: mine && !!s?.playing };
}

/** Read `root` aloud; while it's this page being read, the button pauses and plays it. */
export function ListenButton({ root, body, listenKey, title, href, className = "icon-btn subtle", label = "Listen", withLabel, disabled }: ListenTarget & {
  className?: string; label?: string;
  /** show the word beside the icon (a button, not an icon button) */
  withLabel?: boolean; disabled?: boolean;
}) {
  const { mine, playing } = useListenMark({ root, body, listenKey, title, href });
  if (!canListen()) return null;
  const text = playing ? "Pause reading" : mine ? "Go on reading" : label;
  return (
    <button type="button" className={`${className}${mine ? " on" : ""}`} aria-pressed={playing} aria-label={text} title={text} onClick={() => startOrToggle({ root, body, listenKey, title, href }, mine)} disabled={disabled}>
      {playing ? <IconPause /> : <IconListen />}{withLabel && <span>{mine ? (playing ? "Pause" : "Play") : label}</span>}
    </button>
  );
}

/** The same as a More menu item (the phone's Back row has no room for the button); null where it can't read or is off. */
export function useListenItem(t: ListenTarget, on: boolean) {
  const { mine, playing } = useListenMark(t, on);
  if (!on || !canListen()) return null;
  return { label: playing ? "Pause reading" : mine ? "Go on reading" : "Listen", run: () => startOrToggle(t, mine) };
}

const rateText = (r: number) => `${r}×`;

/** What's being read, on every page. */
export function ListenDock() {
  const s = useListen();
  // other docks and the Highlight button move up while it's there
  useEffect(() => {
    document.documentElement.classList.toggle("listening", !!s);
    return () => document.documentElement.classList.remove("listening");
  }, [s]);
  if (!s) return null;
  const nextRate = RATES[(RATES.indexOf(s.rate) + 1) % RATES.length] ?? 1;
  return (
    <div className="listen-dock" role="region" aria-label="Reading aloud">
      <button type="button" className="icon-btn" onClick={() => stepListen(-1)} aria-label="Paragraph before"><IconSkipBack /></button>
      <button type="button" className="icon-btn listen-play" onClick={toggleListen} aria-label={s.playing ? "Pause" : "Play"}>{s.playing ? <IconPause /> : <IconPlay />}</button>
      <button type="button" className="icon-btn" onClick={() => stepListen(1)} aria-label="Next paragraph"><IconSkipNext /></button>
      <button type="button" className="listen-title" onClick={() => { if (location.hash !== s.href) go(s.href); }} title="Go to the page">
        <span className="small" dir="auto">{s.title}</span>
        <span className="listen-count">{s.i + 1} / {s.blocks.length}</span>
      </button>
      <button type="button" className="listen-rate" onClick={() => setListenRate(nextRate)} aria-label={`Speed ${rateText(s.rate)}; change to ${rateText(nextRate)}`}>{rateText(s.rate)}</button>
      <button type="button" className="icon-btn" onClick={() => stopListen()} aria-label="Stop reading"><IconClose /></button>
    </div>
  );
}
