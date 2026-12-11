/* Vault & settings → Search & launcher (PLAN.md §26): the default web search, the sites' keywords, the words that
   make things from what's typed, and in the Mac app the launcher's shortcut. */
import { DEFAULT_ENGINES, ENGINES } from "../../shared/launch.ts";
import { inMacApp } from "../lib/native";
import { openSheet } from "../lib/sheets";
import { setWebSearch, useSettings, useWebSearch } from "../state/settings";
import { setWordLangs, wordLangsOf } from "../state/words";
import { LANGS } from "../../shared/words.ts";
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
  ["knowledgehub://scratch", "the floating scratch note"],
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
      <WordsSection />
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

/** Looking words up (PLAN.md §27): the words that do it, and the languages shown first. */
function WordsSection() {
  const langs = wordLangsOf(useSettings());
  const toggle = (code: string) => setWordLangs(langs.includes(code) ? langs.filter((c) => c !== code) : [...langs, code]);
  return (
    <section className="dlg-section" aria-labelledby="wd-title">
      <h3 id="wd-title">Words</h3>
      <dl className="keys">
        <div className="key-row"><dt><kbd>def</kbd> <span className="muted">kot</span></dt><dd>its meanings from Wiktionary, in every language that has the word</dd></div>
        <div className="key-row"><dt><kbd>def</kbd> <span className="muted">gato pt</span></dt><dd>a language after the word comes first</dd></div>
        <div className="key-row"><dt><kbd>tr</kbd> <span className="muted">cat to greek</span></dt><dd>English into another language: More with Claude translates (only when tapped)</dd></div>
      </dl>
      <p className="muted small">One or two words typed alone also offer Look up. In the word view ↩ keeps a meaning as a flashcard in that language's note (Words/Polish words…), Tab edits it first, ⌘↩ asks Claude for gender, forms and an example.</p>
      <p className="small">Shown first, the rest folded under Other languages:</p>
      <div className="chips">
        {LANGS.map((l) => <button key={l.code} type="button" className="chip" aria-pressed={langs.includes(l.code)} onClick={() => toggle(l.code)}>{l.name}</button>)}
      </div>
    </section>
  );
}
