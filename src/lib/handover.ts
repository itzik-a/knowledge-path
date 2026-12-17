/* Hand a file over from a tap: the share sheet on a touch screen (Files, iCloud Drive, Books), a download elsewhere
   (the Mac app puts downloads in ~/Downloads under their own name). False when the share sheet was cancelled. */
export async function handOver(file: File, title?: string): Promise<boolean> {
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
