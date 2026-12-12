/* Vault & settings → Search & launcher (PLAN.md §26): the default web search and the languages a word looked up shows
   first. What can be typed in Search (sites' keywords, def / tr, the words that make things, the launcher's links) is
   in the Shortcuts sheet, `openSheet({ kind: "shortcuts", section: "search" })`. */
import { DEFAULT_ENGINES, ENGINES } from "../../shared/launch.ts";
import { inMacApp } from "../lib/native";
import { openSheet } from "../lib/sheets";
import { setWebSearch, useSettings, useWebSearch } from "../state/settings";
import { setWordLangs, wordLangsOf } from "../state/words";
import { LANGS } from "../../shared/words.ts";
import { Select } from "./ui";

export function SearchSection() {
  const engine = useWebSearch();
  return (
    <>
      <section className="dlg-section" aria-labelledby="ws-title">
        <h3 id="ws-title">Web search</h3>
        <p className="muted small">{inMacApp() ? "Search (⌘K) and the launcher end" : "Search (⌘K) ends"} with a row that searches the web for what's typed. The same on every device.</p>
        <label className="field">
          <span className="field-label">Search with</span>
          <Select label="Search with" value={engine.id} onChange={setWebSearch}
            options={ENGINES.filter((e) => DEFAULT_ENGINES.includes(e.id)).map((e) => ({ id: e.id, label: e.name }))} />
        </label>
        <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "shortcuts", section: "search" })}>What you can type in Search →</button>
        {inMacApp() && <p className="muted small">The launcher's shortcut is in <button type="button" className="text-btn" onClick={() => openSheet({ kind: "data", section: "mac" })}>Mac app</button>.</p>}
      </section>
      <WordsSection />
    </>
  );
}

/** Looking words up (PLAN.md §27): the languages shown first. */
function WordsSection() {
  const langs = wordLangsOf(useSettings());
  const toggle = (code: string) => setWordLangs(langs.includes(code) ? langs.filter((c) => c !== code) : [...langs, code]);
  return (
    <section className="dlg-section" aria-labelledby="wd-title">
      <h3 id="wd-title">Words</h3>
      <p className="muted small">A word looked up (<kbd>def</kbd> kot) shows these languages first, the rest folded under Other languages.</p>
      <div className="chips">
        {LANGS.map((l) => <button key={l.code} type="button" className="chip" aria-pressed={langs.includes(l.code)} onClick={() => toggle(l.code)}>{l.name}</button>)}
      </div>
    </section>
  );
}
