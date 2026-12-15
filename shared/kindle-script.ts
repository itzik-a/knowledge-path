/* What runs on read.amazon.com to read my Kindle library and highlights (PLAN.md §38). DOM-only, no imports: it's
   turned into text (`kindleScript`) and run there, by the Mac app's Kindle window (`kindle_run`, sending with the
   window's one allowed command, `kindle_data`) or by the bookmarklet in any browser (sending to the app's window
   with postMessage).

   - The library: `/kindle-library/search` (the JSON the web reader's own library page loads), 50 a page, with its
     pagination token; each item has asin, title, authors, productUrl (the cover) and percentageRead.
   - Highlights: `/notebook` lists the books that have some (`.kp-notebook-library-each-book`, id = ASIN), and
     `/notebook?asin=…` gives a book's annotations as HTML, a page at a time (`.kp-notebook-annotations-next-page-start`
     holds the next token). Neither is documented, so every selector has a fallback and nothing found is no error.

   Messages: ("progress", { books?, notes?, of? }), ("signin", {}), ("error", { error }), ("done", { items, notes }),
   each payload as JSON text. */

export interface KindleWant { library: boolean; notes: boolean }

export type KindleNotes = { asin: string; title?: string; items: { quote: string; note?: string; where?: string }[] }[];

/** The reader itself. `send` delivers one message. */
export function kindleReader(send: (kind: string, payload: string) => unknown, want: KindleWant) {
  const say = (kind: string, data: unknown) => Promise.resolve(send(kind, JSON.stringify(data)));
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const signedOut = (r: Response) => r.status === 401 || r.status === 403 || /\/ap\/signin|signin/i.test(r.url);
  const html = async (u: string) => {
    const r = await fetch(u, { credentials: "include" });
    if (signedOut(r)) throw new Error("signin");
    if (!r.ok) throw new Error(`${u.split("?")[0]} answered ${r.status}`);
    return new DOMParser().parseFromString(await r.text(), "text/html");
  };
  const textOf = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const valOf = (d: Document, sel: string) => (d.querySelector(sel) as HTMLInputElement | null)?.value ?? "";

  const run = async () => {
    if (!/^read\.amazon\./.test(location.hostname)) { await say("error", { error: "Open read.amazon.com first" }); return; }
    const items: unknown[] = [];
    const notes: KindleNotes = [];
    if (want.library) {
      let token = "";
      for (let page = 0; page < 100; page++) {
        const u = `/kindle-library/search?query=&libraryType=BOOKS&sortType=recency&querySize=50${token ? `&paginationToken=${encodeURIComponent(token)}` : ""}`;
        const r = await fetch(u, { credentials: "include", headers: { accept: "application/json" } });
        if (signedOut(r) || !(r.headers.get("content-type") ?? "").includes("json")) throw new Error("signin");
        if (!r.ok) throw new Error(`the library answered ${r.status}`);
        const j = await r.json() as { itemsList?: unknown[]; paginationToken?: string };
        items.push(...(j.itemsList ?? []));
        await say("progress", { books: items.length });
        if (!j.paginationToken || !j.itemsList?.length || j.paginationToken === token) break;
        token = j.paginationToken;
        await wait(250);
      }
    }
    if (want.notes) {
      const lib = await html("/notebook");
      const books = [...lib.querySelectorAll(".kp-notebook-library-each-book, #kp-notebook-library [id^='B0'], #kp-notebook-library [data-asin]")]
        .map((e) => ({ asin: (e.getAttribute("data-asin") || e.id || "").trim(), title: textOf(e.querySelector("h2, h3")) || undefined }))
        .filter((b, i, all) => /^[A-Z0-9]{10}$/.test(b.asin) && all.findIndex((x) => x.asin === b.asin) === i);
      for (let i = 0; i < books.length; i++) {
        const b = books[i];
        const got: KindleNotes[number]["items"] = [];
        const seen = new Set<string>();
        let token = "", state = "";
        for (let page = 0; page < 60; page++) {
          const d = await html(`/notebook?asin=${b.asin}&contentLimitState=${encodeURIComponent(state)}&token=${encodeURIComponent(token)}`);
          const rows = d.querySelectorAll("#kp-notebook-annotations > div, #kp-notebook-annotations .a-row.a-spacing-base");
          for (const row of rows) {
            const quote = (row.querySelector("[id='highlight']")?.textContent ?? "").trim();
            if (!quote || seen.has(quote)) continue;
            seen.add(quote);
            const note = textOf(row.querySelector("[id='note']"));
            const where = textOf(row.querySelector("[id='annotationHighlightHeader'], [id='annotationNoteHeader'], .kp-notebook-metadata"));
            got.push({ quote, note: note || undefined, where: where || undefined });
          }
          const next = valOf(d, ".kp-notebook-annotations-next-page-start");
          state = valOf(d, ".kp-notebook-content-limit-state") || state;
          if (!next || next === token) break;
          token = next;
          await wait(200);
        }
        if (got.length) notes.push({ asin: b.asin, title: b.title, items: got });
        await say("progress", { books: items.length, notes: i + 1, of: books.length });
        await wait(200);
      }
    }
    await say("done", { items, notes });
  };
  run().catch((e: unknown) => {
    const m = e instanceof Error ? e.message : String(e);
    void say(m === "signin" ? "signin" : "error", m === "signin" ? {} : { error: m });
  });
}

/** The reader as a script for the Mac app's Kindle window: it sends with the window's `kindle_data` command. */
export function kindleScript(want: KindleWant): string {
  return `(${kindleReader.toString()})((kind, payload) => window.__TAURI_INTERNALS__.invoke("kindle_data", { kind, payload }), ${JSON.stringify(want)});`;
}

/** The bookmarklet for any browser: opens the app at #books/kindle first (inside the click, so it isn't blocked),
    waits for it to say it's ready, then reads and posts each message to it. */
export function kindleBookmarklet(app: string, want: KindleWant = { library: true, notes: true }): string {
  const target = new URL(app).origin;
  const body = `(()=>{const w=window.open(${JSON.stringify(app + "#books/kindle")},"kp-kindle");if(!w){alert("Allow pop-ups for this page, then try again.");return}`
    + `let ready=false;const q=[];const post=(kind,payload)=>{const m={kp:"kindle",kind,payload};ready?w.postMessage(m,${JSON.stringify(target)}):q.push(m)};`
    + `addEventListener("message",(e)=>{if(e.source!==w||e.origin!==${JSON.stringify(target)}||!e.data||e.data.kp!=="kindle-ready")return;if(!ready){ready=true;q.splice(0).forEach((m)=>w.postMessage(m,${JSON.stringify(target)}))}});`
    + `(${kindleReader.toString()})(post,${JSON.stringify(want)})})()`;
  return "javascript:" + encodeURIComponent(body);
}
