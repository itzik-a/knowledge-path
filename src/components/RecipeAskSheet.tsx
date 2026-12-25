/* Ask Claude for a recipe (sheet { kind: "recipeAsk" }): describe what I have or want, Claude (Sonnet by default) writes a recipe
   from this device with its own Claude key (src/state/recipeAsk.ts; no key here: the sheet offers to add one, nothing
   goes through the vault), I read it here, then Save it as a recipe (opened, with Undo), ask for another idea, or
   change what I asked. */
import { useEffect, useRef, useState } from "react";
import { writtenRecipe, type WrittenRecipe } from "../../shared/recipe-ask.ts";
import { fmtMinutes } from "../../shared/recipes.ts";
import { modelName, useClaudeKey, useModelFor } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { askRecipe, recipeNames, saveAskedRecipe } from "../state/recipeAsk";
import { TopicPicker } from "./bits";
import { IconSpark } from "./Icons";
import { Markdown } from "./Markdown";
import { Field, Seg, Sheet, Switch, closeSheet } from "./ui";

type State =
  | { kind: "form" }
  | { kind: "running"; title?: string }
  | { kind: "done"; recipe: WrittenRecipe; usd: number; model: string }
  | { kind: "error"; message: string };

const SERVINGS = [0, 1, 2, 4, 6] as const;
const money = (usd: number) => `$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;

export function RecipeAskSheet({ text: startText, topics: startTopics, onClose }: { text?: string; topics?: string[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const key = useClaudeKey();
  const model = useModelFor("recipe");
  const [text, setText] = useState(startText ?? "");
  const [servings, setServings] = useState<number>(0);
  const [only, setOnly] = useState(false);
  const [topics, setTopics] = useState<string[]>(startTopics ?? []);
  const [st, setSt] = useState<State>({ kind: "form" });
  const [ideas, setIdeas] = useState<string[]>([]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = async (notLike: string[]) => {
    if (!key || !text.trim()) return;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setSt({ kind: "running" });
    try {
      const r = await askRecipe({ text, servings: servings || undefined, onlyThese: only, have: recipeNames(), notLike },
        (title) => { if (!ac.signal.aborted) setSt({ kind: "running", title }); }, ac.signal);
      if (ac.signal.aborted) return;
      setIdeas([...notLike, r.recipe.title]);
      setSt({ kind: "done", ...r });
    } catch (e) {
      if (!ac.signal.aborted) setSt({ kind: "error", message: (e as Error).message });
    }
  };
  const stop = () => { abort.current?.abort(); setSt({ kind: "form" }); };
  const close = () => { abort.current?.abort(); onClose(); };

  if (!key) {
    return (
      <Sheet title="Ask Claude for a recipe" onClose={close}>
        <div ref={box} className="form-grid">
          <p className="muted small">Claude writes the recipe from this device, with its own Claude key: only what you type and the names of your recipes go, straight to Anthropic.</p>
          <button type="button" className="btn primary" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
        </div>
      </Sheet>
    );
  }

  if (st.kind === "done") {
    const w = writtenRecipe(st.recipe, text, modelName(st.model));
    const r = st.recipe;
    const meta = [
      r.servings && (/^\d+$/.test(r.servings.trim()) ? `Serves ${r.servings.trim()}` : r.servings.trim()),
      r.prep ? `Prep ${fmtMinutes(r.prep)}` : "",
      r.cook ? `Cook ${fmtMinutes(r.cook)}` : "",
    ].filter(Boolean).join(" · ");
    return (
      <Sheet title="Ask Claude for a recipe" onClose={close}>
        <div ref={box} className="form-grid recipe-ask" data-unsaved="save" data-dirty="true">
          <div className="recipe-ask-preview" dir="auto">
            <h2 className="recipe-ask-title">{w.title}</h2>
            {meta && <p className="muted small">{meta}</p>}
            <Markdown body={w.body} answer />
          </div>
          <div className="field">
            <span className="field-label">Topics</span>
            <TopicPicker value={topics} onChange={setTopics} />
          </div>
          <div className="btn-row">
            <button type="button" className="btn primary" data-save onClick={() => { saveAskedRecipe(r, text, topics, st.model); closeSheet(box.current); }}>Save the recipe</button>
            <button type="button" className="btn" onClick={() => void run(ideas)}><IconSpark /> Another idea</button>
            <button type="button" className="btn ghost" onClick={() => setSt({ kind: "form" })}>Change what I asked</button>
          </div>
          <p className="muted small">{modelName(st.model)} from this device · {money(st.usd)}. Check amounts and times before you cook it.</p>
        </div>
      </Sheet>
    );
  }

  const running = st.kind === "running";
  return (
    <Sheet title="Ask Claude for a recipe" onClose={close}>
      <form className="form-grid recipe-ask" data-unsaved="ask" onSubmit={(e) => { e.preventDefault(); setIdeas([]); void run([]); }}>
        <Field label="What do you want to cook?" hint={<>Ingredients you have, a dish, or both: “chickpeas, spinach, a lemon”, “a quick weeknight soup”, “<bdi>פשטידת ירקות בלי גלוטן</bdi>”.</>}>
          <textarea className="text-input" dir="auto" rows={4} data-autofocus data-was={startText ? "" : undefined} disabled={running} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="e.g. eggs, feta and half a zucchini, something for lunch" />
        </Field>
        <div className="field">
          <span className="field-label">Serves</span>
          <Seg<number> label="Serves" value={servings} onChange={setServings} options={SERVINGS.map((n) => ({ id: n, label: n ? String(n) : "Any" }))} />
        </div>
        <label className="switch-row"><Switch on={only} onChange={setOnly} label="Only what I listed" /> Only what I listed, plus pantry basics</label>
        {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
        {running ? (
          <div className="recipe-ask-running" role="status">
            <p className="muted small"><IconSpark className="spin-slow" /> {st.title ? `Writing: ${st.title}…` : "Claude is writing a recipe… (about 15–30 seconds)"}</p>
            <button type="button" className="btn ghost sm" onClick={stop}>Stop</button>
          </div>
        ) : (
          <button type="submit" className="btn primary" disabled={!text.trim()}><IconSpark /> Write the recipe</button>
        )}
        <p className="muted small">{modelName(model)} from this device (change it in Vault & settings → Claude). Only what you type and the names of your recipes are sent, to Anthropic.</p>
      </form>
    </Sheet>
  );
}
