/* EPUBs of rsarchive.org books, made by the sync service and saved from here (src/state/epubjobs.ts, PLAN.md §54):
   the button that starts one, how it's going on the link's page, and on Home the ones ready to save. */
import { useEffect } from "react";
import { hubActive } from "../state/hubsync";
import { dropEpub, makeEpub, saveEpub, shown, useEpubAsked, useEpubFile, useEpubFor, useEpubs, type EpubJob } from "../state/epubjobs";
import { IconDownload } from "./Icons";

/** Starts one. Hidden while one of this link is being made or waits to be saved (EpubStatus shows it), and on a device
    that isn't on the sync service, which makes them. */
export function EpubButton({ url, className = "btn ghost sm", label = "EPUB" }: { url: string; className?: string; label?: string }) {
  const job = useEpubFor(url), asked = useEpubAsked(url);
  if (!hubActive() || job) return null;
  return (
    <button type="button" className={className} disabled={asked} onClick={() => void makeEpub(url)} title="Made by the sync service, a page a second; not kept in the vault">
      <IconDownload /> {label}
    </button>
  );
}

const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const progress = (j: EpubJob) =>
  j.state === "waiting" ? "waiting for its turn" : j.total ? `${j.what === "images" ? "picture" : "chapter"} ${j.done} of ${j.total}` : "finding its pages";

function EpubLine({ job: j }: { job: EpubJob }) {
  const here = useEpubFile(j.id);
  useEffect(() => { shown.add(j.id); return () => { shown.delete(j.id); }; }, [j.id]);
  if (j.state === "failed") {
    return (
      <div className="epub-status" role="status">
        <span className="grow"><b>Couldn't make the EPUB{j.title ? <> of <bdi>{j.title}</bdi></> : null}.</b> <span className="muted">{j.error ? `${j.error}. ` : ""}A contents page or a chapter of the edition you want works best as the link.</span></span>
        <button type="button" className="btn primary sm" onClick={() => void makeEpub(j.url)}>Try again</button>
        <button type="button" className="btn ghost sm" onClick={() => void dropEpub(j.id)}>Dismiss</button>
      </div>
    );
  }
  if (j.state !== "ready") {
    return (
      <div className="epub-status" role="status">
        <span className="grow"><b>Making the EPUB</b> <span className="muted">({progress(j)}). You can close the app: it goes on, and the app offers to save it when it's done.</span></span>
        <button type="button" className="btn ghost sm" onClick={() => void dropEpub(j.id)}>Cancel</button>
      </div>
    );
  }
  return (
    <div className="epub-status" role="status">
      <span className="grow">
        <b><bdi>{j.title}</bdi> is ready.</b> <span className="muted">EPUB · {j.chapters} chapter{j.chapters === 1 ? "" : "s"} · {mb(j.size)}{j.missing ? ` · ${j.missing} page${j.missing === 1 ? "" : "s"} couldn't be read` : ""}</span>
      </span>
      <button type="button" className="btn primary sm" disabled={!here} onClick={() => void saveEpub(j)}><IconDownload /> {here ? "Save EPUB" : "Getting it…"}</button>
      <button type="button" className="btn ghost sm" onClick={() => void dropEpub(j.id)}>Discard</button>
    </div>
  );
}

/** On a link's page: its EPUB being made, ready to save, or why it failed. Nothing when none was asked for. */
export function EpubStatus({ url }: { url: string }) {
  const job = useEpubFor(url);
  return job ? <EpubLine key={job.id} job={job} /> : null;
}

/** On Home: the ones that ended, to save (or to try again). */
export function EpubOffers() {
  const ended = useEpubs().filter((j) => j.state === "ready" || j.state === "failed");
  if (!ended.length) return null;
  return (
    <section className="card epub-offers" aria-label="EPUBs">
      {ended.map((j) => <EpubLine key={j.id} job={j} />)}
    </section>
  );
}
