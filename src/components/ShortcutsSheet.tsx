/* Every keyboard shortcut in the app and every slash command, in one sheet (sheet `{ kind: "shortcuts" }`): from the
   ? key, /shortcuts in a note, or Vault & settings. The editor's keys and the slash commands come from their own
   lists (editor/commands.ts EDITOR_KEYS, editor/slash.ts SLASH), so this stays in step with them. */
import { EDITOR_KEYS } from "./editor/commands";
import { SLASH } from "./editor/slash";
import { Sheet } from "./ui";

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

export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  const groups = [...new Set(SLASH.map((c) => c.group))];
  return (
    <Sheet title="Shortcuts and slash commands" onClose={onClose} wide>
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
      <section className="dlg-section" aria-labelledby="k-search"><h3 id="k-search">Search and the launcher</h3><KeyTable rows={SEARCH_KEYS} /></section>
      <section className="dlg-section" aria-labelledby="k-words"><h3 id="k-words">A word looked up</h3><KeyTable rows={WORD_KEYS} /></section>
      <section className="dlg-section" aria-labelledby="k-cook"><h3 id="k-cook">Cook mode</h3><KeyTable rows={COOK_KEYS} /></section>
    </Sheet>
  );
}
