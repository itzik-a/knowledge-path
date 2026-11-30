/* Listen's button and dock (src/lib/listen.ts does the reading). The button reads the element it's given (an article,
   a chapter, a note, a summary); the dock shows what's being read anywhere in the app: back a paragraph, play / pause,
   next, the speed, and stop; a tap on the title goes back to the page. */
import { useEffect, type RefObject } from "react";
import { attachListen, canListen, placeOf, RATES, restartListen, setListenRate, startListen, stepListen, stopListen, toggleListen, useListen, collectBlocks } from "../lib/listen";
import { showToast } from "../lib/toast";
import { go } from "../lib/route";
import { IconClose, IconListen, IconPause, IconPlay, IconSkipBack, IconSkipNext } from "./Icons";

const IOS_NOTE = "knowledgePath.listenNoted";

/** Read `root` aloud; while it's this page being read, the button pauses and plays it. */
export function ListenButton({ root, listenKey, title, href, className = "icon-btn subtle", label = "Listen", withLabel, disabled }: {
  root: RefObject<HTMLElement | null>; listenKey: string; title: string; href: string; className?: string; label?: string;
  /** show the word beside the icon (a button, not an icon button) */
  withLabel?: boolean; disabled?: boolean;
}) {
  const s = useListen();
  const mine = s?.key === listenKey;
  // back on the page (or it was drawn again): mark the paragraph on the new copy
  useEffect(() => { if (mine && root.current) attachListen(listenKey, root.current); });
  if (!canListen()) return null;
  const start = () => {
    if (mine) return toggleListen();
    const el = root.current;
    if (!el) return;
    const n = collectBlocks(el).blocks.length;
    const from = placeOf(listenKey, n);
    if (!startListen({ key: listenKey, title, href, root: el })) { showToast("Nothing to read here yet"); return; }
    if (from != null) showToast(`Picking up at paragraph ${from + 1} of ${n}`, { label: "From the start", run: restartListen });
    else if (matchMedia("(pointer: coarse)").matches && !localStorage.getItem(IOS_NOTE)) {
      localStorage.setItem(IOS_NOTE, "1");
      showToast("Reading stops if the screen locks or you leave the app");
    }
  };
  const text = mine && s.playing ? "Pause reading" : mine ? "Go on reading" : label;
  return (
    <button type="button" className={`${className}${mine ? " on" : ""}`} aria-pressed={mine && s.playing} aria-label={text} title={text} onClick={start} disabled={disabled}>
      {mine && s.playing ? <IconPause /> : <IconListen />}{withLabel && <span>{mine ? (s.playing ? "Pause" : "Play") : label}</span>}
    </button>
  );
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
