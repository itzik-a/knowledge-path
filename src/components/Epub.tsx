/* An EPUB of an rsarchive.org book, made on this device (src/jobs/epubHere.ts, PLAN.md §43) and handed over by Save;
   nothing is kept anywhere. */
import { showToast } from "../lib/toast";
import { IconDownload } from "./Icons";
import { handOver } from "../lib/handover";
import { hubActive } from "../state/hubsync";
import { forgetEpubHere, makeEpubHere, useEpubHere } from "../jobs/epubHere";

/** "EPUB": make one on this device (pages are read through the sync service, so only while signed in). Hidden while
    one is being made or waits to be saved: EpubStatus shows it then. */
export function EpubButton({ url, title, className = "btn ghost sm", label = "EPUB" }: { url: string; title?: string; className?: string; label?: string }) {
  const here = useEpubHere(url);
  if (!hubActive() || here) return null;
  return (
    <button type="button" className={className} onClick={() => void makeEpubHere(url, title)} title="Made on this device, a page a second; not kept in the vault">
      <IconDownload /> {label}
    </button>
  );
}

const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** The EPUB this device is making (on the sync service). */
function EpubHereStatus({ url }: { url: string }) {
  const e = useEpubHere(url);
  if (!e) return null;
  if (e.state === "error") {
    return (
      <div className="epub-status" role="status">
        <span className="grow"><b>Couldn't make the EPUB.</b> <span className="muted">{e.error}</span></span>
        <button type="button" className="btn primary sm" onClick={() => void makeEpubHere(url, e.title)}>Try again</button>
        <button type="button" className="btn ghost sm" onClick={() => forgetEpubHere(url)}>Cancel</button>
      </div>
    );
  }
  if (e.state === "making") {
    return (
      <div className="epub-status" role="status">
        <span className="grow"><b>Making the EPUB</b> <span className="muted">{e.of ? `page ${e.done} of ${e.of}` : "finding its pages"}, a page a second. Keep the app open; it isn't kept in the vault.</span></span>
        <button type="button" className="btn ghost sm" onClick={() => forgetEpubHere(url)}>Cancel</button>
      </div>
    );
  }
  const file = e.file!;
  return (
    <div className="epub-status" role="status">
      <span className="grow">
        <b dir="auto">{e.title}</b> <span className="muted">EPUB · {e.chapters} chapter{e.chapters === 1 ? "" : "s"} · {mb(file.size)}{e.failed ? ` · ${e.failed} pages couldn't be read` : ""}</span>
      </span>
      <button type="button" className="btn primary sm" onClick={() => void handOver(file, e.title).then((ok) => { if (ok) { forgetEpubHere(url); showToast("Saved"); } })}><IconDownload /> Save EPUB</button>
      <button type="button" className="btn ghost sm" onClick={() => forgetEpubHere(url)}>Discard</button>
    </div>
  );
}

/** Where an EPUB being made here is: being made, ready to save, or failed. Nothing when none was asked for. */
export const EpubStatus = EpubHereStatus;
