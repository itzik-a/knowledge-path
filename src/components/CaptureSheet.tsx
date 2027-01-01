/* Capture: paste a link, jot a note, or set a reminder (a note with `remind:`, PLAN.md §20). Links become resources (the enricher fills in the details on
   its next run); YouTube titles come right away from YouTube's own oEmbed (only the video URL is sent).
   Without a topic, it lands in the Inbox. Opened by the + button, ⌘N, or #capture?url=…&title=…&text=…
   (the iOS Shortcut and the bookmarklet). What's typed is kept as a draft on this device until it's saved or discarded
   (src/lib/draft.ts, PLAN.md §55). */
import { mb } from "../lib/format";
import { attachFiles, pickFiles } from "../state/attachments";
import { PeopleNames } from "./people";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { addToNotes, guessType, isHttpUrl, RESOURCE_TYPES, splitFrontmatter, titleFromUrl, todayISO, type ResourceType, type Status } from "../../shared/vault.ts";
import { noteParts } from "../../shared/launch.ts";
import { fillTemplate } from "../../shared/templates.ts";
import { templateText, templatesOf } from "../state/templates";
import { getIndex, readFile, useIndex } from "../state/store";
import { parseRecipeText, recipeBody } from "../../shared/recipes.ts";
import { notesLocked, useNoteLock } from "../lib/notelock";
import { getPassphrase } from "../lib/passphrase";
import { PinInForm } from "./NoteLock";
import { keepDraft, readDraft, sharedKey, type AddDraft } from "../lib/draft";
import { docHref, go } from "../lib/route";
import { openSheet, type SheetReq } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { mayLeaveSheet } from "../lib/unsaved";
import { createNote, createRecipe, createResource, patchResource, retitle, setBodyOf } from "../state/actions";
import { TopicPicker, TYPE_LABEL } from "./bits";
import { IconClose, IconLock, IconPaperclip, IconPdf, IconSpark, IconUnlock } from "./Icons";
import { addPdf } from "../state/pdfs";
import { EpubError, addEpub, isEpubFile } from "../state/epubs";
import { Field, Seg, Select, Sheet, closeSheet } from "./ui";
import { PushHint, RemindPicker, remindFrom, remindValueOf } from "./NoteRemind";
import { nextRemind } from "../../shared/reminders.ts";
import { remindWhen } from "../lib/dates";

type Mode = "link" | "note" | "recipe" | "reminder";
export interface CaptureInit { url?: string; title?: string; text?: string; topics?: string[]; mode?: Mode }

const firstUrl = (s: string) => s.match(/https?:\/\/[^\s<>"]+/)?.[0];

async function youtube(url: string): Promise<{ title?: string; author?: string; image?: string } | null> {
  try {
    const h = new URL(url).hostname.replace(/^www\.|^m\./, "");
    if (!/^(youtube\.com|youtu\.be|music\.youtube\.com)$/.test(h)) return null;
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    return { title: j.title, author: j.author_name, image: j.thumbnail_url };
  } catch { return null; }
}

export function CaptureSheet({ init, onClose }: { init: CaptureInit; onClose: () => void }) {
  const startUrl = init.url ?? (init.text ? firstUrl(init.text) : undefined);
  // what was typed here before and never saved is back, unless another app handed something else over: then it waits
  const shared = sharedKey(init);
  const [waiting] = useState(readDraft);
  const [back, setBack] = useState<AddDraft | null>(waiting && (!shared || waiting.from === shared) ? waiting : null);
  const [cleared, setCleared] = useState<AddDraft | null>(null);
  const keeps = !waiting || !!back || !!cleared;
  const [mode, setMode] = useState<Mode>(back?.mode ?? init.mode ?? (startUrl ? "link" : "note"));
  const [url, setUrl] = useState(back?.url ?? startUrl ?? "");
  const [title, setTitle] = useState(back?.title ?? init.title ?? "");
  const [titleTouched, setTitleTouched] = useState(!!(back?.title || init.title));
  const [type, setType] = useState<ResourceType>(startUrl ? guessType(startUrl) ?? "article" : "article");
  const [typeTouched, setTypeTouched] = useState(false);
  const [author, setAuthor] = useState(back?.author ?? "");
  const [image, setImage] = useState<string | undefined>();
  const [status, setStatus] = useState<Status>("saved");
  const [note, setNote] = useState(back?.note ?? (init.text && init.text.trim() !== startUrl ? init.text.replace(startUrl ?? "", "").trim() : ""));
  const [topics, setTopics] = useState<string[]>([...new Set([...(back?.topics ?? []), ...(init.topics ?? [])])]);
  const [priv, setPriv] = useState(false);
  const pinLocked = useNoteLock() === "locked";
  const [files, setFiles] = useState<File[]>([]);
  const [recipeText, setRecipeText] = useState(back?.recipe ?? (init.mode === "recipe" ? init.text ?? "" : ""));
  const ix = useIndex();
  const templates = templatesOf(ix);
  const [tpl, setTpl] = useState("");
  const [remind, setRemind] = useState(() => back?.remind ?? remindValueOf());
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);

  const words = !!(title.trim() || note.trim() || url.trim() || recipeText.trim() || author.trim());
  const draft = keeps && !priv; // a locked note is never kept readable; another text that waits isn't written over
  useEffect(() => {
    if (keeps) keepDraft(words && !priv ? { mode, url, title, note, recipe: recipeText, author, topics, remind, from: shared } : null);
  }, [keeps, words, priv, mode, url, title, note, recipeText, author, topics, remind, shared]);
  const fill = (d: AddDraft | null) => {
    setUrl(d?.url ?? ""); setTitle(d?.title ?? ""); setTitleTouched(!!d?.title); setNote(d?.note ?? ""); setRecipeText(d?.recipe ?? ""); setAuthor(d?.author ?? "");
    setTopics(d?.topics ?? init.topics ?? []); setRemind(d?.remind ?? remindValueOf()); setErr("");
  };
  /** Another sheet takes this one's place. A name typed goes along; anything more stays here as the draft. */
  const goTo = async (r: SheetReq) => {
    if (!(await mayLeaveSheet())) return;
    if (keeps && !(note.trim() || url.trim() || recipeText.trim())) keepDraft(null);
    openSheet(r);
  };

  // Fill in what can be known from the URL alone.
  useEffect(() => {
    const u = url.trim();
    if (!isHttpUrl(u)) return;
    if (!typeTouched) setType(guessType(u) ?? "article");
    // only a whole video link, and only once typing pauses
    if (!/youtube\.com\/(watch\?.*v=[\w-]{11}|shorts\/[\w-]{11})|youtu\.be\/[\w-]{11}/.test(u)) return;
    let live = true;
    const t = setTimeout(() => void youtube(u).then((y) => {
      if (!live || !y) return;
      if (y.title && !titleTouched) setTitle(y.title);
      if (y.author) setAuthor((a) => a || y.author!);
      setImage(y.image);
    }), 500);
    return () => { live = false; clearTimeout(t); };
  }, [url, typeTouched, titleTouched]);

  /** A PDF or an EPUB from Files or the Mac: kept here, sent to the vault, and given a page (a saved link, or the
      book already in the Library for an EPUB) to read it from. */
  async function pickPdf(f: File) {
    let path: string;
    const pages = new Set(getIndex().docs.keys());
    if (isEpubFile(f)) {
      try { path = await addEpub(f, { topics, status }); }
      catch (e) { setErr(e instanceof EpubError ? e.message : `Couldn't add it: ${(e as Error).message}`); return; }
    } else {
      if (f.type && f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) { setErr("That isn't a PDF or an EPUB."); return; }
      path = await addPdf(f, { topics, status });
    }
    // what was typed before the file was chosen goes with it (a book already in the Library keeps its title and author)
    if (!pages.has(path)) {
      if (author.trim()) patchResource(path, { author: author.trim() });
      if (title.trim()) path = retitle(path, title);
    }
    if (note.trim()) setBodyOf(path, addToNotes(splitFrontmatter(readFile(path) ?? "").body, note));
    closeSheet(form.current);
    go(docHref(path));
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (mode === "reminder") {
      // a note with the reminder on it: no topic, so it waits in the Inbox (or in the topics chosen)
      const t = title.trim();
      if (!t) { setErr("What should it remind you of?"); return; }
      const r = remindFrom(remind);
      if (typeof r === "string") { setErr(r); return; }
      if (priv && notesLocked()) { setErr("Your locked notes are locked: type the PIN above, then save."); return; }
      const body = note.trim();
      const path = createNote({ title: t, body: body ? body + "\n" : "", topics, fm: { remind: r.at, repeat: r.repeat } });
      const next = nextRemind(r, Date.now());
      showToast(`Reminder set${next ? `: ${remindWhen(next)}` : ""}`, { label: "Open", run: () => go(docHref(path)) });
      closeSheet(form.current);
      return;
    }
    if (mode === "recipe") {
      // a link (the enricher fills it in), pasted text (split here), or just a name (written by hand)
      const u = url.trim();
      if (u && !isHttpUrl(u)) { setErr("That doesn't look like a web address (it should start with https://)."); return; }
      const pasted = recipeText.trim() ? parseRecipeText(recipeText) : null;
      const name = title.trim() || pasted?.title || (u ? titleFromUrl(u) : "");
      if (!name) { setErr("Give it a name, a link, or paste the recipe."); return; }
      const path = createRecipe({ title: name, topics, source: u || undefined, provisional: !!u && !title.trim() && !pasted?.title, body: pasted || note.trim() ? recipeBody({ ...pasted, notes: [pasted?.notes, note.trim()].filter(Boolean).join("\n\n") }) : undefined });
      if (u) showToast("Saved: the recipe is filled in from the page after the next sync");
      closeSheet(form.current);
      go(docHref(path));
      return;
    }
    if (mode === "link") {
      const u = url.trim();
      if (u && !isHttpUrl(u)) { setErr("That doesn't look like a web address (it should start with https://)."); return; }
      const t = title.trim() || (u ? titleFromUrl(u) : "");
      if (!t) { setErr("Give it a title or a link."); return; }
      const provisional = !!u && !title.trim();
      const path = createResource({ title: t, url: u || undefined, type, author: author.trim() || undefined, image, topics, status, notes: note, provisional });
      showToast(topics.length ? "Saved" : "Saved to the Inbox", { label: "Open", run: () => go(docHref(path)) });
    } else {
      const body = note.trim();
      const chosen = templates.find((x) => x.name === tpl);
      if (!body && !title.trim() && !chosen && !files.length) { setErr("Write something first."); return; }
      const { title: t, body: rest } = title.trim() || body ? noteParts(title, body)
        : { title: chosen ? `${chosen.name} ${todayISO()}` : files[0].name.replace(/\.[a-z0-9]{1,6}$/i, "").replace(/[_]+/g, " ").trim() || "Files", body: "" };
      const filled = chosen ? fillTemplate(templateText(chosen), { title: t, now: new Date() }) : undefined;
      const text = [filled?.body.trimEnd(), rest].filter(Boolean).join("\n\n");
      const path = createNote({ title: t, body: text ? text + "\n" : "", topics, private: priv, fm: filled?.fm });
      if (files.length) void attachFiles(path, files); // encrypted, their embeds at the end of the note
      // without a passphrase the sync holds a private note back (never sent unencrypted) until one is chosen
      if (priv && !getPassphrase()) showToast("Locked note saved here. Choose a passphrase so it can go to the vault", { label: "Choose", run: () => openSheet({ kind: "private" }) });
      else showToast(priv ? "Locked note saved" : topics.length ? "Note saved" : "Note saved to the Inbox", { label: "Open", run: () => go(docHref(path)) });
    }
    closeSheet(form.current);
  }

  return (
    <Sheet title="Add" onClose={() => { if (keeps) keepDraft(null); onClose(); }}>
      <form ref={form} className="form-grid" data-unsaved="save" data-dirty={words || !!tpl || files.length > 0} data-draft={draft && !files.length} onSubmit={save}>
        {(back || (cleared && !words)) && (
          <p className="muted small draft-line" role="status">
            {back ? "Kept from before: not saved yet." : "Cleared."}{" "}
            <button type="button" className="text-btn" onClick={() => {
              if (back) { setCleared({ mode, url, title, note, recipe: recipeText, author, topics, remind, from: shared }); setBack(null); fill(null); }
              else { setBack(cleared); setMode(cleared!.mode); fill(cleared); setCleared(null); }
            }}>{back ? "Clear it" : "Undo"}</button>
          </p>
        )}
        <Seg<Mode | "habit" | "trip"> className="full" label="What to add" value={mode}
          onChange={(m) => { if (m === "habit" || m === "trip") { const t = title.trim() || undefined; void goTo(m === "habit" ? { kind: "habit", topics, title: t } : { kind: "trip", title: t }); return; } setMode(m); setErr(""); }}
          options={[{ id: "note", label: "Note" }, { id: "link", label: "Link" }, { id: "recipe", label: "Recipe" }, { id: "habit", label: "Habit" }, { id: "trip", label: "Trip" }, { id: "reminder", label: "Reminder" }]} />
        {mode === "reminder" ? (
          <>
            <Field label="Remind me to">
              <input className="text-input" dir="auto" data-autofocus placeholder="e.g. Call the bank" value={title} onChange={(e) => { setTitle(e.target.value); setErr(""); }} />
            </Field>
            <RemindPicker value={remind} onChange={(v) => { setRemind(v); setErr(""); }} />
            <PushHint />
          </>
        ) : mode === "link" ? (
          <>
            <Field label="Link">
              <input className="text-input" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://…" data-autofocus={!startUrl || undefined}
                value={url} onChange={(e) => { setUrl(e.target.value); setErr(""); }} />
            </Field>
            <div className="pdf-pick">
              <span className="muted small">or</span>
              <label className="btn ghost sm">
                <IconPdf /> Choose a PDF or EPUB…
                <input type="file" accept="application/pdf,.pdf,application/epub+zip,.epub" className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickPdf(f); }} />
              </label>
            </div>
            <Field label="Title" hint={!title && url ? "Leave empty to use the page's own title." : undefined}>
              <input className="text-input" dir="auto" placeholder={url && isHttpUrl(url) ? titleFromUrl(url) : "e.g. Meditations"} value={title}
                onChange={(e) => { setTitle(e.target.value); setTitleTouched(true); }} />
            </Field>
            <div className="form-row">
              <Field label="Type">
                <Select<ResourceType> value={type} onChange={(v) => { setType(v); setTypeTouched(true); }} label="Type" options={RESOURCE_TYPES.map((t) => ({ id: t, label: TYPE_LABEL[t] }))} />
              </Field>
              <Field label="By">
                <input className="text-input" dir="auto" list="kp-people" placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
                <PeopleNames ix={getIndex()} />
              </Field>
            </div>
            <div className="field">
              <span className="field-label">When</span>
              <Seg<Status> label="When" value={status} onChange={setStatus} options={[{ id: "saved", label: "Someday" }, { id: "next", label: "Up next" }, { id: "in-progress", label: "Now" }]} />
            </div>
          </>
        ) : mode === "recipe" ? (
          <>
            <Field label="Link" hint="A recipe page: the ingredients, steps, times and photo are read from it.">
              <input className="text-input" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://…" data-autofocus
                value={url} onChange={(e) => { setUrl(e.target.value); setErr(""); }} />
            </Field>
            <Field label="Name" hint={url || recipeText ? "Leave empty to use the recipe's own name." : undefined}>
              <input className="text-input" dir="auto" placeholder="e.g. Shakshuka" value={title} onChange={(e) => { setTitle(e.target.value); setErr(""); }} />
            </Field>
            <Field label="Or paste the recipe" hint="From a message, a book or Notes: it's split into ingredients and steps.">
              <textarea className="text-input" dir="auto" rows={5} placeholder={"Ingredients\n2 cups flour…\n\nSteps\n1. Mix…"} value={recipeText} onChange={(e) => { setRecipeText(e.target.value); setErr(""); }} />
            </Field>
            <div className="pdf-pick">
              <span className="muted small">or</span>
              <button type="button" className="btn ghost sm" onClick={() => void goTo({ kind: "recipeAsk", topics, text: title.trim() || undefined })}><IconSpark /> Ask Claude for a recipe…</button>
            </div>
          </>
        ) : (
          <>
            <Field label="Title">
              <input className="text-input" dir="auto" placeholder="Optional: the first line is used" value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            {templates.length > 0 && (
              <Field label="Template" hint={tpl ? "Put in first; what you write below goes after it." : "Your own go in a Templates folder."}>
                <Select<string> value={tpl} onChange={setTpl} label="Template"
                  options={[{ id: "", label: "None" }, ...templates.map((x) => ({ id: x.name, label: x.starter ? `${x.name} (starter)` : x.name }))]} />
              </Field>
            )}
          </>
        )}
        <div className="field">
          <span className="field-label">Topics</span>
          <TopicPicker value={topics} onChange={setTopics} />
        </div>
        {mode !== "recipe" && (
          <Field label={mode === "link" ? "Why I saved it" : mode === "reminder" ? "Details" : "Note"}>
            <textarea className="text-input" dir="auto" rows={mode === "note" ? 6 : 3} placeholder={mode === "link" ? "Optional" : mode === "reminder" ? "Optional: the first line shows in the notification" : "Write it down…"} data-autofocus={(mode === "note" && !init.text) || undefined}
              value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
        {mode === "note" && (
          <div className="private-pick">
            <button type="button" className="chip" aria-pressed={priv} onClick={() => setPriv((p) => !p)}>{priv ? <IconLock className="inline-icon" /> : <IconUnlock className="inline-icon" />} {priv ? "Locked" : "Lock"}</button>
            {priv && <span className="muted small">Readable only with your passphrase, from the first save.</span>}
          </div>
        )}
        {mode === "note" && priv && pinLocked && <PinInForm />}
        {mode === "note" && (
          <div className="private-pick attach-pick">
            <button type="button" className="chip" onClick={() => {
              if (!getPassphrase()) { setErr(notesLocked() ? "Files are encrypted like your locked notes: open those first (tap Lock)." : "Files are encrypted with your passphrase: choose one in Vault & settings → Locked notes first."); return; }
              void pickFiles().then((f) => { if (f.length) setFiles((cur) => [...cur, ...f]); });
            }}><IconPaperclip className="inline-icon" /> Attach files</button>
            {!files.length && <span className="muted small">PDFs, pictures or any file, encrypted.</span>}
            {files.map((f, i) => (
              <span key={i} className="chip attach-chosen" dir="auto">
                {f.name} <span className="muted">· {mb(f.size)}</span>
                <button type="button" className="chip-x" aria-label={`Leave out ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}><IconClose /></button>
              </span>
            ))}
          </div>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn primary" type="submit">{mode === "reminder" ? "Set reminder" : mode === "recipe" ? (url.trim() || recipeText.trim() ? "Save the recipe" : "Write the recipe") : mode === "link" ? "Save" : priv ? "Save locked note" : "Save note"}</button>
      </form>
    </Sheet>
  );
}
