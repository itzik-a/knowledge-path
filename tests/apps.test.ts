import { describe, expect, it } from "vitest";
import { appPath, appRows, withApps, type MacApp } from "../shared/apps.ts";
import type { LaunchItem, Recent } from "../shared/launch.ts";

const app = (name: string, more: Partial<MacApp> = {}): MacApp => ({ path: `/Applications/${name}.app`, name, ...more });
const APPS = [app("Safari"), app("Notes"), app("Visual Studio Code", { running: true }), app("Numbers"), app("Calculator"), app("Calendar"), app("Chess"), app("Contacts"), app("Clock")];
const NOW = 1_000 * 864e5;
const rows = (q: string, recent: Recent[] = [], apps = APPS) => appRows(q, apps, recent, NOW);
const names = (l: LaunchItem[]) => l.map((x) => x.title);
const hub = (id: string, title: string): LaunchItem => ({ id, icon: "note", title });

describe("appRows", () => {
  it("puts a name that starts with what's typed on top", () => {
    expect(names(rows("saf").top)).toEqual(["Safari"]);
    expect(names(rows("visual st").top)).toEqual(["Visual Studio Code"]);
  });
  it("keeps a later word of the name for lower down, until the app has been opened from here", () => {
    expect(rows("code").top).toEqual([]);
    expect(names(rows("code").more)).toEqual(["Visual Studio Code"]);
    expect(names(rows("code", [{ id: "app:/Applications/Visual Studio Code.app", n: 1, at: NOW - 864e5 }]).top)).toEqual(["Visual Studio Code"]);
  });
  it("moves the apps opened most up", () => {
    expect(names(rows("cal").top)).toEqual(["Calculator", "Calendar"]);
    expect(names(rows("cal", [{ id: "app:/Applications/Calendar.app", n: 4, at: NOW }]).top)).toEqual(["Calendar", "Calculator"]);
  });
  it("shows few for one letter, and none for nothing typed or a word inside a name", () => {
    expect(rows("c").top).toHaveLength(3);
    expect(rows("  ").top).toEqual([]);
    expect([...rows("afari").top, ...rows("afari").more]).toEqual([]);
  });
  it("finds an app typed in the other layout, from three letters on", () => {
    expect(names(rows("דשכ").top)).toEqual(["Safari"]);
    expect(rows("דש").top).toEqual([]);
    expect(rows("שלום").top).toEqual([]);
  });
  it("finds the file's own name too, and tells twins apart", () => {
    expect(names(rows("calc", [], [app("מחשבון", { file: "Calculator" })]).top)).toEqual(["מחשבון"]);
    const twins = rows("vlc", [], [app("VLC"), { path: "/Users/me/Applications/VLC.app", name: "VLC" }]).top;
    expect(twins.map((t) => t.sub)).toEqual(["App · /Applications", "App · /Users/me/Applications"]);
  });
  it("offers Quit only for a running app, and never for Finder", () => {
    const ids = (a: MacApp) => rows(a.name, [], [a]).top[0].actions!.map((x) => x.id);
    expect(ids(app("Safari"))).toEqual(["open", "reveal"]);
    expect(ids(app("Safari", { running: true }))).toEqual(["open", "reveal", "quit"]);
    expect(ids({ path: "/System/Library/CoreServices/Finder.app", name: "Finder", running: true })).toEqual(["open", "reveal"]);
    expect(rows("visual").top[0].verb).toBe("Switch to");
  });
  it("names an app by its path", () => {
    expect(appPath(rows("saf").top[0])).toBe("/Applications/Safari.app");
    expect(appPath(hub("doc:a.md", "a"))).toBeNull();
  });
});

describe("withApps", () => {
  const page = hub("go:notes", "Notes"), doc = hub("doc:Notes/x.md", "On coffee"), ask = hub("ask", "Ask Claude: not");
  it("puts them first, before the hub's rows, which may not be here yet", () => {
    expect(names(withApps([page, doc, ask], rows("not"))!)).toEqual(["Notes", "Notes", "On coffee", "Ask Claude: not"]);
    expect(withApps([page, doc, ask], rows("not"))![0].id).toBe("app:/Applications/Notes.app");
    expect(names(withApps(null, rows("saf"))!)).toEqual(["Safari"]);
  });
  it("leaves a page of the hub with exactly that name first", () => {
    expect(withApps([page, doc, ask], rows("notes"))!.map((x) => x.id)).toEqual(["go:notes", "app:/Applications/Notes.app", "doc:Notes/x.md", "ask"]);
  });
  it("puts a match on a later word after the hub's rows named by it", () => {
    const code = hub("doc:Notes/c.md", "Code review");
    expect(names(withApps([code, doc], rows("code"))!)).toEqual(["Code review", "Visual Studio Code", "On coffee"]);
  });
  it("changes nothing when no app matches", () => {
    const items = [doc];
    expect(withApps(items, rows("coffee"))).toBe(items);
    expect(withApps(null, rows("coffee"))).toBeNull();
  });
});
