/* The UI audit's test vault: made-up files of every kind the app shows, on top of the starter vault, so every
   screen has something in it: long and short lists, Hebrew and English (and both in one line), long titles,
   a locked note, a running fast, a roadmap, a feed of three days. Nothing here is anyone's real data.
   Dates follow today, so "today" screens are never empty. */
import { setFrontmatter } from "../../shared/vault.ts";
import { serializeSketch, boxPath, INK } from "../../shared/sketch.ts";
import { CARDS_PATH, cardKey, qaKey, writeCards } from "../../shared/cards.ts";
import type { FeedFile, Entry, FeedSettings } from "../../shared/feed.ts";

const md = (fm: Record<string, unknown>, body: string) => setFrontmatter("", fm) + body.trim() + "\n";
const L = (...n: string[]) => n.map((x) => `[[${x}]]`);

const pad = (n: number) => String(n).padStart(2, "0");
function dayISO(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const stamp = (offset: number, hm = "09:30") => `${dayISO(offset)}T${hm}`;

const LOREM = [
  "Sleep is when the brain sorts the day: what to keep, what to let go, and where to file it.",
  "The second half of the night carries most of the REM sleep, so a short night costs more of it than it seems.",
  "Light in the morning sets the clock; light late in the evening pushes it back by about an hour.",
  "Caffeine's half-life is five to six hours, so an afternoon coffee is still half there at bedtime.",
  "A cool room helps: the body has to drop its core temperature by about a degree to fall asleep.",
];
const para = (i: number) => LOREM[i % LOREM.length];

export function fixtureFiles(): Record<string, string> {
  const f: Record<string, string> = {};
  const put = (path: string, fm: Record<string, unknown>, body: string) => { f[path] = md(fm, body); };

  // ── topics ──────────────────────────────────────────────────
  put("Topics/Longevity.md", { icon: "🧬", color: 8, description: "Living longer and better: sleep, exercise, food, the brain." },
    "What I want to know: what actually moves the needle, and what's noise.\n\n## Questions\n- How much sleep is enough?\n- Zone 2 or intervals?");
  put("Topics/Longevity/Sleep.md", { description: "How sleep works and how to get more of the good kind." }, "Notes on sleep.");
  put("Topics/Longevity/Exercise.md", { description: "Strength, endurance and mobility." }, "");
  // a topic with periods (a topic's Timeline tab); not the seed's History, whose files the app's seed brings back
  put("Topics/Eras.md", { icon: "🏛️", color: 2, description: "Periods of history, on one timeline." }, "");
  put("Topics/Eras/Antiquity.md", { description: "The ancient world, to about AD 500.", period: "3000 BC–476" }, "");
  put("Topics/Eras/Modern Times.md", { description: "From about 1500.", period: "1500–present" }, "");
  put("Resources/Rome in Seven Sieges.md", { type: "book", author: "A. Historian", year: "2015", status: "next", topics: L("Antiquity"), added: dayISO(-8), period: "753 BC–212" }, "");
  put("Resources/Persian Wars.md", { type: "book", author: "B. Writer", status: "saved", topics: L("Antiquity"), added: dayISO(-9), period: "5th century BC" }, "");
  put("Resources/Citizens.md", { type: "book", author: "Simon Schama", year: "1989", status: "saved", topics: L("Modern Times"), added: dayISO(-10), period: "1789–1794" }, "");
  put("Resources/Summer 1914.md", { type: "article", author: "C. Author", status: "done", topics: L("Modern Times"), added: dayISO(-50), period: 1914 }, "");
  put("Resources/A Short History of Everything Else.md", { type: "book", author: "D. Writer", status: "saved", topics: L("Eras"), added: dayISO(-60) }, "");
  put("Notes/The French Revolution.md", { created: dayISO(-5), topics: L("Modern Times"), period: "1789–1799" }, "From the Estates-General to Napoleon's coup.");
  put("People/Thucydides.md", { born: "460 BC", died: "400 BC", role: "Historian", topics: L("Antiquity") }, "");
  put("Notes/Live preview.md", { created: dayISO(-2) }, [
    "# A heading", "", "Some **bold**, some *italic*, ~~struck~~, `code` and ==a highlight==.",
    "A [link](https://example.com) and a [[Why We Sleep]] and [[Matthew Walker|Walker]], a [[Note not written yet]] and #ideas.", "",
    "## Lists", "- one", "- two", "  - nested", "- [ ] a task", "- [x] done", "1. first", "2. second", "",
    "> A quote that goes on for a while.", "", "> [!tip] A callout", "> Its text.", "", "---", "", "```js", "const x = 1;", "```", "", "[Lifespan.io on BDNF](https://www.lifespan.io/news/bdnf-exercise/ \"preview\")", "", "![[Meeting notes]]", "", "The last line."].join("\n"));
  put("Topics/פסיכולוגיה.md", { icon: "🧠", color: 5, description: "איך הנפש עובדת: רגשות, הרגלים, זיכרון." }, "מה מעניין אותי: **הרגלים**, זיכרון, ו-attachment theory.");

  // ── saved links ─────────────────────────────────────────────
  put("Resources/The Body Keeps the Score.md", {
    type: "book", author: "Bessel van der Kolk", year: "2014", status: "in-progress", progress: 40, kindle: "B00G3L1C2K",
    topics: L("פסיכולוגיה"), added: dayISO(-30), updated: stamp(-1, "21:10"),
    summary: "How trauma reshapes the body and the brain, and the therapies that help people recover.",
  }, `My notes: the chapters on the body's memory are the strongest.

## Highlights
> The body keeps the score: if the memory of trauma is encoded in the viscera, in ==heartbreaking== and gut-wrenching emotions.

> Neuroscience research shows that the only way we can change the way we feel is by becoming aware of our inner experience.
> — p. 208

> Being able to feel safe with other people is probably the single most important aspect of mental health.`);
  // books from Apple Books (PLAN.md §38): one being read, one finished last year, one this year
  put("Resources/Siddhartha.md", { type: "book", author: "Hermann Hesse", status: "in-progress", progress: 72, applebooks: "AUDIT-APPLE-1", added: dayISO(-40), updated: stamp(-2, "22:40") }, `## Highlights
${[
    ["Knowledge can be conveyed, but not wisdom.", "The Son of the Brahman"],
    ["I can think. I can wait. I can fast.", "Amongst the People\nHis three skills, again and again."],
    ["The river is everywhere at once, at the source and at the mouth.", "The Ferryman"],
    ["Most people are like a falling leaf that drifts and turns in the air.", "Kamala"],
    ["Writing is good, thinking is better. Cleverness is good, patience is better.", "Kamala"],
    ["When someone is seeking, it happens quite easily that he only sees the thing that he is seeking.", "Govinda"],
    ["Gentleness is stronger than severity, water is stronger than rock, love is stronger than force.", "Govinda"],
    ["He had learnt that a man can listen for years and hear only himself, and that the day he stops wanting an answer the water begins to speak, and then the stones, and at last the people he had walked past.", "The Ferryman"],
    ["Time is not real; the river taught him that.", "Om"],
  ].map(([q, c]) => `> ${q}\n${c}`).join("\n\n")}`);
  put("Resources/The Stranger.md", { type: "book", author: "Albert Camus", status: "done", progress: 100, applebooks: "AUDIT-APPLE-2", finished: "2025-08-14", added: dayISO(-200) }, "");
  put("Resources/Meditations.md", { type: "book", author: "Marcus Aurelius", status: "done", kindle: "B00AUDITMED", finished: dayISO(-20), added: dayISO(-90) }, "");
  put("Resources/Why We Sleep.md", { type: "book", author: "Matthew Walker", year: "2017", status: "next", topics: L("Sleep"), added: dayISO(-12),
    summary: "The science of sleep and dreams, and the case for treating sleep as the foundation of health." }, "");
  put("Resources/Huberman Lab - Sleep Toolkit.md", { title: "Huberman Lab: Sleep Toolkit", type: "video", url: "https://www.youtube.com/watch?v=h2aWYjSA1Jc",
    site: "YouTube", status: "saved", topics: L("Sleep"), added: dayISO(-3), summary: "Tools for falling asleep and staying asleep, from light to temperature." }, "");
  put("Resources/BDNF and exercise.md", { type: "article", url: "https://www.lifespan.io/news/bdnf-exercise/", site: "Lifespan.io", author: "Lifespan staff",
    status: "done", topics: L("Exercise"), added: dayISO(-40), summarized: dayISO(-39), suggestedTopics: L("Sleep"), suggestedTags: ["neuro", "to-read"],
    summary: "Exercise raises BDNF, a growth factor for neurons; the article reviews the studies in older adults and what intensity seems to matter." }, "Good overview. Follow up on the intensity question.");
  put("Resources/מאמר על שינה ובריאות.md", { type: "article", url: "https://example.org/sleep-he", site: "example.org", status: "saved", topics: L("Sleep"), added: dayISO(-2),
    summary: "סקירה קצרה של מחקרים על שינה, זיכרון ו-REM, עם המלצות מעשיות לשגרת ערב." }, "");
  put("Resources/An Extremely Long Title For A Saved Article That Goes On And On About The Many Ways Sleep Affects Memory Consolidation.md", {
    type: "article", url: "https://example.org/a-very-long-url-that-keeps-going/and-going/and-going-even-further?with=query&params=true",
    status: "saved", topics: L("Sleep", "Longevity", "פסיכולוגיה"), added: dayISO(-1),
    summary: "A deliberately long title and URL, to see how rows, cards and the page head cope with text that doesn't fit." }, "");
  // in the Inbox: no topics
  put("Resources/Unsorted podcast episode.md", { type: "podcast", url: "https://example.org/podcast/42", status: "saved", added: dayISO(0) }, "");
  put("Resources/A page that wouldn't load.md", { type: "article", url: "https://example.org/blocked", site: "example.org", status: "saved", topics: L("Sleep"), added: dayISO(-1),
    enrich: "failed", enrichError: "HTTP 403" }, "");
  put("Resources/A link I saved from my phone.md", { type: "article", url: "https://example.org/phone", status: "saved", added: dayISO(0) }, "");
  const statuses = ["saved", "next", "in-progress", "done"];
  for (let i = 1; i <= 30; i++) {
    put(`Resources/Reading item ${pad(i)}.md`, {
      type: i % 3 ? "article" : "book", author: i % 4 ? `Author ${i}` : undefined, status: statuses[i % 4],
      topics: L(i % 2 ? "Longevity" : "Philosophy"), added: dayISO(-i),
    }, i % 6 === 0 ? `A note on item ${i}.` : "");
  }

  // ── notes ───────────────────────────────────────────────────
  const longBody = [
    "A long note for scrolling, editing in place and folding.",
    "",
    "> [!tip] A callout",
    "> With a second line, and **bold** inside.",
    "",
    "| Thing | How much | Why |",
    "|---|---|---|",
    "| Sleep | 8 h | everything else rests on it |",
    "| Light | 10 min | morning light sets the clock |",
    "",
    "- [ ] Try a cooler room",
    "- [ ] No coffee after 14:00",
    "- [x] Morning walk",
    "",
    "```",
    "const bedtime = \"22:30\";",
    "```",
    "",
    "A footnote here.[^1] And a link to [[Why We Sleep]] and #sleep.",
    "",
    "![[Sketch 2026-12-01 10.00.00.svg]]",
    "",
    ...Array.from({ length: 6 }, (_, s) => [`## Section ${s + 1}`, "", ...Array.from({ length: 8 }, (_, i) => para(s * 8 + i) + "\n")].join("\n")),
    "[^1]: The footnote's text.",
  ].join("\n");
  put("Notes/Long note.md", { created: dayISO(-20), updated: stamp(0, "08:15"), topics: L("Sleep") }, longBody);
  put("Notes/מחשבות על הרגלים.md", { created: dayISO(-5), updated: stamp(-1, "22:40") },
    "הרגל קטן כל יום עדיף על מאמץ גדול פעם בשבוע.\n\nמה עובד לי: **habit stacking**, לקשור הרגל חדש להרגל קיים.\n\n- לקום ולשתות מים\n- עשר דקות מדיטציה\n- לכתוב שורה ביומן\n\nראו גם [[Long note]].");
  put("Notes/Locked thoughts.md", { created: dayISO(-4), private: true }, "Private things, locked on every device but this one.");
  put("Notes/Meeting notes.md", { created: dayISO(-2), updated: stamp(-2, "11:00"), pinned: stamp(-2, "11:05") }, "Ideas for the app. #dev #ideas\n\n- Recent notes on Home\n- A floating keyboard bar");
  put("Notes/App ideas.md", { created: dayISO(-3), updated: stamp(-3, "18:20") }, "Small things for the hub. #ideas/app #ideas/app/notes\n\n- [ ] Tags as a tree in Notes\n- [x] A launcher");
  put("Notes/Awareness is something a system tunes into rather than manufactures through code alone.md", { created: dayISO(-1) }, "A title long enough to need more than one line on a phone.");
  put("Notes/Remind me.md", { created: dayISO(-1), remind: stamp(1, "09:00"), repeat: "weekly" }, "Check the plan for the week.");
  put("Notes/Flashcards on sleep.md", { created: dayISO(-6), topics: L("Sleep") },
    "Some cards.\n\n## Cards\n- How long is caffeine's half-life?::Five to six hours\n- Most REM sleep comes in the ==second== half of the night.\n- What sets the body clock?::Morning light");
  // some of them answered before, for "The week ahead": one overdue, then two on one day and one later
  const seen = (key: string, src: string, days: number) => [key, { src, added: dayISO(-9), at: Date.now() - 86_400_000, srs: { due: Date.now() + days * 86_400_000, stability: 4, difficulty: 5, elapsed_days: 1, scheduled_days: 4, learning_steps: 0, reps: 2, lapses: 0, state: 2 as const } }] as const;
  const sleepCards = "Notes/Flashcards on sleep.md";
  f[CARDS_PATH] = writeCards(Object.fromEntries([
    seen(qaKey("How long is caffeine's half-life?"), sleepCards, -1), seen(qaKey("What sets the body clock?"), sleepCards, 2),
    seen(cardKey("Most REM sleep comes in the second half of the night."), sleepCards, 2), seen(qaKey("kot (Polish, noun)"), "Words/Polish words.md", 5),
  ]));
  for (let i = 1; i <= 18; i++) {
    put(`Notes/${i % 3 === 0 ? "Projects/" : ""}Short note ${pad(i)}.md`, { created: dayISO(-i - 2), updated: stamp(-i, "10:00"), topics: i % 4 === 0 ? L("Philosophy") : undefined },
      `${para(i)}${i % 5 === 0 ? " #ideas" : ""}`);
  }
  put("Templates/Daily review.md", {}, "## {{date:dddd D MMMM}}\n\n- What went well?\n- What to change?");

  // ── journal ─────────────────────────────────────────────────
  const jPath = (o: number) => { const d = dayISO(o); return `Journal/${d.slice(0, 4)}/${d}.md`; };
  put(jPath(0), {}, "Slept 7 h. Morning walk, then reading [[The Body Keeps the Score]].\n\nהיום היה יום טוב.");
  put(jPath(-1), {}, "Long day. #ideas for the hub: a recent notes card.");
  put(jPath(-3), {}, "Rest day.");

  // ── writing (PLAN.md §41): the course started 24 days ago (week 4) ──
  f[".hub/settings.json"] = JSON.stringify({ writing: { started: dayISO(-24), week: 4, weekFrom: dayISO(-3) } }, null, 1);
  put(jPath(-2), {}, "Took the afternoon off and felt worse, not better. Kept checking my phone.\n\n**What?** An afternoon off.\n\n**So what?** Rest didn't rest me.\n\n- #seed/contradiction Rest made me more tired, not less: maybe rest is a skill.\n- #seed Walks fix my mood faster than sleep does.");
  put("Writing/Course/01 Writing is thinking.md", { writing: "lesson", lesson: "why-write", week: 1, inbox: false, done: dayISO(-22), created: dayISO(-24) },
    "> [!tip] The idea\n> Writing is how you find out what you think.\n\n## Try it\n\nWrite for ten minutes without stopping.\n\n## Cards\n\nWhat is writing for?::Finding out what you think\n");
  put("Writing/Insights/Rest is a skill you practise.md", { writing: "insight", stage: "budding", seeds: ["[[" + dayISO(-2) + "]]"], sources: ["[[Why We Sleep]]", "[[Long note]]"], checks: ["one", "memory"], inbox: false, created: dayISO(-1), id: "a1b2c3d4" },
    "> Rest made me more tired, not less.\n\nResting well takes practice: an afternoon off with a phone in hand is not rest. Real rest means [[Long note|doing one quiet thing]] and letting attention settle, which gets easier the more often you do it. See also [[Why We Sleep]].\n\n## What I understand now\n\nRest is an activity, not an absence.\n\n## Still unclear\n\nHow much is habit and how much is sleep debt?\n");
  put("Writing/Essays/Why rest is hard.md", { writing: "essay", form: "article", stage: "revise", target: 1500, drafted: dayISO(-4), inbox: false, created: dayISO(-9), id: "e5f6a7b8",
    goal: "Show a sceptic that resting well is a skill, in 1,500 words" },
    "## Outline\n\n1. Most of us are bad at resting.\n2. An afternoon off can leave you more tired.\n3. Rest is an activity, not an absence.\n4. It can be practised.\n\n## Draft\n\nMost of us are bad at resting. We take an afternoon off and spend it scrolling, then wonder why we feel worse.\n\nRest is an activity. It asks for attention to one quiet thing, and that gets easier with practice, like any skill.\n");
  put("Writing/Essays/Walks beat naps.md", { writing: "essay", form: "mini", stage: "done", target: 300, finished: dayISO(-3), drafted: dayISO(-5), inbox: false, created: dayISO(-6) },
    "A walk fixes my mood faster than a nap. A nap leaves me groggy; a walk leaves me awake and calm.\n");
  put(`Writing/Drills/${dayISO(0)} Cut it.md`, { writing: "drill", drill: "cut", inbox: false, created: dayISO(0) },
    "## Before\n\nI think that it is probably the case that most people, if they are honest with themselves, are not actually very good at resting at all.\n\n## After\n\nMost people are bad at resting.\n");
  put(`Writing/Drills/${dayISO(0)} Franklin's imitation.md`, { writing: "drill", drill: "franklin", inbox: false, created: dayISO(0) },
    "## Notes on the passage\n\n- river, everywhere\n\n## From my notes\n\nThe river is in every place at the same time.\n\n## The original\n\nIt comes here when you compare.\n\n## Two things I learned\n\n1. \n2. \n");
  f[".hub/writing/drafts/e5f6a7b8/" + dayISO(-5) + "T09-30-00.md"] = "## Outline\n\n1. Rest is hard.\n\n## Draft\n\nMost of us are bad at resting. We take an afternoon off and wonder why we feel worse.\n";
  f[".hub/writing/feedback/e5f6a7b8.json"] = JSON.stringify({ kind: "essay", title: "Why rest is hard", rounds: [{ at: dayISO(-1) + "T20:15", model: "claude-sonnet-5-5", self: { claim: 4, support: 3, order: 3, plain: 3 },
    result: { mode: "feedback", out: { scores: [{ id: "claim", score: 3, why: "The claim is clear by the second paragraph." }, { id: "support", score: 2, why: "One example; a sceptic needs more." }, { id: "order", score: 3, why: "Each paragraph moves on." }, { id: "plain", score: 3, why: "Mostly short sentences." }],
      strength: "The scrolling afternoon is a concrete, familiar picture.",
      priorities: [{ where: "like any skill", what: "The comparison is asserted, not shown.", why: "A sceptic will ask what practising rest looks like.", ask: "What did practising rest look like for you, day by day?", answer: "accept" },
        { where: "Most of us are bad at resting", what: "A claim about everyone from one person's day.", why: "It invites the reader to say 'not me'.", ask: "What makes this true beyond your own week?" }] } } }] });

  // ── a roadmap ───────────────────────────────────────────────
  put("Paths/Sleep roadmap.md", { topics: L("Sleep"), description: "From the basics to the research, in four stages.", created: dayISO(-10) },
    "Start with the overview, then the habits.\n\n## Stage 1: The basics\n- [x] [[Why We Sleep]]: part 1\n- [ ] [[Huberman Lab - Sleep Toolkit]]\n\n## Stage 2: Habits\n- [ ] A week of the same bedtime\n- [ ] [[Long note]]\n\n## Stage 3: Research\n- [ ] [[BDNF and exercise]]\n\n## Stage 4: Writing it up\n- [ ] A note of what worked");

  // ── people ──────────────────────────────────────────────────
  put("People/Matthew Walker.md", { born: 1973, role: "Sleep scientist", topics: L("Sleep"), aliases: ["Walker"] }, "Professor of neuroscience and psychology; wrote [[Why We Sleep]].");
  put("People/Bessel van der Kolk.md", { born: 1943, role: "Psychiatrist", topics: L("פסיכולוגיה") }, "");
  put("People/אריסטו.md", { born: "384 BC", died: "322 BC", role: "פילוסוף", topics: L("Philosophy"), aliases: ["Aristotle"] }, "תלמידו של אפלטון ומורהו של אלכסנדר.");

  // ── trips (PLAN.md §34) ─────────────────────────────────────
  put("Trips/Lisbon.md", { start: dayISO(12), end: dayISO(15), cities: ["Lisbon", "Sintra"], with: ["Ana"], created: dayISO(-20), alerts: [`${dayISO(11)} 18:00 eve ✈️ ${dayISO(12)} 06:10`] }, `Four days by the sea.

## Bookings
- ✈️ ${dayISO(12)} 06:10 → 10:05 · TLV → LIS · TP 1234 · ref K7XQ2P · €310 · [booking](https://example.com/b)
- 🏠 ${dayISO(12)} → ${dayISO(16)} · [Hotel Lis](geo:38.7155,-9.1406) · ref 4471-889 · €520 — check-in 15:00
- 🎟️ ${dayISO(13)} 09:30 · Jerónimos Monastery tickets · €24

## Places
- [ ] [Time Out Market](geo:38.7069,-9.1459) tag:eat · the croquettes
- [ ] LX Factory tag:shop · Sunday market
- [ ] [מסעדה של חברים](geo:38.7101,-9.1427) tag:eat

## Day 1 · Belém
- [ ] 09:30 [Jerónimos Monastery](geo:38.6979,-9.2068) tag:see · 2 h · €12 · closed Mondays
  - 🚶 12 min · 900 m
- [ ] [Belém Tower](geo:38.6916,-9.2160) tag:see
  - 🚋 tram 15E to Cais do Sodré · 25 min · €3
- [ ] [Pastéis de Belém](geo:38.6975,-9.2032) tag:eat

## Day 2 · Sintra
- [ ] [Pena Palace](geo:38.7876,-9.3906) tag:see · book ahead

## Day 3

## Day 4

## Packing
- [ ] Adapter
- [x] Passport
- [ ] Sunscreen
`);
  put("Trips/Rome weekend.md", { start: dayISO(-1), end: dayISO(1), cities: ["Rome"], created: dayISO(-40) }, `## Bookings
- 🏠 ${dayISO(-1)} → ${dayISO(1)} · [Hotel Roma](geo:41.9,12.49) · ref R-22

## Places
- [ ] Villa Borghese tag:do

## Day 1 · Centro
- [x] [Pantheon](geo:41.8986,12.4769) tag:see
- [x] [Trevi Fountain](geo:41.9009,12.4833) tag:see

## Day 2 · Vatican
- [x] 09:00 [Vatican Museums](geo:41.9065,12.4536) tag:see · tickets in Bookings
  - 🚶 15 min
- [ ] [St. Peter's Basilica](geo:41.9022,12.4539) tag:see
- [ ] 20:00 Trattoria da Enzo tag:eat

## Day 3

## Packing
- [x] Passport
`);
  put("Trips/Japan someday.md", { cities: ["Tokyo", "Kyoto"], created: dayISO(-60) }, "## Places\n- [ ] Fushimi Inari tag:see\n- [ ] Tsukiji Outer Market tag:eat\n");
  put("Trips/Paris 2025.md", { start: "2025-04-10", end: "2025-04-13", cities: ["Paris"], created: "2025-03-01" }, "## Places\n- [x] [Louvre](geo:48.8606,2.3376) tag:see\n");

  // ── recipes ─────────────────────────────────────────────────
  put("Recipes/Shakshuka.md", { servings: 4, prep: 10, cook: 25, tags: ["dinner", "vegetarian"], added: dayISO(-50) }, `A weeknight classic.

## Ingredients
- 2 tbsp olive oil
- 1 large onion, diced
- 2 red peppers, sliced
- 3 cloves garlic
- 1 tsp cumin
- 1½ cups crushed tomatoes
- 6 eggs
- a handful of parsley

## Steps
1. Warm the oil and soften the onion and peppers, 8–10 minutes.
2. Add the garlic and cumin for a minute.
3. Pour in the tomatoes and simmer for 10 minutes.
4. Make wells, crack in the eggs, cover and cook 6–8 minutes.

## Notes
Feta on top is good.

## Cooked
- ${dayISO(-30)}
- ${dayISO(-60)}: with feta`);
  put("Recipes/Green shake.md", { servings: 1, tags: ["shake"] }, "## Ingredients\n- 1 banana\n- 1 cup spinach\n- 1 cup almond milk\n- 1 tbsp peanut butter");
  put("Recipes/עוגת שוקולד.md", { servings: 8, total: 60, tags: ["dessert"] }, "## מצרכים\n- 200 גרם שוקולד מריר\n- 4 ביצים\n- כוס סוכר\n\n## אופן ההכנה\n1. להמיס את השוקולד.\n2. להקציף ביצים וסוכר.\n3. לאפות 30 דקות ב-170 מעלות.");

  // ── habits ──────────────────────────────────────────────────
  const log = (days: number[], amount?: string) => "## Log\n" + days.map((o) => `- ${dayISO(-o)}${amount ? `: ${amount}` : ""}`).join("\n");
  put("Habits/Meditation.md", { icon: "🧘", goal: "daily", unit: "min", target: 10 }, log([0, 1, 2, 3, 5, 6, 7, 8], "10 min"));
  put("Habits/Read.md", { icon: "📖", goal: "5/week" }, log([1, 2, 4, 5, 8]));
  put("Habits/Fast.md", { icon: "⏱️", goal: "daily", unit: "h", target: 16, timer: true, started: stamp(0, "07:00"), length: 16, card: true }, log([1, 2], "16.5"));
  put("Habits/Supplements.md", { icon: "💊", goal: "daily", remind: "20:30" }, log([0, 1, 2, 3]));
  put("Habits/Walk.md", { icon: "🚶", goal: "whenever" }, log([3, 9]));

  // ── one-note lists ──────────────────────────────────────────
  f["Words/Polish words.md"] = "---\nwords: pl\ninbox: false\ncreated: " + dayISO(-20) + "\n---\nWords in Polish, kept from look-ups.\n\n## Cards\n\nkot (Polish, noun)::cat · m., pl. koty — Kot śpi na kanapie. (The cat is sleeping on the sofa.)\nksiążka (Polish, noun)::book · f., pl. książki\nprzepraszam (Polish, interjection)::excuse me; sorry\nzdecydowanie (Polish, adverb)::decidedly, definitely — Zdecydowanie wolę herbatę. (I definitely prefer tea.)\n";
  f["Shopping list.md"] = "## Produce\n- [ ] 2 onions ([[Shakshuka]])\n- [ ] 1 bunch parsley\n- [x] bananas\n\n## Dairy & eggs\n- [ ] 6 eggs ([[Shakshuka]])\n- [ ] חלב\n\n## Pantry\n- [ ] crushed tomatoes\n";

  // ── nutrition (locked: needs the passphrase the harness sets) ─
  put("Nutrition/Me.md", { private: true }, "## Me\n- Sex: male\n- Born: 1989\n- Weight: 75 kg\n- Protein: 1.2 g/kg\n- Supplements habit: [[Supplements]]\n\n## Supplements\n- Vitamin D3 · 1 capsule: vitamin D 2000 IU");
  put(`Nutrition/${dayISO(0).slice(0, 4)}/${dayISO(0)}.md`, { private: true }, "## Breakfast\n- 2 eggs\n- 1 slice whole wheat bread\n- 1 banana\n\n## Lunch\n- 1 serving [[Shakshuka]]\n- 200 גרם חזה עוף\n\n## Dinner\n- 100 g tofu\n- 1 cup rice");

  // ── a sketch, embedded in Long note ─────────────────────────
  f["Sketches/Sketch 2026-12-01 10.00.00.svg"] = serializeSketch({
    width: 1000, height: 300,
    strokes: [
      { d: "M80,150 C200,40 320,260 440,150 C560,40 680,260 800,150 L800,162 C680,272 560,52 440,162 C320,272 200,52 80,162 Z", fill: INK },
      { d: boxPath(600, 40, 900, 90), fill: "#2A78D6", text: { body: "Sleep curve", size: 40 } },
    ],
  });

  // ── app data ────────────────────────────────────────────────
  const settings: FeedSettings = {
    v: 1, keepDays: 7, prefsAt: 1,
    topics: [
      { id: "t-sleep", name: "Sleep science", description: "New research on sleep.", enabled: true, updatedAt: 1 },
      { id: "t-ai", name: "AI", description: "Models and tools.", enabled: true, updatedAt: 1 },
      { id: "t-il", name: "חדשות", description: "ישראל", enabled: true, updatedAt: 1 },
    ],
    sources: [
      { id: "s-ns", kind: "rss", name: "Sleep News", url: "https://example.org/feed", topics: ["t-sleep"], enabled: true, updatedAt: 1 },
      { id: "s-ai", kind: "search", name: "AI on Google News", query: "AI models", topics: ["t-ai"], enabled: true, updatedAt: 1 },
      { id: "s-he", kind: "rss", name: "ynet", url: "https://example.org/he", topics: ["t-il"], enabled: true, updatedAt: 1 },
    ],
  };
  f[".hub/feed/settings.json"] = JSON.stringify(settings, null, 1);

  // ── a roadmap draft waiting for review (Longevity's Explore → Roadmap) ──
  f[".hub/roadmap/longevity.json"] = JSON.stringify({
    topic: "Longevity",
    prefs: { why: "To live longer and better, with the evidence", depth: "solid", know: "Read Why We Sleep", hours: 3, formats: ["books", "podcasts"], lang: "en" },
    draft: {
      title: "Longevity roadmap", description: "From the basics of healthspan to the research, in three stages.",
      intro: "Start with the big picture, then the four pillars one by one, and end with how to read the research yourself.",
      at: `${dayISO(0)}T08:00:00Z`, model: "claude-opus-5-5", usd: 0.42, searches: 9,
      stages: [
        { name: "The big picture", weeks: 3, goal: "Know what healthspan is and what moves it.", steps: [
          { kind: "new", title: "Outlive: The Science and Art of Longevity", author: "Peter Attia", type: "book", url: "https://peterattiamd.com/outlive/", about: "A doctor's guide to living longer and better, pillar by pillar.", what: "Parts 1 and 2" },
          { kind: "have", title: "Why We Sleep", what: "Review chapters 1–4 with notes" },
          { kind: "task", title: "Write a note: my own four pillars, where I stand today" },
        ] },
        { name: "Sleep and exercise in depth", weeks: 4, goal: "Turn the two strongest levers into habits.", steps: [
          { kind: "have", title: "Huberman Lab: Sleep Toolkit" },
          { kind: "new", title: "The Peter Attia Drive", author: "Peter Attia", type: "podcast", url: "https://peterattiamd.com/podcast/", about: "Long interviews with researchers on longevity.", what: "The episodes on zone 2 and VO2 max" },
          { kind: "task", title: "A month of logging sleep and training", what: "with the Habits page" },
        ] },
        { name: "Reading the research", weeks: 3, goal: "Judge a new study on your own.", steps: [
          { kind: "new", title: "Bad Science", author: "Ben Goldacre", type: "book", url: "https://en.wikipedia.org/wiki/Bad_Science_(Goldacre_book)", about: "How to tell good evidence from bad.", what: "All of it, quickly" },
        ] },
      ],
    },
  }, null, 1);
  return f;
}

/** The feed as the collector would write it: 36 entries over three days. */
export function fixtureFeed(): FeedFile {
  const now = Date.now(), H = 3600_000;
  const entries: Entry[] = Array.from({ length: 36 }, (_, i) => {
    const he = i % 6 === 5;
    const src = he ? { id: "s-he", name: "ynet", topic: "t-il" } : i % 2 ? { id: "s-ai", name: "AI on Google News", topic: "t-ai" } : { id: "s-ns", name: "Sleep News", topic: "t-sleep" };
    const title = he ? `כותרת חדשות מספר ${i + 1} על מחקר חדש בתחום השינה והזיכרון` : `Headline ${i + 1}: a study finds ${i % 2 ? "a new model beats the old one" : "more deep sleep after exercise"}${i % 7 === 0 ? ", in a headline long enough to wrap onto three lines on a phone" : ""}`;
    const at = now - i * 2 * H;
    return {
      id: `e${i}`, title, tldr: he ? "תקציר קצר של הכתבה." : "A short excerpt from the feed, cut near a sentence end.", lang: he ? "he" : "en",
      topics: [{ topic: src.topic }],
      sources: [{ url: `https://example.org/story/${i}`, title, sourceId: src.id, sourceName: src.name, kind: "article", publishedAt: at }],
      publishedAt: at, createdAt: at, updatedAt: at,
    };
  });
  return {
    v: 1, updatedAt: now - H, entries,
    health: { "s-ns": { lastRun: now - H, ok: true, items: 20, newItems: 4 }, "s-ai": { lastRun: now - H, ok: true, items: 30, newItems: 6 }, "s-he": { lastRun: now - H, ok: false, items: 0, newItems: 0, error: "HTTP 406" } },
    runs: [{ at: now - H, ms: 4200, candidates: 40, added: 10, merged: 1, errors: ["ynet: HTTP 406"] }],
  };
}
