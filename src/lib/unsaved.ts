/* What's typed or changed in an open sheet and not saved yet (PLAN.md §55). Done, Esc, a tap outside and ⌘K closed the
   sheet and dropped it without a word. A form (or another part of a sheet with a save button of its own) says what
   closing means for it with `data-unsaved`:
   - "save": it saves on this device. Once something in it has changed, the sheet's Done becomes Cancel and Save
     (`Sheet` in components/ui.tsx), and Save presses the form's own button ([data-save], else its submit button);
   - "ask": only its own button may send it (a question to Claude), so Done stays.
   Leaving asks first, either way. What changed is read from the page, so a field added to a form is covered by itself:
   a control counts once its value isn't the one it had before I touched it. More attributes, where that isn't enough:
   - `data-value` on a control that's neither a field nor a pressed button (a stepper, the topic picker): its value.
     What's inside it doesn't count (the picker's search box); `data-value=""` for a part that saves by itself;
   - `data-was` on a field that was filled in for me: what it held before (a title carried over from the + sheet);
   - `data-dirty` ("true" / "false") on a form that knows better than its fields; left out, the fields decide. "true"
     for what came later with no event here: Claude's answer, a product or a place that was looked up;
   - `data-draft="true"` on a form whose text is kept as a draft (src/lib/draft.ts): another sheet may take its place. */
import { confirmAsk } from "./confirm";
import { openSheet, type SheetReq } from "./sheets";

export type Unsaved = "save" | "ask";

const FORM = "[data-unsaved]";
const ACTS = ["click", "paste", "drop"];
const CONTROL = "input, textarea, select, [data-value], [aria-pressed], [role=switch], [role=radio], [role=checkbox]";

function valueOf(el: Element): string {
  const own = el.getAttribute("data-value");
  if (own != null) return own;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
    const f = el as HTMLInputElement;
    return f.type === "checkbox" || f.type === "radio" ? String(f.checked) : f.value;
  }
  return el.getAttribute("aria-checked") ?? el.getAttribute("aria-pressed") ?? "";
}

/** The form's own save button, when it can be pressed. */
function saveButton(form: Element): HTMLButtonElement | null {
  const b = form.querySelector<HTMLButtonElement>("[data-save]") ?? form.querySelector<HTMLButtonElement>("button[type=submit]");
  return b && !b.disabled ? b : null;
}

export interface SheetWatch {
  /** what's unsaved now: "save" when its button can be pressed, else "ask"; null for nothing */
  now(): Unsaved | null;
  /** press the changed form's own save button */
  save(): void;
  /** may the sheet close? asks when something would be lost */
  leave(): Promise<boolean>;
  /** what's unsaved is kept as a draft */
  drafted(): boolean;
  stop(): void;
}

/** Watches the forms in a sheet's dialog; `onChange` when what's unsaved changes. */
export function watchSheet(dialog: HTMLElement, onChange: (u: Unsaved | null) => void): SheetWatch {
  const first = new Map<Element, string>(); // each control's value before I touched it
  const changed = new Map<Element, Element>(); // the controls with another value now, and their form
  let told: Unsaved | null = null;

  const controls = (): [Element, Element][] => [...dialog.querySelectorAll(FORM)].flatMap((form) =>
    [...form.querySelectorAll(CONTROL)].filter((c) => !c.parentElement?.closest("[data-value]")).map((c): [Element, Element] => [c, form]));
  const compare = (c: Element, form: Element) => { if (valueOf(c) === first.get(c)) changed.delete(c); else changed.set(c, form); };
  /** Take note of every control not seen yet, as it is. */
  const learn = () => {
    for (const [c, form] of controls()) {
      if (first.has(c)) continue;
      const was = c.getAttribute("data-was");
      first.set(c, was ?? valueOf(c));
      if (was != null) compare(c, form);
    }
  };

  const find = (): { form: Element; how: Unsaved } | null => {
    for (const form of dialog.querySelectorAll(FORM)) {
      const said = form.getAttribute("data-dirty");
      // a control that's gone still counts (hidden by another choice in the form, its text kept), until its form goes
      if (said != null ? said !== "true" : ![...changed.values()].includes(form)) continue;
      return { form, how: form.getAttribute("data-unsaved") === "save" && saveButton(form) ? "save" : "ask" };
    }
    return null;
  };
  const tell = () => {
    const u = find()?.how ?? null;
    if (u !== told) { told = u; onChange(u); }
  };
  /** Once React has drawn what the event changed. */
  const after = (f: () => void) => { setTimeout(() => { if (dialog.isConnected) { f(); learn(); tell(); } }, 0); };

  const onFocus = () => learn();
  const onInput = (e: Event) => {
    const t = e.target as Element;
    const form = t.closest?.(FORM);
    const c = t.closest?.("[data-value]") ?? t.closest?.(CONTROL);
    if (form && c) after(() => { if (c.isConnected && first.has(c)) compare(c, form); });
  };
  // a press can change any control of its form: a toggle, a chip that fills in a field, a row's ✕. So can a paste or a
  // drop that the form reads itself (a map's link)
  const onAct = () => {
    learn();
    const before = new Map(controls().map(([c]) => [c, valueOf(c)]));
    after(() => { for (const [c, form] of controls()) if (before.has(c) && valueOf(c) !== before.get(c)) compare(c, form); });
  };
  // a question sent isn't unsaved any more (a form that saves closes its sheet, or empties itself)
  const onSubmit = (e: Event) => {
    const form = (e.target as Element).closest?.(FORM);
    if (form?.getAttribute("data-unsaved") !== "ask") return;
    after(() => { for (const [c, f] of controls()) if (f === form) { first.set(c, valueOf(c)); changed.delete(c); } });
  };
  // what a form says of itself, its button getting ready, and a part that comes or goes, can change with no event here
  // (a file picked, an answer that came)
  const seen = typeof MutationObserver === "undefined" ? null : new MutationObserver(tell);
  seen?.observe(dialog, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-dirty", "disabled"] });

  dialog.addEventListener("focusin", onFocus);
  dialog.addEventListener("input", onInput);
  dialog.addEventListener("change", onInput);
  for (const type of ACTS) dialog.addEventListener(type, onAct, true);
  dialog.addEventListener("submit", onSubmit);
  learn();
  tell();

  const watch: SheetWatch = {
    now: () => find()?.how ?? null,
    save() {
      const f = find();
      if (!f) return;
      saveButton(f.form)?.click();
      // what's missing is said under the fields, which the keyboard or a long form may hide
      setTimeout(() => dialog.querySelector(".form-error")?.scrollIntoView({ block: "center" }), 60);
    },
    leave: async () => {
      const f = find();
      if (!f) return true;
      return f.form.getAttribute("data-unsaved") === "ask"
        ? confirmAsk({ title: "Discard what you typed?", body: "It hasn't been sent.", ok: "Discard", cancel: "Keep editing" })
        : confirmAsk({ title: "Discard your changes?", body: "They haven't been saved.", ok: "Discard", cancel: "Keep editing" });
    },
    drafted: () => find()?.form.getAttribute("data-draft") === "true",
    stop() {
      seen?.disconnect();
      dialog.removeEventListener("focusin", onFocus);
      dialog.removeEventListener("input", onInput);
      dialog.removeEventListener("change", onInput);
      for (const type of ACTS) dialog.removeEventListener(type, onAct, true);
      dialog.removeEventListener("submit", onSubmit);
      if (open === watch) open = null;
    },
  };
  open = watch;
  return watch;
}

/** The sheet open now. */
let open: SheetWatch | null = null;

/** Would something typed be lost if the open sheet went away now? */
export const sheetHolds = () => !!open?.now() && !open.drafted();

/** Something else wants the open sheet's place: asks first when something would be lost. */
export const mayLeaveSheet = (): Promise<boolean> => (open && sheetHolds() ? open.leave() : Promise.resolve(true));

/** Open a sheet from outside the one that's open (⌘K, the Mac's menus, a link from another app). */
export async function goSheet(r: SheetReq) { if (await mayLeaveSheet()) openSheet(r); }
