/* More → Versions… (only on the sync service): opens src/components/Versions.tsx's sheet. */
import { openSheet } from "../lib/sheets";
import { hubActive } from "../state/hubsync";
import { IconHourglass } from "./Icons";

export const versionsItem = (path: string) => hubActive() && { label: "Versions…", icon: <IconHourglass />, run: () => openSheet({ kind: "versions", path }) };
