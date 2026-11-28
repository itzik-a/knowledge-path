/* Finance's sections, shared by the sidebar (src/App.tsx, in the main bundle) and Finance's own links on the iPhone.
   Kept tiny: only icons and names, no Finance code. */
import type { ComponentType, SVGProps } from "react";
import { IconCashflow, IconGear, IconInvest, IconOverview, IconProjection } from "./components/Icons";

/** "" is the Overview (#finance). */
export type FinView = "" | "cashflow" | "investments" | "projection" | "settings";
export const FIN_SECTIONS: { id: FinView; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: "", label: "Overview", Icon: IconOverview },
  { id: "cashflow", label: "Cash flow", Icon: IconCashflow },
  { id: "investments", label: "Investments", Icon: IconInvest },
  { id: "projection", label: "Projection", Icon: IconProjection },
];
export const FinSettingsIcon = IconGear;
export const finHref = (id: FinView, rest?: string) => `#finance${id ? "/" + id : ""}${rest ? "/" + rest : ""}`;

/** "investments/abc" → { view: "investments", rest: "abc" }; anything unknown is the Overview. */
export function finRoute(sub: string | undefined): { view: FinView; rest?: string } {
  const [v, ...more] = (sub ?? "").split("/");
  const view = (["cashflow", "investments", "projection", "settings"] as string[]).includes(v) ? v as FinView : "";
  return { view, rest: more.join("/") || undefined };
}
