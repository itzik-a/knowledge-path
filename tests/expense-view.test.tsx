// The quick expense view (components/ExpenseView.tsx) rendered with React on linkedom: ↩ adds once, not again.
import { afterEach, describe, expect, it } from "vitest";
import { parseHTML } from "linkedom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ExpenseView, type ExpenseHost } from "../src/components/ExpenseView.tsx";
import type { QuickExpense, QuickState } from "../src/finance/quick.ts";

const { document, window } = parseHTML("<html><body><div id=root></div></body></html>");
Object.assign(globalThis, { document, window, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });

const OPEN: QuickState = { lock: "open", pinLen: 0, categories: [{ id: "c-eating", name: "Eating out" }, { id: "c-expense-other", name: "Other" }], past: [] };

function host(added: QuickExpense[], undoes: { n: number }): ExpenseHost {
  return {
    state: async () => OPEN,
    unlock: async () => ({ ok: true, state: OPEN }),
    add: async (e) => { added.push(e); return { ok: true, text: "Added", undo: true }; },
    undo: async () => { undoes.n++; added.pop(); return true; },
    openFinance: () => {},
  };
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const key = (el: Element, k: string, meta = false) =>
  act(async () => { el.dispatchEvent(Object.assign(new window.Event("keydown", { bubbles: true, cancelable: true }), { key: k, metaKey: meta, ctrlKey: false })); await Promise.resolve(); });

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; });

async function mount(added: QuickExpense[], undoes = { n: 0 }) {
  root = createRoot(document.getElementById("root") as unknown as HTMLElement);
  await act(async () => { root!.render(<ExpenseView start={{ amount: 45, currency: "ILS", note: "coffee" }} host={host(added, undoes)} onBack={() => {}} />); });
  await flush();
  return document.querySelector(".expense-view")!;
}

describe("ExpenseView", () => {
  it("adds once: ↩ again after adding does nothing", async () => {
    const added: QuickExpense[] = [];
    const view = await mount(added);
    await key(view, "Enter");
    await flush();
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ amount: 45, currency: "ILS", note: "coffee", categoryId: "c-eating" });
    await key(view, "Enter");
    await key(view, "Enter");
    await flush();
    expect(added).toHaveLength(1);
    expect(view.textContent).not.toContain("Add "); // no Add button
    expect([...view.querySelectorAll("button")].some((b) => b.textContent === "Add")).toBe(false);
  });

  it("can add again after Undo", async () => {
    const added: QuickExpense[] = [];
    const undoes = { n: 0 };
    const view = await mount(added, undoes);
    await key(view, "Enter");
    await flush();
    await key(view, "z", true);
    await flush();
    expect(undoes.n).toBe(1);
    expect(added).toHaveLength(0);
    await key(view, "Enter");
    await flush();
    expect(added).toHaveLength(1);
  });
});
