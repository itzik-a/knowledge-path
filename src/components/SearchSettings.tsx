/* Vault & settings → Search & launcher (PLAN.md §26): the default web search, the sites' keywords, the words that
   make things from what's typed, and in the Mac app the launcher's shortcut. */
import { DEFAULT_ENGINES, ENGINES } from "../../shared/launch.ts";
import { inMacApp } from "../lib/native";
import { openSheet } from "../lib/sheets";
import { setWebSearch, useWebSearch } from "../state/settings";
import { Select } from "./ui";

const WORDS: [string, string][] = [
  ["buy milk, eggs", "adds them to the shopping list (commas split)"],
  ["j a line for today", "adds it to today's journal"],
  ["note An idea", "a new note in the Inbox"],
  ["remind me to call", "a reminder (its time next)"],
  ["ate 2 eggs", "the food log's Add, filled in"],
  ["person Rudolf Steiner", "a person's page"],
  ["recipe Shakshuka", "a new recipe"],
];

const LINKS: [string, string][] = [
  ["knowledgehub://search?q=stoicism", "the launcher, searching"],
  ["knowledgehub://note?text=An%20idea", "a new note in the Inbox, saved at once"],
  ["knowledgehub://journal?text=…", "a paragraph in today's journal"],
  ["knowledgehub://shop?text=milk,%20eggs", "the shopping list"],
  ["knowledgehub://capture?url=…&title=…&text=…", "the capture form, filled in"],
  ["knowledgehub://open?title=Meditations", "a page by its title (or ?path= its vault path)"],
];

export function SearchSection() {
  const engine = useWebSearch();
  return (
    <>
      <section className="dlg-section" aria-labelledby="ws-title">
        <h3 id="ws-title">Web search</h3>
        <p className="small">{inMacApp() ? "Search (⌘K) and the launcher end" : "Search (⌘K) ends"} with a row that searches the web for what's typed. It opens in the browser.</p>
        <label className="field">
          <span className="field-label">Search with</span>
          <Select label="Search with" value={engine.id} onChange={setWebSearch}
            options={ENGINES.filter((e) => DEFAULT_ENGINES.includes(e.id)).map((e) => ({ id: e.id, label: e.name }))} />
        </label>
        <p className="muted small">The same on every device. A site's keyword before the words searches that site:</p>
        <dl className="keys">
          {ENGINES.map((e) => <div key={e.id} className="key-row"><dt><kbd>{e.key}</kbd> <span className="muted">words</span></dt><dd>{e.name}</dd></div>)}
        </dl>
      </section>
      <section className="dlg-section" aria-labelledby="lw-title">
        <h3 id="lw-title">Type to add</h3>
        <p className="small">A word first makes something from the rest:</p>
        <dl className="keys">
          {WORDS.map(([w, what]) => <div key={w} className="key-row"><dt><kbd>{w.split(" ")[0]}</kbd> <span className="muted">{w.split(" ").slice(1).join(" ")}</span></dt><dd>{what}</dd></div>)}
        </dl>
        <p className="muted small">Anything else typed also offers a new note, today's journal and the shopping list, after what it finds.</p>
      </section>
      {inMacApp() && (
        <section className="dlg-section" aria-labelledby="ln-title">
          <h3 id="ln-title">The launcher</h3>
          <p className="small">Its shortcut opens it over any app (<button type="button" className="text-btn" onClick={() => openSheet({ kind: "data", section: "mac" })}>Mac app settings</button>).
            ↩ runs a row, ⌘↩ asks Claude, ⌘K lists a row's other actions, Tab opens the capture form, ⌘Z undoes what it just did.</p>
          <p className="small">Other apps can open it with a link (a Raycast or Alfred quicklink, a Shortcut, <code>open "…"</code> in a script):</p>
          <dl className="keys stack">
            {LINKS.map(([l, what]) => <div key={l} className="key-row"><dt><code className="wrap-any">{l}</code></dt><dd>{what}</dd></div>)}
          </dl>
          <p className="muted small">The words after <code>=</code> are URL-encoded (Raycast's <code>{"{argument}"}</code> does it). In Raycast: Create Quicklink, the link with <code>{"{argument}"}</code> where the text goes, Open With Knowledge Hub.</p>
        </section>
      )}
    </>
  );
}
