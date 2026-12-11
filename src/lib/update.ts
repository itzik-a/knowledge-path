/* A new deploy, for pages that stay open for days: the Mac app's windows load the live site once and are then only
   hidden and shown, so without this they'd keep running the version they started with (the launcher until the app
   quits, the main window until ⌘R). Compares the entry script this page runs with the one the site's page names
   now. Production only. */

const ENTRY = /assets\/index-[\w-]+\.js/;
let last = 0;

/** The entry script this page was loaded with. */
function mine(): string | undefined {
  for (const s of document.querySelectorAll<HTMLScriptElement>("script[type=module][src]")) {
    const m = ENTRY.exec(s.src);
    if (m) return m[0];
  }
  return undefined;
}

/** Is a newer version of the site out? Asks at most once per `gapMs`; false offline or when it can't tell. */
export async function newVersionOut(gapMs = 0): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  const now = Date.now();
  if (now - last < gapMs) return false;
  last = now;
  const have = mine();
  if (!have) return false;
  try {
    const res = await fetch(`${location.origin}${location.pathname}?v=${now}`, { cache: "no-store" });
    if (!res.ok) return false;
    const live = ENTRY.exec(await res.text())?.[0];
    return !!live && live !== have;
  } catch {
    return false;
  }
}
