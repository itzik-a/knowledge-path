/* The drawings for shared/icons.ts (PLAN.md §39): 24px grid, stroke in currentColor, like Icons.tsx. */
import type { ReactNode, SVGProps } from "react";
import { iconOf, type IconName } from "../../shared/icons.ts";
import {
  IconBell, IconBook, IconCamera, IconCards, IconCart, IconFile, IconFolder, IconGraph, IconHabit, IconHash, IconHome,
  IconHourglass, IconInbox, IconJournal, IconLibrary, IconLink, IconLock, IconNotes, IconNutrition, IconPaperclip, IconPath,
  IconPeople, IconPin, IconRecipe, IconRuler, IconSliders, IconSpark, IconSun, IconTopics, IconTrip, IconTv, IconVideo,
} from "./Icons";

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, ...p,
});
const draw = (body: ReactNode) => (p: P) => <svg {...base(p)}>{body}</svg>;

const brainHalf = "M12 4.6c-1.1-1.1-3.3-1.2-4.5.2-1.7 0-3 1.4-2.8 3.1-1.5.7-2.1 2.5-1.4 3.9-1 1-.8 2.9.4 3.7 0 1.8 1.5 3.1 3.2 2.9 1 1.5 3.4 1.8 5.1.3";

export const LINE_ICONS: Record<IconName, (p: P) => ReactNode> = {
  hash: (p) => <IconHash {...base(p)} />,
  landmark: draw(<><path d="M3.5 9 12 4.5 20.5 9Z" /><path d="M6 11.5v6M10 11.5v6M14 11.5v6M18 11.5v6M3.5 20h17" /></>),
  owl: draw(<><path d="M5 4.5 7.5 7a7 7 0 0 1 9 0L19 4.5V14a7 7 0 0 1-14 0Z" /><circle cx="9.2" cy="11" r="2.1" /><circle cx="14.8" cy="11" r="2.1" /><path d="m11 14.8 1 1.2 1-1.2" /></>),
  brain: draw(<><path d={brainHalf} /><path d={brainHalf} transform="matrix(-1 0 0 1 24 0)" /><path d="M12 4.6v14.1M7.8 9.6c1.2 0 2.2.8 2.2 2.1M16.2 9.6c-1.2 0-2.2.8-2.2 2.1M7.2 15c1 .1 1.8-.4 2.2-1.2M16.8 15c-1 .1-1.8-.4-2.2-1.2" /></>),
  dna: draw(<><path d="M8 3c0 5 8 5.5 8 9s-8 4-8 9" /><path d="M16 3c0 5-8 5.5-8 9s8 4 8 9" /><path d="M9.2 5.5h5.6M8 12h8M9.2 18.5h5.6" /></>),
  book: draw(<><path d="M12 6.5C10.5 5.3 8.3 4.8 4 5v13c4.3-.2 6.5.3 8 1.5 1.5-1.2 3.7-1.7 8-1.5V5c-4.3-.2-6.5.3-8 1.5Z" /><path d="M12 6.5v13" /></>),
  pen: draw(<><path d="m15.5 4.5 4 4L9 19H5v-4Z" /><path d="m13.5 6.5 4 4" /></>),
  bulb: draw(<><path d="M9.5 18h5M10.5 21h3" /><path d="M12 3.5a6 6 0 0 0-3.6 10.8c.5.4.6.8.6 1.3V18h6v-2.4c0-.5.2-.9.6-1.3A6 6 0 0 0 12 3.5Z" /></>),
  flask: draw(<path d="M9.5 3.5h5M10 3.5v6L4.8 18.2a1.5 1.5 0 0 0 1.3 2.3h11.8a1.5 1.5 0 0 0 1.3-2.3L14 9.5v-6M7.2 15h9.6" />),
  atom: draw(<><circle cx="12" cy="12" r="1.2" /><ellipse cx="12" cy="12" rx="9" ry="3.6" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(-60 12 12)" /></>),
  sigma: draw(<path d="M17.5 5h-11l5.5 7-5.5 7h11" />),
  code: draw(<path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5M13.5 5l-3 14" />),
  chip: draw(<><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5" /></>),
  globe: draw(<><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.7 3.5 5.6 3.5 8.5s-1 5.8-3.5 8.5c-2.5-2.7-3.5-5.6-3.5-8.5s1-5.8 3.5-8.5Z" /></>),
  chat: draw(<><path d="M5.5 4.5h13A1.5 1.5 0 0 1 20 6v9a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3.5v-3.5h-1A1.5 1.5 0 0 1 4 15V6a1.5 1.5 0 0 1 1.5-1.5Z" /><path d="M8 9h8M8 12.5h5" /></>),
  music: draw(<><path d="M9 18V5.5l10-2V16" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>),
  palette: draw(<><path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.8 0-1 .8-1.6 1.8-1.6h2.2a3.7 3.7 0 0 0 3.7-3.7c0-4-3.8-7.2-8.5-7.2Z" /><circle cx="8" cy="11" r=".9" /><circle cx="10.5" cy="7.5" r=".9" /><circle cx="15" cy="8" r=".9" /></>),
  film: draw(<><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 4v16M16 4v16M4 8.5h4M4 12h4M4 15.5h4M16 8.5h4M16 12h4M16 15.5h4" /></>),
  camera: (p) => <IconCamera {...base(p)} />,
  leaf: draw(<><path d="M5 19C5 11 10 5 19 5c0 9-6 14-14 14Z" /><path d="m5 19 8-8" /></>),
  sprout: draw(<><path d="M12 20.5V12" /><path d="M12 12c0-3.5-2.5-6-7-6 0 4 2.5 6 7 6ZM12 14c0-3.5 2.5-6 7-6 0 4-2.5 6-7 6Z" /></>),
  heart: draw(<path d="M12 19.5s-7.5-4.3-7.5-9.7A4 4 0 0 1 12 7.6a4 4 0 0 1 7.5 2.2c0 5.4-7.5 9.7-7.5 9.7Z" />),
  dumbbell: draw(<path d="M7 7v10M4.5 9v6M17 7v10M19.5 9v6M7 12h10" />),
  run: draw(<><circle cx="14.5" cy="4.8" r="1.8" /><path d="m6.5 11 3-3.2 4 .7 2 3 3 .5M12.8 8.6 11 14l3 2.5V21M11 14l-2 3.5-3.5 1" /></>),
  walk: draw(<><circle cx="12.5" cy="4.8" r="1.8" /><path d="M10 21l2-6 2.5 2.5V21M12 15l1-6.2M13 8.8l2.5 3 2.5.7M13 8.8l-3 1.7-1 3.5" /></>),
  bike: draw(<><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="m6 16 3.5-7h5L18 16M9.5 9 12 16H6M12.8 6.5h2.4l-.7 2.5" /></>),
  apple: draw(<><path d="M12 7.5c-1.5-1-3.2-1.3-4.7-.7C4.9 7.8 4 10.5 4.8 13.6c.9 3.4 3.3 6.4 5.4 6.4.8 0 1.2-.4 1.8-.4s1 .4 1.8.4c2.1 0 4.5-3 5.4-6.4.8-3.1-.1-5.8-2.5-6.8-1.5-.6-3.2-.3-4.7.7Z" /><path d="M12 7.5c0-2 1-3.5 3-4" /></>),
  cup: draw(<><path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Z" /><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5V6M12 3.5V6" /></>),
  utensils: draw(<path d="M7 3.5v17M4.5 3.5v5a2.5 2.5 0 0 0 5 0v-5M17 20.5v-17c-2 1-3 3.5-3 7 0 1.5.8 2.5 3 2.5" />),
  home: (p) => <IconHome {...base(p)} />,
  coin: draw(<><circle cx="12" cy="12" r="8.5" /><path d="M14.5 9.2c-.5-.9-1.4-1.4-2.5-1.4-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2-.5-2.5-1.4M12 6.3v1.5M12 16.2v1.5" /></>),
  chart: draw(<path d="M4.5 19.5h15M7.5 16v-5M11.5 16V7M15.5 16v-7M19.5 16V5" />),
  briefcase: draw(<><rect x="3.5" y="7" width="17" height="12.5" rx="2" /><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17" /></>),
  people: (p) => <IconPeople {...base(p)} />,
  person: draw(<><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>),
  scale: draw(<><path d="M12 4v16M8 20h8M5.5 7h13" /><path d="M5.5 7 3 13a2.5 2.5 0 0 0 5 0ZM18.5 7 16 13a2.5 2.5 0 0 0 5 0Z" /></>),
  moon: draw(<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" />),
  sun: (p) => <IconSun {...base(p)} />,
  mountain: draw(<path d="m3 19.5 6.5-11 4 6.5 2.5-3.5 5 8Z" />),
  compass: draw(<><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5Z" /></>),
  rocket: draw(<><path d="M12 3.5c3 2.2 4.5 5.2 4.5 9L14.5 16h-5l-2-3.5c0-3.8 1.5-6.8 4.5-9Z" /><circle cx="12" cy="9.5" r="1.5" /><path d="m7.5 12.5-2.5 2 .5 4 4-2.5M16.5 12.5l2.5 2-.5 4-4-2.5M10.5 19h3" /></>),
  star: draw(<path d="m12 4 2.4 5 5.4.7-4 3.8 1 5.4L12 16.3l-4.8 2.6 1-5.4-4-3.8 5.4-.7Z" />),
  gamepad: draw(<><path d="M7.5 8h9a4 4 0 0 1 3.9 4.9l-.8 3.6a2.4 2.4 0 0 1-4.2 1L14 16h-4l-1.4 1.5a2.4 2.4 0 0 1-4.2-1l-.8-3.6A4 4 0 0 1 7.5 8Z" /><path d="M8.5 10.5v3M7 12h3M15 11.5h.01M17 13h.01" /></>),
  paw: draw(<><path d="M12 12c-2.5 0-4.5 2.5-4.5 4.5 0 1.5 1.2 2.5 2.5 2.5.8 0 1.3-.5 2-.5s1.2.5 2 .5c1.3 0 2.5-1 2.5-2.5 0-2-2-4.5-4.5-4.5Z" /><circle cx="6" cy="11" r="1.6" /><circle cx="9.5" cy="6.8" r="1.6" /><circle cx="14.5" cy="6.8" r="1.6" /><circle cx="18" cy="11" r="1.6" /></>),
  plane: draw(<path d="M10.5 4.5c0-1 .7-1.5 1.5-1.5s1.5.5 1.5 1.5V10l7 4v2l-7-2v4l2 1.5V21L12 20l-3.5 1v-1.5l2-1.5v-4l-7 2v-2l7-4Z" />),
  cap: draw(<><path d="m2.5 9.5 9.5-4.5 9.5 4.5-9.5 4.5Z" /><path d="M6.5 11.5V16c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2v-4.5M21.5 9.5v5" /></>),
  headphones: draw(<><path d="M4 16v-4a8 8 0 0 1 16 0v4" /><rect x="3.5" y="14" width="4" height="6" rx="1.5" /><rect x="16.5" y="14" width="4" height="6" rx="1.5" /></>),
  lotus: draw(<path d="M12 19.5c-4 0-7.5-2-8.5-5 2.5-.5 5 .2 6.7 1.8M12 19.5c4 0 7.5-2 8.5-5-2.5-.5-5 .2-6.7 1.8M12 19.5c-2-1.5-3-3.8-3-6.5 0-2.5 1.2-5 3-7 1.8 2 3 4.5 3 7 0 2.7-1 5-3 6.5Z" />),
  timer: draw(<><circle cx="12" cy="13.5" r="7" /><path d="M12 13.5V10M10 3.5h4M18 7.5l1.3-1.3" /></>),
  hourglass: (p) => <IconHourglass {...base(p)} />,
  pill: draw(<><rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)" /><path d="m9.5 9.5 5 5" /></>),
  drop: draw(<path d="M12 3.5c3 3.6 6 7 6 10.5a6 6 0 0 1-12 0c0-3.5 3-6.9 6-10.5Z" />),
  bed: draw(<><path d="M3.5 18.5v-12M3.5 14.5h17v4M20.5 14.5V12a2.5 2.5 0 0 0-2.5-2.5h-7v5" /><circle cx="7" cy="11.5" r="1.8" /></>),
  check: draw(<><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.8" /></>),
  habit: (p) => <IconHabit {...base(p)} />,
  note: (p) => <IconNotes {...base(p)} />,
  journal: (p) => <IconJournal {...base(p)} />,
  path: (p) => <IconPath {...base(p)} />,
  recipe: (p) => <IconRecipe {...base(p)} />,
  trip: (p) => <IconTrip {...base(p)} />,
  file: (p) => <IconFile {...base(p)} />,
  video: (p) => <IconVideo {...base(p)} />,
  clip: (p) => <IconPaperclip {...base(p)} />,
  chapter: (p) => <IconBook {...base(p)} />,
  inbox: (p) => <IconInbox {...base(p)} />,
  feed: draw(<><circle cx="5.5" cy="18.5" r="1" /><path d="M5 11.5a7.5 7.5 0 0 1 7.5 7.5M5 5a14 14 0 0 1 14 14" /></>),
  library: (p) => <IconLibrary {...base(p)} />,
  topics: (p) => <IconTopics {...base(p)} />,
  graph: (p) => <IconGraph {...base(p)} />,
  folder: (p) => <IconFolder {...base(p)} />,
  cart: (p) => <IconCart {...base(p)} />,
  tv: (p) => <IconTv {...base(p)} />,
  nutrition: (p) => <IconNutrition {...base(p)} />,
  cards: (p) => <IconCards {...base(p)} />,
  bell: (p) => <IconBell {...base(p)} />,
  spark: (p) => <IconSpark {...base(p)} />,
  settings: (p) => <IconSliders {...base(p)} />,
  link: (p) => <IconLink {...base(p)} />,
  ruler: (p) => <IconRuler {...base(p)} />,
  clock: draw(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>),
  place: draw(<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></>),
  pushpin: (p) => <IconPin {...base(p)} />,
  bag: draw(<><path d="M5.5 8h13l-1 12.5h-11Z" /><path d="M9 10V7a3 3 0 0 1 6 0v3" /></>),
  ticket: draw(<><path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4Z" /><path d="M14 6v2.5M14 11v2M14 15.5V18" /></>),
  train: draw(<><rect x="6" y="3.5" width="12" height="13" rx="3" /><path d="M6 10.5h12M9.5 13.8h.01M14.5 13.8h.01M8.5 16.5 6.5 20.5M15.5 16.5l2 4M10 3.5v3h4v-3" /></>),
  bus: draw(<><rect x="5" y="3.5" width="14" height="14" rx="2.5" /><path d="M5 11h14M5 7h14M8.5 14.5h.01M15.5 14.5h.01M7.5 17.5v2.5M16.5 17.5v2.5" /></>),
  ship: draw(<><path d="M3.5 15.5 5 19.5h14l1.5-4L12 13Z" /><path d="M6.5 14.2V9.5h11v4.7M12 9.5V5M9.5 6.5h5M12 13v6.5" /></>),
  car: draw(<><path d="M5 16.5v-4l1.8-4.6A1.5 1.5 0 0 1 8.2 7h7.6a1.5 1.5 0 0 1 1.4.9l1.8 4.6v4Z" /><path d="M5 12.5h14M5 16.5v2.5h2.5v-2.5M16.5 16.5v2.5H19v-2.5" /><circle cx="8" cy="14.5" r=".6" /><circle cx="16" cy="14.5" r=".6" /></>),
  lock: (p) => <IconLock {...base(p)} />,
};

/** One icon by name. */
export function LineIcon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  const I = LINE_ICONS[name];
  return <I width={size} height={size} className={className} />;
}

/** An `icon:` value (a name or an emoji) as a line icon, else `fallback`'s icon; with no fallback an unknown emoji
    shows as itself, in grey (`.emoji-mono`). */
export function Glyph({ value, fallback, size = 20, className }: { value?: string; fallback?: IconName; size?: number; className?: string }) {
  const name = iconOf(value) ?? fallback;
  if (name) return <LineIcon name={name} size={size} className={className} />;
  return value ? <span className={`emoji-mono${className ? " " + className : ""}`}>{value}</span> : null;
}

/** The sheets' Icon field: a button with the icon now, which opens the grid (`IconPicker`) under the row. */
export function IconButton({ name, open, onToggle }: { name: IconName; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="icon-choose" data-value={name} aria-expanded={open} aria-label={`Icon: ${name}. Choose another`} onClick={onToggle}>
      <LineIcon name={name} size={22} />
    </button>
  );
}

/** A grid of icons to pick one (the topic and habit sheets). */
export function IconPicker({ value, picks, onPick, label = "Icon" }: { value: IconName; picks: IconName[]; onPick: (n: IconName) => void; label?: string }) {
  return (
    <div className="icon-grid" role="radiogroup" aria-label={label}>
      {picks.map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={n} title={n} onClick={() => onPick(n)}>
          <LineIcon name={n} size={20} />
        </button>
      ))}
    </div>
  );
}
