/* The word drawer (PLAN.md §45), like a Kindle's: selecting one word in a reader opens it from the bottom, over the
   page, which stays readable above it. The word and Say it; its translation (Google Translate, src/lib/translate.ts,
   when a Google key is here); its definition (Wiktionary, in the language Google found, else the book's, else my
   languages' order; for a form like "ran" its dictionary form's too); then Highlight, Save as a card (into that
   language's Words note), "In this sentence" (Claude, only on that tap, never on rsarchive.org text or a locked
   file) and Wiktionary's page. Only the word goes to Google and Wiktionary; the sentence only to Claude, on the tap. */
import { useEffect, useMemo, useRef, useState } from "react";
import { byLanguage, langName, senseBack, wiktionaryPage, wordFront, type Sense, type WordEntry } from "../../shared/words.ts";
import { sentenceOf } from "../../shared/translate.ts";
import { lookupWiktionary, LookupError } from "../lib/wiktionary";
import { translateWord, TranslateError, useTranslateOn } from "../lib/translate";
import { canSay, sayWord } from "../lib/sayword";
import { useClaudeKey } from "../lib/claude";
import { askInContext, saveWordCard, wordLangsOf } from "../state/words";
import { IconCards, IconClose, IconExternal, IconListen, IconQuote, IconSpark } from "./Icons";

export interface DrawerWord {
  word: string;
  /** the text around it (its paragraph), for the sentence Claude gets on a tap */
  around: string;
}

type Tr = { state: "off" } | { state: "loading" } | { state: "done"; text: string; from?: string; to: string } | { state: "error"; text: string };
type Wk = { state: "loading" } | { state: "done"; entries: WordEntry[] } | { state: "error"; text: string };
type Cl = { state: "idle" } | { state: "busy" } | { state: "done"; text: string } | { state: "error"; text: string };

const SENSES = 3;

export function WordDrawer({ w, lang, book, claude, onHighlight, onClose }: {
  w: DrawerWord;
  /** the book's language, when known (an EPUB's); a hint for which entries to show */
  lang?: string;
  book?: string;
  /** "In this sentence" may be offered (not rsarchive.org text, not a locked file) */
  claude: boolean;
  onHighlight?: () => void;
  onClose: () => void;
}) {
  const word = w.word;
  const trOn = useTranslateOn();
  const claudeKey = useClaudeKey();
  const [tr, setTr] = useState<Tr>({ state: trOn ? "loading" : "off" });
  const [wk, setWk] = useState<Wk>({ state: "loading" });
  const [lemma, setLemma] = useState<{ word: string; entries: WordEntry[] } | null>(null);
  const [cl, setCl] = useState<Cl>({ state: "idle" });
  const [all, setAll] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const asked = useRef<AbortController | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ac = new AbortController();
    setTr({ state: trOn ? "loading" : "off" }); setWk({ state: "loading" }); setLemma(null); setCl({ state: "idle" }); setAll(false); setSaved(null);
    if (trOn) translateWord(word, ac.signal).then(
      (t) => setTr({ state: "done", ...t }),
      (e: unknown) => { if (!ac.signal.aborted) setTr({ state: "error", text: e instanceof TranslateError ? e.message : "Google Translate didn't answer." }); },
    );
    lookupWiktionary(word, ac.signal).then(
      (r) => setWk({ state: "done", entries: r.entries }),
      (e: unknown) => { if (!ac.signal.aborted) setWk({ state: "error", text: e instanceof LookupError ? e.message : "Wiktionary didn't answer." }); },
    );
    return () => { ac.abort(); asked.current?.abort(); };
  }, [word, trOn]);

  // while it shows, the tab bar and + hide under it (styles.css `html.word-open`), as Kindle's bars do
  useEffect(() => {
    document.documentElement.classList.add("word-open");
    return () => document.documentElement.classList.remove("word-open");
  }, []);

  // Esc closes the drawer, not the reader behind it
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [onClose]);

  // which language's entries: the one Google found, the book's, then my languages' order
  const from = tr.state === "done" ? tr.from : undefined;
  const group = useMemo(() => {
    if (wk.state !== "done" || !wk.entries.length) return null;
    const want = from ?? lang?.split("-")[0];
    return byLanguage(wk.entries, wordLangsOf(), want)[0];
  }, [wk, from, lang]);
  const senses: { pos: string; s: Sense }[] = useMemo(() => group ? group.entries.flatMap((e) => e.senses.map((s) => ({ pos: e.pos, s }))) : [], [group]);
  const formOf = senses.find((x) => x.s.of)?.s.of;
  // Claude's answer comes in below the definitions: bring it into view in the drawer
  useEffect(() => {
    if (cl.state !== "idle") box.current?.querySelector(".wd-claude")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [cl.state]);

  // a form of another word: that word's own senses too
  useEffect(() => {
    if (!formOf || formOf === word) return;
    const ac = new AbortController();
    lookupWiktionary(formOf, ac.signal).then((r) => setLemma({ word: r.word, entries: r.entries }), () => {});
    return () => ac.abort();
  }, [formOf, word]);
  const lemmaSenses = useMemo(() => {
    if (!lemma || !group) return [];
    return lemma.entries.filter((e) => e.code === group.code).flatMap((e) => e.senses.filter((s) => !s.of).map((s) => ({ pos: e.pos, s })));
  }, [lemma, group]);

  const code = group?.code ?? from ?? lang?.split("-")[0] ?? "en";
  const shown = all ? senses : senses.slice(0, SENSES);

  const askClaude = () => {
    asked.current?.abort();
    const ac = new AbortController();
    asked.current = ac;
    setCl({ state: "busy" });
    askInContext(word, sentenceOf(w.around, word), book, ac.signal).then(
      (r) => setCl({ state: "done", text: r.text }),
      (e: Error) => { if (!ac.signal.aborted) setCl({ state: "error", text: e.message }); },
    );
  };

  const save = () => {
    const pos = senses[0]?.pos;
    const back = [tr.state === "done" && tr.text.toLowerCase() !== word.toLowerCase() ? tr.text : "", senses.find((x) => !x.s.of)?.s ? senseBack(senses.find((x) => !x.s.of)!.s) : lemmaSenses[0] ? `${formOf}: ${senseBack(lemmaSenses[0].s)}` : ""].filter(Boolean).join(" — ");
    const r = saveWordCard(code, wordFront(word, code, pos), back);
    setSaved(r.text);
  };
  const canSave = (tr.state === "done" && tr.text.toLowerCase() !== word.toLowerCase()) || senses.length > 0 || lemmaSenses.length > 0;

  return (
    <div ref={box} className="word-drawer card" role="dialog" aria-label={`The word ${word}`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="wd-head">
        <b className="wd-word" dir="auto">{word}</b>
        {group && <span className="muted small">{group.lang}{senses[0]?.pos ? ` · ${senses[0].pos.toLowerCase()}` : ""}</span>}
        <span className="grow" />
        {canSay() && <button type="button" className="icon-btn subtle" aria-label={`Say ${word}`} title="Say it" onClick={() => sayWord(word, code)}><IconListen /></button>}
        <button type="button" className="icon-btn subtle" aria-label="Close" onClick={onClose}><IconClose /></button>
      </div>

      <div className="wd-body">
        {tr.state !== "off" && (
          <section className="wd-tr">
            {tr.state === "loading" && <p className="muted small">Translating…</p>}
            {tr.state === "error" && <p className="small">{tr.text}</p>}
            {tr.state === "done" && (
              <p><span className="eyebrow">{langName(tr.to)}{tr.from ? ` · from ${langName(tr.from)}` : ""}</span><br /><span className="wd-tr-text" dir="auto">{tr.text}</span></p>
            )}
          </section>
        )}
        {tr.state === "off" && <p className="muted small">Add your Google Cloud key in Vault &amp; settings → Google to see a translation here.</p>}

        <section className="wd-def">
          {wk.state === "loading" && <p className="muted small">Looking it up…</p>}
          {wk.state === "error" && <p className="small">{wk.text}</p>}
          {wk.state === "done" && !senses.length && <p className="muted small">Wiktionary has no entry for “{word}”.</p>}
          {shown.length > 0 && (
            <ol className="wd-senses">
              {shown.map((x, i) => (
                <li key={i} dir="auto">
                  {x.pos && (i === 0 || shown[i - 1].pos !== x.pos) && <span className="wd-pos">{x.pos.toLowerCase()} </span>}
                  {x.s.text}
                  {x.s.example && <span className="muted"> — <i>{x.s.example.text}</i>{x.s.example.translation ? ` (${x.s.example.translation})` : ""}</span>}
                </li>
              ))}
            </ol>
          )}
          {senses.length > SENSES && <button type="button" className="text-btn small" onClick={() => setAll((a) => !a)}>{all ? "Fewer" : `All ${senses.length} meanings`}</button>}
          {lemmaSenses.length > 0 && (
            <div className="wd-lemma">
              <span className="eyebrow">{formOf}</span>
              <ol className="wd-senses">
                {lemmaSenses.slice(0, 2).map((x, i) => <li key={i} dir="auto"><span className="wd-pos">{x.pos.toLowerCase()} </span>{x.s.text}</li>)}
              </ol>
            </div>
          )}
        </section>

        {cl.state !== "idle" && (
          <section className="wd-claude">
            <span className="eyebrow"><IconSpark /> In this sentence</span>
            {cl.state === "busy" && <p className="muted small">Claude is reading the sentence…</p>}
            {cl.state === "error" && <p className="small">{cl.text}</p>}
            {cl.state === "done" && <p className="wd-claude-text" dir="auto">{cl.text}</p>}
          </section>
        )}
        {saved && <p className="small" role="status">{saved}</p>}
      </div>

      <div className="wd-actions">
        {onHighlight && <button type="button" className="btn sm" onClick={() => { onHighlight(); onClose(); }}><IconQuote /> Highlight</button>}
        <button type="button" className="btn sm" disabled={!canSave || !!saved} onClick={save}><IconCards /> {saved ? "Saved" : "Save as a card"}</button>
        {claude && claudeKey && <button type="button" className="btn sm" disabled={cl.state === "busy"} onClick={askClaude}><IconSpark /> In this sentence</button>}
        <a className="btn ghost sm" href={wiktionaryPage(word, group?.lang)} target="_blank" rel="noopener">Wiktionary <IconExternal /></a>
      </div>
    </div>
  );
}
