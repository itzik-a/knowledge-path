/* An EPUB of an rsarchive.org book, made on GitHub on request and never kept in the vault
   (enricher/epubs.ts): ask for it, see it being made, save it, and it's removed from GitHub. On the sync service
   (PLAN.md §43) this device makes it (src/jobs/epubHere.ts) and Save hands it over; nothing is kept anywhere. */
import { useEffect, useState } from "react";
import { epubRequestFor, forgetEpub, requestEpub, type EpubReq } from "../state/actions";
import { useVault } from "../state/store";
import { fetchVaultFile } from "../state/sync";
import { showToast } from "../lib/toast";
import { IconDownload } from "./Icons";
import { hubActive } from "../state/hubsync";
import { forgetEpubHere, makeEpubHere, useEpubHere } from "../jobs/epubHere";

export function useEpubRequest(url?: string): EpubReq | undefined {
  useVault();
  return url ? epubRequestFor(url) : undefined;
}

/** "EPUB": ask for one. Hidden while one is asked for: EpubStatus shows it then (cancel, retry, save). */
export function EpubButton({ url, title, className = "btn ghost sm", label = "EPUB" }: { url: string; title?: string; className?: string; label?: string }) {
  const req = useEpubRequest(url);
  const here = useEpubHere(url);
  if (hubActive()) {
    if (here) return null;
    return (
      <button type="button" className={className} onClick={() => void makeEpubHere(url, title)} title="Made on this device, a page a second; not kept in the vault">
        <IconDownload /> {label}
      </button>
    );
  }
  if (req) return null;
  return (
    <button type="button" className={className} onClick={() => requestEpub(url, title)} title="Made on GitHub in a few minutes; not kept in the vault">
      <IconDownload /> {label}
    </button>
  );
}

const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Hand a file over within the tap: the share sheet on a touch screen (Books, Files), a download elsewhere. False when cancelled. */
async function handOver(file: File, title?: string): Promise<boolean> {
  const touch = matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); }
    catch (e) { if ((e as Error).name === "AbortError") return false; throw e; }
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }
  return true;
}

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

/** Where an asked-for EPUB is: being made, ready to save, or failed. Nothing when none was asked for. */
export function EpubStatus({ url }: { url: string }) {
  return hubActive() ? <EpubHereStatus url={url} /> : <EpubOnGitHub url={url} />;
}

function EpubOnGitHub({ url }: { url: string }) {
  const req = useEpubRequest(url);
  const ready = req?.ready;
  const [file, setFile] = useState<File | null>(null);
  const [fetchError, setFetchError] = useState("");

  // Fetch it as soon as it's ready, so Save hands it over within the tap (iOS wants that for share and download).
  useEffect(() => {
    setFile(null);
    setFetchError("");
    if (!ready) return;
    let live = true;
    fetchVaultFile(ready.file, ready.branch)
      .then((b) => { if (live) setFile(new File([b], ready.file, { type: "application/epub+zip" })); })
      .catch((e: Error) => { if (live) setFetchError(e.message); });
    return () => { live = false; };
  }, [ready?.branch, ready?.file]);

  if (!req) return null;

  const save = async () => {
    if (!file) return;
    if (!(await handOver(file, ready?.title))) return; // kept: try again
    forgetEpub(req);
    showToast("Saved. It's removed from GitHub too");
  };

  if (req.error || fetchError) {
    return (
      <div className="epub-status" role="status">
        <span className="grow"><b>Couldn't make the EPUB.</b> <span className="muted">{req.error || fetchError}</span></span>
        <button type="button" className="btn primary sm" onClick={() => requestEpub(req.url, req.title)}>Try again</button>
        <button type="button" className="btn ghost sm" onClick={() => forgetEpub(req)}>Cancel</button>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="epub-status" role="status">
        <span className="grow"><b>Making the EPUB</b> <span className="muted">on GitHub, a page a second: it's here in a few minutes. It isn't kept in the vault.</span></span>
        <button type="button" className="btn ghost sm" onClick={() => forgetEpub(req)}>Cancel</button>
      </div>
    );
  }
  return (
    <div className="epub-status" role="status">
      <span className="grow">
        <b dir="auto">{ready.title}</b> <span className="muted">EPUB · {ready.chapters} chapter{ready.chapters === 1 ? "" : "s"} · {mb(ready.size)}{req.note ? ` · ${req.note}` : ""}</span>
      </span>
      <button type="button" className="btn primary sm" disabled={!file} onClick={() => void save()}><IconDownload /> {file ? "Save EPUB" : "Getting it…"}</button>
      <button type="button" className="btn ghost sm" onClick={() => forgetEpub(req)}>Discard</button>
    </div>
  );
}
