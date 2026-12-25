/* People pieces used across pages: a saved link's authors (linked to their pages, with Add person for a name that
   has none), name suggestions for author fields, and the picker for who a link is about (`people:`). */
import { useState } from "react";
import { authorsFor } from "../../shared/people.ts";
import { refTarget, strList } from "../../shared/vault.ts";
import { resolve, type Doc, type Index } from "../../shared/index.ts";
import { docHref, go } from "../lib/route";
import { createPerson, setAboutPeople } from "../state/actions";
import { IconClose, IconPlus, IconSpark } from "./Icons";
import { profileForAuthor } from "../state/people";

/** People's names and other names, for an author field's suggestions (`list="kp-people"`). */
export function PeopleNames({ ix }: { ix: Index }) {
  const names = new Set<string>();
  for (const p of ix.people.all) { const d = ix.docs.get(p); if (d) { names.add(d.title); d.aliases.forEach((a) => names.add(a)); } }
  return <datalist id="kp-people">{[...names].sort().map((n) => <option key={n} value={n} />)}</datalist>;
}

/** "Rudolf Steiner · 1894" with each author linked to their page; a name with no page gets Add person. */
export function AuthorLine({ ix, d, extra }: { ix: Index; d: Doc; extra?: string }) {
  const parts = authorsFor(ix.people, d.resource?.author);
  if (!parts.length && !extra) return null;
  const topics = ix.topicsOf.get(d.path) ?? [];
  return (
    <p className="muted author-line" dir="auto">
      {parts.map((a, i) => (
        <span key={i}>
          {i > 0 && "; "}
          {a.person ? <a href={docHref(a.person)}>{a.text}</a> : a.text}
          {!a.person && (
            <button type="button" className="mini-btn" onClick={() => go(docHref(createPerson(a.text, { topics })))} title={`Make a page for ${a.text}`}>
              <IconPlus width={12} height={12} /> Person
            </button>
          )}
          {!a.person && (
            <button type="button" className="mini-btn" onClick={() => void profileForAuthor(a.text, topics)} title={`Make a page for ${a.text} and have Claude write a profile`}>
              <IconSpark width={12} height={12} /> Profile
            </button>
          )}
        </span>
      ))}
      {extra && <span>{parts.length ? " · " : ""}{extra}</span>}
    </p>
  );
}

/** The people a link is about, as links. */
export function AboutLine({ ix, d }: { ix: Index; d: Doc }) {
  const people = aboutOf(ix, d);
  if (!people.length) return null;
  return <p className="muted small" dir="auto">About {people.map((p, i) => <span key={p.path}>{i > 0 && ", "}<a href={docHref(p.path)}>{p.title}</a></span>)}</p>;
}

const aboutOf = (ix: Index, d: Doc) => strList(d.fm.people).map((r) => resolve(ix, refTarget(r), d.path)).map((p) => (p ? ix.docs.get(p) : undefined))
  .filter((x): x is Doc => x?.kind === "person");

/** Pick who a link is about: chips with ×, and a field that finds a person by name or other name. */
export function AboutPicker({ ix, d }: { ix: Index; d: Doc }) {
  const chosen = aboutOf(ix, d).map((x) => x.path);
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const options = s ? ix.people.all.map((p) => ix.docs.get(p)!).filter((x) => x && !chosen.includes(x.path) && [x.title, ...x.aliases].some((n) => n.toLowerCase().includes(s))).slice(0, 6) : [];
  const add = (p: string) => { setAboutPeople(d.path, [...chosen, p]); setQ(""); };
  return (
    <div className="picker about-picker" data-value="">{/* saves each choice by itself */}
      {chosen.length > 0 && (
        <div className="chips">
          {chosen.map((p) => (
            <span key={p} className="chip removable" dir="auto">{ix.docs.get(p)?.title}
              <button type="button" aria-label={`Remove ${ix.docs.get(p)?.title}`} onClick={() => setAboutPeople(d.path, chosen.filter((x) => x !== p))}><IconClose width={12} height={12} /></button>
            </span>
          ))}
        </div>
      )}
      <input className="text-input" dir="auto" value={q} onChange={(e) => setQ(e.target.value)} placeholder="A person this is about…" aria-label="Add a person this is about"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (options[0]) add(options[0].path); else if (q.trim()) add(createPerson(q.trim())); } }} />
      {s && (
        <div className="picker-list"><ul>
          {options.map((x) => <li key={x.path}><button type="button" onClick={() => add(x.path)} dir="auto">{x.title}{x.aliases.length ? <span className="muted"> · {x.aliases.join(", ")}</span> : null}</button></li>)}
          {!options.some((x) => x.title.toLowerCase() === s) && <li><button type="button" onClick={() => add(createPerson(q.trim()))}><IconPlus width={13} height={13} /> New person “{q.trim()}”</button></li>}
        </ul></div>
      )}
    </div>
  );
}
