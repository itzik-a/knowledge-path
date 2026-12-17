/* The feed collector on the device (PLAN.md §43, milestone 177): on the sync service, Run now runs it here (the same
   run as the vault's Feed workflow, feed/collect.ts), reading the sources through the sync service, and keeps its two
   files in the vault (.hub/feed/feed.json and collector.json: sealed and synced, so every device sees the feed). */
import { collect } from "../../feed/collect.ts";
import { setPageFetch } from "../../feed/net.ts";
import { FEED_DATA_PATH, FEED_SETTINGS_PATH, FEED_STATE_PATH, normalizeState, parseFeed, parseFeedSettings } from "../../shared/feed.ts";
import { readFile, unstamped, writeFiles } from "../state/store";
import { pageViaService } from "./proxy";

setPageFetch(pageViaService);

export async function runFeedHere(): Promise<{ added: number; errors: string[] }> {
  let state: unknown;
  try { state = JSON.parse(readFile(FEED_STATE_PATH) ?? ""); } catch { state = undefined; }
  const data = { feed: parseFeed(readFile(FEED_DATA_PATH)), state: normalizeState(state) };
  const r = await collect("request", data, parseFeedSettings(readFile(FEED_SETTINGS_PATH)));
  unstamped(() => writeFiles([
    { path: FEED_DATA_PATH, content: JSON.stringify(data.feed) },
    { path: FEED_STATE_PATH, content: JSON.stringify(data.state) },
  ]));
  return r;
}
