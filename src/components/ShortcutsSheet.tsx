/* Every keyboard shortcut in the app, every slash command and what can be typed in Search, in one sheet (sheet
   `{ kind: "shortcuts", section? }`): from the ? key, /shortcuts in a note, Vault & settings → Import, backup & more,
   and Search & launcher's "What you can type in Search" (`section: "search"` puts that section first). The editor's
   keys, the slash commands and the sites' keywords come from their own lists (editor/commands.ts EDITOR_KEYS,
   editor/slash.ts SLASH, shared/launch.ts ENGINES), so this stays in step with them. */
import { ENGINES } from "../../shared/launch.ts";
import { inMacApp } from "../lib/native";
import { EDITOR_KEYS } from "./editor/commands";
import { SLASH } from "./editor/slash";
import { Sheet } from "./ui";

/** The words that make something from what's typed after them. */
const TYPE_TO_ADD: [string, string][] = [
  ["buy milk, eggs", "adds them to the shopping list (commas split)"],
  ["j a line for today", "adds it to today's journal"],
  ["note An idea", "a new note in the Inbox"],
  ["remind me to call", "a reminder (its time next)"],
  ["ate 2 eggs", "the food log's Add, filled in"],
  ["person Rudolf Steiner", "a person's page"],
  ["recipe Shakshuka", "a new recipe"],
];
const WORDS: [string, string][] = [
  ["def kot", "its meanings from Wiktionary, in every language that has the word"],
  ["def gato pt", "a language after the word comes first"],
  ["tr cat to greek", "English into another language: More with Claude translates (only when tapped)"],
];
const ANSWERS: [string, string][] = [
  ["12*3|15% of 340", "a sum, worked out"],
  ["5 km in mi|350f to c", "a unit converted"],
  ["100 usd in ils|₪250 in $", "money at today's rate"],
  ["time in tokyo|3pm ny in tel aviv", "the time somewhere"],
  ["spent 45 coffee", "a quick expense in Finance"],
  ["clip", "Claude on the clipboard: fix, translate, summarise, explain"],
];
/** The launcher's links for other apps (Mac app). */
const LINKS: [string, string][] = [
  ["knowledgehub://search?q=stoicism", "the launcher, searching"],
  ["knowledgehub://note?text=An%20idea", "a new note, filled in: ↩ saves it"],
  ["knowledgehub://journal?text=…", "a paragraph for today's journal: ↩ saves it"],
  ["knowledgehub://shop?text=milk,%20eggs", "for the shopping list: ↩ saves it"],
  ["knowledgehub://capture?url=…&title=…&text=…", "the capture form, filled in"],
  ["knowledgehub://open?title=Meditations", "a page by its title (or ?path= its vault path)"],
  ["knowledgehub://scratch", "the floating scratch note"],
];

/** Examples typed whole ("|" between two). */
function ExampleTable({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="keys">
      {rows.map(([w, what]) => <div key={w} className="key-row"><dt>{w.split("|").map((x, i) => <span key={x}>{i > 0 && <span className="muted"> · </span>}<kbd>{x}</kbd></span>)}</dt><dd>{what}</dd></div>)}
    </dl>
  );
}

/** "verb rest" rows: the first word as a key, the rest dimmed. */
function TypedTable({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="keys">
      {rows.map(([w, what]) => {
        const [first, ...rest] = w.split(" ");
        return <div key={w} className="key-row"><dt><kbd>{first}</kbd> <span className="muted">{rest.join(" ")}</span></dt><dd>{what}</dd></div>;
      })}
    </dl>
  );
}

const APP_KEYS: { keys: string; what: string }[] = [
  { keys: "⌘S", what: "Save to the vault now (changes are kept on this device at once; leaving the app sends them too)" },
  { keys: "⌘⇧S", what: "Sync: bring in what changed in the vault (and send what's unsaved)" },
  { keys: "⌘K or /", what: "Search everything" },
  { keys: "⌘F", what: "Find on the page you're reading (while editing: find and replace)" },
  { keys: "⌘E", what: "Edit the page you're reading, where you are in it (again: Done, back at the same place)" },
  { keys: "↩ / ⇧↩", what: "In find: next / previous match (also ⌘G / ⌘⇧G)" },
  { keys: "N", what: "Add something (the + sheet)" },
  { keys: "?", what: "These shortcuts" },
  { keys: "⌘\\", what: "Narrow the sidebar to icons, or widen it again (iPad and Mac)" },
  { keys: "Esc", what: "Close a sheet or menu; leave select mode" },
  { keys: "↑ ↓ ↩", what: "In search: move through the results and open one" },
  { keys: "⌘↩", what: "In a form with a big text box (Ask Claude): send" },
];
const SEARCH_KEYS: { keys: string; what: string }[] = [
  { keys: "⌘K", what: "Mac launcher: a row's other actions" },
  { keys: "⌘↩", what: "Mac launcher: ask Claude about what's typed" },
  { keys: "Tab", what: "Mac launcher: open the capture form" },
  { keys: "↩", what: "On an answer (12*3, 5 km in mi, 100 usd in ils, time in tokyo): copy it" },
  { keys: "⌘P", what: "Show or hide the preview beside the rows (Mac and a wide iPad)" },
  { keys: "↑ ↓ ↩", what: "A quick expense (spent 45 coffee): choose the category, add it" },
  { keys: "⌘← / ⌘→", what: "A quick expense: a day earlier / later" },
  { keys: "⌘Z", what: "Undo the expense just added, or the note just saved" },
  { keys: "↩", what: "Claude on the clipboard (clip …): copy the answer" },
  { keys: "⌘S", what: "Claude on the clipboard: keep the text and the answer as a note" },
  { keys: "⌘↩", what: "Claude on the clipboard: ask again" },
  { keys: "⌃⌥N", what: "Mac app: show or hide the floating Scratchpad (changeable); in it ⌘↩ saves it as a note, Esc hides it" },
];
const WORD_KEYS: { keys: string; what: string }[] = [
  { keys: "↑ ↓ ↩", what: "Choose a meaning and keep it as a flashcard (search “def kot”)" },
  { keys: "Tab", what: "Edit the card before keeping it" },
  { keys: "⌘↩", what: "More with Claude: gender, forms, an example" },
  { keys: "Space", what: "Say the word" },
  { keys: "⌘Z", what: "Undo the card just kept" },
  { keys: "Esc", what: "Back to the search" },
];
const SKETCH_KEYS: { keys: string; what: string }[] = [
  { keys: "⌘S", what: "Save the sketch and keep drawing" },
  { keys: "⌘Z / ⌘⇧Z", what: "Undo / redo a stroke" },
  { keys: "⌫", what: "Delete the lassoed strokes" },
  { keys: "⌘C / ⌘X / ⌘V", what: "Copy, cut, paste the lassoed strokes (also into another sketch)" },
  { keys: "⌘D", what: "Duplicate the lassoed strokes" },
  { keys: "Esc", what: "Let go of the selection" },
  { keys: "⌘+ / ⌘− / ⌘0", what: "Zoom in / out / back to 100% (or pinch)" },
  { keys: "Two fingers, tap", what: "Undo (three fingers: redo)" },
  { keys: "Draw, then hold still", what: "Make it a line, circle, ellipse or rectangle" },
];
const CARD_KEYS: { keys: string; what: string }[] = [
  { keys: "Space or ↩", what: "Show the answer" },
  { keys: "1 2 3 4", what: "Again, Hard, Good, Easy" },
];
const COOK_KEYS: { keys: string; what: string }[] = [
  { keys: "→ or Space", what: "Next step" },
  { keys: "←", what: "Previous step" },
];

function KeyTable({ rows }: { rows: { keys: string; what: string }[] }) {
  return (
    <dl className="keys">
      {rows.map((r) => (
        <div key={r.keys + r.what} className="key-row">
          <dt>{r.keys.split(/( or | \/ )/).map((k, i) => (/^( or | \/ )$/.test(k) ? <span key={i} className="muted"> {k.trim()} </span> : <kbd key={i}>{k}</kbd>))}</dt>
          <dd>{r.what}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ShortcutsSheet({ onClose, section }: { onClose: () => void; section?: "search" }) {
  const groups = [...new Set(SLASH.map((c) => c.group))];
  const typedSection = (
      <section className="dlg-section" aria-labelledby="k-typed">
        <h3 id="k-typed">What you can type in Search</h3>
        <p className="muted small">In Search (⌘K){inMacApp() ? " and the launcher" : ""}. A site's keyword before the words searches that site:</p>
        <dl className="keys">
          {ENGINES.map((e) => <div key={e.id} className="key-row"><dt><kbd>{e.key}</kbd> <span className="muted">words</span></dt><dd>{e.name}</dd></div>)}
        </dl>
        <h4>Answers</h4>
        <ExampleTable rows={ANSWERS} />
        {inMacApp() && <ExampleTable rows={[["saf", "in the launcher: any app on this Mac by its name; ↩ opens it or brings it forward, ⌘K shows it in Finder or quits it"]]} />}
        <h4>Words</h4>
        <TypedTable rows={WORDS} />
        <p className="muted small">One or two words typed alone also offer Look up. In the word view ↩ keeps a meaning as a flashcard in that language's note (Words/Polish words…).</p>
        <h4>Type to add</h4>
        <TypedTable rows={TYPE_TO_ADD} />
        <p className="muted small">Anything else typed also offers a new note, today's journal and the shopping list, after what it finds.</p>
        {inMacApp() && <>
          <h4>The launcher from other apps</h4>
          <p className="muted small">A link opens it (a Raycast or Alfred quicklink, a Shortcut, <code>open "…"</code> in a script); the words after <code>=</code> are URL-encoded (Raycast's <code>{"{argument}"}</code> does it).</p>
          <dl className="keys stack">
            {LINKS.map(([l, what]) => <div key={l} className="key-row"><dt><code className="wrap-any">{l}</code></dt><dd>{what}</dd></div>)}
          </dl>
        </>}
      </section>
  );
  return (
    <Sheet title="Shortcuts and slash commands" onClose={onClose} wide>
      {section === "search" && typedSection}
      <p className="muted small">On a Mac keyboard ⌘ is Command; with another keyboard use Ctrl. On the iPhone and iPad the bar above the keyboard has the same tools.</p>
      <section className="dlg-section" aria-labelledby="k-app"><h3 id="k-app">Anywhere</h3><KeyTable rows={APP_KEYS} /></section>
      <section className="dlg-section" aria-labelledby="k-ed"><h3 id="k-ed">Writing a note</h3><KeyTable rows={EDITOR_KEYS} /></section>
      <section className="dlg-section" aria-labelledby="k-slash">
        <h3 id="k-slash">Slash commands</h3>
        <p className="muted small">Type / at the start of a line or after a space, then a few letters. Your templates (the Templates folder, and the starters) are there too, by name.</p>
        {groups.map((g) => (
          <div key={g} className="slash-group">
            <h4>{g}</h4>
            <dl className="keys">
              {SLASH.filter((c) => c.group === g).map((c) => (
                <div key={c.names[0]} className="key-row">
                  <dt><kbd>/{c.names[0]}</kbd>{c.names.length > 1 && <span className="muted small"> {c.names.slice(1).map((n) => "/" + n).join(" ")}</span>}</dt>
                  <dd><b>{c.title}</b> <span className="muted">{c.hint}</span></dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>
      <section className="dlg-section" aria-labelledby="k-sk"><h3 id="k-sk">Drawing</h3><KeyTable rows={SKETCH_KEYS} /></section>
      <section className="dlg-section" aria-labelledby="k-cards"><h3 id="k-cards">Flashcards</h3><KeyTable rows={CARD_KEYS} /></section>
      {section !== "search" && typedSection}
      <section className="dlg-section" aria-labelledby="k-search"><h3 id="k-search">Keys in Search and the launcher</h3><KeyTable rows={SEARCH_KEYS} /></section>
      <section className="dlg-section" aria-labelledby="k-words"><h3 id="k-words">A word looked up</h3><KeyTable rows={WORD_KEYS} /></section>
      <section className="dlg-section" aria-labelledby="k-cook"><h3 id="k-cook">Cook mode</h3><KeyTable rows={COOK_KEYS} /></section>
    </Sheet>
  );
}
