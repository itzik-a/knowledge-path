/* Making an rsarchive.org EPUB on the device (PLAN.md §43, milestone 177): the scraper's own steps (as
   enricher/epubs.ts's buildEpub), reading through the sync service a page a second. Loaded on first use. */
import { bookFolder } from "../../enricher/rsarchive/markdown.ts";
import { allChapters } from "../../enricher/rsarchive/model.ts";
import { epub } from "../../enricher/rsarchive/epub.ts";
import { contents, scrape } from "../../enricher/rsarchive/scrape.ts";
import { fetcherViaService } from "./proxy";

export async function buildEpubHere(url: string, o: { progress: (done: number, of: number) => void; stopped: () => boolean }) {
  const log = (m: string) => {
    const page = /^\[(\d+)\/(\d+)\]/.exec(m);
    if (page) o.progress(Number(page[1]), Number(page[2]));
  };
  const opts = { fetcher: fetcherViaService({ stopped: o.stopped }), log };
  const c = await contents(url, opts);
  const { book, failed } = await scrape(c, opts);
  const data = epub(book);
  return { file: `${bookFolder(book)}.epub`, data, title: book.title, chapters: allChapters(book).length, failed: failed.length };
}
