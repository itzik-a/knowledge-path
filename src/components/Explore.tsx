/* Explore a topic with Claude (PLAN.md §21): asked from this device with its own key (src/state/explore.ts), as a job
   the page can be left during; the answer goes to .hub/explore/<topic>.json, so every device shows it. Suggested
   reads go into the library in one tap. The Roadmap tab beside the map makes a roadmap (components/Roadmap.tsx). */
import { useState, type FormEvent } from "react";
import type { Index, Topic } from "../../shared/index.ts";
import { explorePath, type ExploreResult } from "../../shared/vault.ts";
import { ago } from "../lib/dates";
import { docHref, go } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { modelName, useClaudeKey, useModelFor } from "../lib/claude";
import { createResource } from "../state/actions";
import { stopJob, useJob, wordsSoFar } from "../state/claudeJobs";
import { askExplore, exploreJob } from "../state/explore";
import { readFile, useVault } from "../state/store";
import { TYPE_ICON } from "./bits";
import { LineIcon } from "./LineIcons";
import { IconPlus, IconSpark } from "./Icons";
import { RoadmapTab } from "./Roadmap";
import { roadmapJob, useRoadmap } from "../state/roadmap";
import { useSessionState } from "./ui";

export function Explore({ t, ix }: { t: Topic; ix: Index }) {
  const [tab, setTab] = useSessionState<"map" | "roadmap">(`kp.explore.tab.${t.id}`, "map");
  const rm = useRoadmap(t.id);
  const rmJob = useJob(roadmapJob(t.id));
  return (
    <section className="card explore">
      <div className="card-head">
        <h2><IconSpark /> Explore</h2>
      </div>
      <div className="tabs explore-tabs" role="tablist" aria-label="Explore">
        <button type="button" role="tab" aria-selected={tab === "map"} onClick={() => setTab("map")}>Map</button>
        <button type="button" role="tab" aria-selected={tab === "roadmap"} onClick={() => setTab("roadmap")}>
          Roadmap{rmJob && !rmJob.error ? <span className="dot busy" aria-label="being made" /> : rm.draft ? <span className="count">Draft</span> : null}
        </button>
      </div>
      {tab === "map" ? <ExploreMap t={t} ix={ix} /> : <RoadmapTab t={t} ix={ix} />}
    </section>
  );
}

function ExploreMap({ t, ix }: { t: Topic; ix: Index }) {
  useVault();
  const raw = readFile(explorePath(t.id));
  let res: ExploreResult | null = null;
  try { res = raw ? (JSON.parse(raw) as ExploreResult) : null; } catch { res = null; }
  const job = useJob(exploreJob(t.id));
  const pending = !!job && !job.error;
  const [ask, setAsk] = useState("");
  const [asked, setAsked] = useSessionState(`kp.explore.asked.${t.id}`, ""); // the last question sent, for Try again
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  const key = useClaudeKey();
  const model = useModelFor("explore");

  function send(e?: FormEvent) {
    e?.preventDefault();
    if (askExplore(t.id, ask)) { setAsked(ask); setAsk(""); setAsking(false); }
  }

  const have = new Set([...ix.docs.values()].filter((d) => d.kind === "resource").map((d) => d.title.toLowerCase()));

  return (
    <div className="explore-map">
      {res && !job && <div className="explore-again"><button type="button" className="btn ghost sm" onClick={() => setAsking((x) => !x)}>{asking ? "Cancel" : "Ask again"}</button></div>}

      {job?.error ? (
        <div className="explore-held">
          <p className="small" dir="auto">Claude couldn't answer: {job.error}</p>
          <div className="btn-row">
            <button type="button" className="btn primary sm" onClick={() => askExplore(t.id, asked)}><IconSpark /> Try again</button>
            <button type="button" className="btn ghost sm" onClick={() => stopJob(job.key)}>Dismiss</button>
          </div>
        </div>
      ) : pending ? (
        <p className="muted small explore-wait"><span className="dot busy" /><span>Claude is looking into {t.name}{job.chars ? ` (${wordsSoFar(job.chars)})` : ""}. It takes a few minutes; keep the app open. <button type="button" className="text-btn" onClick={() => stopJob(job.key)}>Stop</button></span></p>
      ) : !res || asking ? (
        key ? (
          <form className="form-grid" onSubmit={send}>
            {!res && <p className="muted small">Ask {modelName(model)} for a map of {t.name}: the big questions, key people{t.depth === 0 ? ", a timeline" : ""}, and what to read next given what you've saved. From this device, with its own key.</p>}
            <textarea className="text-input" dir="auto" rows={2} placeholder={`A question about ${t.name} (optional)`} value={ask} onChange={(e) => setAsk(e.target.value)} />
            <button type="submit" className="btn primary sm"><IconSpark /> {res ? "Ask" : `Explore ${t.name}`}</button>
          </form>
        ) : (
          <p className="muted small">Explore asks Claude from this device, with its own key. <button type="button" className="text-btn" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key</button> first.</p>
        )
      ) : null}

      {res && (
        <div className="explore-body">
          {res.answer && (
            <div className="explore-answer">
              {res.ask && <p className="eyebrow" dir="auto">“{res.ask}”</p>}
              {res.answer.split(/\n\s*\n/).map((p, i) => <p key={i} dir="auto">{p}</p>)}
            </div>
          )}
          <p dir="auto">{res.overview}</p>
          {!open ? (
            <button type="button" className="text-btn" onClick={() => setOpen(true)}>Show the whole map: {[res.reads.length && `${res.reads.length} reads`, res.people.length && `${res.people.length} people`, res.questions.length && "open questions"].filter(Boolean).join(", ")}</button>
          ) : (
            <>
              {res.reads.length > 0 && (
                <div className="explore-sec">
                  <h3>What to read next</h3>
                  <ul className="explore-reads">
                    {res.reads.map((r) => {
                      const saved = have.has(r.title.toLowerCase());
                      return (
                        <li key={r.title}>
                          <span className="thumb glyph sm" aria-hidden="true"><LineIcon name={TYPE_ICON[r.type]} size={18} /></span>
                          <span className="item-main">
                            <span className="item-title" dir="auto">{r.title}</span>
                            <span className="item-meta" dir="auto">{r.author} · {r.level}</span>
                            <span className="small" dir="auto">{r.why}</span>
                          </span>
                          {saved ? <span className="muted small">Saved</span> : (
                            <button type="button" className="icon-btn" aria-label={`Save ${r.title}`} onClick={() => {
                              const p = createResource({ title: r.title, author: r.author, type: r.type, topics: [t.id], status: "saved" });
                              showToast(`Saved ${r.title}`, { label: "Open", run: () => go(docHref(p)) });
                            }}><IconPlus /></button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {res.questions.length > 0 && (
                <div className="explore-sec"><h3>Open questions</h3><ul className="bullets">{res.questions.map((q) => <li key={q} dir="auto">{q}</li>)}</ul></div>
              )}
              {res.people.length > 0 && (
                <div className="explore-sec">
                  <h3>Key people</h3>
                  <dl className="explore-people">{res.people.map((p) => <div key={p.name}><dt dir="auto">{p.name} <span className="muted">{p.years}</span></dt><dd className="muted small" dir="auto">{p.why}</dd></div>)}</dl>
                </div>
              )}
              {res.timeline.length > 0 && (
                <div className="explore-sec">
                  <h3>Timeline</h3>
                  <ol className="timeline">{res.timeline.map((x) => <li key={x.when + x.what}><b>{x.when}</b><span dir="auto">{x.what}</span></li>)}</ol>
                </div>
              )}
              {res.subtopics.length > 0 && (
                <div className="explore-sec">
                  <h3>Areas to explore</h3>
                  <ul className="explore-subs">
                    {res.subtopics.map((s) => {
                      const exists = t.children.some((c) => ix.topics.get(c)?.name.toLowerCase() === s.name.toLowerCase());
                      return (
                        <li key={s.name}>
                          <span className="grow"><b dir="auto">{s.name}</b> <span className="muted small" dir="auto">{s.why}</span></span>
                          {!exists && <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "topic", parent: t.id, name: s.name })}>Add</button>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {res.next && <div className="explore-sec"><h3>What to do next</h3><p dir="auto">{res.next}</p></div>}
            </>
          )}
          <p className="muted small">By Claude ({res.model.replace("claude-", "").replace(/-(\d)-(\d)$/, " $1.$2").replace(/^\w/, (c) => c.toUpperCase())}) · {ago(Date.parse(res.at))}. Check anything important against a source.</p>
        </div>
      )}
    </div>
  );
}
