/* A person's details: name (renames the file), born, died, other names (aliases), role, picture. */
import { useRef, useState, type FormEvent } from "react";
import { lifeDateOf, type LifeDate } from "../../shared/people.ts";
import { isHttpUrl } from "../../shared/vault.ts";
import { docHref, go } from "../lib/route";
import { patch, retitle } from "../state/actions";
import { useIndex } from "../state/store";
import { Field, Sheet, closeSheet } from "./ui";

/** How a life date is written back: a full date as text, a year as a number (negative for BC). */
const stored = (l: LifeDate | undefined) => (l ? (l.date ?? l.year) : undefined);
/** How it's shown in the field: "1861-02-27", "1861", "427 BC". */
const shown = (v: unknown) => {
  const l = lifeDateOf(v);
  return l ? (l.date ?? (l.year < 0 ? `${-l.year} BC` : String(l.year))) : typeof v === "string" ? v : "";
};

export function PersonSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const [title, setTitle] = useState(d?.title ?? "");
  const [born, setBorn] = useState(shown(d?.fm.born));
  const [died, setDied] = useState(shown(d?.fm.died));
  const [aliases, setAliases] = useState((d?.aliases ?? []).join(", "));
  const [role, setRole] = useState(d?.person?.role ?? "");
  const [image, setImage] = useState(d?.person?.image ?? "");
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);
  if (!d) return null;

  function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) { setErr("They need a name."); return; }
    const b = born.trim() ? lifeDateOf(born) : undefined, x = died.trim() ? lifeDateOf(died) : undefined;
    if (born.trim() && !b) { setErr("Born: a year (1861), a date (1861-02-27) or a year BC (427 BC)."); return; }
    if (died.trim() && !x) { setErr("Died: a year (1925), a date (1925-03-30) or a year BC (347 BC)."); return; }
    if (b && x && x.year < b.year) { setErr("They can't have died before they were born."); return; }
    if (image.trim() && !isHttpUrl(image.trim())) { setErr("The picture should be a link starting with https://"); return; }
    const names = [...new Set(aliases.split(/\s*[,;]\s*/).map((a) => a.trim()).filter((a) => a && a.toLowerCase() !== title.trim().toLowerCase()))];
    patch(path, { born: stored(b), died: stored(x), aliases: names, alias: undefined, role: role.trim() || undefined, image: image.trim() || undefined });
    const next = title.trim() !== d!.title ? retitle(path, title) : path;
    closeSheet(form.current);
    if (next !== path) go(docHref(next));
  }

  return (
    <Sheet title="Details" onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={save}>
        <Field label="Name"><input className="text-input" dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="form-row">
          <Field label="Born"><input className="text-input" value={born} onChange={(e) => setBorn(e.target.value)} placeholder="1861 or 1861-02-27" /></Field>
          <Field label="Died"><input className="text-input" value={died} onChange={(e) => setDied(e.target.value)} placeholder="empty if living" /></Field>
        </div>
        <Field label="Role"><input className="text-input" dir="auto" value={role} onChange={(e) => setRole(e.target.value)} placeholder="philosopher, esotericist" /></Field>
        <Field label="Also known as" hint="Other names, separated by commas. A [[link]] to one of them opens this page, and saved links by that name count as their works.">
          <input className="text-input" dir="auto" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="Steiner, Dr. Steiner" />
        </Field>
        <Field label="Picture"><input className="text-input" type="url" inputMode="url" autoCapitalize="off" spellCheck={false} value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://… (optional)" /></Field>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn primary" type="submit">Save</button>
      </form>
    </Sheet>
  );
}
