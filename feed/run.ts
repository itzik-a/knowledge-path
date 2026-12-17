/* The feed collector (from Feed Path), run by the vault's Feed workflow (see vault-template/.github/workflows/feed.yml)
   when I tap Run now. It never asks Claude (PLAN.md §21).

   A run reads every enabled source (items from the last 48 hours it hasn't seen, plus any that the reading passes of
   the old automatic runs saved), and turns each new item into a plain entry: its headline, the feed's own excerpt as
   the line under it, the feed topics its source hints. The same article from two feeds is one entry (the same key);
   near-identical headlines are joined, also to entries from the last 48 hours. Then it prunes and writes the `feed`
   branch.

   node feed/run.ts --vault <dir> --request    Run now: a run if a request in .hub/requests/feed-*.json hasn't been
                                                answered yet (else nothing); answers them in feed.json
   node feed/run.ts --vault <dir> --manual     Run workflow by hand: a run
   node feed/run.ts [--vault <dir>] --local    feed/out/ instead of the branch
   node feed/run.ts --dry                      feed/out/, fewer items a source (for trying the plumbing)
   --scheduled and --read-only (the removed automatic runs) do nothing. */
import { appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { RunInfo } from "../shared/feed.ts";
import { readBranch, readFolder, readRequests, readSettings, writeBranch, writeFolder, type Data } from "./files.ts";
import { collect } from "./collect.ts";

const argv = process.argv.slice(2);
const args = new Set(argv);
const VAULT = argv.includes("--vault") ? argv[argv.indexOf("--vault") + 1] : undefined;
const DRY = args.has("--dry");
/** feed/out/ instead of the branch: --local, or --dry without a vault */
const LOCAL = args.has("--local") || (DRY && !VAULT);
const OUT = fileURLToPath(new URL("./out/", import.meta.url));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const now = Date.now();
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Plan = { kind: NonNullable<RunInfo["kind"]>; requests: string[] } | { skip: string };

function plan(data: Data): Plan {
  if (args.has("--scheduled") || args.has("--read-only")) return { skip: "Automatic runs were removed (PLAN.md §21): the feed runs on Run now." };
  if (args.has("--request")) {
    const waiting = readRequests(VAULT!).filter((id) => !data.feed.requests[id]);
    return waiting.length ? { kind: "request", requests: waiting } : { skip: "No Run now request waiting." };
  }
  return { kind: "manual", requests: [] };
}

async function summary(path: string, line: string, errors: string[]) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const errs = errors.length ? `\n\n**Errors**\n\n${errors.map((e) => `- ${e}`).join("\n")}` : "";
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `### ${path}\n\n${line}${errs}\n`);
  }
}

async function run(kind: NonNullable<RunInfo["kind"]>, data: Data) {
  const r = await collect(kind, data, readSettings(VAULT), { dry: DRY, log: console.log, now });
  await summary("Feed run", r.line, r.errors);
}

async function main() {
  if (!LOCAL && !VAULT) throw new Error("--vault <dir> is needed (or --local / --dry)");
  const data = LOCAL ? readFolder(OUT) : readBranch(VAULT!);
  const save = (message: string) => (LOCAL ? writeFolder(OUT, data) : writeBranch(VAULT!, data, message));
  const { feed } = data;
  const p = plan(data);
  if ("skip" in p) { console.log(p.skip); return; }
  try {
    await run(p.kind, data);
    const added = feed.runs[0]?.at === now ? feed.runs[0].added : 0;
    for (const id of p.requests) feed.requests[id] = { at: now, added };
  } catch (e) {
    for (const id of p.requests) feed.requests[id] = { at: now, added: 0, error: msg(e) };
    if (p.requests.length) { pruneRequests(data); save(`Feed: run failed`); }
    throw e;
  }
  pruneRequests(data);
  save(`Feed: ${feed.runs[0]?.added ?? 0} new`);
}

const pruneRequests = ({ feed }: Data) => { for (const [id, r] of Object.entries(feed.requests)) if (r.at < now - 7 * DAY) delete feed.requests[id]; };

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
