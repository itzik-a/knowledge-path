/* The launcher's and ⌘K's preview pane (PLAN.md §28): the chosen row's page, rendered where the vault is (the main
   window answers the launcher's `kp:launch-preview`). A note's text (its first PREVIEW_CHARS), a saved link's
   summary and my notes, a recipe, a person's life line, a topic's overview; a locked note shows only that it's locked. */
import { tripDates } from "../../shared/trips.ts";
import { resolve, type Index } from "../../shared/index.ts";
import type { LaunchPreview } from "../../shared/launch.ts";
import { lifeText } from "../../shared/people.ts";
import { isLockedName } from "../../shared/private.ts";
import { cutAt } from "../../shared/vault.ts";
import { STATUS_LABEL } from "../lib/status";
import { renderMarkdown } from "../lib/markdown";
import { shortDate } from "../lib/dates";

export const PREVIEW_CHARS = 4000;

/** The first PREVIEW_CHARS, at a paragraph when one ends in the second half. */
function cut(body: string): string {
  if (body.length <= PREVIEW_CHARS) return body;
  const end = body.lastIndexOf("\n\n", PREVIEW_CHARS);
  return cutAt(body, end > PREVIEW_CHARS / 2 ? end : PREVIEW_CHARS) + "\n\n…";
}

function render(ix: Index, body: string, from: string): string {
  return renderMarkdown(cut(body), {
    resolve: (t) => resolve(ix, t, from),
    title: (p) => { const d = ix.docs.get(p); return d && isLockedName(d.name) ? d.title : undefined; },
    self: from,
  });
}

/** The preview for a row's id ("doc:<path>", "topic:<id>"); null for rows that aren't a page. */
export function previewOf(ix: Index, id: string): LaunchPreview | null {
  if (id.startsWith("topic:")) {
    const t = ix.topics.get(id.slice(6));
    if (!t) return null;
    const d = ix.docs.get(t.path);
    const parent = t.parent ? ix.topics.get(t.parent)?.name : undefined;
    const n = ix.itemsOf.get(t.id)?.length;
    return {
      title: t.name,
      meta: [parent ? `In ${parent}` : "Topic", t.children.length ? `${t.children.length} subtopic${t.children.length === 1 ? "" : "s"}` : "", n ? `${n} item${n === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · "),
      html: d?.body.trim() ? render(ix, d.body, d.path) : t.description ? render(ix, t.description, t.path) : "",
    };
  }
  if (!id.startsWith("doc:")) return null;
  const d = ix.docs.get(id.slice(4));
  if (!d) return null;
  // a locked note shows only that it's locked, even opened on this device (the launcher floats over other apps)
  if (d.sealed || d.private) return { title: d.title, meta: "Locked note", html: "", locked: true };
  const r = d.resource;
  if (r) {
    const parts = [r.summary ? `> ${r.summary.replace(/\n+/g, "\n> ")}` : "", d.body.trim()].filter(Boolean).join("\n\n");
    return {
      title: d.title,
      meta: [r.author, r.site, STATUS_LABEL[r.status] ?? r.status].filter(Boolean).join(" · "),
      html: render(ix, parts, d.path),
      image: r.image && /^https:\/\//.test(r.image) ? r.image : undefined,
    };
  }
  const meta = d.person ? [lifeText(d.person), d.person.role].filter(Boolean).join(" · ")
    : d.kind === "journal" && d.date ? `Journal · ${shortDate(d.date)}`
    : d.kind === "recipe" && d.recipe ? [d.recipe.servings ? `Serves ${d.recipe.servings}` : "", d.cooking?.minutes ? `${d.cooking.minutes} min` : ""].filter(Boolean).join(" · ") || "Recipe"
    : d.kind === "trip" && d.trip ? ["Trip", tripDates(d.trip), d.trip.cities.join(", ")].filter(Boolean).join(" · ")
    : d.kind === "chapter" && d.chapter ? "Chapter"
    : d.updated ? `Updated ${shortDate(d.updated.slice(0, 10))}` : d.created ? `Created ${shortDate(d.created)}` : undefined;
  return { title: d.title, meta, html: render(ix, d.body, d.path) };
}
