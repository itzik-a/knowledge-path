/* What a saved link's status is called. */
import type { Status } from "../../shared/vault.ts";

export const STATUS_LABEL: Record<Status, string> = { saved: "Saved", next: "Up next", "in-progress": "In progress", done: "Done" };
