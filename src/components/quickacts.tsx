/* A page's quick actions behind its row in a list (PLAN.md §60, §61): the Notes list, the Journal, the Library and the
   Inbox. The same sides everywhere: Pin on the left; Remind, More and Delete on the right. */
import { useState } from "react";
import type { Doc } from "../../shared/index.ts";
import { longDate } from "../lib/dates";
import { noteLock } from "../lib/notelock";
import { go } from "../lib/route";
import { deleteDocs, setKeptOutOfInbox, setPinned } from "../state/actions";
import { bulkKinds } from "../state/bulk";
import { togglePrivate } from "../views/DocPage";
import { BulkSheet, type BulkMode } from "./BulkSheet";
import { IconBell, IconCheck, IconCheckbox, IconFolder, IconInbox, IconLock, IconMore, IconPin, IconPlus, IconTrash, IconUnlock } from "./Icons";
import { remindItem } from "./NoteRemind";
import type { Selection } from "./Select";
import type { SwipeActs } from "./SwipeRow";

/** `acts(d)`: a row's buttons, for `SwipeRow` or a row's `acts`. `sheet`: More's choices (a status, a folder, a topic),
    drawn by the list and not the row, which may go once it's filed. `current`: the page is open beside the list.
    `inbox`: the row is in the Inbox. */
export function useQuickActs(sel: Selection, { inbox = false }: { inbox?: boolean } = {}) {
  const [choose, setChoose] = useState<{ mode: BulkMode; path: string } | null>(null);
  const acts = (d: Doc, current = false) => (): SwipeActs => {
    const k = bulkKinds([d.path]);
    const pick = (mode: BulkMode) => () => setChoose({ mode, path: d.path });
    const label = d.kind === "journal" && d.date ? `the entry for ${longDate(d.date)}` : undefined;
    return {
      lead: [{ label: d.pinned ? "Unpin" : "Pin", icon: <IconPin width={20} height={20} />, tone: "accent", run: () => setPinned(d.path, !d.pinned) }],
      trail: [
        { label: "Remind", icon: <IconBell width={20} height={20} />, tone: "quiet", run: remindItem(d).run },
        { label: "More", icon: <IconMore width={20} height={20} />, tone: "mid", menu: [
          k.resources && { label: "Set status…", icon: <IconCheckbox />, run: pick("status") },
          k.lockable && !d.sealed && { label: !d.private ? "Lock" : noteLock() === "off" ? "Unlock…" : "Take the lock off…", icon: d.private ? <IconUnlock /> : <IconLock />, run: () => void togglePrivate(d.path, !!d.private) },
          k.movable && { label: "Move to folder…", icon: <IconFolder />, run: pick("folder") },
          k.topical && { label: "Add a topic…", icon: <IconPlus />, run: pick("topic-add") },
          inbox && { label: "Keep without a topic", icon: <IconInbox />, run: () => setKeptOutOfInbox(d.path, true) },
          "-",
          { label: "Select", icon: <IconCheck />, run: () => { sel.start(); sel.toggle(d.path); } },
        ] },
        { label: "Delete", icon: <IconTrash width={20} height={20} />, tone: "danger", run: () => void deleteDocs([d.path], label).then((ok) => { if (ok && current) go("#notes"); }) },
      ],
    };
  };
  const done = () => setChoose(null);
  return { acts, sheet: choose && <BulkSheet mode={choose.mode} paths={[choose.path]} onDone={done} onClose={done} /> };
}
