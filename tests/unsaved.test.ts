/* What's typed in a sheet and not saved (src/lib/unsaved.ts, PLAN.md §55): noticed whatever kind of control it's in,
   asked about before the sheet goes, and the + sheet's draft (src/lib/draft.ts). */
import { parseHTML } from "linkedom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerConfirm } from "../src/lib/confirm.ts";
import { keepDraft, readDraft, sharedKey, type AddDraft } from "../src/lib/draft.ts";
import { currentSheet, openSheet } from "../src/lib/sheets.ts";
import { goSheet, mayLeaveSheet, sheetHolds, watchSheet, type SheetWatch, type Unsaved } from "../src/lib/unsaved.ts";

const { document, window } = parseHTML("<html><body></body></html>");
let box: HTMLElement;
let watch: SheetWatch | undefined;
let told: (Unsaved | null)[];
const open = (html: string) => {
  box = document.createElement("div") as unknown as HTMLElement;
  box.innerHTML = html;
  document.body.appendChild(box as never);
  told = [];
  watch = watchSheet(box, (u) => told.push(u));
  return watch;
};
const el = <T extends HTMLElement = HTMLElement>(sel: string) => box.querySelector(sel) as T;
const fire = async (sel: string, type: string) => { el(sel).dispatchEvent(new window.Event(type, { bubbles: true, cancelable: true }) as never); await new Promise((r) => setTimeout(r, 1)); };
const type = async (sel: string, text: string) => { await fire(sel, "focusin"); (el(sel) as HTMLInputElement).value = text; await fire(sel, "input"); };

beforeEach(() => { vi.stubGlobal("document", document); });
afterEach(() => { watch?.stop(); watch = undefined; box?.remove(); vi.unstubAllGlobals(); });

describe("what counts as unsaved", () => {
  const FORM = `<form data-unsaved="save"><input id="a" value="Old"><textarea id="t"></textarea><button type="submit">Save</button></form>`;
  it("a field with other text than it had, until it has the old one again", async () => {
    const w = open(FORM);
    expect(w.now()).toBeNull();
    await type("#a", "New");
    expect(w.now()).toBe("save");
    await type("#t", "more");
    await type("#a", "Old");
    expect(w.now()).toBe("save");
    await type("#t", "");
    expect(w.now()).toBeNull();
    expect(told).toEqual(["save", null]);
  });
  it("not what the app filled in, nor a field outside a form that says it keeps", async () => {
    const w = open(`<input id="s">${FORM}`);
    (el("#a") as HTMLInputElement).value = "found on the web";
    await fire("#t", "focusin");
    await type("#s", "a search");
    expect(w.now()).toBeNull();
  });
  it("a toggle, a stepper, a topic chosen, and a chip that fills a field in", async () => {
    const w = open(`<form data-unsaved="save"><button id="p" type="button" aria-pressed="false"></button><button id="s" type="button" role="switch" aria-checked="true"></button>
      <div id="n" data-value="3"><button id="up" type="button"></button></div><input id="f" value=""><button id="chip" type="button"></button><button type="submit"></button></form>`);
    // (React answers at the page's root, after the sheet has seen the press)
    const press = async (sel: string, change: () => void) => { document.body.addEventListener("click", change); await fire(sel, "click"); document.body.removeEventListener("click", change); };
    await press("#p", () => el("#p").setAttribute("aria-pressed", "true")); expect(w.now()).toBe("save");
    await press("#p", () => el("#p").setAttribute("aria-pressed", "false")); expect(w.now()).toBeNull();
    await press("#s", () => el("#s").setAttribute("aria-checked", "false")); expect(w.now()).toBe("save");
    await press("#s", () => el("#s").setAttribute("aria-checked", "true")); expect(w.now()).toBeNull();
    await press("#up", () => el("#n").setAttribute("data-value", "4")); expect(w.now()).toBe("save");
    await press("#up", () => el("#n").setAttribute("data-value", "3")); expect(w.now()).toBeNull();
    await press("#chip", () => { (el("#f") as HTMLInputElement).value = "1789"; }); expect(w.now()).toBe("save");
  });
  it("not the search box inside a picker, or a part that saves by itself", async () => {
    const w = open(`<form data-unsaved="save"><div data-value=""><input id="q"></div><button type="submit"></button></form>`);
    await type("#q", "ste");
    expect(w.now()).toBeNull();
  });
  it("text in a field another choice hid, but not in a form that's gone", async () => {
    const w = open(FORM);
    await type("#t", "typed");
    el("#t").remove();
    await fire("#a", "focusin");
    expect(w.now()).toBe("save");
    el("form").remove();
    expect(w.now()).toBeNull();
  });
  it("a name carried over from another sheet, from the start; and what a form says of itself", async () => {
    const w = open(`<form data-unsaved="save"><input id="a" data-was="" value="Meditate"><button type="submit"></button></form>`);
    expect(w.now()).toBe("save");
    await type("#a", "");
    expect(w.now()).toBeNull();
    watch!.stop();
    const own = open(`<form data-unsaved="save" data-dirty="false"><input id="a"><button type="submit"></button></form>`);
    await type("#a", "x");
    expect(own.now()).toBeNull();
    el("form").setAttribute("data-dirty", "true");
    expect(own.now()).toBe("save");
  });
  it("what a form makes of a paste itself, with no input event", async () => {
    const w = open(`<form data-unsaved="save"><input id="a" value=""><div id="g" data-value=""></div><button type="submit"></button></form>`);
    const read = (e: Event) => { e.preventDefault(); (el("#a") as HTMLInputElement).value = "Pena Palace"; el("#g").setAttribute("data-value", "38.78,-9.39"); };
    document.body.addEventListener("paste", read); await fire("#a", "paste"); document.body.removeEventListener("paste", read);
    expect(w.now()).toBe("save");
  });
  it("what came later (a lookup, Claude's answer) once the form says so; left out, the fields decide", async () => {
    const w = open(`<div id="f" data-unsaved="save"><input id="a"><button type="button" data-save></button></div>`);
    (el("#a") as HTMLInputElement).value = "Yoghurt 3%";
    expect(w.now()).toBeNull();
    el("#f").setAttribute("data-dirty", "true");
    await new Promise((r) => setTimeout(r, 1));
    expect(w.now()).toBe("save");
    el("#f").removeAttribute("data-dirty");
    expect(w.now()).toBeNull();
    await type("#a", "Yoghurt 5%");
    expect(w.now()).toBe("save");
  });
  it("is only asked about, not saved from the head, when the button can't be pressed or it's a question to Claude", async () => {
    const w = open(FORM.replace("type=\"submit\"", "type=\"submit\" disabled"));
    await type("#t", "x");
    expect(w.now()).toBe("ask");
    watch!.stop();
    const ask = open(`<form data-unsaved="ask"><textarea id="t"></textarea><button type="submit"></button></form>`);
    await type("#t", "why?");
    expect(ask.now()).toBe("ask");
    await fire("form", "submit"); // sent: nothing to lose any more
    expect(ask.now()).toBeNull();
    await type("#t", "why not?");
    expect(ask.now()).toBe("ask");
  });
  it("Save presses the form's own button", async () => {
    const w = open(`<form data-unsaved="save"><input id="a"><button id="b" type="submit"></button></form><div data-unsaved="save"><input id="c"><button id="d" data-save></button></div>`);
    const pressed: string[] = [];
    for (const id of ["b", "d"]) el(`#${id}`).addEventListener("click", (e) => { e.preventDefault(); pressed.push(id); });
    w.save();
    expect(pressed).toEqual([]);
    await type("#c", "x");
    w.save();
    expect(pressed).toEqual(["d"]);
  });
});

describe("leaving", () => {
  const FORM = `<form data-unsaved="save"><textarea id="t"></textarea><button type="submit"></button></form>`;
  it("asks only when something would be lost, and takes no for an answer", async () => {
    const w = open(FORM);
    expect(await w.leave()).toBe(true);
    await type("#t", "a thought");
    const no = w.leave(); answerConfirm(false);
    expect(await no).toBe(false);
    const yes = w.leave(); answerConfirm(true);
    expect(await yes).toBe(true);
  });
  it("⌘K over a sheet with something typed asks first; over a draft it doesn't need to", async () => {
    openSheet({ kind: "topic" });
    open(FORM);
    await type("#t", "a thought");
    expect(sheetHolds()).toBe(true);
    const going = goSheet({ kind: "search" }); answerConfirm(false); await going;
    expect(currentSheet()?.kind).toBe("topic");
    el("form").setAttribute("data-draft", "true");
    expect(sheetHolds()).toBe(false);
    await goSheet({ kind: "search" });
    expect(currentSheet()?.kind).toBe("search");
    watch!.stop();
    expect(await mayLeaveSheet()).toBe(true);
  });
});

describe("the + sheet's draft", () => {
  const store = new Map<string, string>();
  beforeEach(() => { store.clear(); vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }); });
  const d: AddDraft = { mode: "note", url: "", title: "", note: "a thought\nשורה", recipe: "", author: "", topics: ["Philosophy"], from: "" };
  it("comes back as it was, and is gone once let go", () => {
    keepDraft(d);
    expect(readDraft()).toEqual({ ...d, remind: undefined });
    keepDraft(null);
    expect(readDraft()).toBeNull();
    expect(store.size).toBe(0);
  });
  it("reads nothing from an empty or broken one", () => {
    keepDraft({ ...d, note: "" });
    expect(readDraft()).toBeNull();
    for (const bad of ["{", "null", "5", "[]", "{\"note\":5,\"topics\":\"x\"}"]) { store.set("knowledgePath.addDraft", bad); expect(readDraft()).toBeNull(); }
  });
  it("knows what the sheet was opened with", () => {
    expect(sharedKey({})).toBe("");
    expect(sharedKey({ topics: ["Philosophy"], mode: "recipe" })).toBe("");
    expect(sharedKey({ url: "https://a.com", title: "A" })).toBe("https://a.com\nA");
  });
});
