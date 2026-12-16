/* Line icons for topics, habits and kinds (PLAN.md §39): black-and-white like Bear's, in place of colourful emoji.
   A topic's or habit's `icon:` holds an icon's name (`icon: dna`); an emoji written before this (or in Obsidian) still
   works: `iconOf` maps it to the nearest icon. Text that can't hold a picture (notifications, the Mac menus) gets the
   icon's emoji back from `iconText`. DOM- and Node-free; the drawings are src/components/LineIcons.tsx. */

/** Each icon's name, with the emoji it stands for (the first is the one text uses). */
export const ICON_EMOJI = {
  hash: ["#️⃣", "#"],
  landmark: ["🏛️", "🏰", "⚔️", "🗿", "📜", "👑"],
  owl: ["🦉", "🤔", "💭"],
  brain: ["🧠"],
  dna: ["🧬", "🦠"],
  book: ["📚", "📖", "📕", "📗", "📘", "📙", "📔"],
  pen: ["✍️", "✏️", "🖊️", "🖋️", "📝"],
  bulb: ["💡"],
  flask: ["🧪", "⚗️", "🔬"],
  atom: ["⚛️", "🌌"],
  sigma: ["🧮", "➗", "🔢", "📐"],
  code: ["💻", "🖥️", "⌨️", "👨‍💻", "👩‍💻"],
  chip: ["🤖", "🔌", "📱", "🔋"],
  globe: ["🌍", "🌎", "🌏", "🌐", "🗺️"],
  chat: ["💬", "🗣️", "🔤", "🈳"],
  music: ["🎵", "🎶", "🎹", "🎸", "🎻", "🎼", "🎤", "🥁", "🎺"],
  palette: ["🎨", "🖌️", "🖼️"],
  film: ["🎬", "🎥", "🍿", "🎞️"],
  camera: ["📷", "📸"],
  leaf: ["🍃", "🌿", "🍀", "🍂", "🌸", "🌻", "🌷"],
  sprout: ["🌱", "🪴", "🌳", "🌲"],
  heart: ["❤️", "♥️", "💗", "💚", "💙", "🫀", "🩺", "🏥"],
  dumbbell: ["🏋️", "💪", "🏋️‍♂️", "🏋️‍♀️", "🤸"],
  run: ["🏃", "🏃‍♂️", "🏃‍♀️", "⚽", "🏀", "🎾"],
  walk: ["🚶", "🚶‍♂️", "🚶‍♀️", "🥾"],
  bike: ["🚴", "🚲", "🚴‍♂️", "🚴‍♀️"],
  apple: ["🍎", "🍏", "🥦", "🥕", "🍌", "🥑"],
  cup: ["☕", "🍵", "🫖"],
  utensils: ["🍽️", "🍴", "🍳", "🥘", "🍲", "🍝", "🍕"],
  home: ["🏠", "🏡"],
  coin: ["💰", "💵", "💸", "🪙", "💲", "🏦", "💱"],
  chart: ["📈", "📊", "📉"],
  briefcase: ["💼", "🏢"],
  people: ["👥", "👪", "🫂", "👨‍👩‍👧", "🤝"],
  person: ["👤", "🧑", "🙂"],
  scale: ["⚖️"],
  moon: ["🌙", "🌛", "🌜", "😴", "💤"],
  sun: ["☀️", "🌞", "🌅", "🌄"],
  mountain: ["⛰️", "🏔️", "🏕️"],
  compass: ["🧭"],
  rocket: ["🚀", "🛰️", "🔭", "🪐"],
  star: ["⭐", "🌟", "✨", "✡️", "🕯️"],
  gamepad: ["🎮", "🕹️", "♟️", "🎲", "🧩"],
  paw: ["🐾", "🐕", "🐈", "🐶", "🐱"],
  plane: ["✈️", "🌴", "🏖️", "🛫"],
  cap: ["🎓", "🏫"],
  headphones: ["🎧", "🎙️"],
  lotus: ["🧘", "🧘‍♂️", "🧘‍♀️", "🪷", "🕉️"],
  timer: ["⏱️", "⏲️", "⏰"],
  hourglass: ["⏳", "⌛"],
  pill: ["💊", "💉"],
  drop: ["💧", "🚰", "🥤", "🚿"],
  bed: ["🛏️", "🛌"],
  check: ["✅", "✔️", "☑️"],
  habit: ["🔁", "🔄", "♻️"],
  // kinds (rows, the sidebar, search): not offered in the pickers
  note: ["🗒️"],
  journal: ["📓"],
  path: ["🛤️"],
  recipe: ["🥣"],
  trip: ["🧳"],
  file: ["📄", "📑", "📃"],
  video: ["▶️", "📹"],
  clip: ["📎"],
  chapter: ["📖"],
  // the app's pages (the launcher's rows), drawn like the sidebar's links
  inbox: ["📥"],
  feed: ["📰"],
  library: ["🗄️"],
  topics: ["🗂️"],
  graph: ["🕸️"],
  folder: ["📁", "📂"],
  cart: ["🛒"],
  tv: ["📺"],
  nutrition: ["🥗"],
  cards: ["🃏"],
  bell: ["🔔"],
  spark: ["✦"],
  settings: ["⚙️"],
  link: ["🔗"],
  // the search answers' rows
  ruler: ["📏"],
  clock: ["🕐", "🕒", "🕰️"],
  // trips: places, bookings and the ways between them
  place: ["📍"],
  pushpin: ["📌"],
  bag: ["🛍️"],
  ticket: ["🎟️", "🎫"],
  train: ["🚆", "🚄", "🚂", "🚋", "🚇", "🚊"],
  bus: ["🚌", "🚍"],
  ship: ["⛴️", "🚢"],
  car: ["🚗", "🚕", "🚙"],
  lock: ["🔒", "🔐"],
} as const satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof ICON_EMOJI;

/** Offered when picking a topic's icon, in this order. */
export const TOPIC_PICKS: IconName[] = [
  "hash", "landmark", "owl", "brain", "dna", "book", "pen", "bulb", "flask", "atom", "sigma", "code", "chip", "globe",
  "chat", "music", "palette", "film", "camera", "leaf", "sprout", "heart", "dumbbell", "run", "apple", "utensils", "cup",
  "home", "coin", "chart", "briefcase", "people", "scale", "moon", "sun", "mountain", "compass", "rocket", "star",
  "gamepad", "paw", "plane", "cap", "headphones", "lotus",
];

/** Offered when picking a habit's icon, in this order. */
export const HABIT_PICKS: IconName[] = [
  "habit", "check", "lotus", "book", "pen", "timer", "hourglass", "pill", "drop", "walk", "run", "bike", "dumbbell",
  "bed", "moon", "sun", "apple", "utensils", "cup", "heart", "brain", "chat", "music", "palette", "code", "leaf",
  "sprout", "coin", "home", "people", "paw", "star",
];

const strip = (s: string) => s.replace(/️/g, "").trim();
const byEmoji = new Map<string, IconName>();
for (const [name, list] of Object.entries(ICON_EMOJI) as [IconName, readonly string[]][]) {
  for (const e of list) if (!byEmoji.has(strip(e))) byEmoji.set(strip(e), name);
}
// "📖" is a book when someone picked it; the chapter kind uses the name directly
byEmoji.set(strip("📖"), "book");

export const isIconName = (s: unknown): s is IconName => typeof s === "string" && Object.hasOwn(ICON_EMOJI, s);

/** The icon an `icon:` value stands for: its name, or an emoji's nearest icon; undefined when there's none. */
export function iconOf(value: unknown): IconName | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const v = value.trim();
  if (isIconName(v)) return v;
  return byEmoji.get(strip(v)) ?? byEmoji.get(strip([...v][0] ?? ""));
}

/** For text with no pictures: a name as its emoji, an emoji as written; "" for nothing. */
export function iconText(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const v = value.trim();
  return isIconName(v) ? ICON_EMOJI[v][0] : v;
}
