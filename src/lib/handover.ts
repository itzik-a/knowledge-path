/* Hand a file over from a tap: the share sheet on a touch screen (Files, iCloud Drive, Books), a download elsewhere
   (the Mac app puts downloads in ~/Downloads under their own name). */

function download(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

const canShare = (file: File) => matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [file] });

/** False when the share sheet was cancelled. */
export async function handOver(file: File, title?: string): Promise<boolean> {
  if (!canShare(file)) { download(file); return true; }
  try { await navigator.share({ files: [file], title }); }
  catch (e) { if ((e as Error).name === "AbortError") return false; throw e; }
  return true;
}

export type Saved = "shared" | "downloaded" | "cancelled";

/** Training's and Finance's backups: which way it went, and a download when the share sheet couldn't open. */
export async function saveFile(file: File): Promise<Saved> {
  if (canShare(file)) {
    try { return (await handOver(file)) ? "shared" : "cancelled"; }
    catch { /* a download instead */ }
  }
  download(file);
  return "downloaded";
}
