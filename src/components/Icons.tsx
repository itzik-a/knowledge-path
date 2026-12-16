/* Small stroke icons, 24px grid, drawn in currentColor. */
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const,
  "aria-hidden": true, ...p,
});

export const IconHome = (p: P) => (
  <svg {...base(p)}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z" /></svg>
);
export const IconTopics = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="5.5" r="2.5" /><circle cx="5.5" cy="18" r="2.5" /><circle cx="18.5" cy="18" r="2.5" /><path d="M12 8v3.5M12 11.5 6.8 15.8M12 11.5l5.2 4.3" /></svg>
);
export const IconLibrary = (p: P) => (
  <svg {...base(p)}><rect x="4" y="4" width="4" height="16" rx="1" /><rect x="10" y="4" width="4" height="16" rx="1" /><path d="m16.2 5.3 3.7-1 3 15.4-3.7 1Z" transform="translate(-2.4 0)" /></svg>
);
export const IconNotes = (p: P) => (
  <svg {...base(p)}><path d="M6 3.5h8.5L19 8v12.5H6Z" /><path d="M14 3.5V8.5h5M9 13h7M9 16.5h5" /></svg>
);
export const IconInbox = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M4 13.5 6.5 5h11l2.5 8.5V19H4Z" /><path d="M4 13.5h4.5l1 2h5l1-2H20" /></svg>
);
export const IconJournal = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M9 3.5v17M12 8h4M12 11.5h4" /></svg>
);
export const IconPath = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h6.5a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7H16" /></svg>
);
export const IconPeople = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19.5c.6-3.3 2.8-5.2 5.5-5.2s4.9 1.9 5.5 5.2" /><path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.6c1.6.7 2.6 2.4 3 4.9" /></svg>
);
export const IconSearch = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>
);
export const IconClose = (p: P) => (
  <svg {...base({ width: 16, height: 16, strokeWidth: 2.2, ...p })}><path d="M6 6l12 12M18 6L6 18" /></svg>
);
export const IconBack = (p: P) => (
  <svg {...base({ width: 20, height: 20, strokeWidth: 2.2, ...p })}><path d="M15 5l-7 7 7 7" /></svg>
);
export const IconNext = (p: P) => (
  <svg {...base({ width: 20, height: 20, strokeWidth: 2.2, ...p })}><path d="M9 5l7 7-7 7" /></svg>
);
export const IconChevronDown = (p: P) => (
  <svg {...base({ width: 16, height: 16, strokeWidth: 2.2, ...p })}><path d="M6 9l6 6 6-6" /></svg>
);
export const IconPlus = (p: P) => (
  <svg {...base({ width: 18, height: 18, strokeWidth: 2.2, ...p })}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconMinus = (p: P) => (
  <svg {...base({ width: 18, height: 18, strokeWidth: 2.2, ...p })}><path d="M5 12h14" /></svg>
);
export const IconExternal = (p: P) => (
  <svg {...base({ width: 14, height: 14, strokeWidth: 2, ...p })}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
);
export const IconCheck = (p: P) => (
  <svg {...base({ width: 14, height: 14, strokeWidth: 2.6, ...p })}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const IconEdit = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="M13.5 6.5l4 4" /></svg>
);
export const IconMore = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><circle cx="5.5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="18.5" cy="12" r="1.3" fill="currentColor" /></svg>
);
export const IconQuote = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M5 17c2.5 0 4-1.8 4-4.5V7H5v5.5h3M14 17c2.5 0 4-1.8 4-4.5V7h-4v5.5h3" /></svg>
);
export const IconSpark = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M12 3.5 13.8 10 20.5 12l-6.7 2L12 20.5 10.2 14 3.5 12l6.7-2Z" /></svg>
);
export const IconLink = (p: P) => (
  <svg {...base({ width: 16, height: 16, strokeWidth: 2, ...p })}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
);
export const IconRead = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M3.5 5.5c3-1 6-.8 8.5 1 2.5-1.8 5.5-2 8.5-1v13c-3-1-6-.8-8.5 1-2.5-1.8-5.5-2-8.5-1Z" /><path d="M12 6.5v13" /></svg>
);
export const IconTrash = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M4.5 7h15M10 4h4M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 11v5.5M14 11v5.5" /></svg>
);
export const IconHabit = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4v4h-4" /><path d="m8.8 12.2 2.2 2.2 4.2-4.4" /></svg>
);
export const IconRecipe = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M4 11h16v4.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 15.5Z" /><path d="M2.5 11h19M9 7.5c0-1 .8-1.3.8-2.3S9 4 9 3M14.5 7.5c0-1 .8-1.3.8-2.3s-.8-1.2-.8-2.2" /></svg>
);
export const IconPlay = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M8 5.5v13l10.5-6.5Z" fill="currentColor" /></svg>
);
export const IconCart = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.2" /><circle cx="9.5" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></svg>
);
export const IconPause = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><rect x="7" y="6" width="3.5" height="12" rx="1" fill="currentColor" stroke="none" /><rect x="13.5" y="6" width="3.5" height="12" rx="1" fill="currentColor" stroke="none" /></svg>
);
export const IconStop = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>
);
// drawing
export const IconSketch = (p: P) => (
  <svg {...base(p)}><path d="M4 20c2.5-.4 3.6-1.6 4.6-3.4 1-1.9 1.9-3.5 4-3.6" /><path d="m12.6 13 6.9-6.9a1.9 1.9 0 0 0-2.7-2.7L9.9 10.3l-.6 3.3Z" /></svg>
);
export const IconHighlighter = (p: P) => (
  <svg {...base(p)}><path d="m9 15.5-3 3.5h5l1.5-1.5" /><path d="m8.5 14.5 3 3 8.3-8.3a2.1 2.1 0 0 0-3-3Z" /><path d="M4 21h16" /></svg>
);
export const IconEraser = (p: P) => (
  <svg {...base(p)}><path d="M8.5 20H20" /><path d="m4.6 14.4 9.8-9.8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 18l-2 2H8.4a2 2 0 0 1-1.4-.6l-2.4-2.4a2 2 0 0 1 0-2.6Z" /><path d="m9 10 5 5" /></svg>
);
export const IconUndo = (p: P) => (
  <svg {...base(p)}><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
);
export const IconRedo = (p: P) => (
  <svg {...base(p)}><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>
);
export const IconHand = (p: P) => (
  <svg {...base(p)}><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5V4a1.5 1.5 0 0 1 3 0v7m0-5.5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.2a6 6 0 0 1-4.7-2.3L4.3 14.4a1.6 1.6 0 0 1 2.5-2Z" /></svg>
);
export const IconFountain = (p: P) => (
  <svg {...base(p)}><path d="M12 3c2.6 2.4 4.6 5.2 5.4 8.6L12 21l-5.4-9.4C7.4 8.2 9.4 5.4 12 3Z" /><path d="M12 13.5V21" /><circle cx="12" cy="11.5" r="1.4" /></svg>
);
export const IconPencil = (p: P) => (
  <svg {...base(p)}><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4.5 1.5L5 15Z" /><path d="m14.5 5.5 3 3" /><path d="m5 15 4 4" /></svg>
);
export const IconText = (p: P) => (
  <svg {...base(p)}><path d="M5 6V4.5h14V6" /><path d="M12 4.5v15" /><path d="M9 19.5h6" /></svg>
);
export const IconCopy = (p: P) => (
  <svg {...base(p)}><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></svg>
);
export const IconDuplicate = (p: P) => (
  <svg {...base(p)}><rect x="4.5" y="4.5" width="15" height="15" rx="2.5" /><path d="M12 8.5v7M8.5 12h7" /></svg>
);
export const IconImage = (p: P) => (
  <svg {...base(p)}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="9.5" r="1.6" /><path d="m4 17 5-5 4 4 2.5-2.5L20 18" /></svg>
);
export const IconRuler = (p: P) => (
  <svg {...base(p)}><path d="m3.5 15.5 12-12 5 5-12 12Z" /><path d="m7.5 11.5 2 2M10.5 8.5l1.5 1.5M13.5 5.5l2 2M5.5 13.5 7 15" /></svg>
);
export const IconPaper = (p: P) => (
  <svg {...base(p)}><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>
);
export const IconLasso = (p: P) => (
  <svg {...base(p)}><path d="M12 4.5c4.4 0 8 2.3 8 5.2s-3.6 5.1-8 5.1-8-2.3-8-5.1 3.6-5.2 8-5.2Z" strokeDasharray="2.6 2.6" /><path d="M7.4 13.6c-.9.9-1.4 1.9-1.4 3a2.9 2.9 0 0 0 5.2 1.8" /></svg>
);
export const IconLock = (p: P) => (
  <svg {...base(p)}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
);
export const IconUnlock = (p: P) => (
  <svg {...base(p)}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 7.75-1.4" /></svg>
);
export const IconBook = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5Z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6" /></svg>
);
export const IconDownload = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>
);
export const IconPin = (p: P) => (
  <svg {...base(p)}><path d="M9 3.5h6M10 3.5v6.2L6.5 14h11L14 9.7V3.5M12 14v6.5" /></svg>
);
export const IconGrip = (p: P) => (
  <svg {...base(p)}><path d="M5 9h14M5 15h14" /></svg>
);
export const IconCheckbox = (p: P) => (
  <svg {...base(p)}><rect x="4.5" y="4.5" width="15" height="15" rx="3.5" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>
);
export const IconList = (p: P) => (
  <svg {...base(p)}><path d="M9.5 7h10M9.5 12h10M9.5 17h10" /><circle cx="5" cy="7" r=".9" fill="currentColor" /><circle cx="5" cy="12" r=".9" fill="currentColor" /><circle cx="5" cy="17" r=".9" fill="currentColor" /></svg>
);
export const IconIndent = (p: P) => (
  <svg {...base(p)}><path d="M4 6h16M11 10h9M11 14h9M4 18h16M4 9.5 7 12l-3 2.5" /></svg>
);
export const IconOutdent = (p: P) => (
  <svg {...base(p)}><path d="M4 6h16M11 10h9M11 14h9M4 18h16M7 9.5 4 12l3 2.5" /></svg>
);
export const IconKeyboardDown = (p: P) => (
  <svg {...base(p)}><rect x="3" y="4" width="18" height="11" rx="2.5" /><path d="M7 8h.01M10.5 8h.01M14 8h.01M17 8h.01M8 11.5h8M9 18.5l3 2 3-2" /></svg>
);
export const IconMic = (p: P) => (
  <svg {...base(p)}><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" /></svg>
);
export const IconOutline = (p: P) => (
  <svg {...base(p)}><path d="M5 6h14M8 10h11M11 14h8M8 18h11" /></svg>
);
export const IconGraph = (p: P) => (
  <svg {...base(p)}><circle cx="6" cy="7" r="2.3" /><circle cx="17.5" cy="5.5" r="1.8" /><circle cx="13" cy="13" r="2.8" /><circle cx="5.5" cy="18" r="1.8" /><circle cx="18.5" cy="18.5" r="2" /><path d="M8 8.3l2.7 2.6M16.6 7.1l-2.3 3.4M11 15l-3.9 1.9M15.1 14.9l2 2.1" /></svg>
);
export const IconFit = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" /></svg>
);
export const IconSidebar = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9.5 4.5v15M5.8 8.5h1.6M5.8 11.5h1.6" /></svg>
);
export const IconNutrition = (p: P) => (
  <svg {...base(p)}><path d="M12 7.5c-1.6-1.6-6.5-1.8-7 3.2-.4 4.3 2.4 9.3 4.6 9.3 1 0 1.5-.6 2.4-.6s1.4.6 2.4.6c2.2 0 5-5 4.6-9.3-.5-5-5.4-4.8-7-3.2Z" /><path d="M12 7.5c0-2 .8-3.6 2.6-4.5" /></svg>
);
export const IconTv = (p: P) => (
  <svg {...base(p)}><rect x="3" y="6.5" width="18" height="13" rx="2.5" /><path d="M8.5 3 12 6.5 15.5 3" /></svg>
);
export const IconSliders = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>
);
export const IconCards = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><rect x="3.5" y="7" width="13" height="13" rx="2" /><path d="M7.5 7V5.5a1.5 1.5 0 0 1 1.5-1.5h10a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 19 16.5h-2.5" /></svg>
);
export const IconPdf = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M6 3.5h8.5L19 8v12.5H6Z" /><path d="M14 3.5V8.5h5" /><path d="M8.5 16.5h2a1.5 1.5 0 0 0 0-3h-2v5M14 13.5v5h1a2 2 0 0 0 2-2v-1a2 2 0 0 0-2-2Z" strokeWidth="1.4" /></svg>
);
export const IconThumbUp = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M7 11v9H4.5a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1H7Zm0 0 4-7a2 2 0 0 1 2 2v4h5.2a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 17 20H7" /></svg>
);
export const IconThumbDown = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M17 13V4h2.5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H17Zm0 0-4 7a2 2 0 0 1-2-2v-4H5.8a2 2 0 0 1-2-2.4l1.2-6A2 2 0 0 1 7 4h10" /></svg>
);
export const IconVideo = (p: P) => (
  <svg {...base({ width: 14, height: 14, ...p })}><rect x="3" y="6" width="13" height="12" rx="2" /><path d="M16 10.5 21 8v8l-5-2.5" /></svg>
);
export const IconRefresh = (p: P) => (
  <svg {...base(p)}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>
);
export const IconListen = (p: P) => (
  <svg {...base(p)}><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3.5" y="13.5" width="4" height="6.5" rx="1.5" /><rect x="16.5" y="13.5" width="4" height="6.5" rx="1.5" /></svg>
);
export const IconSkipBack = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M7 6v12" /><path d="M18 6.5v11L9.5 12Z" fill="currentColor" /></svg>
);
export const IconSkipNext = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M17 6v12" /><path d="M6 6.5v11l8.5-5.5Z" fill="currentColor" /></svg>
);
export const IconCamera = (p: P) => (
  <svg {...base({ width: 18, height: 18, ...p })}><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.6-2.2h5.4L16.3 7h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" /><circle cx="12" cy="12.8" r="3.3" /></svg>
);
export const IconBell = (p: P) => (
  <svg {...base(p)}><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg>
);
// locked files
export const IconPaperclip = (p: P) => (
  <svg {...base(p)}><path d="m20.5 11.5-8.3 8.3a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" /></svg>
);
export const IconFile = (p: P) => (
  <svg {...base(p)}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>
);
export const IconLaptop = (p: P) => (
  <svg {...base(p)}><rect x="4.5" y="5" width="15" height="10.5" rx="1.5" /><path d="M2.5 18.5h19" /></svg>
);
// the period a page is about (a topic's timeline)
export const IconHourglass = (p: P) => (
  <svg {...base(p)}><path d="M6.5 3.5h11M6.5 20.5h11" /><path d="M7.5 3.5c0 4.5 4.5 5.5 4.5 8.5s-4.5 4-4.5 8.5M16.5 3.5c0 4.5-4.5 5.5-4.5 8.5s4.5 4 4.5 8.5" /></svg>
);
export const IconSun = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>
);
export const IconHash = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M9.5 4 8 20M16 4l-1.5 16M4.5 9h15M4 15h15" /></svg>
);
export const IconFolder = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" /></svg>
);
export const IconSort = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M8 4.5v15M4.5 8 8 4.5 11.5 8M16 19.5v-15M12.5 16l3.5 3.5 3.5-3.5" /></svg>
);
export const IconCloud = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5Z" /></svg>
);
export const IconCloudOff = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M9 6.3A6 6 0 0 1 18.1 10.55a4 4 0 0 1 1.9 7.1M16 18.5H7a4.5 4.5 0 0 1-.4-8.9M3.5 3.5l17 17" /></svg>
);
/** Bear's "new note": a page with a pencil over its corner */
export const IconCompose = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M11 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V13" /><path d="M10 14v-2.6l7.7-7.7a1.8 1.8 0 0 1 2.6 2.6L12.6 14Z" /></svg>
);
export const IconInfo = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5" /><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none" /></svg>
);
/** Bear's statistics: three bars */
export const IconStats = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M6 19.5V11M12 19.5V5M18 19.5v-6" /></svg>
);
/** a link coming back (backlinks) */
export const IconBacklink = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M9.5 6.5 5 11l4.5 4.5" /><path d="M5 11h9a5 5 0 0 1 5 5v1.5" /></svg>
);
/** Trips (PLAN.md §34): a suitcase. */
export const IconTrip = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><rect x="4" y="7.5" width="16" height="12" rx="2" /><path d="M9 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5v2M9 7.5v12M15 7.5v12" /></svg>
);
/** A folded map. */
export const IconMap = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M9 5 4 7v12l5-2 6 2 5-2V5l-5 2-6-2Z" /><path d="M9 5v12M15 7v12" /></svg>
);
/** Directions: a turn arrow in a diamond. */
export const IconDirections = (p: P) => (
  <svg {...base({ width: 20, height: 20, ...p })}><path d="M12 3.2 20.8 12 12 20.8 3.2 12Z" /><path d="M10 14v-2.5a1.5 1.5 0 0 1 1.5-1.5H15M13.2 8.2 15 10l-1.8 1.8" /></svg>
);
/** Writing (the course, PLAN.md §41): a pen over a line of writing */
export const IconWriting = (p: P) => (
  <svg {...base(p)}><path d="M14.8 4.2a2 2 0 0 1 2.9 2.9L9.5 15.3 6 16.2l.9-3.5Z" /><path d="m13.3 5.7 2.9 2.9" /><path d="M4 20.5c2-1.4 3.4-1.4 4.6 0s2.6 1.4 4 0 2.8-1.4 4.4 0 2.6.9 3-.2" /></svg>
);
