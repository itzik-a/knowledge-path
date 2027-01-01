# Knowledge Path: plan

My knowledge hub: every topic I'm interested in, with the material I collect for each one (articles, videos, books, podcasts, papers, courses), a place to study and explore them, and my notes and journal, all filed under the same topics. It installs on the iPhone Home Screen and runs in the browser on the MacBook. It works offline and syncs through my own service (§43; a private GitHub repo until 2026-12-17). The data is a "vault" of Markdown files that also opens in Obsidian.

## 1. Concepts

| Thing | What it is | Example |
|---|---|---|
| **Topic** | A subject of interest, nestable, with my own overview note | Philosophy → Stoicism; History → Ancient History → Ancient Rome |
| **Resource** | Saved material: article, video, book, podcast, paper, course, site. Status (saved · up next · in progress · done), highlights, my notes | *Meditations*, a YouTube lecture, an SEP entry |
| **Note** | Any Markdown note, in one or more topics | "Stoic vs Buddhist ideas of control" |
| **Journal entry** | A daily note; shows up under every topic it links to | 2026-11-21 mentions `[[Stoicism]]` → on the Stoicism page |
| **Highlight** | A quote or passage from a resource, with my comment | |
| **Study path** | An ordered checklist of resources, notes and tasks | "Intro to Stoicism" |
| **Habit** | Something to do every day, N times a week or whenever, with a log of the days done (and an amount, if it has a unit), or a timer whose hours go in the log | Meditate, 10 min a day (with a session timer); a 16-hour fast |
| **Recipe** | A dish to cook: servings, times, ingredients (in groups), numbered steps, notes, and a log of the days I made it. Scales to the servings I need | Shakshuka, for 4 or for 8 |
| **Inbox** | Resources and notes with no topic yet | A link shared from the iPhone |

An item is in a topic when its `topics:` property names it, when it links to the topic's note (`[[Stoicism]]`), or when it has the topic's tag (`#stoicism`). Linking is how journal entries and loose notes get filed without extra work.

## 2. The vault

A private GitHub repo (`itzik-a/knowledge-vault`) of plain Markdown, in Obsidian's format:

```
Topics/Philosophy.md                 overview; frontmatter: icon, color, description
Topics/Philosophy/Stoicism.md        a subtopic (the folder is the parent)
Resources/Meditations.md             frontmatter: type, url, author, topics, status, progress, rating, added, summary…
                                     body: my notes, then a "## Highlights" section of > quotes
Journal/2026/2026-11-21.md           daily notes
Paths/Intro to Stoicism.md           - [ ] [[Meditations]]: books 2–4
Habits/Meditate.md                   frontmatter: icon, goal (daily | 3/week | whenever), unit, target, topics, archived; a timed habit: timer: true, unit: h, started: 2026-11-22T20:00 while running
                                     body: a description, then a "## Log" list: - 2026-11-22: 20 min
Recipes/Shakshuka.md                 frontmatter: servings, prep, cook, source, image, tags, topics, rating
                                     body: an intro, "## Ingredients" (- 2 tbsp olive oil; ### groups), "## Steps" (1. …), "## Notes", "## Cooked" (- 2026-11-23: a note)
Notes/…                              everything else
.hub/articles/…, .hub/explore/…      app data (saved article text, explore results); hidden in Obsidian
.github/workflows/enrich.yml         fills in saved links and answers Explore (GitHub Actions)
```

Sync: the app keeps the whole vault in IndexedDB. It reads the repo's file list in one call and downloads only files whose blob changed. Its changes go out as one commit. A file changed on both sides gets a three-way merge; if the same lines changed, the vault's copy keeps the name and mine is saved beside it as `… (conflict <date>).md`. Nothing is overwritten silently.

## 3. Screens

Tabs: **Home · Topics · Library · Notes**, plus **+** (add a link or a note) and search (⌘K). On the Mac there's a sidebar with the topic list and the Inbox.

- **Home**: today's journal entry, the Inbox, in progress, up next, a highlight to revisit, topics, recently saved.
- **Topics**: the topics, then one topic's page: overview note, subtopics, resources (by status), notes, journal entries that mention it, study paths, and Explore.
- **Library**: every resource; filter by status, type and topic; sort by date added, title or author. A resource's page: details, status, progress, rating, topics, summary, a reader for the saved article text (select a passage → highlight), my notes, highlights, backlinks.
- **Notes**: notes by folder; the Journal (a calendar, entries by month); a note's page with title, topics, editor, tags and backlinks.
- **Inbox**: unsorted items, with the enricher's suggested topics one tap away.
- **Vault & settings**: connect the vault, the enricher's status, save from other apps (Mac bookmarklet, iOS Shortcut), backup.

## 4. Milestones

1. **Scaffold**: plan, CLAUDE.md, PWA, Pages deploy, IndexedDB store, vault parser with tests, starter topics.
2. **Topics & Library**: topic tree and pages, resources (add, edit, remove), status, filters, instant YouTube titles (oEmbed).
3. **Notes & Journal**: Markdown rendering, CodeMirror editor, `[[links]]` with autocomplete, tags, backlinks, daily journal, Hebrew.
4. **Vault sync**: private repo, fine-grained token, changed-files-only sync, offline queue, three-way merge and conflict copies.
5. **Capture**: quick-add sheet, Inbox, Mac bookmarklet, iOS Shortcut that writes straight to the vault.
6. **Search & Home**: full-text search on the device (MiniSearch), ⌘K, Home.
7. **Enrichment** (GitHub Actions in the vault + Claude Haiku 5.5): title, author, image, readable article text, a summary, suggested topics; renames captured links to their title.
8. **Study & explore**: highlights, study paths, the daily highlight, Explore a topic with Claude (map, key people, timeline, what to read next).
9. **Habits**: habits with a daily or weekly goal and an optional amount; check off today on Home; #habits; a habit's page with streaks, the last 7 days, a calendar heatmap and the log (backfill, change, remove with Undo); habits on topic pages and on the journal day they were logged; two devices' logs merge without a conflict copy.
   - 2026-11-24: a **session timer** for habits counted in minutes (meditation, practice, reading): length or open-ended, settling time, bells along the way, a singing-bowl bell; full screen with the screen kept on; the minutes are added to the day's in the log, so two sessions add up.
10. **Timed habits** (a fasting tracker): a habit whose log is a timer: start it (Home, #habits or its page), see the time so far toward a goal in hours, change when it started, end it (the hours go in the log on the day it ends, with Undo) or discard it. The running timer is `started:` in the frontmatter, so both devices see it.

11. **Recipes**: `Recipes/` files read into ingredients (amount, unit and the rest, English and Hebrew: "1½ cups", "כוס וחצי", "2-3"), steps and the Cooked log; #recipes (cards, search by name or ingredient, tags, sort); a recipe's page (servings − / + scale every amount, as ½ ⅓ ¼; stars; the days cooked with a note each); new from the + sheet; edit as Markdown; details sheet; recipes on Home ("cook again"), topic pages and in search. Two devices' Cooked logs merge like habit logs.
12. **Import a recipe**: a recipe's link is read by the enricher (the page's schema.org Recipe data; Claude Haiku when there is none); paste a recipe's text and it's split on the device; **Make it a recipe** on a saved link (and a nudge when the enricher saw a recipe on its page).
13. **Cook mode**: full screen, one step at a time, the screen kept on, ingredients and steps ticked off, timers from the steps' times (several at once, a sound at the end; removed 2026-12-24, §51), "Done" logs the day.
14. **Shopping list**: `Shopping list.md`, a checklist grouped by aisle; add a recipe's ingredients at the servings chosen, untick what I have; same items add up.
15. **Units**: cups, ounces and pounds shown in grams (or millilitres for liquids), from each ingredient's weight per cup; °F → °C and inches → cm in the steps. As written / Metric, kept per device.

16. **Books from the Rudolf Steiner Archive** (chapter notes removed 2026-12-25; only EPUBs now, §54): a saved rsarchive.org link (a GA overview, an edition's contents or any chapter) → **Make it a book**: the enricher fetches it (one page a second) into chapter notes in `Books/<Title (GA n)>/` (dates, places, parts, footnotes, paragraph numbers with Obsidian block ids, diagrams linked on the site) and the saved link keeps status, notes and highlights and lists the chapters; a chapter's page reads like the article reader, and a highlight goes to the book with a link to its paragraph. Footnotes in every note now render (Obsidian syntax).
    - 2026-11-25: **EPUB without a book**: "EPUB" on any rsarchive.org link (and on a book's page) asks the enricher for one; it's pushed to a temporary branch `epub/<id>`, never to main, the app saves it (share sheet on the iPhone, a download on the Mac) and deletes the branch. No EPUB is committed to the vault any more.

17. **Graph view** (like Obsidian's): #notes/graph (a fourth Notes tab, and Graph in the sidebar) shows every file as a dot and every `[[link]]` as a line, frontmatter links included (`topics:`, a chapter's `book:`), with a subtopic linked to its parent topic. Laid out by forces (pull along links, push apart, pull to the middle); drag to pan, pinch or scroll to zoom, drag a dot to move it; names fade in as you zoom. With a mouse, hover lights up a dot and its neighbours and a click opens it; on a touch screen a tap lights it up and shows its name with Open. Filter by name; show or hide topics, saved links, journal, book chapters (off by default), habits / recipes / study paths, tags, links to notes not written yet, and notes with no links; colour by topic or by type; sliders for name fading, node size, link thickness and the four forces, per device. **Local graph**: a button on note and journal pages, "Show in graph" on saved links and topics: what's within 1–3 links of that file, with its own filters.

Status 2026-11-26: 17 built. Checked: tests for the graph data (links in the body and frontmatter, filters, orphans, local depth, search) and the layout; the global and local graph at phone and desktop widths, light and dark (headless Chrome, the starter vault). Since checked on the real devices (2026-12-06).

18. **Flashcards from highlights** (#review; Flashcards in the sidebar with a count due, a Home card): any highlight becomes a card with the card button beside it (on saved links, notes and books' highlights). Words marked `==like this==` are hidden (a cloze); without marks it's a recall card (where it's from, my comment and the passage's first words on the front). FSRS schedules them (ts-fsrs, 90% retention, as in Language Path): Show, then Again / Hard / Good / Easy with when each brings it back, keys Space and 1–4, Undo. The cards and schedules are app data, `.hub/cards.json`, one card a line, keyed by a hash of the highlight's text (so cloze marks and renames keep a card; editing the text moves it); two devices' reviews merge card by card in the sync.
19. **PDFs in the vault, with a reader and highlights**: the + sheet's Link form takes a PDF ("Choose a PDF…"). The file goes to `PDFs/` in the vault (its own commit through the contents API) when it's 20 MB or less; a bigger one stays on the device that added it (`pdfLocal: true`). Its page is a saved link (`pdf: "[[PDFs/x.pdf]]"`), so status, topics, notes and highlights work as usual. Read opens a full-screen reader (pdf.js, loaded only then): pages drawn near the screen, zoom, where I was kept per device; select a passage → Highlight, saved with its page as an Obsidian link (`[[PDFs/x.pdf#page=12|p. 12]]`), marked on the page, and a "p. 12" button on the highlight opens it there. Another device downloads the PDF from the vault the first time and keeps it. Deleting the page takes the PDF along (Undo puts it back). PDFs put in the vault some other way (Obsidian) are offered in the Library to give them a page.

Status 2026-11-26 (18–19): built. Checked: tests for the cards (keys, clozes, the file format, the card-by-card merge, the queue, a two-device sync of cards.json) and PDFs (links, names, selection clean-up, finding a highlight's characters on the page); in headless Chrome at phone and desktop widths, light and dark: making cards, a review (cloze hidden, shown, graded), the Home card, and the reader with a real PDF: pages drawn, text selectable and aligned, a new highlight saved and marked. Since checked on the real devices (2026-12-06).

Status 2026-11-24: 16 built. Checked: 174 tests (the scraper against saved rsarchive.org pages, the chapter format read back by the vault parser, footnotes and block ids in the renderer); the enricher on a scratch vault against the real site (GA 18 from its overview: 22 chapters; GA 233 from one chapter link: 9 chapters, 25 images, 23 footnotes; both EPUBs pass the structural check); the book page and a chapter at phone and desktop widths, light and dark (headless Chrome). Since checked on the real devices (2026-12-06).

Status 2026-11-23: 11–15 built (recipes, import, cook mode, shopping list, units). Checked: phone and iPad / desktop widths, light and dark, Hebrew recipes; 120+ tests (ingredient parsing in English and Hebrew, scaling, conversion, pasted text, JSON-LD, the Cooked log merge, the shopping list); the enricher against a real recipe page (BBC Good Food: ingredients, steps, times, photo, tags; a site that blocks robots fails with its reason). The vault's workflow runs on `Recipes/` pushes too (vault 8776d13). Since checked on the real devices (2026-12-06).

Status 2026-11-21: 1–8 built. Checked: phone and desktop widths, light and dark, Hebrew/English per line; 35 tests (vault format, two-device sync against a fake GitHub, enricher helpers); a real round trip with the private vault (connect, push, pull, merge of neighbouring-line edits, conflict copy, removals); the enricher on a scratch vault (SEP article, YouTube, Hebrew Wikipedia) and its Claude calls against a mock API. Live at https://itzik-a.github.io/knowledge-path/; a real enricher run in Actions checked. The vault's `ANTHROPIC_API_KEY` secret is no longer needed (§21).

## 5. Follow-ups

- Ask my notes (questions over the vault): planned in §16 (milestones 61–62).
- ~~"Save to hub" from feed-path entries.~~ Done differently: Feed Path was merged in (§10), and Keep saves an entry.
- Images (`![[…]]` embeds) shown inline: planned in §16 (milestone 68).
- ~~Kindle / Readwise highlight import.~~ Kindle and Apple Books highlights built with §38 (2026-12-16); the rest of milestone 72 dropped.
- ~~A timeline view for History (resources and notes by period).~~ Built 2026-12-11: a Timeline tab on every topic page, by a new `period:` field (the user's choice over working it out from the subtopic).
- ~~A richer editor: live preview (templates, slash commands and the keyboard bar shipped 2026-11-25).~~ Built 2026-12-11.
- ~~Sketches, later: resize or recolour a lasso selection, a partial (pixel) eraser~~ (§18); Pencil double-tap and handwriting search dropped 2026-12-16.
- Explore and summaries with my Anthropic key on the device (answers in seconds instead of a minute).

## 6. Decisions (2026-11-21)

- 2026-11-25: **EPUBs stay out of the vault's history** (I don't always want big files in GitHub): a temporary branch per EPUB, deleted once it's saved (a week at most). Not a release asset or workflow artifact: their downloads redirect to storage without CORS headers, so a browser can't fetch them; rsarchive.org has none either, so the app can't build it on the device.
- 2026-11-24: **Books from rsarchive.org**: the scraper came from a separate EPUB tool (`itzik-a/rsarchive-to-epub`, rewritten in TypeScript on this stack so it could move in); it runs in the vault's Actions like the rest of the enricher. The saved link is the book's home rather than a new kind of item; chapters are visible notes in `Books/` so Obsidian can read them and link to a paragraph. Images stay on rsarchive.org (the app syncs text only). No rsarchive.org text goes to Claude (the site's robots.txt asks for reference use only); summaries are the site's own.

- 2026-11-23: Apple Pencil sketches as SVG files in `Sketches/`, embedded with `![[…svg]]` (option 2 of: Scribble only / SVG sketches / Excalidraw). Text, so they sync like notes and open in Obsidian.
- 2026-11-23: **Private notes** (notes and journal entries, one by one, `private: true`): the body is encrypted with a passphrase on the way into the vault, in the Meld Encrypt plugin's inline v3 format (so Obsidian with that plugin opens them, and without it hides the block). The frontmatter and file name stay readable, so topics and the title still work everywhere. The passphrase is typed once per device (kept in localStorage like the token) and can't be recovered. On a device with it a private note is an ordinary note (search, links, tags); without it, it's locked. Explore leaves private notes out. The rest of the vault stays unencrypted, as decided below.

- **Name**: knowledge-path. Accent: plum (`#9C2F5A`, dark `#F08DB4`).
- **Storage**: a private GitHub repo of Markdown files instead of a gist: one file per note scales, keeps history, and opens in Obsidian. Not encrypted (a private repo isn't readable by URL; encryption would break Obsidian, search and the enricher).
- **Obsidian**: optional second editor on the same vault (via the Obsidian Git plugin, not Obsidian Sync). The app has its own editor; whether to grow it toward Obsidian's features is decided later.
- **Token**: fine-grained, only the vault repo, Contents read and write.
- **Claude**: runs in GitHub Actions (vault secret `ANTHROPIC_API_KEY`), not in the browser. Haiku 5.5 for summaries and topic suggestions (~$0.001 a link); Opus 5.5 for Explore (rare, ~$0.10 an answer), with the API's server-side refusal fallback on. Without the key the enricher still fetches titles and article text. A key on the device may come later.
- **Notes rendering**: markdown-it with raw HTML off (so nothing in a note can run script), single line breaks kept, each line's direction (Hebrew / English) from its own text.
- **Capture on iPhone**: a Shortcut that writes the link straight into the vault (Safari can't make a Home Screen app a share target, and the installed app has its own storage).

## 7. Mac app with Tauri (planned 2026-11-26, revised 2026-12-03, built 2026-12-06)

A native Mac app around the same web app, for what a web page on the Mac can't do: **quick capture from any app** with a global shortcut, a **menu bar** icon, and **links that open in my browser** (Chrome) instead of staying inside Safari's Dock web app (see "External links" in CLAUDE.md: nothing a page does gets past that since Sequoia). The iPhone, the iPad and the browser keep the web app as it is; everything native is optional and checked for (`src/lib/native.ts`: real calls inside the Mac app, nothing elsewhere). Reminders are not part of it any more: §17's Web Push reaches the Mac too.

**Why Tauri 2** (not Electron): a ~10 MB app instead of ~150 MB, and it draws with WebKit, the engine the iPhone and iPad already use, so there's no second engine to test. Its plugins cover what's needed: tray (menu bar), global shortcut, window state, single instance, autostart, clipboard, opener (links in the default browser). It needs the Rust toolchain (rustup, a one-time install in my home folder; the Xcode command-line tools are already there).

### Decisions (2026-12-03)
- **The live site, not a bundled build**: the main window loads https://itzik-a.github.io/knowledge-path/, so every deploy reaches the Mac with no new app build, as on the iPhone. The native bridge (Tauri's IPC) is allowed only for that origin (a capability with `remote.urls`). The .dmg is rebuilt only when the Rust side changes. If milestone 20 shows the app can't open offline (the service worker inside the app's WebKit), fall back to a bundled build with Tauri's updater.
- **The vault syncs exactly as everywhere else**: the GitHub API into the app's own IndexedDB, entered once like a Home Screen app (token and passphrase). No local folder, no git clone, no SQLite: no second storage path to keep in step, and search over the vault in memory is already instant at this size. A local folder (a git clone Obsidian on the Mac could open too) was dropped 2026-12-16.
- **The capture shortcut is ⌃⌥Space** (Alfred and Raycast are installed and hold ⌥Space / ⌘Space), changeable in Vault & settings → Mac app.
- **Working on it**: web changes are made and tried in the browser first (`npm run dev`), as now, and reach the Mac app by deploying. `npm run mac` runs the app against the dev server (hot reload, Rust recompiled on change) for the native parts. A risky change is tried against a test branch or a copy of the vault, never the real one.
- **Unsigned, for my own use**: no Apple Developer account. A build made on this Mac just runs; one downloaded (from a GitHub Release) is opened once with System Settings → Privacy & Security → Open Anyway. Signing and notarising ($99 a year) only if it's ever shared. No iPhone or iPad build: they stay web apps (§17).

### How it fits together
- **One app, two windows**: the main window (the whole app, hidden rather than quit when closed, so the app stays in the menu bar) and a small **capture window**. Only the main window holds the vault and syncs: the capture window sends what's typed to it as a Tauri event, so two copies of the store never write at once. Because the main window is only hidden, the sync's "on leaving" upload (CLAUDE.md, Sync) must also run when it hides, and the vault is read when it's shown again.
- **Links**: inside the app, `startExternalLinks()` hands `http(s)` links to the opener plugin, so they open in the default browser; the app's own hash links stay in the window.
- **The token** could live in the macOS Keychain instead of localStorage (a small Rust command); decided in milestone 20.

### Milestones
20. **The shell**: `src-tauri/` in this repo (config, icon from the app's icons (Crimson, like the installed web app), Rust entry), `npm run mac` (dev) and `npm run mac:build` (a .app / .dmg; this Mac is Intel, see Status); the main window loading the live site, its size and place kept; one instance only; a Mac menu (App, Edit with copy and paste, View, Window) with ⌘N new, ⌘K search, ⌘, settings; links opening in the default browser; ⌘W hides. Check everything the web app relies on in the app's WebKit: IndexedDB kept between launches, the sync (and its upload on hide), the service worker and offline, the pdf.js worker, WebAudio bells, file picking for PDFs and images, the Claude key's direct calls, Web Push (§17) if WebKit offers it there (else the Mac keeps getting reminders through Chrome or Safari). Decide the Keychain question.
21. **Menu bar and quick capture**: a menu bar icon with Quick capture, Today's journal, Flashcards (N due), a running fast's time, Open Knowledge Hub, Quit. The **global shortcut** (⌃⌥Space) opens the capture window over whatever app is in front: Link / Note like the + sheet, the link filled in from the clipboard when it holds a URL, topic and status, ↩ saves and closes, Esc closes, focus goes back to the app I was in. Optional, asked once: take the link from the front Safari or Chrome tab (AppleScript, macOS asks for Automation permission).
22. *(Reminders: replaced by §17, built 2026-12-03.)*
23. **Finishing**: launch at login (switch in Vault & settings → Mac app, with the shortcut), a GitHub Actions job that builds the .dmg on a tag and puts it in a Release, install notes in the README (Open Anyway the first time), FEATURES.md, PLAN and CLAUDE.md updated.

### Status 2026-12-06
Milestones 20, 21 and 23 built in `src-tauri/` (how it fits together is in CLAUDE.md, "The Mac app"). Rust installed with rustup (minimal profile). Changes from the plan and what was decided on the way:
- **This Mac is Intel** (Core i7), not Apple Silicon: `npm run mac:build` makes an x86_64 app (5 MB) and .dmg (2.3 MB); the Release workflow (`mac.yml`, tag `mac-v*`) makes a universal one. `mac:build` sets `CI=true` so the .dmg step doesn't ask Finder to lay out its window (an Apple Event that times out without Automation permission).
- **Keychain: no.** The token stays in the app's own WebKit storage (localStorage, in the user's Library, like every other device); a Rust command would be a second way to keep it for no real gain.
- **Links**: the page's click handler sends other sites to the opener; `target="_blank"` and `window.open` go there through `on_new_window`. `on_navigation` isn't used: wry asks it for every frame too, so blocking off-site navigations would have broken the YouTube and Vimeo players.
- **The capture window** is loaded hidden at start (so the shortcut opens it at once), puts itself away when it loses the focus, and hands the save to the main window with an answer within 4 s (else it says the app isn't ready).
- **What the app's WebKit offers** (checked with `npm run mac`, then the release build against the live site; `report()` prints it): IndexedDB, workers (pdf.js), WebAudio, speech and the clipboard yes, and the **service worker registers on the live site**, so the bundled-build fallback isn't needed; **no Push API and no app badge**, so reminders keep coming through Chrome or Safari (§17), as planned for that case.
- Checked by script inside the app: the page reaches Rust over the bridge, and a capture typed into the capture window was saved by the main window (a test note in the dev app's own storage, deleted after). **Not yet tried by hand** (needs the user): the shortcut over another app, the menu bar menu, ⌘W / Dock / ⌘Q with unsent changes, Open at login, the Safari / Chrome tab (macOS's Automation prompt), opening offline, and entering the vault token in the app.

### Not in this plan
- A Share-menu extension (it needs a native Swift app extension).

## 8. Travel (planned 2026-11-27, not built; planning a trip comes first, §34)

Documenting my trips: a note per trip with its days, the places I stopped and how I got between them, links to the photo albums, and the journal entries I wrote on the way, plus a map of everywhere I've been. The timeline comes from Google Maps where I have it.

**Google Maps has no Timeline API**: since 2024–25 the Timeline is stored only on the phone. The way in is its export (iPhone: Google Maps → Settings → Personal content → Export Timeline data → `Timeline.json`), read by the app on the device. It has `semanticSegments` (visits: place ID, coordinates, arrival and departure; activities: walking / driving / flying with distance; `timelinePath` points), `rawSignals` and `userLocationProfile` (where home is). Old Google Takeout downloads (before 2024) have a different format, *Semantic Location History* (`placeVisit` / `activitySegment`, with place names).

### The vault
```
Trips/Lisbon 2026.md                 frontmatter: start, end, countries, cities, cover (a URL), albums (URLs), with, topics, tags, rating
                                     body: an intro, then "## Days": a "### 2026-05-03 · Lisbon" section a day with its stops
                                     (- 09:40–11:15 [Jerónimos Monastery](geo:38.6979,-9.2068)), legs (- 🚶 2.1 km · 🚋 tram 15),
                                     my writing and that day's album link
.hub/travel/<trip>.json              the GPS track, simplified to a few hundred points
```
- `[name](geo:lat,lng)` is the inline format the Obsidian **Map View** plugin reads, so trips show on a map in Obsidian too; no syntax of our own.
- **Photos stay where they are**: albums (the trip's and each day's) and the cover are links, never files in the vault.

### Screens
- **#travel**: a world map of the countries I've been to (hand-made SVG, like finance-path's charts), trips by year, totals (countries, nights away, km).
- **A trip's page**: cover, dates and countries; a map of the stops and the track; a timeline for each day (stops with times, legs with their mode and km); albums; **every journal entry written during the trip**, found by date; the resources and topics it links to.
- **Home**: a Travel card, with "On this day" ("A year ago: Lisbon, day 3").

### Timeline import
1. Export on the iPhone, then **Import Timeline** in Vault & settings. The file is read in the browser (a worker: it can be tens of MB) and **never uploaded or kept**.
2. The app finds **likely trips**: at least a night far from home (`userLocationProfile`), and lists them ("3–9 May 2026 · Portugal · 31 stops · 412 km"). I tick the ones I want.
3. Each becomes a trip note with its days, stops and legs filled in, or merges into a trip I wrote by hand. Only the trip's own days come in, and the stretch from home to the airport is cut off.
4. **Place names**: the new export has coordinates and Google place IDs but no names. OpenStreetMap's Nominatim (free, ~1 lookup a second, a few dozen a trip) or Google's Places API by place ID (better names, needs a key and billing). Names can be fixed in the note.

### Milestones (24–28; 20–23 are the Mac app above)
24. **Trips**: `shared/trips.ts` (DOM- and Node-free, with tests), the `Trips/` kind and its page, trips written by hand, albums, the trip's journal entries, the #travel list and a Home card.
25. **Maps**: the trip map (MapLibre GL with OpenFreeMap tiles, free and keyless, loaded on first use through `lazyPart`), the world map of countries, totals.
26. **Timeline import**: both export formats, trip detection, the review sheet, writing the notes and tracks, place names.
27. **Albums and covers**: the enricher reads an album link's preview image and title for the cover; per-day albums; "On this day".
28. **Planning** (optional): upcoming trips with a packing checklist, and a wishlist of places on the map from saved links.

### Ideas noted
- **Privacy**: location history shows where I live and how I move every day. Defaults: only trip days imported, home trimmed, the raw file never stored, trips lockable like private notes, nothing about trips sent to Claude unless I ask. Maybe the track encrypted too (as finance-path would).
- **Photo locations as a second source** (place and time in iPhone photos) could rebuild trips from before the Timeline. iOS Safari may strip location from photos picked in a web page: check on the iPhone; on the Mac it works, and it could be a Tauri feature.
- **Google Photos**: since 2025-03-31 its Library API only reads what the app uploaded itself; other photos only through the Picker API (one by one, with a Google sign-in). So albums are links; picking a cover photo through the Picker could come later.
- **Claude** (optional, costs tokens): a short write-up of a trip from its stops and journal, or "what to see near here", through the existing `/ask`.

### Open questions (to answer before 24)
1. Are my photos in **Google Photos, iCloud, or both**?
2. **Encrypt the GPS track**, or are plain-Markdown stops enough?
3. Do I have **old Takeout files** with location history from before 2024?
4. **Planning** (28) too, or only documenting past trips?
5. **Nominatim** (free) or **Google Places** (better names, a key) for place names?

## 9. Roadmaps for a topic (planned 2026-11-27)

A **roadmap** is a study path for a topic I want to start but have no route through yet: a few stages in order, each with a goal and an ordered checklist of resources, notes and tasks. It's a normal `Paths/` file whose resources are saved links with `suggested: true`, so it needs no new kind. Two ways to get one:

### 1. Now: Claude writes it in a session
I give the topic and answer a few questions: **why** I want it, **how deep**, **what I already know**, **time** a week, **formats** (books, lectures, podcasts, courses) and **language** (English, Hebrew). Claude researches on the web so every title and author is real, shows me the draft, and only after my OK writes it to the vault:
```
Paths/Philosophy roadmap.md          topics, description; intro, then a "## Stage 1 · Foundations (≈3 weeks)" section a stage:
                                     a "Goal:" line, then - [ ] [[Resource]]: what to read, and - [ ] tasks (write a note…)
Resources/<each resource>.md         suggested: true, status: saved; the enricher fills in the rest
```
Optionally subtopics and a topic overview note too. Philosophy is the first (2026-11-27): `Paths/Philosophy roadmap.md`, 9 stages in time order from the Presocratics to today, with `Notes/Philosophy timeline.md`, 44 suggested resources and era subtopics (Medieval, Early Modern, 19th-Century, Contemporary, Eastern).

**The path page shows stages** (done 2026-11-27): each `## ` section in order with its own steps and count ("3 of 7"), the current stage marked, and "Now: Stage N" in the header. A path without stage headings is one list as before.

### 2. A "Make a roadmap" button (milestone 29, re-planned 2026-12-06 for §21)
29. **Roadmaps in the app**: a **Roadmap** tab in a topic's Explore card (beside the Map), with **Make a roadmap…**. Like everything since §21 it asks Claude **from the device with its own key**, never through the Action:
   - **The questions** (sheet `{ kind: "roadmap", topic }`): why, how deep (an overview / solid grounding / deep), what I already know, hours a week, formats (books, articles, lectures and courses, podcasts, videos) and language (English, Hebrew, both). The answers are remembered for the topic in `.hub/roadmap/<topic>.json` (synced, so every device has them).
   - **The draft**: the model for "Roadmaps" in Vault & settings → Claude (Opus 5.5 by default, effort high) as a job (`claudeJobs.ts`: leave the page, Stop, "Searching “…”" while it searches). It gets my library: the topic's saved links with status and rating, notes and paths, and the titles of saved links elsewhere, so what I've saved or finished goes into the path as `have` steps instead of being suggested again. It has **web search** (and web fetch on Sonnet and Opus; Haiku the basic search), so new titles, authors and links are checked against real sources. The answer is JSON at the end of its reply (not structured output, which can't be combined with web search's citations), checked with zod, and kept as the draft in the same `.hub/roadmap/<topic>.json`, so it shows on every device until it's made or thrown away.
   - **Review**: the draft shows in the Roadmap tab by stage, every step ticked; I untick what I don't want (a stage with nothing ticked is left out), then **Make the roadmap** writes `Paths/<title>.md` (`## Stage N · Name (≈W weeks)`, a `Goal:` line, `- [ ] [[Resource]]: what to do` and `- [ ] tasks`) and a saved link per new resource (`suggested: true`, status saved, author, type, a link when Claude found one so the enricher fills in the rest), one write with Undo. A new resource whose title is already in the library links the one I have.
   - **Then**: the topic page shows each unfinished roadmap's current stage and next step (ticked there too); Home's In progress card lists roadmaps under way with their next step; Explore's context includes the roadmap's current stage, so "What to do next" follows it; ticking the last step of a stage says "Stage done" with **Make flashcards** (the stage's sheet).
   - About $0.30–1 a roadmap on Opus with searches (shown in this device's tally).

Status 2026-12-07: 29 built (asked by the user). As planned, plus: a stage can be ticked or left out as a whole in the review; "Ask again" reopens the questions with the last answers; the draft says which model, how many searches and what it cost. Checked: tests (`tests/roadmap.test.ts`: the answers, the prompt, the context without locked notes, Explore's context naming the roadmap's next steps, tidying a draft, the path and saved links it writes, stages left out, links to what's already saved; `roadmapState` in `tests/vault.test.ts`), typecheck and build; the UI audit at iPhone, iPad and Mac widths, light and dark: the questions sheet, the draft in Explore's Roadmap tab, the topic and subtopic pages with the "now" card, Home, and a flow that makes the roadmap from the draft with a stage left out and checks the files written. Not checked: a real Claude call with web search (no key in the session); the request is the food lookup's, which is checked against the real API.

## 10. Feed (merged from Feed Path, 2026-11-28)

Feed Path's collector and review moved here and its repo was archived. What shipped (c8214ed … a101460): the Inbox splits into **To file** and **Feed**; nothing from the feed is in the knowledge base until it's kept (Keep = a saved link with the summary, under the topics picked; no topic → To file); Dismiss, 👍 / 👎, select mode; the feed lives on the vault's `feed` branch (one parentless commit, replaced each run, so main's history holds only my actions); **Run now** (a request file the vault's Feed workflow answers; one at a time, Running… on the button); **automatic runs off by default**, and turning them on writes `.github/workflows/feed-schedule.yml` from the summary times and the 3-hourly reading; the feed's Claude cost per month beside the links' in Vault & settings. How filtering works: Claude Haiku scores each new headline + 300-character excerpt 0–100 against every feed topic's description; a new story passes when any enabled topic reaches its threshold, the rest go to Filtered out (2 days).

### Follow-ups

30. **Learn from my votes** (asked for 2026-11-28, so it isn't lost). 👍 / 👎 are already saved per entry (`v` in `.hub/feed/marks.json`) but scoring ignores them. Plan:
    - When I vote, keep the entry's headline, source and top feed topic in the mark too (`t`, `src`, `topic`), so the example outlives the entry (feed.json drops entries after `keepDays`).
    - The collector reads the marks from the vault checkout and gives triage the latest votes as examples: up to ~20 👍 and ~20 👎 from the last 60 days, newest first, as two short lists ("more like these" / "less like these", headline + source + topic) after the topic descriptions, with a line saying they show my taste within a topic and don't change what the topics are. About 1–2k more input tokens per triage call (a fraction of a cent).
    - Maybe also count Keep as a mild 👍 and Dismiss as a mild 👎 (many more of them than votes); decide after seeing votes alone.
    - A switch in Feed settings, "Learn from my votes", on by default once built; Filtered out and each entry's scores show whether votes moved things.
    - Check it the way prompt changes are checked: run with `--local` on a copy of the marks and compare the scores and Filtered out with and without the examples before relying on it.
31. **Telegram morning digest** (skipped for now): only from scheduled summary runs, never Run now; bot token and chat id as vault secrets; the entries that passed, each linking to the Feed tab.
32. **Re-summarize a growing story**: when an important entry gains new sources, refresh its summary.
33. **More source types**: podcasts (RSS + transcript), Reddit, newsletters by email, pages without RSS (watched for changes).


## 11. Training (Workout Path moved in; planned and built 2026-11-28, retired 2026-12-03)

Workout Path becomes a **Training** section of the hub, the way Feed Path became the Feed. Everything it does comes along: the catalog, the builder, routines, Today, history and progress, the player, Garmin Connect and the Forerunner watch app. Once it's in daily use, the workout-path repo is archived.

**Decided 2026-11-28**: Training is its own section (a sidebar group, a Home card), not a page behind a habit. **No link to the workout habit**: I tick it myself, since I mostly run workouts on the Garmin and the app doesn't see them. Workout data stays structured JSON in `.hub/`, not Markdown. **My exercise notes become vault notes.** **The watch keeps reading the gist**, so the watch app and its saved address don't change.

### Where things live
- **`.hub/workout/library.json`**: workouts, routines, custom exercises, settings (beeps, equipment, week start), `following`, `workoutsOrderedAt` / `routinesOrderedAt`. One item a line, like `.hub/feed/marks.json`, so a change is a one-line diff in the vault's history.
- **`.hub/workout/sessions-YYYY.json`**: saved workouts by year, one a line, plus `sessionsDeleted`. A year's file is a few hundred KB at most.
- Both are merged item by item in `vaultsync.ts` by a hook like `mergeCards` (`isWorkoutPath` → `mergeWorkout`), built on Workout Path's `src/lib/merge.ts`: newer `updatedAt` wins per item, soft deletes win the same way, sessions are a union minus deletions, and each list's order comes from the copy reordered last. The vault's workflows don't run on `.hub/workout/**`, so no Actions minutes are used.
- **Exercise notes**: `Training/Exercises/<exercise name>.md`, an ordinary note with `exercise: <id>` in the frontmatter (the id is the key, so renaming an exercise doesn't lose its note) and `topics: [Exercise]` (Longevity → Exercise). The body is my note. A `## Links` list (`- [label](url)`) holds the how-to videos and photos I add, shown on the exercise page and under the cue in the player. A file is made only when an exercise gets a note. They appear in search, the graph, backlinks and flashcards like any note, and are edited with the hub's editor.
- **The run in progress** stays on the device only (localStorage `knowledgePath.workoutRun`), as now.
- **The watch's files** (`wpw-index.txt`, `wpw-<id>.txt`) are still written to the old gist, in the same format, only when they differ (`src/lib/watch.ts` as is). Workout Path's own `workout-path.json` stays in the gist, frozen, as an archive.

### Tokens
The hub's vault token is fine-grained for the vault repo and can't reach the gist; Workout Path uses a classic token with the `gist` scope. So:
- **Decided 2026-11-28**: Training settings → Watch gets a **gist token** field, per device (localStorage `knowledgePath.watchGist`; never in the vault or the code). I paste Workout Path's token on the devices I edit workouts on. A device without it just doesn't update the watch files; the next device that has it notices they're out of date and writes them.
- Maybe later: give the vault token the account permission **Gists: Read and write**, if that's enough to find and write the gist (one token per device). Or a vault Action writes the watch files with a repo secret (no token on the devices, about a minute's delay, and a workflow change, which needs the `workflow` scope to push).
- Convenience: the hub and Workout Path share an origin (itzik-a.github.io), so in the same browser (not a Home Screen app, which has its own storage) the hub can offer "Use the token Workout Path saved here".

### Screens
- **Routes** under `#train`: `#train` (Today), `#train/workouts`, `#train/workouts/<id>` (builder), `#train/routines`, `#train/routines/<id>`, `#train/exercises`, `#train/exercises/<id>`, `#train/history`, `#train/history/<session id>`, `#train/history/exercise/<id>`, `#train/play/<workout id>` (full screen, no sidebar or tab bar).
- **Sidebar** from 768 px: a Training group (Today, Workouts, Routines, Exercises, History), shown, hidden and ordered like the tools group.
- **iPhone**: the four tabs stay. There's no sidebar there, so (like Habits and Recipes) Training opens from its Home card ("All" → `#train`); hiding the card hides it there, as with the others (decided 2026-11-28). Inside it, a sub-navigation row under the top bar (Today · Workouts · Routines · Exercises · History).
- **Home card "Today's workout"** (`workout` in `HOME_CARDS`): one row per followed routine with today's or the next workout and Start, a check when done today. Hidden and dragged like the other cards.
- **Resume bar** on every page while a workout is in progress.

### How the code comes in
- `src/workout/` (views, components, lib, data, state from Workout Path), a **lazy chunk** so the catalog and the Garmin codes don't slow the hub's start. The service worker **precaches it** after the first load, so Training and the player work offline in the gym even if Training wasn't opened online on that device.
- The store becomes a thin layer over the vault files (`useWorkoutState`, `updateWorkout(fn)`, the same actions as now), so `actions.ts`, `routine.ts`, `player.ts`, `history.ts`, `progress.ts`, `garmin*.ts` and `watch.ts` move over almost unchanged.
- The hub's own parts are used where they exist: sheets and `backdropClose`, toasts with Undo, the wake lock, the theme and accent tokens (decided 2026-11-28: Training follows the hub's accent, Graphite now; Workout Path's orange stays only for the progress charts (`--chart`) and the movement drawings (`--mv-*`)). Workout Path's CSS moves in scoped under `.train` so class names don't collide.
- Tests in Vitest: the merge hook (two devices editing different workouts, a reorder against an edit, a delete against an edit, Undo after a sync), import, notes → files, watch files unchanged from Workout Path's for the same state.
- The Monkey C watch app (`watch/`) and its build notes move into this repo, so nothing needs the archived one.

### Milestones (34–38; 30–33 are feed follow-ups)
34. **Training in the hub**: `src/workout/`, the lazy chunk and precache, the `#train` routes, the sidebar group and the iPhone sub-nav, the `.hub/workout/` files with the merge hook and its tests. Catalog, builder, routines, Today and history all working on an empty library.
35. **Import**: "Import from Workout Path" in Training settings, from the gist (Workout Path's token, or the same-browser shortcut) or a backup file. It writes `library.json` and the sessions by year, and turns `exerciseNotes` into `Training/Exercises/` notes (note → body, links → `## Links`). **Bring in changes again** merges the gist's latest in (built as a merge rather than a replace, 2026-11-28, so workouts saved in the hub while trying it aren't lost), until I switch over (37). The exercise page shows the note through the hub's renderer and editor.
36. **Player and Home card**: the full-screen player (sounds with the ambient audio session, timestamps, wake lock, Mac keys), the Resume bar, the Home card.
37. **Watch, Garmin, switch over**: the gist token field and the watch files, Copy watch address; the Garmin sheet with the same runner and bookmark (workout ids don't change, so the `(wp:<id>)` tags still find the Connect workouts and update them in place). **Switch over** in Training settings: the hub starts writing the watch files, Bring in goes away. A last Workout Path release, in the same push: a "Moved to Knowledge Hub" screen with a link, read-only, and it no longer writes the watch files, so the two never fight over them.
38. **Retire Workout Path**: after a week or so of real workouts (the player on the iPhone, a watch workout, a Garmin send): archive the repo and take down its Pages, like Feed Path. Workout Path's CLAUDE.md sections go into this CLAUDE.md, this section becomes "what shipped".

Status 2026-11-28: 34 built. Checked: 292 tests (the files, the notes, the store against the vault, two devices merging the library and a year's workouts); a backup of five template workouts, a routine and 20 saved workouts imported through #train/settings and every Training page looked at on the Mac and iPhone widths, light and dark, a workout started and the Resume bar on other pages. Run in progress is `knowledgePath.train.run`. 35 built: the gist token per device (Workout Path's own, offered from the same browser), Bring in / Bring in changes again (a merge; the routines followed are both sides'), exercise notes shown with the hub's renderer and edited in its editor. Checked with a stubbed GitHub (finding the gist, a truncated file, a wrong token, one without the gist scope) and in the browser. Since checked on the real devices (2026-12-06). 36 built: the player full screen in the hub (keys, wake lock and sounds as in Workout Path; the audio session handed back on leaving; the hub's own keys off while it runs), the Resume bar, Home's Training card (Start from it opens the player). Since checked on the real devices (2026-12-06). 37 built: Switch over (brings in once more, `switchedAt`, `workout-path-moved.json` in the gist) and Undo; Workout Path's last release reads that file and shows "Moved to Knowledge Hub", writing nothing; the hub writes the watch files from devices with the gist token (only what changed, a minute apart at most); the watch app's source moved to `watch/`. Checked against a fake gist (switch, nothing-changed, a rename, undo) and the Moved screen in Workout Path's build. Since checked on the real devices (2026-12-06). 38 waits for a week or so of real workouts.

38 done 2026-12-03 (at my request): the switch-over had already happened (`workout-path-moved.json` was in the gist, so Workout Path writes nothing), so its Pages were taken down and the repo archived. Its CLAUDE.md sections are in this CLAUDE.md ("Training inside"), including the watch app's build notes.

### Follow-ups
- A line in the day's journal entry for each saved workout ("Leg Flexibility A · 22 min"), behind a switch (not now, 2026-11-28).
- Workouts and exercises in ⌘K search.
- Links between a workout and notes (a `[[Knee resilience]]` note explaining a template).

## 12. People (built 2026-11-28)

People cut across topics (Steiner is in Philosophy and Esotericism, Nietzsche in Philosophy and Existentialism), and resources already name them in `author:`. So a person becomes their own kind, like a recipe or a habit, and the author field is what ties a person to their works. Six deep-dive notes exist already, in `Notes/`: Thomas Campbell, Itzhak Bentov, Rudolf Steiner, Aleister Crowley, Helena Blavatsky, Friedrich Nietzsche.

### The vault
```
People/Rudolf Steiner.md             frontmatter: born, died, aliases, role, topics, image
                                     body: my note about them (the deep-dive format, or a line or two)
```
- `kindOf` gives `People/…` the kind **`person`** (`FOLDER.people`); in every other way a person is a note: editor, backlinks, tags, flashcards, private notes.
- **`born:` / `died:`** a year, or a full date (`1861-02-27`); a year before 1 is negative (`-427` for Plato), shown as "427 BC". `died:` left out for someone living.
- **`aliases:`**, Obsidian's own property, so the same names work in Obsidian: `[Steiner, Dr. Steiner]`, `[HPB, Madame Blavatsky]`. A `[[link]]` to an alias resolves to the person, in the app as in Obsidian.
- **`role:`** one short line ("philosopher, esotericist"), shown under the name.
- A person's topics are their own `topics:` plus, shown apart and greyed, the topics of their works (so Steiner appears in 19th-Century Philosophy even if his note only says Esotericism).

### Who wrote what
- A resource is a **work** of a person when its `author:` matches the person's title or one of their aliases, compared without case, accents or punctuation ("Rudolf Steiner", "steiner"). Several authors in one field ("Bentov, Itzhak; Mirtala Bentov", "A and B") are split on `;`, `&` and " and ".
- No new property on resources, nothing to tag: it works for every resource saved so far. An optional **`people:`** list on a resource (`people: ["[[Nietzsche]]"]`) adds people it is *about* (a biography, a lecture on them), shown as "About" on the person's page, not as works.
- An author name that matches no one is left alone; ambiguous matches (two people with the same alias) pick neither and show a warning on both person pages.

### Screens
- **Person page** (the note page with a header): name, role, life years ("1861–1925", age at death), aliases, topics; then the note; then **Works** (their resources, by year when known, with status chips), **About them** (resources with them in `people:`), **Mentioned in** (backlinks: notes, timelines, journal entries, other people). Works and About are bulk-selectable like any list.
- **Author links**: on resource rows and pages, the author becomes a link to their person page when one exists. When none exists: a small **Add person** (an empty person note with the name, the resource's topics and nothing else) and, separately, **Write a profile with Claude** (below).
- **People list** (`#people`): a sidebar link and a Topics page button for the iPhone, like Study paths. Sorted **by era** (born year; no year at the end), or by name; filter by topic; a search box. Each row: name, life years, role, number of works. Bulk: add/remove a topic, pin, copy as `[[links]]`.
- **Era view**: the same list as a timeline, a bar per life on a shared axis of years, so contemporaries line up (Blavatsky and Nietzsche; Steiner overlapping both). Tap a bar to open the person.
- **Topic page**: a **People** section next to Resources, Notes, Journal, Paths, Habits and Recipes, shown when not empty like Habits and Recipes: people in the topic, by era, with their own and work-derived topics marked.
- **Graph**: a `person` kind with its own colour in "Colour by kind" and its own switch; an edge from a person to each work, so a person sits in the middle of their books.
- **Search (⌘K)**: people by name and alias, ranked above other documents on a name match, with life years in the subtitle.
- **Capture and the Library**: the Author field suggests existing people as you type; the Library's author sort groups works by person when matched.

### Claude profiles (on request only)
- **Write a profile with Claude** on an author with no person page, or on an empty person page: a request through the vault Action like `/ask` (`.hub/requests/person-<id>.json`), answered by **Opus** in the deep-dive format (who they were, ideas, practice, books, a comparison table, for and against, an empty "My take", sources), linked to the vault's existing resources and topics. It writes `People/<Name>.md` with `born`, `died`, `aliases`, `role` and `topics` filled in.
- **Never automatic**: one tap, one request, so no tokens are spent unless I ask. The request states the cost estimate (one Opus answer, about 4–6k tokens out) in the confirm.
- It doesn't add resources for the books it mentions; the Sources list stays text, with **Save** links next to titles that aren't in the Library yet (a resource with the person as author, status saved).

### Migration
- Move the six notes from `Notes/` to `People/`, adding `born`, `died`, `aliases` and `role` by hand. Links keep working (`[[Rudolf Steiner]]` resolves by name). Done in one vault commit, with my OK, once milestone 39 is deployed.

**Decided 2026-11-28**: build all of it; the Claude profile is offered on empty person pages too, not only on authors without a page.

### Milestones (39–43)
39. **The person kind**: `People/` and `person` in `kindOf`, `born`/`died`/`aliases`/`role` parsed, aliases resolving `[[links]]` (and in the link autocomplete), the person page header, the matcher from author names to people with tests (accents, multiple authors, ambiguous aliases), Works / About / Mentioned in on the person page. Then the six notes are moved in the vault.
40. **Author links and adding people**: authors linked on resource rows and pages, Add person, the Author field's suggestions in Capture and the resource sheet, `people:` on resources (a picker in the resource sheet).
41. **People list and topic section**: `#people` with era/name sort, topic filter, search and bulk; the sidebar link and the Topics page button; the People section on topic pages with work-derived topics.
42. **Era view, graph, search**: the timeline of lives, the `person` kind in the graph with person→work edges, people first in ⌘K.
43. **Claude profiles**: the `person` request in the vault Action (`shared/ask.ts`-style module, the enricher's prompt in the deep-dive format, existing vault titles passed in so it links to them), the button and its confirm, the Save links in Sources.

### Follow-ups
- People in the journal: a person mentioned in a day's entry shows on their page under Mentioned in (already true through backlinks), and an "On this day" line for birthdays of people in the vault.
- Relations between people ("teacher of", "influenced by") as a `## Connections` list of `[[links]]` with a label, drawn as labelled edges in the graph.
- Quotes: highlights from a person's works gathered on their page.

## 13. Finance (Finance Path moving in; planned and built 2026-11-28)

Finance Path becomes a **Finance** section of the hub, like Training: overview and net worth, cash flow, investments and loans, the projection, all of it. Unlike Training, **its data doesn't move**: it stays in its own encrypted gist, in the same file and format, and never goes into the vault (it's plain Markdown that Obsidian reads and the enricher sends to Claude). The hub becomes one more device on that gist.

**Decided 2026-11-28**: its own encrypted gist with its own settings (token and passphrase pasted there); amounts on Home **hidden until tapped**; Finance asks for a **short PIN**; the name is Finance, at `#finance`.

### The data
- **The gist**: `finance-path.json`, the same `Envelope` (AES-256-GCM, PBKDF2-SHA256 600k) and the same merge (newer `updatedAt` per item), so Finance Path and the hub can run side by side on it while I try it. No import step, no switch-over of the data.
- **Nothing in the vault**: no file, no search index, no `/ask`, graph or flashcards. The vault only learns that the Home card and the sidebar group exist (`.hub/settings.json`'s layout).
- **On the device, encrypted** (Finance Path keeps a plain copy; the hub doesn't): the state in localStorage `knowledgePath.finance.data`, sealed with a random key of this device's. That key, the gist token and the sync key are kept together in `knowledgePath.finance.lock`, sealed with a key from the PIN (PBKDF2). After the PIN they're in memory only, until Finance locks.

### The PIN
- 4 to 8 digits, chosen when Finance is set up on a device (each device its own). It's asked when the app opens and after 5 minutes in the background; Lock in Finance's bar locks at once. While locked Finance doesn't sync (it can't read its own data), and the next unlock catches up.
- 10 wrong PINs in a row and the device forgets Finance (the sealed data and keys); the gist and the passphrase bring it back. A device that never synced loses its data that way, so the PIN screen says how many tries are left.
- What it protects: someone with the unlocked iPhone or Mac in hand, and the device copy is never readable as it lies in storage. What it doesn't: a short PIN can be tried offline by someone who copies the browser's storage (every 4-digit PIN at 600k rounds each is minutes to hours of work, so use 6 or more digits for more). The gist itself is still protected by the long passphrase.
- Forgot the PIN: "Forget Finance on this device" and set it up again with the passphrase.

### Finance settings (`#finance/settings`)
- **PIN**: change it.
- **Sync**: the gist token (classic, `gist` scope), per device, pasted, or "Use Training's gist token" (`knowledgePath.watchGist`), or "Use Finance Path's from this browser" (same origin: `financePath.gist` gives the token *and* the unlocked key, so no passphrase; Home Screen apps have their own storage, so on the iPhone it's paste and type). Then the passphrase: unlock, change, disconnect.
- Display currency, the dollar rate (ECB, by itself), inflation and the range, prime history (on the loans), the encrypted backup (export, import merges), remove the examples.
- Setting Finance up in a browser where Finance Path has data offers to bring that data in at once (it syncs anyway, this is just faster).

### Screens
- **Routes**: `#finance` (Overview), `#finance/cashflow`, `#finance/investments[/<source id> | /loan/<id>]`, `#finance/projection[/<source id>]`, `#finance/settings`.
- **Sidebar** from 768 px: a Finance group (Overview, Cash flow, Investments, Projection, Finance settings), folding like Training's.
- **iPhone**: through its Home card, like Training; a row of Finance links under the top bar.
- **Finance's bar**: its own sync pill (the hub's pill is the vault's) and Lock.
- **Home card "Finance"** (`finance` in `HOME_CARDS`): Net worth, this month's in and out, the next payment, as •••• until tapped (the PIN first if locked), hidden again on leaving Home or locking. Hidden and dragged like the other cards.
- The hub's accent (Graphite now), Finance's green gone; chart series stay `--s1…--s8`, a source keeps its colour slot.

### How the code comes in
- `src/finance/` (Finance Path's views, components, lib, state), a lazy chunk prefetched by `main.tsx` so it opens offline. Its own `ui.tsx` and sheets; CSS scoped under `.fin`; the hub's toast. Finance Path's theme and style pickers go (the hub has its own).
- `src/finance/state/lock.ts` (the PIN, the sealed keys, auto-lock), the store reading and writing the sealed copy, the sync taking its token and key from the lock instead of `financePath.gist`.
- Tests in Vitest: the compound and loan checks (from Finance Path's `scripts/`), the merge, the lock (seal, wrong PIN, tries, change PIN, forget), the store's sealed copy.

### Milestones (44–47)
44. **Finance in the hub**: `src/finance/`, the routes, the sidebar group, the iPhone links, `.fin` styles; the PIN set up and asked, the sealed device copy; local only.
45. **Sync and settings**: the gist from Finance settings (token shortcuts, passphrase, change, disconnect), the backup, Finance Path's data from the same browser; checked against a stubbed gist, then the real one with both apps open.
46. **Home card**: amounts hidden until tapped, the PIN from the card.
47. **Retire Finance Path**, after a while of real use: a last release with "Moved to Knowledge Hub" that stops writing (so an old Home Screen copy can't keep syncing), then archive the repo and take down its Pages; its CLAUDE.md sections come here.

Status 2026-11-28: 44–46 built. Checked: 309 tests (the math from Finance Path's scripts, the PIN, the sealed copy, a fake gist with the hub and Finance Path on one file, a lock in the middle of a sync, the takeover from Finance Path's connection); every Finance page, the setup and PIN screens, Finance settings and the Home card looked at on the iPhone and Mac widths, light and dark. Since checked on the real devices (2026-12-06). 47 waits for a while of real use.

47 done 2026-11-28 (at my request): Finance Path's last release (finance-path 05d8733: "Moved to Knowledge Hub", sends a device's last changes to the gist once, then never writes; a backup for a device that never synced), then its Pages taken down and the repo archived. Its CLAUDE.md sections are in this CLAUDE.md ("Finance inside").

## 14. Anime (planned and built 2026-11-29, removed 2026-12-23: §49)

The shows I want to watch, the ones I'm watching and the ones I've watched, in **one note**, like the shopping list: `Anime.md` at the vault's top, readable and editable in Obsidian as plain Markdown, which the app shows as a page of covers with progress. AniList fills in the details.

### The note
```
## Watching
- [Frieren: Beyond Journey's End](https://anilist.co/anime/154587) · 14/28
- [Dandadan](https://anilist.co/anime/171018) · 3/12 — the dub is better

## Want to watch
- [Vinland Saga](https://anilist.co/anime/101348)
- Mushishi

## Watched
- [Cowboy Bebop](https://anilist.co/anime/1) · 26/26 · ★ 9 · 2026-11-20
```
- **Three sections**, `## Watching`, `## Want to watch`, `## Watched`, in that order; one list line per show. Watched is newest first; the others in my order (dragged in the app, or moved by hand).
- **A line**: the title, as a link to its AniList page when it's known (the link is how the app finds the show's id; a line without one is a show typed by hand, no details), then `·`-separated parts in any order: `14/28` episodes watched (`14/?` while the total isn't known), `★ 9` my rating out of 10 (AniList's and MAL's scale), `2026-11-20` the day I finished it; anything after ` — ` is my note. The parser is lenient (Obsidian edits, a missing part, a Hebrew or Japanese title); the app writes them in this order.
- Other headings and text in the note are kept as they are and shown under the lists. `Anime.md` is a note in every other way (search, backlinks, tags), not in the Inbox (like `Shopping list.md`). A show that deserves more than a line gets its own note, linked from the line's note part (`— [[Frieren]]`).
- **Not in the note**: the cover, synopsis, genres, studio, episode total and airing schedule. They come from AniList and are kept per device (IndexedDB meta `anime`, refreshed after 12 h for a show still airing, a week for the rest), so the note stays clean and nothing about them needs syncing. The episode total is written into the line (`14/28`) so Obsidian shows it too.
- **Two devices**: the note syncs like any other. Two devices changing the same show's line before syncing (a +1 on each) would be a conflict copy, so `merge3` gets an anime rule like the habit logs': the same show changed on both sides keeps the higher episode count and the later rating, date and note.

### AniList
- Its public GraphQL API (`graphql.anilist.co`): no key, no account, works from the browser. What it sees: the titles I search for and the ids of my shows. Nothing else leaves the app.
- **Adding** searches as I type (title in English, romaji or Japanese; each result with cover, year, format (TV, movie, OVA) and episode count); picking one adds its line. Not found: add the typed title as is.
- **Titles**: English when AniList has one, else romaji; a choice on the page (English / Romaji / Native) for new lines, per device. The title in the line is just a label and can be edited.
- At most one request a second, shows fetched 50 at a time (`id_in`), well under AniList's 90 a minute.

### Screens
- **`#anime`** (`views/Anime.tsx`): the sidebar's More section (Anime) and a Home card for the iPhone, like Recipes. Three tabs, Watching · Want to watch · Watched, with counts.
  - **Watching**: a card per show: cover, title, a progress bar `14 / 28`, a big **+1** button, and from AniList's schedule "Ep 15 in 2 days" or "2 new episodes" (aired but not watched yet). +1 on the last episode asks: move to Watched (today's date, a rating, a note), with Undo.
  - **Want to watch**: a grid of covers in my order (drag to reorder, the first ones are "next"); **Start** moves a show to Watching at 0.
  - **Watched**: a list by date: cover, title, ★ rating, when; sort by date or rating.
  - **+ Add** (the AniList search), **Edit as text** (the note in the editor, like the shopping list), Import (below).
- **A show's sheet** (tap a card): cover, synopsis, genres, studio, season, format, episodes and length, AniList's score; my status (three buttons), episodes (a stepper), rating, the date finished, my note; Open on AniList; Make a note (a note named after the show, linked from the line); Remove (with Undo).
- **Home card "Watching"** (`anime` in `HOME_CARDS`, after Recipes, hidden and ordered like the others): each show I'm watching with a small cover, `14 / 28`, +1, and the next episode's day; new episodes first. Empty: a link to add a show.
- **Import** (on the Anime page, once or again later; never removes anything, and skips shows already in the note):
  - **AniList username**: the public list (`MediaListCollection`): Current and Repeating → Watching, Planning → Want to watch, Completed → Watched (with score, progress, the finish date), Paused → Watching, Dropped → left out (a switch to bring them into Watched).
  - **MyAnimeList export** (the XML file from MAL's export page): the same mapping by `my_status`; MAL ids turned into AniList ids (`idMal_in`, 50 at a time); a show AniList doesn't know comes in as a plain title.
  - A preview first ("42 to Watched, 6 to Watching, 18 to Want to watch, 3 already here"), then one write with Undo.

### Code
- `shared/anime.ts` (DOM- and Node-free; tests in `tests/anime.test.ts`): parse the note into sections and shows (`parseAnime`), write a show's line (`showLine`), add, move between sections, set episodes / rating / date / note, reorder, `mergeAnimeLines` for the sync, MAL XML → shows.
- `src/lib/anilist.ts`: search, by ids, a user's list, by MAL ids; the per-device cache.
- `src/state/anime.ts`: the actions (each with Undo, through `writeFile`), `useAnime` (the note parsed, with AniList's details joined in).
- `views/Anime.tsx`, `components/AnimeSheet.tsx` (the show's sheet and the add search), `components/AnimeCard.tsx` (the Home card), the route `#anime`, the sidebar link.

### Milestones (48–51)
48. **The note and the page**: `shared/anime.ts` with tests (lines in every form, Hebrew titles, unknown sections kept, the merge rule in `merge3`), `#anime` with the three tabs from the note alone (no covers yet), +1, move between sections, the show's sheet without AniList details, Edit as text, the sidebar link.
49. **AniList**: the add search, covers and details, the per-device cache, the airing schedule ("Ep 15 in 2 days", "2 new episodes"), totals written into lines, the title choice.
50. **Home card**: Watching on Home with +1 and the next episode.
51. **Import**: AniList username and the MAL XML file, the preview, one write with Undo.

Status 2026-11-29: 48 built (the note's format, the merge, the page and the sheets). 49 built (AniList: search, covers and details, the airing line, totals; queries checked against the live API). 50 built (the Home card). 51 built (import from an AniList username or a MAL export, with a preview and Undo). Since checked on the real devices (2026-12-06).

### Follow-ups
- Manga in the same way (`Manga.md`, chapters instead of episodes; AniList has manga too).
- Rewatches (a `×2` part on a Watched line).

## 15. Nutrition (planned and built 2026-11-29, removed 2026-12-25: §59)

Log what I eat, a whole meal or a part of one ("100 g tofu"), and see what it adds up to: calories and protein against my target, and every vitamin and mineral against the recommended daily intake. The log is plain Markdown, one note per day, **locked** (encrypted like locked notes).

The user chose: own day notes (not the journal, not app data), locked, supplements counted through the Supplements habit, Claude only on request for vague meals, called from the device with a Claude key kept on the device (not through the vault Action), protein 1.2 g/kg.

### The day note
`Nutrition/2026/2026-11-29.md` (a new kind `food`, like `journal`: a dated name, so locking doesn't rename it):
```
---
private: true
---
## Breakfast
- 100 g tofu
- 2 eggs
- 1 slice whole wheat bread
- 1 tbsp olive oil

## Lunch
- 1 serving [[Shakshuka]]
- 150 g cucumber

## Snacks
- 30 g almonds
```
- **A line** is an amount, a unit and a food, read with the recipes' `parseIngredient` (so "1½ cups", "200 גרם", "שתי ביצים" all work); `[[Recipe]]` is a recipe (below). Headings are meals (Breakfast, Lunch, Dinner, Snacks by default; any heading works, Hebrew too). Anything else in the note (a line of text, how I felt) is kept and shown as a note.
- **Locked from creation**: a day note is made `private: true` with the passphrase, never synced in the clear (no passphrase on a device → it asks for one first, as a new locked note does). Its nutrients are worked out on the device from the opened text. The file name shows which days were logged, nothing else.
- Obsidian: plain Markdown with Meld Encrypt; without it, an encrypted block.
- Two devices adding to the same day merge like any note (`merge3` on the opened text).

### Which food a line means
- **The food database** is USDA's **SR Legacy** (FoodData Central's final release, April 2018, ~7,800 foods, public domain), with its full nutrient profile per 100 g and its portions ("1 large egg" = 50 g, "1 slice" = 28 g). `scripts/make-foods.ts` turns the download into a compact `public/foods/foods-v1.json` (the nutrients below, the portions, a short name; est. ~2 MB, ~500 KB compressed), loaded on first use and kept for offline. Nothing is sent anywhere to look a food up.
- **Hebrew**: SR Legacy is English only, and Israel's Tzameret database couldn't be confirmed as downloadable. So the ~500 most eaten foods get Hebrew names (written once in a session, a table in the repo, no tokens at runtime).
- **My names**: the first time a name is used ("tofu", "טופו", "my bread"), the app shows the best matches and I pick one; the pick is remembered in `.hub/nutrition/foods.json` (`{ "tofu": "fdc:172475" }`, one a line so devices merge), so the line stays "100 g tofu" and never needs an id. A line can be re-pointed later (tap → Change food).
- **My own foods**: a product's label typed in once (per 100 g: kcal, protein, fat, carbs, fiber, sugar, sodium, and any vitamins on the label), kept in the same file; e.g. a Tnuva cottage cheese or a protein powder.
- **Amounts**: grams and ml directly; cups and spoons through the food's portions (else the recipes' `PER_CUP`); a count ("2 eggs", "1 pita") through the food's unit portion. A line it can't weigh is shown with a "how much is that?" prompt (grams), remembered for that food.

### Recipes as meals
- `1 serving [[Shakshuka]]` counts a recipe's ingredients divided by its `servings`; the recipe's ingredients are matched the same way (and remembered in `foods.json`).
- The recipe page gets a **Nutrition per serving** card (kcal, protein, the top vitamins and minerals), with "Log a serving" for today.
- A meal I eat often (the morning shake) is just a recipe with `servings: 1`. No separate "saved meals".

### Targets
- **About me** is `Nutrition/Me.md` (locked too): sex, year of birth, weight, protein per kg (default 1.2 g/kg, the user's choice; the RDA is 0.8), calories (optional, no default). Edited through a sheet.
- **Vitamins and minerals**: the National Academies' DRIs by sex and age band (RDA, else AI) and the tolerable upper limit (UL), a table in `shared/dri.ts` (written by hand from their summary tables, with tests on a few known values).
- **Nutrients shown**: energy, protein, fat (saturated), carbs, fiber, sugars; vitamins A (RAE), C, D, E, K, B1, B2, B3, B5, B6, folate (DFE), B12, choline; calcium, iron, magnesium, phosphorus, potassium, sodium, zinc, copper, manganese, selenium; omega-3 (ALA, EPA + DHA). Not in SR Legacy: iodine and biotin (shown as "not tracked").

### Supplements (through the habit)
- `Nutrition/Me.md` has a `## Supplements` list, one line per supplement with what a dose holds (`- Vitamin D3 · 1 capsule: vitamin D 50 µg`, `- Magnesium glycinate · 2 capsules: magnesium 200 mg`).
- A day the **Supplements** habit is ticked counts them, shown as their own group ("Supplements", from the habit), not written into the day note. Which habit is chosen in the sheet.
- Past days are counted with today's list (a `since:` per line is a follow-up if the stack changes often).

### Screens
- **`#nutrition`** (`views/Nutrition.tsx`): the sidebar's More (Nutrition) and a Home card for the iPhone, like Recipes. A day at a time (‹ date ›, Today):
  - **Top**: protein, a bar to the target (`92 / 120 g`); calories; carbs, fat, fiber.
  - **Meals**: each heading with its lines, each line with its grams, kcal and protein; **+ Add** per meal.
  - **Vitamins and minerals**: a bar each, % of the target, sorted with the lowest first; a swatch beside the name marks low (< 50%), getting there, met, over the UL. Tap one → which foods gave it ("Magnesium 68%: almonds 24%, tofu 18%, …").
  - **Day / 7 days**: the 7-day average (vitamins and minerals are better judged over a week); days with nothing logged don't count.
- **Add** (a sheet): type one line or several ("100 g tofu, 2 eggs"); each is matched as you type, with the pick list when it's new; recent and frequent foods as chips; recipes; "Add my own food". On the iPhone: a big text field and the chips, no forms.
- **A food** (a sheet from a line): per 100 g and per this amount, every nutrient with its %; Change food; edit the amount.
- **Home card** "Nutrition" (`nutrition` in `HOME_CARDS`): today's protein bar and calories, and "Low this week: vitamin D, potassium". Amounts shown plainly (not hidden like Finance's).

### Claude for a vague meal (on request)
- "Estimate with Claude" in the Add sheet: "a plate of hummus at a restaurant with a pita" → lines like `250 g hummus`, `1 pita`, which I check and edit before they're added.
- **Straight from the device**, not through the vault Action: a Claude API key kept on this device (Nutrition settings, localStorage `knowledgePath.claudeKey`, never in the vault; the browser call needs Anthropic's `anthropic-dangerous-direct-browser-access` header). Only that meal's text is sent, to Anthropic alone: nothing about it reaches GitHub, so locking holds. Claude Haiku with structured output (lines in the day note's form); a second or two, under a cent.
- No key on a device: the button says where to add one.

### Code
- `shared/nutrition.ts` (DOM- and Node-free; tests in `tests/nutrition.test.ts`): parse a day note (meals, lines, other text), a line → amount in grams (`parseIngredient` + portions), totals per meal / day / week, a recipe's nutrition per serving, `Me.md` (profile, supplements).
- `shared/dri.ts`: the DRI and UL tables, `targetsFor(profile)`.
- `src/state/nutrition.ts`: the food list (lazy, cached), `foods.json` (names and my foods), actions (add lines, change food, with Undo), `useDay(date)`, `useWeek(date)`.
- `scripts/make-foods.ts` (run once, output committed; needs the SR Legacy JSON download), the Hebrew names table.
- `views/Nutrition.tsx`, `components/nutrition/` (Add sheet, food sheet, nutrient bars, Home card), the route, the sidebar link, `kindOf` → `food` for `Nutrition/YYYY/YYYY-MM-DD.md` and `Nutrition/Me.md`.

### Milestones (52–57)
52. **Food data and targets**: `make-foods.ts` and `foods-v1.json`, `shared/dri.ts` with tests, the Hebrew names for common foods.
53. **The day note**: the `food` kind (locked from creation, dated names kept), `shared/nutrition.ts` with tests (lines in every form, Hebrew, counts and portions, totals), `foods.json` (names → foods, my own foods), `Nutrition/Me.md`.
54. **The page**: `#nutrition` with the day, meals, the Add sheet (matching, the pick list, recent foods), the vitamins and minerals vs targets, tap for the foods behind a nutrient, Day / 7 days, the sidebar link.
55. **Recipes**: a serving of a recipe as a line, the recipe page's Nutrition card and "Log a serving", my own foods from a label.
56. **Supplements and Home**: the supplements list in Me.md counted on the habit's ticked days; the Home card.
57. **Claude estimate**: the per-device key (settings), the Estimate button, the call with structured output, check-then-add.

Status 2026-11-29: 52 built (`shared/nutrients.ts`, `public/foods/foods-v1.json` from SR Legacy: 7,283 foods, 1.8 MB, ~550 KB compressed; `shared/food-names.ts`: 354 common foods with Hebrew names, fewer than the ~500 planned, more can be added any time; `shared/dri.ts` with tests). 53–57 built the same day: the day notes (locked, kept out of backlinks, tags, search and the graph), lines read and weighed, names remembered in foods.json (merged name by name), Me.md; the page (day and 7 days, meals, vitamins and minerals with what they came from), the sheets; recipes per serving (card, Log a serving, match ingredients); supplements via the habit; Home's card; Claude's estimate from the device (Claude Haiku 5.5, key in localStorage). Checked in headless Chrome (iPhone and Mac widths, light and dark). Since checked on the real devices (2026-12-06). Sodium shows against its limit, never as "low".

Status 2026-11-30: **looking up a product** (asked for: not typing a label by hand). The My food sheet starts with a lookup: **Open Food Facts** by name (Hebrew or English, `search.openfoodfacts.org`) or barcode (`world.openfoodfacts.org/api/v2/product/<code>`), free, no key, CORS open; a result's whole label (its `nutriments`, not the estimates from ingredients) fills the form, a serving and the package as "one weighs" chips. Without it, from the device with its own key (never the vault): **a photo of the label** read by Claude (resized to 2000 px as JPEG on the device, so no location goes; structured output), or Claude **finds it on the web** (web search + fetch, at most 4 searches, $0.01 each, counted in the device's spend; Haiku gets the plain search). The model is Vault & settings → Claude → Food lookup (Sonnet by default). Everything fills the form to check, with where it's from (kept as the food's `from`) and a warning when the calories don't fit the macros. From the Add sheet the sheet goes back to it with a line for the new food. Since checked on the real devices, with the real APIs and a real Claude call (2026-12-06).

Status 2026-11-30: a line's sheet has an **Amount** field (− / +, ½× 2× 3×, 100 / 200 / 300 g for grams), so changing 100 g tofu to 300 g needn't mean retyping the line; `lineWithAmount` rewrites only the amount (tests in tests/nutrition.test.ts). An edit there or in As written is saved when the sheet closes too (before, only when the field lost focus).

### Follow-ups
- Barcode scanning through Open Food Facts (mostly macros; Israeli products are partly there).
- A `since:` date per supplement line, for a changing stack.
- Weight over time; meals from a photo (Claude vision, on request).

## 16. Ideas from Recall and similar apps (planned 2026-11-30; 58–62 and 65 built; 64, 66, 70–72 dropped 2026-12-16)

What Recall (recall.it), Readwise Reader and NotebookLM have that the hub doesn't, checked against their sites and changelogs on 2026-11-30. The user asked to plan all of it except search by meaning (Anthropic has no embeddings API; Ask below covers most of the need) and an MCP server for the vault (Claude reaches the vault through GitHub already). The hub already has what Recall still lists as "coming next" (an RSS feed) or doesn't have (highlights, study paths and roadmaps, Explore, the journal, Obsidian files, offline, locked notes).

**How Claude is reached here** (same as today, one rule for every milestone below): a call from **the device** when it has a Claude key (`knowledgePath.claudeKey`, the one Nutrition's estimate uses; it moves from Nutrition settings to Vault & settings → Claude, so every feature finds it), answered in seconds; else a **request through the vault's Action** (`.hub/requests/<kind>-<id>.json`, like `/ask` and Explore), answered in about a minute. Locked notes and food days are never sent through the Action; from the device only when I turn it on for that question. **Nothing from rsarchive.org goes to Claude** (its robots.txt), so no explain, cards, quiz or Ask over its chapters. Prices are 2026-11 list prices: Haiku 5.5 $0.10 / $0.50 per million tokens in / out, Sonnet 5.5 $2 / $10, Opus 5.5 $4 / $20.

### 1. Listen (read aloud)
- A **Listen** button on the article reader, a book chapter, a note and a saved link's summary: the browser's own speech (`speechSynthesis`), so it's free, works offline and sends nothing anywhere.
- One paragraph at a time, the one being read marked and kept in view; play / pause, back / forward a paragraph, speed (0.8–2×), the voice per language (English and Hebrew: each paragraph's language is decided by its own text, as the editor does already), all per device (`knowledgePath.listen`). Where I stopped is kept per file per device, like the PDF reader's place.
- A small dock (like the timer dock) while it plays, so I can move around the app.
- Known limit: iOS stops web speech when the screen locks or the app goes to the background; the dock says so the first time.

### 2. Unlinked mentions and related items (no Claude)
- **Unlinked mentions**: on every page with a Linked from card, a second list, **Mentioned in**: notes, journal entries and saved links' notes that name this page's title or one of its aliases without linking it (whole words, case and Hebrew vowel marks ignored, not inside code, links or frontmatter). **Link** on a row rewrites the first mention in that file as `[[Title]]` (`[[Title|as written]]` when the case or form differs); **Link all** does the lot with one Undo. Titles shorter than 4 letters, and words that are also common ones (a short list, English and Hebrew), only count when they're capitalised as in the title. Saved article text (`.hub/articles/`) is shown apart as **Mentioned in saved articles** (read only: those files aren't mine to edit).
- **The other direction, while writing**: the note page's More → **Find links in this note** lists the other pages' titles this note names without linking, each with Link.
- **Related**: a card on notes, saved links and people, up to 8 items scored by what they share: links in common (both link to, or are linked from, the same pages), topics, tags, author, and MiniSearch's score for this page's title and headings. Each row says why ("2 links in common · Stoicism"). Not shown when nothing scores.
- Built as `shared/mentions.ts` (DOM- and Node-free, tests): one matcher over all titles and aliases, rebuilt with the index (only changed files re-scanned).

### 3. Explain a passage
- Selecting text in the article reader, a PDF or a note's reading view offers **Explain** beside Highlight (the held selection the readers already use). A small sheet asks Claude about the passage with the page's title and the paragraphs around it: **Explain**, **Define** (a word or a name), **Context** (who, when, what it answers), or my own question. Not on rsarchive.org chapters.
- The answer shows in the sheet with **Keep**: it goes into the page's notes as a callout under the quote (`> [!info] Claude: <question>`), or with the highlight as its comment when I highlight it too.
- Claude Haiku 5.5 from the device (well under a cent); without a key, through the Action, the sheet waiting like `/ask` does.

### 4. Ask the vault (chat with citations)
- **Ask** (sidebar, Home's search field, ⌘K's "Ask Claude: …" row, `#ask`): a question about everything I've collected and written. Claude answers from the vault only, unless I tick **Also the web** (Claude's web search tool, then sources marked as web).
- **How it finds things**: Claude gets tools that run on the device: `search` (the MiniSearch index, returning snippets, filters by topic, kind, tag, date), `read` (a file, or one section of a long one, with its headings), `topic` (a topic's items) and `backlinks`. It searches as many times as it needs (a limit of ~10 calls), and the results go back as `search_result` blocks with citations on, so the answer cites the exact passages. Each citation shows as a numbered chip; a tap opens the page at that passage (the `?find=` the search already uses).
- **What it sees**: notes, the journal, saved links (my notes, highlights, the summary, the saved article text), people, paths, recipes, book chapters (not rsarchive's). Not food days, Finance or Training's data. Locked notes only when I tick **Include locked notes** for that question (device only; the Action never sees them).
- **Model**: Opus 5.5 at effort medium from the device, streamed; a question reading ~30k tokens costs about $0.15. Shown under each answer (tokens and cost) and added to the month's Claude spend in Vault & settings. Without a key, the question goes through the Action: one request, answered by the same loop run there against the vault checkout (slower, no streaming).
- **Conversations**: follow-up questions keep the thread. Threads stay on the device (IndexedDB), last 50, never in the vault, unless I keep one: **Save as note** writes `Notes/Asked/<question>.md` (the question, the answer, its sources as `[[links]]`, `created`, the topics the sources share), **Add to note** puts it into a note I pick (like `/ask`'s callout). The note is then searchable and in the graph like any other.
- **Suggested questions** under the field: from what I opened or saved this week ("What do my notes say about …?"), no Claude needed to make them.
- `/ask` in a note stays as it is (one note); a ✦ **Ask about this topic** on topic pages opens Ask with the topic filter set.

### 5. YouTube transcripts
- **YouTube**: the enricher reads a video's captions (the page's caption tracks: the video's own language, else the automatic ones) into `.hub/articles/<name>.md` with a `[mm:ss]` mark at each paragraph, so the saved link has a reader, highlights, Find, Listen and Ask like an article. GitHub's runners are often refused by YouTube ("confirm you're not a bot"); when that happens the link says **No transcript** with two ways to bring it in from where I watch: the bookmarklet on a YouTube page sends the captions (it runs on youtube.com, so it can read them), and the iOS Shortcut does the same from Safari's share sheet ("Run JavaScript on Web Page").
- **Summaries with times**: a video's summary has its main points with their times; a time is a button that plays the video there (`VideoCard` already starts at a time). A highlight from the transcript keeps its time the same way (`[[…#t=754|12:34]]`-style comment, opening the video there).
- **Longer text for videos**: Claude gets up to 60k characters of a transcript (an hour's talk) instead of 12k; on Haiku 5.5 that's still under half a cent.

### 6. Cards Claude writes (quiz)
- **Make cards** on a saved link (from its saved text, transcript or PDF text), a book chapter (not rsarchive's), a note, or a whole study path stage: Claude proposes 5–15 cards, **question and answer** or **cloze** (a sentence with ==the key words== hidden), each with where it's from. I tick which to keep and can edit each before saving (like a roadmap's draft).
- Kept cards live in the page itself, Obsidian-style, so they stay plain Markdown: a `## Cards` section with `Question?::Answer` lines (the Obsidian Spaced Repetition plugin's format) and cloze lines as they are. `shared/cards.ts` learns them: each card's key is a hash of its question (as a highlight's key is of its text), its schedule is in `.hub/cards.json` like the others, and #review mixes them in with highlight cards. Cards I write by hand in that section count too.
- **Type the answer** (optional per review session): for Q&A cards, I type, then see the answer and grade myself; no Claude needed for grading.
- Claude Haiku 5.5 for most; Opus 5.5 when I pick "Harder questions". About a cent for a long article on Haiku.
- Multiple choice and matching (Recall's other quiz types) are a follow-up.

### 8. "What do I have?" while browsing
- A second bookmarklet, **⌕ Knowledge Hub**, beside the save one: on any page it opens the app's small window at `#lookup?url=&title=&text=` showing: whether I've saved this page (the URL normalised: no tracking parameters, `www`, `m.`), what else I have from this site and this author, my people and topics named in its title, and related items (MiniSearch on the title and the selected text, then the same scoring as Related). Save it from there if it's new. No Claude, nothing leaves the device.
- On the iPhone and iPad, the same from Safari's share sheet through a second Shortcut (opens the installed app at `#lookup`).

### 9. More to save: images, EPUBs
- **Images** (milestone 68): the + sheet takes a photo or screenshot (a page of a book, a slide, a tweet's screenshot, a whiteboard). It's made smaller on the device (longest side 2000 px, JPEG ~85%, usually 200–600 KB) and goes to `Images/` in the vault through the contents API like a PDF; a saved link of type `image` is its page (`image: "[[Images/x.jpg]]"`): the picture, its text and a short description, topics, notes. The text and description come from Claude Haiku 5.5's vision (device key, else the Action), on request or automatically per the summaries setting; Hebrew and handwriting included. The text is searchable and can be highlighted like an article's. **`![[x.jpg]]` embeds show inline** in every note (the §5 follow-up), loaded from the device's copy, else the vault.
- **EPUB books** (69): the + sheet takes an EPUB (DRM-free only; Apple Books and Kindle purchases won't open, and it says so). It's read on the device (the zip's spine, in order) into chapter notes in `Books/<Title>/`, the same kind and page as rsarchive books (chapter reader, highlights to the book's saved link, Listen, Find, cards, Ask), with a saved link of type `book` as its home. Only the text: the EPUB file stays on this device (IndexedDB), never in the vault; images inside it are dropped (a follow-up could keep small ones in `Images/`).

### Code (where things go)
- `shared/mentions.ts` (mentions, related scoring), `shared/transcripts.ts` (caption tracks → paragraphs with times; DOM- and Node-free with tests on real sample files), `shared/cards.ts` gains `## Cards` lines.
- `src/lib/claude.ts`: the device client every feature uses (the key, the SDK loaded on first use, typed errors, the cost of each call into a per-device tally that Vault & settings adds to the Action's), moved out of `components/nutrition/estimate.tsx`.
- `src/state/ask.ts` grows into Ask's loop and tools; `views/Ask.tsx`; `components/ExplainSheet.tsx`, `components/Listen.tsx` (+ dock), `components/CardDraft.tsx`, `views/Lookup.tsx`.
- Enricher: `enricher/transcripts.ts` (YouTube captions), request kinds `explain`, `vaultask`, `cards`, `ocr`.

### Milestones (58–72)
58. **Listen**: read aloud on the reader, chapters, notes and summaries; the dock; voices and speed per device.
59. **Mentions and Related**: `shared/mentions.ts`, Mentioned in (+ Link, Link all), Find links in this note, the Related card.
60. **Claude on the device for everything + Explain**: `src/lib/claude.ts` and the key in Vault & settings; Explain / Define / Context on a selection, Keep.
61. **Ask the vault**: `#ask`, the tool loop with `search` / `read` / `topic` / `backlinks`, citations that open the passage, streaming, cost per answer, the Action fallback.
62. **Ask, part 2**: threads on the device, Save as note / Add to note, suggested questions, Also the web, Include locked notes, Ask about this topic.
63. **YouTube transcripts**: captions into the reader with times, the bookmarklet and Shortcut fallback, summaries with times that play the video there, highlights with times.
65. **Claude's cards**: Make cards (draft, tick, edit), `## Cards` in the page, review with highlight cards, Type the answer.
67. **What do I have?**: the lookup bookmarklet and `#lookup`, the iOS Shortcut.
68. **Images**: `Images/`, the image page, OCR and description, inline `![[…]]` images everywhere.
69. **EPUBs**: read on the device into `Books/`, the file kept on the device only.

Status 2026-11-30: 58 built (Listen: the button on the article reader, chapters, notes, journal entries, people and summaries; the dock; speed and voices in the Aa panel). Checked in headless Chrome with a stand-in speech engine (order, languages, code skipped, place kept, speed, the dock at phone and desktop widths, light and dark). Since checked on the real devices (2026-12-06).

Status 2026-11-30: 59 built (Unlinked mentions with Link and Link all, In saved articles, Related, Find links in this note). Changed from the plan while building: the card is called **Unlinked mentions** (people already have a "Mentioned in" for links), and a one-word Latin name ("Control", "Stoicism") counts only with the title's capitals, since lowercase it's usually the plain word. Checked: tests, and in headless Chrome at phone and desktop widths, light and dark (linking one, Link all with Undo, the sheet). Since checked on the real devices (2026-12-06).

Status 2026-11-30: 60 built (one Claude key per device for every feature, in Vault & settings → Claude on this device with this month's spend; Explain / Define / Context / Ask on a selection in the article reader, notes, journal entries, people and PDFs; Keep in notes, Highlight with this; through the vault's Action without a key). Not on rsarchive.org text, so not on today's book chapters. Checked: tests, the enricher typechecks, and in headless Chrome with a stand-in for Anthropic's streaming API (the request sent, the streamed answer, Keep, the spend) and the vault route (the request written, the answer shown, the request removed, Highlight with this). Since checked on the real devices (2026-12-06).

Change 2026-11-30 (asked by the user): **Explain only from the device**. No key here: the sheet says so and offers to add one; the vault route (`.hub/requests/explain-*.json`, the enricher's `explain()`) is gone, and the enricher removes any request of that kind left over. Same day, **a recipe from Claude** (not in the list above; asked by the user): Recipes → Ask Claude, the empty Recipes page, and + → Recipe → "Ask Claude for a recipe…" open a sheet (`components/RecipeAskSheet.tsx`): what I have or want, servings (Any / 1 / 2 / 4 / 6), "Only what I listed, plus pantry basics"; Claude Sonnet 5.5 from the device's key only (never the vault), structured output, streamed so the dish's name shows while it's written; a preview, then Save the recipe (opened, with Undo), Another idea (asks for something different from the ones so far) or Change what I asked. The recipe names in the vault go along as a hint of taste. Checked: tests, headless Chrome at phone and desktop widths, light and dark, with a stand-in for Anthropic's streaming API. Since checked on the real devices (2026-12-06). Then (asked by the user) Explain moved to **Sonnet**, and Vault & settings → Claude on this device got a **model choice per feature** (Explain, Recipes, Meal estimate: Haiku / Sonnet / Opus; per device, like the key; defaults Sonnet, Sonnet, Haiku). Then the choice was made one for all devices (`claudeModels` in `.hub/settings.json`), and Hebrew recipes were fixed: ingredients, steps (the number on the right), cook mode's step and Markdown lists now take their direction explicitly. Then Vault & settings became a list of groups, each its own page (Vault & sync, Claude, Appearance, Home, Checklists, Save from other apps, Backup & more), and the sidebar no longer jumps away behind an open sheet (Training's CSS set `overflow: hidden` on the page).

Change 2026-12-11 (asked by the user): the selection button is labelled **Claude** (was Explain), and the sheet (titled Claude) no longer asks by itself: nothing goes to Claude until Explain, Define, Context or Ask is picked.

Change 2026-12-11 (asked by the user): **a topic's Timeline and live preview** (§5's follow-ups). *Timeline*: a new frontmatter field `period:` on saved links, notes and topics, the years a page is about (not `year:`, when it was published): `1789–1799`, `27 BC–476`, `427–347 BC`, `5th century BC`, `5th–3rd century BC`, `1960s`, `1800s`, `c. 1450`, `1948–present`, a bare year (written as a number); read by `periodOf` in `shared/periods.ts`. Every topic page has a Timeline tab: saved links, notes, study paths and recipes by their period, people by their lives (a switch), subtopics with a period as bands, on the People timeline's axis (`axisOf`, the bars now `components/Timeline.tsx` for both); what has no period is listed under it, each opening the Period sheet (also More → Period… on saved links, notes and topics, and a line under the title). Chose a field over deriving the period from the subtopic (coarse) and over Claude filling it in (not asked for). *Live preview*: `components/editor/livePreview.ts`, decorations only, Markdown's marks hidden off the lines the selection is on (all of them while the editor isn't focused); the Aa panel's Editor switch (Live preview / Markdown, per device, default Live preview). ⌘-click opens a link; a tap on a task box ticks it without moving the cursor (stopped at `touchstart`, before iOS places the caret). Embeds, images, tables, footnotes and tags stay as written. Checked: tests (`tests/periods.test.ts`), the UI audit on iPhone, iPad and Mac (new screens `topic-timeline`, `sh-period`, `link-period`, `edit-live`: the marks hidden, a box ticked by a tap). Tried on the devices 2026-12-16.

Status 2026-12-03: 61 and 62 built (asked by the user). `#ask` (the sidebar, the ✦ in the phone's top bar, ⌘K's last row "Ask Claude: …" or ⌘↩, and ✦ on a topic page for that topic): Claude calls `search` (MiniSearch, plus saved links' summaries and article text, with kind / topic / tag / date filters), `read` (a file or one section), `topic` and `backlinks`; results go back as `search_result` blocks, so the answer cites passages, shown as numbered chips that open the page at the passage (`?find=`) and a Sources list with the quotes. Streamed, with the steps shown, model and cost under each answer. Changed from the plan: **no Action fallback** (the user's rule: Claude features only from the device's key), and **the model is chosen in Vault & settings → Claude** ("Ask the vault", Sonnet 5.5 by default). Part 2: follow-ups in a thread (earlier answers go back compact, with their sources), the last 50 threads on the device (IndexedDB; a thread that read locked notes is never kept, and stays locked), Save as note (`Notes/Asked/<question>.md`, tag `asked`: a `[!question]` callout, the answer with footnotes `[^n]: [[link]]: “quote”`, the topics its sources share; locked if it cites a locked note), Add to note (a `[!info] Claude: …` callout with its footnotes, renamed if the note has its own; with Undo), suggested questions from the week's pages, Also the web (web search, the 2026 tool on Sonnet / Opus), Include locked notes. Checked: tests (`tests/vaultask.test.ts`, the citation chip in `tests/markdown.test.ts`), typecheck and build. Since checked on the real devices (2026-12-06).

Status 2026-12-03: 65 built (asked by the user). More → **Make flashcards with Claude…** on saved links (not rsarchive.org's), notes, journal days, people and study paths (a stage at a time, picked in the sheet, the current one first; its steps' linked pages go along shortened); a draft of 5–15 Q&A and cloze cards (Haiku 5.5 by default, the model chosen in Vault & settings → Claude as "Flashcards"; **Harder questions** uses Opus 5.5), each ticked and editable with the passage it rests on; Add writes them into the page's `## Cards` (before `## Highlights`) and they join #review with the highlight cards. Cards written there by hand count with no opt-in; removing one in #review takes its line out of the page (Undo). A roadmap's `## Cards` and `## Highlights` aren't stages. **Type the answer** is a switch on #review for the session. Not built: a book chapter's cards (today's chapters are all rsarchive.org's), cards from a PDF's text. Checked: tests (`tests/cards.test.ts`, `tests/cardmaker.test.ts`, the stage rule in `tests/vault.test.ts`), typecheck and build. Since checked on the real devices (2026-12-06).

### Open questions (to answer before the milestone)
- 61: answered: Sonnet 5.5 by default, changeable in Vault & settings → Claude (Haiku / Sonnet / Opus).
- 62: answered: `Notes/Asked/`.
- 68: images in the vault (≤ ~600 KB each after shrinking) are fine, or keep them device-only like big PDFs?

### Follow-ups
- Multiple-choice and matching quiz cards.
- ~~Apple Books highlights (a Mac script).~~ Built in §38 (the Mac app reads them).
- EPUB images kept in `Images/`.

## 17. Reminders by push (planned 2026-12-02, built 2026-12-03)

Notifications on the iPhone, the iPad and the Mac when the app is closed: a fast reaching its length, a habit not done by a chosen time, flashcards due, a cook or sit timer ending. Since iOS 16.4 a web app added to the Home Screen can get Web Push (lock screen, Notification Centre, a badge on the icon), and Safari's Dock web apps and Chrome on the Mac can too. What a web app **can't** do is set an alarm on the phone: every notification has to be sent from outside at its time, and the app is static pages on GitHub Pages. So a small **Cloudflare Worker** (free plan) holds the schedule and sends each notification on time. The user chose this over the vault's Actions on a schedule, which are often 10–30 minutes late or skipped. This takes over reminders from the Mac app plan (§7, milestone 22); the Mac app, if built, is left with quick capture.

### How it fits together
- **The app works out the reminders; the Worker only sends them.** `shared/reminders.ts` (DOM- and Node-free, tests) turns the index into the reminders coming up in the next **14 days** (decided 2026-12-03; was 7): `{ id, at (epoch ms), kind, title, body, open (a route) }`. It already has everything needed (habits, `started:` / `length:`, cards' FSRS `due`, the timers in localStorage), so none of that logic is copied into the Worker.
- **The Worker never sees what a reminder says.** Web Push payloads are encrypted for one device (RFC 8291, `aes128gcm`, with the device's `p256dh` / `auth` keys from its subscription). The app does that encryption itself, on the device, for every device that wants the reminder (WebCrypto: ECDH P-256, HKDF, AES-GCM; `shared/webpush.ts`). The Worker stores sealed blobs and sends them as they are. It knows only when to send, to which device, and a hashed id (no habit names in ids). Apple, Google and Mozilla only pass the sealed payload along. Same rule as Finance and locked notes: personal data leaves the device encrypted.
- **One Worker for all my apps** (decided 2026-12-02: Piano Path and Language Path will use it too). It lives in **its own private repo, `itzik-a/push-worker`** (TypeScript, `wrangler`), not in this one. Each app has **its own Durable Object** (`idFromName("knowledge-path")`, `"piano-path"`, `"language-path"`) and **its own API key** (a Worker secret per app), so the apps' devices and reminders never mix and a leaked key reaches one app only. One VAPID key pair serves them all. On the free plan this is far inside the limits: 100,000 requests and 100,000 rows written a day, against a few hundred sends a day for all three apps with four devices each. Each Durable Object (SQLite storage, the only kind on the free plan) has two tables: `devices` (id, name, endpoint, p256dh, auth, kinds wanted, added) and `reminders` (id, device, at, hash, sealed payload, urgency). It sets its **alarm** to the earliest `at`, so each reminder goes out within a second or two of its time with no per-minute polling. It sends with **VAPID** (an ES256 JWT signed with the private key kept as a Worker secret, `TTL`, `Urgency: high` for timers), deletes what it sent, and drops a device whose endpoint answers 404 / 410 (it signs up again the next time it opens). Fallback if the Durable Object alarm doesn't fit the free plan: D1 + a cron trigger every minute (a minute late at most).
- **Its API** (`https://push-worker.<account>.workers.dev/<app>/…`, here `/knowledge-path/…`), CORS only for `https://itzik-a.github.io` (all three apps' origin), every call with `Authorization: Bearer <that app's key>`:
  - `GET /vapid`: the public key, for subscribing.
  - `PUT /devices/<id>` / `DELETE /devices/<id>` / `GET /devices`: sign a device up (or change its name and kinds) / remove it / list them (with their `p256dh` / `auth`, so any device can seal for the others).
  - `GET /reminders`: ids, times, devices and hashes only (no payloads), so the app can see what's already there.
  - `POST /reminders`: `{ add: [...], remove: [ids] }`, a diff, so an unchanged schedule writes nothing.
  - `POST /test`: send now (or in a minute) to one device.
- **Keeping the schedule current**: after every sync that changed a habit or `.hub/cards.json`, after a local change to one (a tick, a fast started or ended, a review), and when the app opens, the device recomputes the list. It compares hashes of the plain text per device with `GET /reminders`, then seals and sends only the difference. Ticking a habit before 20:30 removes that day's reminder at once; offline, it's removed on the next connection (so a habit ticked offline may still remind). A device kept closed for two weeks stops getting new days after 14 days. Whichever device ran last wins; they all have the same vault after a sync, so they agree.
- **Per device**: the Worker address and key are entered once on each device (Vault & settings → Reminders, like the Claude key; localStorage, never the vault). What each device gets is chosen on that device (stored with its record on the Worker). What a habit reminds about is synced (`remind:` in the habit file, as §7 suggested).
- **The service worker** (`public/sw.js`): `push` shows the notification (title, body, `tag` = the reminder id so a repeat replaces it, the badge count when there is one); `notificationclick` focuses the open app or opens it at `open` (`#doc/Habits/…`, `#review`, cook mode). iOS revokes a subscription that receives pushes without showing a notification, so **every push shows one**, even when the app is open (cancelling a reminder when it already rang in the app avoids most doubles). The payload is in Safari's **Declarative Web Push** format (iOS / macOS 18.4+: the system can show it even if the service worker doesn't run), and the service worker reads the same JSON for Chrome.
- **What iPhone allows**: only the Home Screen app (not a Safari tab), notifications turned on with a tap in the app (Apple requires a tap), no action buttons ("Done" isn't possible: a tap opens the habit). Focus modes and Notification settings apply as for any app.

### Reminder kinds (each switched on per device)
- **Fasts**: a timed habit with `started:` and `length:` gets "16 h fast reached" at the end, and "Halfway" if I want it. Moving `started:` moves it; ending or discarding the fast cancels it. Sent to every device that has Fasts on.
- **Habits**: an optional `remind: "20:30"` on the habit (a time field on the habit page, written to the frontmatter; Obsidian shows it as a text property). A reminder each day it's **still due**: daily habits when today isn't logged; N/week ones when this week hasn't reached N and today isn't logged; never for "whenever" habits or archived ones. "Meditation · not done yet today", tap → the habit.
- **Flashcards**: once a day at a time I choose (default 09:00), when cards will be due by then: "12 cards to review", tap → #review. The count comes from the cards' `due` times as they stand now; a review session recomputes it. The app icon's badge shows the same number (`navigator.setAppBadge` in the app, `app_badge` in the push).
- **Timers** (only a sit since 2026-12-24, §51): a cook timer (`src/lib/timers.ts`) or a sit (`src/state/sit.ts`) running while the app is closed or the phone is locked rings by push at its end, on **this device only** (a timer is per device already). Pausing, stopping or ending it in the app cancels it. These go `Urgency: high`.

### Settings: Vault & settings → Reminders
- **Connect**: Worker address + key (a "Paste setup" that takes both from one line copied on another device), checked with `GET /vapid`.
- **Turn on for this device** (asks for permission from that tap, subscribes with the VAPID key, signs up with a name: "iPhone", "iPad", "Mac Safari"). Shows whether it's on, the browser's permission, and **Send a test** (now / in 1 minute, so I can lock the phone).
- The kinds, with the flashcard time and "Halfway" for fasts.
- **Coming up**: the next reminders the Worker holds for this device (times and titles; titles from this device's own list, since the Worker can't read them), to check what will come.
- **Other devices**: the list, Remove on each. **Turn off on this device**.
- In a Home Screen app the settings say whether this is a Safari tab (where iOS won't allow push) and how to add it to the Home Screen.

### Setting it up (once, by the user)
1. A free Cloudflare account; `npx wrangler login` on the Mac (opens the browser).
2. In `push-worker`: `npm run keys` makes the VAPID key pair (once, for every app) and `npm run add-app -- knowledge-path` makes that app's API key; both are stored as Worker secrets (`wrangler secret put`), and the app's key is shown once to paste into the app.
3. `npm run deploy` (`wrangler deploy`). Later changes deploy the same way, by hand: a Cloudflare token isn't kept in GitHub.

### Milestones
73. **The Worker**: the `itzik-a/push-worker` repo (private, made with my OK; wrangler config, the apps list, the Durable Object, the alarm, VAPID signing, sending, dropping dead devices, the API with a key per app and CORS), `keys` / `add-app` / `deploy`, tests with Cloudflare's Vitest pool (a stand-in push service: the right headers, a 410 drops the device, the alarm moves to the next reminder, one app's key can't reach another app). Check on the free plan that Durable Object alarms are allowed; if not, D1 + cron.
74. **Turning it on**: `shared/webpush.ts` (written to be copied as is into the other apps, like the template's shared files; sealing, tested by opening the sealed payload again with a test key pair, and against the `web-push` package's output in tests only), `src/lib/push.ts` (subscribe, sign up, the setup line), the Reminders settings page, `sw.js` `push` + `notificationclick`, Send a test. Then **on the real iPhone**: the user installs, turns it on, locks the phone, gets the test (I can't check this one myself).
75. **The schedule + fasts and timers**: `shared/reminders.ts` with tests (ids, 7-day window, time zones and the change to summer time), the diff upload and when it runs, Fasts (+ Halfway), cook and sit timers on this device, Coming up.
76. **Habits and flashcards**: the `remind:` field and its time picker on the habit page, the "still due" rule, flashcards at a time with the count, the app badge.
77. **Finishing**: a device signing up again after iOS dropped it, removing a device, the Worker down or offline (a quiet line in settings, nothing breaks), CLAUDE.md, README setup notes, §7 updated (milestone 22 replaced by this).

Status 2026-12-02: 73 built in `~/Documents/Projects/push-worker` (its own repo; README has the API and setup). One Durable Object per app with its alarm on the earliest reminder; VAPID (ES256, one hour, `sub` = `https://itzik-a.github.io/`, so no email address goes to the push services); retries after 30 s, 1, 2, 4 minutes; endpoints only at Apple, Google, Mozilla and Microsoft push hosts; 20 devices and 5000 reminders per app; `POST /test` gives back the push service's answer, so the settings can show why a device gets nothing. Durable Object alarms are on the free plan (checked in Cloudflare's docs), so the D1 + cron fallback isn't needed. Checked: 25 tests in workerd with a stand-in push service (headers, the JWT verified against the public key, payloads sent as they came, 410 drops the device, retries and giving up, too-late reminders not sent, batches past 40, one app's key refused by another, limits, bad input); `wrangler deploy --dry-run` bundles it (23 KB). Since deployed to Cloudflare and checked with a real Apple endpoint (2026-12-06).

Status 2026-12-03: 74–77 built (app commits 072b1e7 and the finishing one; the Worker's repo made on GitHub, private). `shared/webpush.ts` seals with WebCrypto (RFC 8291) and is checked both ways against the reference implementation (`http_ece`, which `web-push` uses). `shared/reminders.ts` works out fasts (+ halfway), habits with `remind:` (written quoted, `"20:30"`, so YAML 1.1 readers don't take it as a number), flashcards at the synced time with the count (and the badge), and this device's cook and sit timers, 14 days ahead in local time. `src/state/reminders.ts` keeps the Worker in step: it waits for the session's first sync, computes every signed-up device's list (timers only its own), ids and content as HMACs keyed with the app's key (so the Worker can't guess a habit from its name), seals what's new for each device and sends the difference; another device's timer reminders and ones already due are never removed; a device the Worker dropped signs up again on its own when permission is still granted, else the settings offer "Turn on again". Checked: 31 new tests (sealing, the schedule across the change to summer time, the upload against a stand-in Worker: per-device sealing, nothing sent for an unchanged schedule, a tick removing one day, a fast moving and ending, timers, flashcards, signing up again); the Reminders page at iPhone and desktop widths, light and dark. The Worker is deployed on Cloudflare and reminders were checked on the real iPhone (2026-12-06). A known double: a timer ending while the app is open rings in the app and also arrives as a notification (iOS needs every push shown).

### Decided 2026-12-03 (the open questions)
- The schedule reaches **14 days** ahead (not 7), so a device left closed for a while keeps reminding for two weeks.
- Cook and sit timers ring **only on the device that started them**.
- Flashcards: the time of day and the least number of cards worth a reminder are **settings** (Vault & settings → Reminders; 09:00 and 1 to start). They're one choice for all devices (`reminders` in `.hub/settings.json`), since any device works out the others' reminders; whether a device gets them at all is its own switch.
- The badge on the app icon is **cards due**.
- **Changed 2026-12-12**: no flashcard reminders and no badge at all (the user: seeing the count inside the app is enough; a "1" on the icon looked like an unread notification). The `cards` and `badge` kinds are gone (`load()` in `src/lib/push.ts` drops them from a device that had them), already-scheduled `c.` pushes are removed by the next sync, and the app clears the icon's badge whenever it opens. `reminders: { cardsAt, cardsMin }` in `.hub/settings.json` is left alone and unread.
- Staying a web app (not Tauri on the iPhone), so this is how reminders reach every device.

### Later
- "Done" as a notification button on the Mac in Chrome (iOS and Safari don't have buttons).

## 18. Paper and a better Pencil (planned and built 2026-12-02)

Two things for the drawing sheet: **paper** behind a sketch (lined for writing, a grid for maths, dots), the way Notability and GoodNotes have it, and writing with the Pencil that feels as **precise** as those apps. The user asked for all of it ("build it all").

### Paper
- In the file: `data-paper="lined|grid|dots"` and `data-gap="<units>"` on the `<svg>` (both optional; no attribute = plain, so every old sketch reads as before), and one `<defs><pattern>` + `<rect>` line drawn with `<line>` / `<circle>` (never `<path>`, which `parseSketch` reads as strokes). Obsidian shows the paper too: grey `#8E8E93` at low opacity, readable on light and dark. In the app (the sheet and inline embeds) a CSS class colours it from a token (`--paper-line`), so it follows the theme.
- Spacing in page units (1000 across): lined 28 / 34 / 42 (narrow, college, wide), grid and dots 20 / 25 / 32.
- A paper button in the sheet's Options group opens Plain / Lined / Grid / Dots + 3 spacings, and **Make this the default** (synced: `sketchPaper` in `.hub/settings.json`, like the accent). A new sketch starts with the default.
- The saved height is rounded to whole rows so the paper never stops mid-row. Two devices changing one sketch: the side that changed the paper wins.

### The Pencil
- **Smoothing**: a One-Euro filter (smooths a lot when the pen moves slowly, hardly at all when fast) instead of the fixed running average; `streamline` 0.5 → 0.25 for the Pencil; the smallest step 3 → 1 unit. Small letters and subscripts keep their corners.
- **Predicted points** (`getPredictedEvents()`, where the browser has it) draw a short tail ahead of the pen each frame; never kept.
- **Long strokes stay fast**: the finished part of the stroke being drawn is frozen into pieces; each frame redraws only the end.
- **Pens**: Ballpoint (near-constant width, the default; better for writing and maths) and Fountain (follows pressure); a pressure curve so light writing isn't hairline; the pressure of the lift (always 0) is ignored. The last tool, colour and size are remembered per device.
- **Pen readings** (a toggle in the sheet's foot): readings a second, whether coalesced and predicted events arrive, and the time to draw a frame, so the iPad's real numbers can be checked.
- **The points are kept** in the file, per stroke: `data-pts` (tenths of a unit and pressure in %, delta-encoded integers), `data-brush`, `data-size`, `data-sim` (pressure simulated: finger or mouse). That makes possible: a **partial eraser** (cuts strokes; a stroke from before has no points, so it goes whole), **recolour and resize a lasso selection** (a corner handle; old strokes scale by their path data), and redrawing strokes if the smoothing changes later.
- **Zoom** 1×–4×: two fingers pinch and pan (on the Mac, the trackpad pinch and ⌘+ / ⌘− / ⌘0). Widths stay in page units, so zooming in writes finer.
- **Gestures**: two-finger tap = undo, three-finger tap = redo.
- **Hover**: on an iPad with Pencil hover (and with a mouse), a ring the size of the nib or the eraser shows where it will land.
- **Shapes**: draw and hold still for half a second → the stroke becomes a straight line, circle, ellipse or rectangle; keep holding and move to adjust the end or the corner. On grid or dot paper the ends snap to the grid.
- **Ruler**: a button shows a ruler on the page; fingers move it (two fingers turn it, snapping to 15°; on the Mac drag it and turn with the scroll wheel). A stroke started along its edge is drawn straight along the edge.

### Not possible on the web
Pencil double-tap and squeeze aren't sent to web pages, and native PencilKit has slightly lower latency. A native iPad wrapper would be the next step if the web version still isn't enough.

### Code
- `shared/sketch.ts`: paper (parse, serialize, markup, `trimmedHeight` by rows), points per stroke (encode / decode, kept by `moveStroke`, `scaleStrokes`), `mergeSketch` keeps paper; tests in `tests/sketch.test.ts`.
- `src/lib/ink.ts` (DOM-free, tests in `tests/ink.test.ts`): brushes and their `perfect-freehand` options, the pressure curve, the One-Euro filter, rendering a stroke from points, cutting strokes for the partial eraser, recognising shapes, snapping to a grid or a ruler's edge.
- `components/SketchSheet.tsx`: the tools, paper picker, zoom and gestures, hover ring, ruler, pen readings.

### Milestones
78. **Paper**: the format and its tests, the picker and the synced default, paper in the sheet and in notes, heights by rows.
79. **Feel**: the One-Euro filter, streamline and step, pressure curve and the lift, Ballpoint / Fountain, predicted points, frozen pieces of long strokes, remembered tools, Pen readings.
80. **Points in the file**: `data-pts` and friends, the partial eraser, recolouring and resizing a selection.
81. **Zoom, gestures, hover**: pinch and pan, the Mac's zoom, two- and three-finger taps, the hover ring.
82. **Shapes and the ruler**: draw-and-hold shapes, grid snapping, the ruler.

Nothing here can be tried on the real iPad from this Mac: the user checks the feel there (Pen readings shows the numbers). Since checked on the real iPad (2026-12-06).

Status 2026-12-02: 78–82 built and deployed, one commit each. Along the way: the outline's path data used SVG `T` commands (as in perfect-freehand's README), which scallop the edge wherever outline points aren't evenly spaced; every curve now names its control point (`Q`), so strokes are smooth (old strokes keep their stored path data until redrawn). Sparse readings are filled in along a Catmull-Rom curve before the outline is drawn. The Pencil's steadiness became a per-device choice (Steady: less / Normal / More) instead of one fixed setting, because the real Pencil's noise can't be measured from the Mac. Checked headless (Chrome, mouse and pen events with pressure, touch events): paper and its default, both pens, pieces freezing on a long stroke, predicted readings, the partial eraser, recolour and resize, saved points, zoom by trackpad / keys / buttons / pinch with the point under the fingers kept, two-finger-tap undo, the hover ring, held circle and line (on the grid), the ruler moved, turned and drawn along. Since checked on the real devices (2026-12-06).

## 19. More drawing tools (planned 2026-12-03)

From the list of tool ideas after §18, the user picked: text boxes, lasso copy / paste / duplicate / rotate, pinned colours, images, Pencil tilt shading, music staff paper (of the paper types), and searchable handwriting ("build 1, 2, 3, 6, 7, 8 (only music staff), 9").

### How
- **Text boxes and images ride on the stroke list.** A text box or an image is a `Stroke` whose `d` is its box (`M x0,y0 L x1,y0 L x1,y1 L x0,y1 Z`), with `text: { body, size, rtl }` or `image: { href }`. So the lasso (select, move, resize, recolour, delete), undo, the merge of two devices and the height trim work on them unchanged. In the file: `<text data-d="…" fill font-size x y>` with a `<tspan>` per line (RTL: `direction="rtl" text-anchor="end"`), and `<image data-d="…" x y width height href="data:image/jpeg;base64,…">`. Images are made small on the device (1600 px, JPEG) and live inside the SVG, so they sync as text like everything else and Obsidian shows them. The eraser leaves images alone (only the lasso deletes one), so writing over a photo and erasing is safe.
- **Text tool**: tap the page to type there (the keyboard, or Scribble with the Pencil); tap a text box to edit it; three sizes, any colour; Hebrew right-aligned.
- **Lasso**: Copy, Paste, Duplicate (bar buttons, ⌘C / ⌘V / ⌘D; the copy stays while the app is open, across sketches) and a rotate handle above the selection (15° steps pull it in). Text boxes and images turn about their centre but stay upright.
- **Pinned colours**: picking a colour offers to pin it (a toast); pinned colours sit after the four fixed ones, synced (`sketchColors` in `.hub/settings.json`, at most 6); tapping a selected pinned colour offers to unpin it.
- **Tilt shading**: the pencil laid on its side (altitude under ~45°, from `altitudeAngle` or `tiltX/tiltY`) draws a wide, soft stroke with a lighter grain (`data-soft`); upright, it writes as before. Pen readings says whether tilt arrives.
- **Music staff paper**: five lines per staff, a staff every 7 line-gaps; narrow / medium / wide line gaps.
- **Searchable handwriting** (Claude from the device with its own key, like the other device features; the model chosen for "Handwriting", Haiku by default): the lasso bar's **To text** turns the selected handwriting into a text box (Undo puts the strokes back); and on Done a sketch is read whole and its text kept in the SVG's `<desc>`, so search finds the note it's in (on by default when there's a key; off in Vault & settings → Claude; never for a sketch in a locked note). *Removed 2026-12-03: not needed; To text stays, and search still finds text boxes.*

### Milestones
83. Music staff paper.
84. Pinned colours.
85. Pencil tilt shading.
86. Text boxes (and the format for non-stroke items).
87. Lasso: copy, paste, duplicate, rotate.
88. Images on the page.
89. Handwriting to text, and sketches in search.

Status 2026-12-03: 83–89 built and deployed, one commit each. Checked headless (Chrome; pen events with pressure and tilt, touch events; a stand-in for Anthropic's API, since there's no key in the session): staff paper, pinning and unpinning colours, shading at 70° tilt, text boxes (typing, editing, Hebrew right-aligned), turn / duplicate / copy / paste, an image added, written over and erased around, To text and a sketch's reading found by search. Found and fixed along the way: right-to-left SVG text anchors at "start" (its right side); React's onChange on a colour input is every drag (one undo step each), so the picker uses the native change event; the selection bar is measured to stay on the page. Since checked on the real devices (2026-12-06).

## 20. Reminders on notes (planned and built 2026-12-03)

My own reminders, not only the app's (§17): a reminder on any note, or a quick one that makes its own note. A tap opens the note, so the details are where the reminder points. Decided with the user: one reminder per note with an optional repeat (daily, weekly, monthly, yearly are enough); quick reminders are notes in the Inbox; a one-time reminder that has rung stays on the note ("Rang …" with **Clear**) until I clear it, so the app never edits a note by itself.

### How
- **In the file** (Obsidian shows and edits it as properties): `remind: 2026-12-08T09:00` (local time, the format `pinned:` and `updated:` use) and an optional `repeat: daily | weekly | monthly | yearly`. On every kind of page except habits (theirs is the daily `remind: "20:30"` of §17) and the app's own files. Setting or clearing a reminder doesn't change the note's `updated:` (like pinning).
- **Repeats** count from the first time: weekly on the same weekday, monthly on the same day of the month (the last day in a shorter month: the 31st → 30 April, 28/29 February), yearly the same (29 February → 28 in other years).
- **The schedule** (`shared/reminders.ts`, kind `notes`, a switch per device, on by default; devices signed up before it get it switched on once): each time in the next 14 days, `n|<path>|<time>`, titled with the note's title and its first line as the text; a locked note's says only "A locked note" (every device must work out the same text, and some don't have the passphrase). Sent for up to 12 hours late (the phone was off).
- **On a page**: **Remind me…** in the More menu (notes, saved links, journal, study paths, people, recipes, topics) opens a sheet: quick picks (Later today, This evening, Tomorrow morning, Next Monday), a date, a time, the repeat, and Remove. A line under the title shows 🔔 the next time (and the repeat), or **Rang** with the time and **Clear** once a one-time reminder has passed; tapping the line opens the sheet.
- **New reminder** in the + sheet: a title, a time, a repeat; makes `Notes/<title>.md` with no topic, so it waits in the Inbox like any new note.
- **Reminders page** (`#reminders`, in the sidebar's More and from Vault & settings → Reminders): every note reminder, upcoming in time order, then the ones that rang and wait to be cleared. **Home** gets a Reminders card (the next 7 days and any waiting to be cleared; hidden when there are none; movable and hideable like the others).

### Milestones
90. The format and the schedule: `remind` / `repeat` read into the index, repeats (month ends, leap years, summer time), the `notes` kind (switched on once for devices already signed up), quoting and not touching `updated:`, tests.
91. Setting one: the Remind me sheet, the line under the title (next time / Rang · Clear), Remind me… in every page's More menu, New reminder (a note in the Inbox).
92. Seeing them: the Reminders page, the sidebar link, the Home card; FEATURES.md, CLAUDE.md, README.

Status 2026-12-03: 90–92 built, one commit each. Checked: 19 new tests (reading `remind` / `repeat`, repeats across summer time, month ends and 29 February, the 14-day window long after the first time, the picker's quick picks and refusing a passed one-time time, the `notes` kind switched on once, a note reminder sealed for the devices that have it and gone when cleared, setting one not touching `updated:`); headless Chrome at phone and desktop widths, light and dark: + → Reminder, the line under the title, the sheet, the Reminders page and the Home card with one rung and two coming up. Since checked on the real devices (2026-12-06). The menu item is on topics too (the topic's own note), and on book chapters as a button when there's none yet.

## 21. Claude only from the device (planned 2026-12-03)

Since §16 every new Claude feature asks Claude from the device with its own key (src/lib/claude.ts), never through the vault's Action. Four older ones still went through the Action and its `ANTHROPIC_API_KEY` secret: /ask in a note, person profiles, Explore, and link summaries (plus the recipe reader for pages without recipe data, and the feed's scoring and summaries). Decided with the user: move what I ask for to the device, keep link summaries **on request only**, run the feed **without Claude** and only when I tap Run now. Then the Action never calls Claude and the secret can go.

The Action itself stays: it still reads saved pages, recipes, rsarchive.org books and EPUBs, and the feed's sources, because a browser can't fetch other sites (CORS). Moving that too would need a fetching proxy (e.g. a route on the push Worker); not in this plan.

### How
- **The same pattern for each**: the device's key, a model per feature in Vault & settings → Claude (the same on every device), each call's cost in this device's tally. Nothing is written to `.hub/requests/` any more for these; the answer is written into the vault directly when it arrives. Locked notes are never sent.
- **Long answers** (a profile, Explore: Opus, a few minutes) run as a job outside the page (`src/state/claudeJobs.ts`), so I can leave the page and come back; the page shows "Claude is writing… N words" with Stop. If the app closes before it's done, nothing is written and it can be asked again.
- **/ask in a note** (default Sonnet; it was Opus): the sheet shows the answer as it streams, then puts the `> [!info] Claude: …` callout where the cursor was (else at the end), with Undo.
- **Profiles** (default Opus) and **Explore** (default Opus): the same prompts and context as the enricher's (moved to `shared/`), the same results (the profile in the note, `.hub/explore/<topic>.json`).
- **Link summaries** (default Haiku): only on request (Summarise on a saved link); the "every new link" setting goes. Claude reads the article text the Action saved (`.hub/articles/`), else the title and description, at most 12,000 characters; it writes the summary, `summarized:`, and suggested topics when the link has none. Not rsarchive.org links.
- **Recipes from a page without recipe data** (default Haiku): the Action saves the page's text for the recipe (`article:`) and marks it "no recipe data on the page"; the recipe page offers **Read it with Claude**, which fills in the recipe as written.
- **The feed without Claude**: a run turns each new item into an entry: its headline, the feed's own excerpt as the line under it, the feed topics from its source's hints, the same article from two sources as one entry, near-identical headlines joined. No scores, thresholds, "Top" sort, filtered list or costs; feed topics now only group sources. Only Run now: automatic runs (the schedule workflow, reading passes) are removed. Old entries with Claude summaries still show as they were.
- **The enricher** loses Claude altogether (`enricher/claude.ts`, the ask / person / explore requests, the summary step, the cost in its status); the workflows lose the secret. The user removes `ANTHROPIC_API_KEY` from the vault's secrets.

### Milestones
93. /ask in a note from the device.
94. Person profiles from the device (with the job runner).
95. Explore from the device.
96. Link summaries on request from the device; the "every new link" setting removed.
97. Recipes from a page without recipe data: the page text saved by the Action, Read it with Claude on the device.
98. The feed without Claude, Run now only.
99. The enricher and workflows without Claude; the vault's workflows updated; FEATURES.md, CLAUDE.md, README.

Status 2026-12-03: 93–99 built, one commit each. Models per feature (Vault & settings → Claude): Ask about a note Sonnet (it was Opus through the Action), People's profiles Opus, Explore a topic Opus, Link summaries Haiku, Recipe from a page Haiku. Checked: typecheck and the tests (the prompts and what they send: a locked note or person never in a context, the cuts; the plain feed's topics, joined headlines, excerpts, Hebrew); a collector run against the seed sources made 39 plain entries. Since checked on the real devices (2026-12-06). Then, with the user's OK, removed the code nothing used any more: `enricher/claude.ts`, `feed/claude.ts`, `feed/extract.ts` (only the summaries used it), `src/views/FeedAuto.tsx`, the schedule helpers in `shared/feed.ts` and `readVaultText` / `setWorkflowFile` in sync.ts. The user removes the vault's `ANTHROPIC_API_KEY` secret.

## 22. Market values in Finance (planned and built 2026-12-05)

Finance knew an investment's value only from balances copied off statements. Now an investment can get **today's value from the market**:

- **Holdings** (brokerage, crypto): what it holds, by ticker and quantity (cost optional, for the gain), plus cash. Value = Σ quantity × price, in the source's currency at the dollar rate. Quantities are kept by hand (changed when buying or selling).
- **A fund it follows** (pension, keren hishtalmut, gemel): the latest balance moved by the fund's change since that balance's date (SPY for an S&P 500 track), and by the dollar's unless the track is currency-hedged. An estimate, shown with "≈", until the next statement.
- **Prices**: everything held is US-listed (the user's answer), so the browser asks directly, with no server: Twelve Data for stocks and funds (free key, 8 requests a minute, 800 a day; it also gives the close on a past date, which the estimate needs), CoinGecko for coins (no key), frankfurter.dev for the rate on a past date. The key is synced in Finance's encrypted gist. Only ticker symbols leave the device; prices are sealed on the device like the rest of Finance and are never synced.
- Net worth, its chart's current month, the Home card and every projection start from today's value; past months stay on balances. A priced holdings value can be saved as today's balance.
- **Average price (2026-12-07, asked by the user)**: a holding's optional cost is now its average price per unit (`avg`), in the currency it trades in (dollars for a US ticker or a coin), as a broker shows it. The Holdings card shows "avg $180.00" under each, the gain in the account's currency and the gain in percent (today's price against the average, so the dollar's move isn't in it), and the total's gain and percent. A holding saved with a cost in all keeps it until edited; the sheet shows it as an average price when the account is in the currency the holding trades in.

## 23. RSUs in Finance (planned and built 2026-12-05)

RSUs are an investment of their own kind, made of **grants**: the company's ticker, the grant date, and the vesting batches (a date and a number of shares). **Decided with the user**: a batch is mine to sell on its vesting date; the grants are under Section 102's capital-gains track; net worth shows both the full value and an after-tax estimate; marking shares of a batch as sold is enough (no proceeds moved anywhere); the dates are pasted from the equity portal, not built from a cliff-and-quarterly schedule.

- **Value**: the vested, unsold shares at today's price (the same Twelve Data prices as holdings) count in net worth; the batches still to vest show beside it at today's price, never in net worth.
- **Tax (an estimate)**: for a sale from 24 months after the grant, the price at grant (the 30 trading days' average before it, from the grant letter) is taxed as income (the user's rate, 47% by default) and the rise above it at the capital-gains rate (25%). No surtax. Before the 24 months the page says a sale is taxed as income. Without the price at grant there's no after-tax figure.
- **Projection**: future vests come in on their dates at today's price, counted with the contributions.

## 24. Selling RSUs, and Finance's cards folded and arranged (planned and built 2026-12-05)

**Asked by the user**: different colours for vested and still-vesting shares; what the RSUs bring if sold now or later, before and after tax, with the tax at each point; Overview's, Investments' and Projection's cards collapsible and re-orderable.

- **Colours**: "Yours now" is always the first chart colour and "Still vesting" the fourth (they had both fallen on the "other" grey for some sources).
- **Sell now or wait** (a card on an RSU investment's page): per grant, a price (today's, or typed to try another), and up to three sales: now (what's vested), on the 102 date (what's vested by then, if the date is ahead) and once the last batch is in (if later still). Each shows the gross, the income tax and capital-gains tax with their rates and bases, the tax in all with its effective rate, and what's left. Before the 102 date all of it is income; from it the price at grant is income and the rise capital gains. Then the shares held now, sold today against on the 102 date. `taxOnSale` and `saleScenarios` in `lib/rsu.ts`.
- **Cards**: `components/FinCards.tsx`. A card's heading folds it (per device, localStorage `knowledgePath.finance.folds`; folded cards show a short count). The order is one choice for all devices, `settings.cards[page]` in the synced gist, set from the page's Arrange sheet (the Home cards' drag list: a handle, ↑ ↓ keys, back to the default). Pages: Overview, Investments (your investments, loans), an investment's page (today's value, sell now or wait, in 10 years, balance history) and Projection (what to project, the chart, how it gets there, by investment, year by year: folded by default). A saved order keeps cards added later at their default place (`orderOf`).

## 25. Locked files (planned and built 2026-12-05)

**Asked by the user**: store PDFs, text and images in the vault, encrypted (rather than in Google Drive).

- **Always encrypted**, wherever they're attached (the user's rule: personal data is encrypted from creation). A file is `Attachments/<12 hex>.enc` in the vault, embedded in its note as `![[Attachments/<12 hex>.enc]]`. Its name, type and bytes are all inside the encryption: the vault shows a random name and a size. Obsidian can't open them (it shows the embed as an unknown file).
- **The files key**: one random AES-256-GCM key for the vault, kept in `.hub/attachments.json` wrapped with the passphrase in the same Meld v3 block as locked notes. Files are encrypted with it, not the passphrase, so a passphrase change re-wraps one key and re-uploads nothing. It's made the first time a file is attached (after a sync, so a key another device made is used). Two devices making one at once each keep theirs: files carry their key's id, and conflict copies of the keys file are read too (and folded into one on the next passphrase change).
- **On the device** the file stays encrypted too (IndexedDB "blobs", like PDFs). It's decrypted in memory to be shown, so forgetting the passphrase locks every file at once.
- **The vault**: binary, outside the text sync, the contents API (its own commit; up to 20 MB, like PDFs). The blob's vault sha is kept, so a copy changed elsewhere is downloaded again.
- **In a note**: a picture shows itself (tap: full screen), a PDF opens in the PDF reader (no highlights or Explain: nothing of a locked file goes into a page or to Claude), text in a viewer, anything else is shared or downloaded. ••• on each: Open, Share/Download a copy, Remove (with Undo). Deleting a note deletes the files only it embeds.
- **Attaching**: the note and journal pages' paperclip (from 768 px; the More menu everywhere), `/file` (also `/attach`, `/pdf`, `/image`), the keyboard bar, and Attach files in the + sheet's Note form (a note with only files is named after the first). No passphrase here yet: the passphrase sheet first.
- **Settings** (Vault & settings → Locked notes): how many files, what's kept here and what waits to go, and files no note embeds any more, to delete (not offered while a locked note here is still sealed, since its embeds can't be seen).
- Code: `shared/attachments.ts` (format, keys file, embeds; tests in `tests/attachments.test.ts`), `src/state/attachments.ts`, `components/Attachments.tsx` (`FileEmbed`, `FileViewer`; sheet `{ kind: "file" }`, and `{ kind: "pdf", file }`), `src/lib/attach.ts` (`attachTo` for the editor), audit screens `note-files`, `note-files-locked`, `sh-file-image`, `sh-file-text`, `sh-file-pdf`, `sh-private-files`.
- **Later, if wanted**: paste or drop a file into the editor. (Locking a saved PDF and searching inside locked PDFs dropped 2026-12-16.)

## 26. The launcher (planned and built 2026-12-07)

**Asked by the user**: quick capture (⌃⌥Space) should also find, open and do things in the hub, like Raycast. **Decided with the user**: the vault plus web search, not a Raycast replacement (no app launching, clipboard history or window management; Raycast and Alfred stay for those); one shortcut, ⌃⌥Space, for everything.

- **One window, a search field first.** ⌃⌥Space opens the launcher (the capture window, still `?capture=mac` and the window label `capture`, so a new page works in an older app build). It looks like Spotlight: no title bar, rounded, in the upper part of the screen the pointer is on. Typing searches; ↑ ↓ choose, ↩ runs, Esc closes, Tab (or "Choose a topic…") opens the old capture form with what's typed or the link.
- **Capture is its first rows**: a link on the clipboard or in the front browser tab → "Save link: <title>" (↩ saves it to the Inbox at once); typed text → "New note", "Add to today's journal", "Add to the shopping list", after what was found.
- **The main window answers**: the launcher holds no vault; it sends the query to the main window (`kp:launch-query`), which builds the rows from its index and its search (`kp:launch-results`) and runs the chosen one (`kp:launch-run` → `kp:launch-done`). The main window stays the one writer.
- **The same rows in the app's ⌘K** (`SearchDialog`), on every device: `src/lib/launch.ts` builds them, so commands and recents come to the iPhone and iPad too. Nothing that needs the Mac (the clipboard, the browser tab) shows there.
- **Rows**: what's found (topics, then MiniSearch's files, as ⌘K had them), commands whose name matches (go to a page; create; do), what's recent first when nothing is typed (per device, `knowledgePath.launchRecent`), then Ask Claude and a web search.
- **Commands**: go to every page (Home, Inbox, Library, Notes, Journal, Topics, Study paths, People, Habits, Recipes, Shopping list, Anime, Nutrition, Flashcards with the number due, Graph, Training, Finance, Reminders, Ask the vault, Settings); create (note, today's journal line, shopping items (commas split), person, reminder, recipe, topic, food, a link from what's typed); do (tick a habit today or log its amount on its page, start or end a fast, +1 on a show I'm watching). Each change keeps its Undo toast in the main window.
- **⌘K on a row** (in the launcher) lists what else it can do: open, open the web page (a saved link), copy as a `[[link]]`, copy the web address, add the clipboard to the end of this note, pin or unpin, ask Claude about it.
- **Web search**: a keyword before the words picks the site (`g` Google, `ddg` DuckDuckGo, `yt` YouTube, `w` Wikipedia, `wh` Hebrew Wikipedia, `m` Google Maps, `gh` GitHub, `t` Google Translate), and a last row searches the default engine (Google unless changed, one choice for all devices in `.hub/settings.json`). It opens in the default browser (in a new tab elsewhere).
- **Links from other apps**: `knowledgehub://` (Tauri's deep-link plugin): `search?q=`, `capture?url=&title=&text=` (the form, filled in), `note?text=`, `journal?text=`, `shop?text=` (filled in and waiting for ↩, since any web page can open such a link; 2026-12-17), `open?path=` or `open?title=`. Raycast or Alfred quicklinks, Shortcuts and scripts can use them.
- **Settings**: Vault & settings → Search & launcher: the default engine, the keywords, and in the Mac app the `knowledgehub://` links with examples.

### Milestones
100. **The launcher**: the window (Rust: no decorations, transparent, placed on the pointer's screen), the search field and rows, recents, the capture rows and Tab to the form, the query and run messages with the main window; ⌘K in the app builds its rows with the same code.
101. **Commands and actions**: go to, create, do; ⌘K's action list on a row; tests for the command matching and the text parsing.
102. **Web search**: keywords, the default engine's row, the setting.
103. **`knowledgehub://` links**, then FEATURES.md, CLAUDE.md, the README and this plan updated; a Mac app build.

### Status 2026-12-07
100–103 built, one commit for 100–101 and one each for 102 and 103. How it fits together is in CLAUDE.md ("The Mac app", the launcher).
- **Checked**: typecheck, the tests (`tests/launch.test.ts`: matching, keywords, verbs, text, recents), the UI audit's new screens (⌘K empty, "buy …", "yt …", the settings page; `search-run` presses ↩ on "buy oat milk, 2 lemons" and finds both on the shopping list), the launcher page in headless Chrome with a stand-in for the Mac app's bridge (light and dark: the rows, ⌘K's actions, the saved line with ⌘Z, the capture form), `cargo check` and `npm run mac:build` (x64 .app and .dmg; its Info.plist registers `knowledgehub`).
- **Works with an older app build**: the page keeps `?capture=mac` and the window label, so the installed app shows the launcher at once after the deploy, in its old window with a title bar; the new build brings the floating panel, the screen the pointer is on, copying through the clipboard plugin and the links.
- **Changes from the plan**: on an empty ⌘K, Today's journal comes first (↩ there would otherwise have ended a running fast); after a site keyword the vault is searched for the words alone and no new note / journal / shopping rows are offered.
- **Fixed after first use (2026-12-07)**: web searches (`g …`, `w …`, the default engine's row) did nothing in the Mac app. The capability had `opener:allow-open-url` with no URL scope, so the opener refused every address and the error was dropped. Now `opener:allow-default-urls` gives it http(s), mailto and tel, and `openWeb` falls back to `window.open` (the new-window handler sends other sites to the browser), which also covers builds from before the fix. Checked by the user.
- **Tried by hand** (2026-12-16): the panel's look and place over other apps, ⌃⌥Space twice to close, ⌘Z after a save, Copy, and the `knowledgehub://` links.

### Not in this plan
- Launching apps, files (Spotlight's `mdfind`), a calculator, clipboard history: Raycast's (the user's choice).
- Pasting into the app in front (a non-activating panel and the Accessibility permission).

## 27. Words: look up, translate, keep as flashcards (planned and built 2026-12-11)

**Asked by the user**: quick capture (the launcher, ⌃⌥Space) should translate and define words, and keep them as flashcards. **Decided with the user**: a note per language holds the cards; one card per word, word → meaning; Wiktionary first (free), with a "More with Claude" button; macOS's own Dictionary not now (native code, private API, a new .dmg).

- **Where**: the launcher on the Mac and ⌘K on every device (the same rows, `src/state/launch.ts`). Web only: no Rust, so a deploy brings it to the Mac app with no new build.
- **How it's asked**: `def kot`, `define kot`, `tr kot` → the word view at once. A language after the word picks it (`def gato pt`, `tr kot polish`). Any one or two words typed without a verb also get a lower row "Look up “kot”". `tr cat pl` / `tr cat to greek` (English → another language) goes to Claude, since Wiktionary's translation tables aren't reliable to read.
- **Wiktionary** (`en.wiktionary.org/api/rest_v1/page/definition/<word>`, no key, CORS open, only the word is sent): every language's entries for the word, glossed in English. The word as typed, then lower case. My languages first (Japanese, Polish, Arabic, Greek, Portuguese, Russian, Spanish, French, Italian, German, Dutch, English; a setting), the rest folded under "Other languages". An inflected form ("kota: genitive of kot") offers the lemma. Results kept in memory for the session.
- **The word view** (`components/WordView.tsx`, in the launcher and in ⌘K): the word, a 🔊 (the browser's own speech in that language: free, offline), each language's entries with part of speech and numbered senses; ↑ ↓ choose a sense, ↩ saves it as a card, Tab edits the card first (front and back), ⌘↩ More with Claude, Esc back to the search. A link to the Wiktionary page (CC BY-SA).
- **More with Claude** (from this device's key only; a new feature "Words" in the model choice, Haiku 5.5 by default, effort low, structured output): the lemma, language, part of speech, gender, a few key forms, the meanings in English and one short example sentence with its translation; for English → X, the translations. Its back of card is richer: `cat · m., pl. koty — Kot śpi. (The cat is sleeping.)`. No key: the view says so and offers to add one.
- **The cards**: `Words/<Language> words.md` (a note, `words: <code>` in its frontmatter so it's found after a rename, `inbox: false`, the topic named after the language or "Languages" when the vault has one), made on the first save. Each word is a `## Cards` line `kot (Polish, noun)::cat` through `addCardsToPage` (a word already there is skipped, so it says "Already a card"). One Undo for the note and the card (⌘Z in the launcher).
- **Reviewing**: `#review?of=<path>` reviews one page's cards; a word note shows "Review N due" and #review offers a page filter when there's more than one source. Word cards get a 🔊 on the question (the page's `words:` gives the language).

### Milestones
104. **Lookup**: `shared/words.ts` (languages and names, `wordQuery` (verbs, a language after the word), reading Wiktionary's JSON into entries (HTML out, "form of" lemmas), the card line) with `tests/words.test.ts`; `src/state/words.ts` (fetch with the fallbacks and the cache, `askWord` with Claude, `saveWordCard`).
105. **The word view** in ⌘K and the launcher: the rows, `WordView`, keys, the launcher's `kp:word` / `kp:word-result` messages to the main window (it looks up and saves, as with rows), speech.
106. **Word notes and review**: the per-language note, `#review?of=`, Review N due on a word note, 🔊 on word cards, the "Words" model and the languages setting (Search & launcher).
107. **Docs and checks**: FEATURES.md, CLAUDE.md, this plan's status; UI audit screens (`sh-search-word`, `word-view`, `word-saved`); deploy.

### Status 2026-12-11
104–107 built, one commit each. How it fits together is in CLAUDE.md ("Words").
- **Checked**: typecheck, the tests (`tests/words.test.ts`: what's typed, Wiktionary's HTML (form-of, ruby, styles, entities), the order of languages, the card lines), the UI audit's new screens on every device and theme (⌘K's "def …" row, the word view, a form-of word, ↩ saving `gato (Portuguese, noun)::cat …` into `Words/Portuguese words.md`, Tab's edit form, a word note with Review, #review?of=, the settings), answered by made-up Wiktionary data; the real API answered for Polish, Greek, Japanese, Arabic and Portuguese words while planning (CORS open).
- **Changes from the plan**: "Review N due" is a line under the word note's title (words, to review, Review); the filtered #review's picker shows whenever cards come from two or more pages; Space says the word in the word view.
- **Changed after first use (2026-12-11)**: Claude is asked only from More with Claude / ⌘↩, never by itself (the user's rule); `tr … to X` shows a hint to ask it, with English's Wiktionary entries first. A launcher window still on older code hands a look-up to ⌘K in the main window. Both Mac windows now move to a new deploy by themselves (`src/lib/update.ts`).
- **Tried by hand** (2026-12-16): the launcher's word view in the Mac app, More with Claude with the real key, Say it on the iPhone, iPad and Mac.

### Not in this plan
- macOS's built-in Dictionary and Apple Translation (both native; Apple Translation has no Greek and only Brazilian Portuguese).
- Sending words to Language Path's deck.

## 28. More from Raycast in the launcher (planned 2026-12-11)

**Asked by the user**: a calculator (with units and currency, the first question), time zones, a fix for text typed in the wrong keyboard layout, a quick expense, a preview pane, Claude on the clipboard and a floating scratch note. This revises §26's "a calculator: Raycast's". **Decided with the user**: the scratch note is one note, `Scratchpad.md`, with its own global shortcut (⌃⌥N, changeable); the clipboard commands use Haiku 5.5 by default (a new feature "Clipboard" in the model choice); a quick expense asks for Finance's PIN in the launcher itself. Launching apps, clipboard history, window management and the emoji picker stay Raycast's.

- **Instant answers** (calculator, units, currency, time zones) are worked out in the window that shows them (the launcher or ⌘K), not the main window: they need no vault. `shared/calc.ts` (DOM- and Node-free): a small parser (no `eval`): + − × ÷ ^ %, parentheses, `x`/`*`, "15% of 340", "340 + 17%", thousands commas, `k`/`m` suffixes, sqrt/round/abs, π; units ("5 km in mi", "350f to c", "2 cups flour in g" through the recipes' `PER_CUP`, "70 kg in lb", "100 km/h in mph", "3 tb in gb"); currency ("100 usd in ils", "₪250 in $", "50 eur", "$12", with ILS as the default other side) at the ECB's daily rates (frankfurter.dev, no key, nothing about me sent; the rates kept a day in localStorage `knowledgePath.rates`, fetched only when a currency is typed). The answer is the top row; ↩ copies the result (the launcher closes), ⌘K offers "Copy 12.5 × 3 = 37.5".
- **Time zones** (`shared/timezones.ts`): cities and short names (NY, LA, SF, London, Tel Aviv / Israel, UTC, PST…) to IANA zones, plus every zone's own city (`Intl.supportedValuesOf`): "time in tokyo", "tokyo time", "3pm ny in tel aviv", "15:00 london to israel". The row shows the time, the day if it differs and the offset from here.
- **The wrong keyboard layout**: Hebrew (SI-1452) ↔ English (QWERTY) by key (`shared/layout.ts`). When the vault has nothing for what's typed but has something for it swapped (or the text can't be English: Latin letters with no vowel in a long word, or `,` `;` `.` `'` inside a word, which are Hebrew letters on the same keys), the rows are found with the swapped text and the first row says "Typed in English: did you mean “שלום”?"; ↩ replaces the field's text.
- **Quick expense**: `spent 45 coffee`, `paid 120 electricity`, `expense $12 lunch`, `₪45 coffee` (`shared/expense.ts`, tested). The row says "Add an expense: ₪45 · coffee"; ↩ opens the expense view (`components/ExpenseView.tsx`, in ⌘K and the launcher): the amount and currency, the note, the date (today; ←/→ a day), the category as chips with a guess (the last expense with the same note, else the category whose name or keywords match, else Other); ↩ adds it through Finance's `addTxn`, with Undo (⌘Z). When Finance is locked the view first asks for the PIN (it goes to the main window, which unlocks Finance; never kept); Finance unlocked this way locks again 5 minutes after the last quick expense unless Finance is on screen. Finance's code is loaded only then (`src/finance/quick.ts`). Not set up: the row says so and opens Finance.
- **Preview pane**: in the launcher (and ⌘K from 900 px wide), the chosen row's page on the right: a note's or journal day's text (rendered, the first ~4,000 characters), a saved link's summary and my notes, a recipe's ingredients, a person's life line and note, a topic's overview; a locked note shows only "Locked". The launcher window gets wider for it (a new Mac build; an older build keeps the narrow window and shows no pane). ⌘P hides or shows it (per device, `knowledgePath.launchPreview`).
- **Claude on the clipboard** (only from these rows, never by itself): "Fix spelling and grammar", "Translate (Hebrew ↔ English)", "Summarise", "Explain", "Ask about the clipboard: …" (what's typed after `clip` / `ask clip`), shown when the launcher opens with text on the clipboard and a row's name matches, or for `clip`; ⌘K shows them too (it reads the clipboard on ↩, inside the tap). The clip view streams the answer (from the main window in the Mac app, which has the key: `kp:clip-ask` → `kp:clip-chunk` / `kp:clip-done`); ↩ copies it, ⌘S saves the clipboard and the answer as a note, ⌘↩ asks again, Esc back. The model for "Clipboard" (Haiku 5.5 by default, effort low), with this device's key only.
- **The floating scratch note** (Mac app): a small window (`scratch`, the site with `?scratch=mac`), always on top, on every Space, resizable, where it was left; ⌃⌥N opens and hides it (a second shortcut, changeable in Vault & settings → Mac app); also the launcher's "Scratchpad" row, the menu bar menu and `knowledgehub://scratch`. It edits `Scratchpad.md` at the vault's top (`inbox: false`; the same note in the app on every device) through the main window (`kp:scratch-load` / `kp:scratch-save`, saved as you type, uploaded when it hides); a change from another device shows when it isn't being typed in. "Save as note" (⌘↩) makes a new note from its text (the first line the title) and empties it, with Undo.

### Milestones
108. **Calculator, units and currency**: `shared/calc.ts` with `tests/calc.test.ts`; `src/lib/rates.ts`; the answer row in ⌘K and the launcher, copying.
109. **Time zones**: `shared/timezones.ts` with tests; the same answer row.
110. **The wrong keyboard layout**: `shared/layout.ts` with tests; the swapped search and its row; `LaunchResult.query`.
111. **Quick expense**: `shared/expense.ts` with tests; `src/finance/quick.ts`; `ExpenseView`; the launcher's messages (`kp:fin-state`, `kp:fin-unlock`, `kp:fin-add`).
112. **Preview pane**: `previewOf`, the pane in the launcher and ⌘K, ⌘P; `kp:launch-preview`; the launcher window wider (Rust).
113. **Claude on the clipboard**: `shared/clip.ts` (the commands and prompts) with tests; `src/state/clip.ts` (streamed); `ClipView`; the "Clipboard" model.
114. **The floating scratch note**: the Rust window and second shortcut, the menu bar item and link; `components/Scratchpad.tsx`; the main window's side; the setting.
115. **Docs and checks**: FEATURES.md, CLAUDE.md, this plan's status, the shortcuts sheet; UI audit screens; `cargo check`, a Mac build; deploy.

### Status 2026-12-11

108–115 built, one commit each. **Changed from the plan while building**: rates are loaded by `src/lib/answers.ts` (no `src/lib/rates.ts`); the wrong-layout row is handled by the views themselves (`layout:<text>` sets the field), so there's no `LaunchResult.query`; the expense messages are one pair, `kp:fin` (op `state` / `unlock` / `add`) and `kp:fin-answer`, not `kp:fin-state` / `kp:fin-unlock` / `kp:fin-add`; the clipboard's are `kp:clip-ask` / `kp:clip-chunk` / `kp:clip-done` / `kp:clip-stop`; the launcher shows the preview from 800 px wide and ⌘K from 1000 px with a mouse or trackpad (not 900). **Checked**: typecheck and the tests (64 files, 661 tests; new: calc 15, time zones 8, layout 5, expense 6, clipboard 6); `cargo check`; the UI audit's new screens in every theme (answers with the rates mocked, the layout row, the clipboard rows, the expense view locked, open and added to Finance, the preview pane on the Mac). The audit found the expense view's foot (its Add button) hidden on touch screens, the chosen category not marked, and ₪ / $ under 44 px: fixed. **Tried on the devices 2026-12-16**: the launcher window, a real Claude answer on the clipboard, a real PIN. **Still to try**: the Scratchpad window, the wider launcher and the second shortcut (they need the new Mac build).

## 29. Google voices for Listen and Say it (planned and built 2026-12-12)

**Asked by the user**: Google's Chirp voices in the hub as in Language Path, **with an on/off switch**. **Decided**: the same engine as Language Path (`src/lib/cloudTts.ts`, ported), the user's own Google Cloud key on each device; off by default, switched on per device; the device's voice whenever it's off or Google fails.

- **Where**: Listen (articles, chapters, notes, journal, people, summaries) and Say it (the word view, word cards in #review). Locked notes and Finance have no Listen, so they're never sent.
- **How**: clips in IndexedDB (a paragraph is paid for once per voice), pieces of ≤ 1200 characters for Google (fewer requests, sentences flow), the next one fetched while one plays; speed changes the playing clip at once.
- **Settings**: Vault & settings → Voices (switch, key, Test, characters sent this month, Clear saved clips, links to the API and pricing); the Aa panel has the switch too and, while on, Google voice pickers for English and Hebrew ("Best" by default).

### Milestones
116. **Google voices**: `src/lib/cloudTts.ts` with `tests/cloudTts.test.ts`; Listen and Say it through it with the fallback; `components/GoogleVoices.tsx`, the Voices settings page, the Aa panel's rows; the audit's mock and screens; docs; deploy.

### Status 2026-12-12
116 built. **Checked**: typecheck, the tests (67 files, 680), the UI audit's `sh-settings-voices` and `aa-google` on the iPhone, iPad and Mac (Google's voice lists mocked; the Aa panel's findings are the ones `aa` already had). **Not checked here** (needs the user): a real key, Chirp's Hebrew voice (Test lists the best voice per language), playing on the iPhone (the first tap unlocks the clip player), the Mac app's launcher Say it.


## 30. Vault & settings, reorganised (planned and built 2026-12-12)

**Asked by the user**: the settings sheet had grown long; a better layout, agreed before changing anything. **Decided with the user** (all four): the Search page's how-to tables move to the Shortcuts sheet; the Claude page's models grouped, one dropdown each, and filling in saved links moves to Vault & sync; the menu in groups with fewer rows; shorter intros with the details folded.

- **The menu**: Connections (Vault & sync, Claude, Voices, Reminders, Mac app), The app (Appearance & notes, which takes in Checklists; Home; Search & launcher), Other (Import, backup & more, which takes in Save from other apps). 11 rows → 9 (8 outside the Mac app). Old section ids still open the right page.
- **Claude**: the model choices under "Choose the model for each feature" (folded; a line says how many differ from the defaults), grouped Reading and asking / Making things / Food / Tools, a dropdown each, "· default X" beside a changed one.
- **Search & launcher**: the web search and the word languages, and "What you can type in Search →", which opens the Shortcuts sheet with that section first (sites' keywords, answers, `def` / `tr`, type-to-add words, the launcher's links in the Mac app).
- **How it works**: `How` in ui.tsx, a folded `<details>`, on Claude, Voices (privacy and cost; getting a key), Reminders and filling in saved links.

### Status 2026-12-12
Built. On the iPhone: Claude 2.4 → ~1 screen (models folded; 2 open), Search & launcher 2.8 → 1, Voices 1.2 → 1. **Checked**: typecheck, the tests (67 files, 680), the UI audit's settings screens on every device (new: `sh-settings-claude-models`, `sh-shortcuts-search`; the pages `notes` and `capture` are gone from the list); the findings left are older ones (the vault page's repo link, the Aa panel's).

## 31. Notes organised like Bear (planned 2026-12-12)

**Asked by the user**: the Notes tab is hard to use: a card per folder (Pinned, Notes, Vault, Paths, Templates, Words…), each with every item, and a lot of scrolling between them. **Decided with the user**: organise it the way Bear does; study paths, templates and the app's own notes (Shopping list, Anime, Scratchpad) go under "Other", out of the main list; build the two columns and the third (the note beside the list on wide screens).

- **Sections and tags** (`shared/notelist.ts`, DOM- and Node-free, tested): the list holds notes and study paths, as before. Sections: **Notes** (everything I write: not Other), **Today** (made or changed today), **Todo** (an unticked `- [ ]` outside code), **Untagged** (no tag), **Locked**, **Other** (study paths, `Templates/`, `Shopping list.md`, `Anime.md`, `Scratchpad.md`). Then **tags as a tree**: `#a/b` sits under `#a`, a tag counts its sub-tags' notes and shows them, pinned tags (`.hub/tags.json`) first with a pin; a parent opens and closes. **Folders** last, folded: for notes filed in folders from Obsidian (Move to folder still works). Counts are of notes in the list, not saved links.
- **The list**: Bear's rows, no cards or folder headings: the title (one line, a pin or lock after it), the date at the right ("11:40", "Tue", "3 Dec", "3 Dec 2025"), two lines of the note's text under it. Pinned notes at the top of whichever section. Sort by Updated, Created or Title. The filter field searches the section's titles and text. Select mode and its bulk menu stay.
- **Per device** (localStorage `knowledgePath.notesView`): the section, the sort, which tags are open, Folders open, whether the list is hidden beside a note.
- **Tabs**: Notes · Journal · Graph. The Tags tab goes (its tags are the tree); `#notes/tags` (the launcher's Tags row) opens Notes with the sections shown; `#tag/<tag>` (everything with a tag, saved links too) stays, its crumb back to Notes.
- **Widths** (the main area, the window less the sidebar): under 700 px (the iPhone, iPad portrait) the list alone, with a section button above it ("≡ Notes ▾") that opens the sections as a sheet; from 700 px the sections are a column on the left.
- **The third column** (from 900 px of main area: the Mac, iPad landscape): a note opens beside the list, like Bear on the Mac. Only kind `note` (Notes, Asked, Words, templates…); journal days, study paths, people and saved links keep their own pages. Below 1180 px the sections column folds into the list's section button, so the note keeps ≥ 580 px.
  - **The address stays `#doc/<path>`**, so links, Back / Forward, ⌘K, Home's pinned notes and the Mac app's `knowledgehub://open` all open the note there, and the list follows. App renders `NotesView` for a `#doc/` note when the split applies, else `DocPage` as now; `main` keeps one React key for the split, so the list isn't rebuilt (or its scroll lost) when another note opens.
  - **Scrolling**: the note column is the page and scrolls with the window, so everything in the note page that works from the window (the floating Done, reading → editing at the same place, folding, Listen, the keyboard bar) is unchanged. The sections and list columns are sticky, the window's height, each scrolling on its own.
  - **In the note column**: the note page as it is, without its Back; Find on page searches only the note (`FindBar`'s root is the note column when there is one). The open note's row is marked in the list.
  - **Hide the list**: a button at the top of the note column hides the sections and list for a wide note; per device; Show the list brings them back. `#notes` with no note open shows "No note open" and New note in the third column.
- **Not in this plan**: Bear's Archive and Trash (the vault has neither), note thumbnails from sketches, ↑ ↓ through the list from the keyboard, nested tags made by dragging.

### Milestones
117. **Two columns**: `shared/notelist.ts` with `tests/notelist.test.ts`; the sections column and sheet, Bear rows, sort, the per-device choices; the Tags tab removed; styles.
118. **The third column**: `NotesView` with the note beside the list from 900 px; App's routing and key; the sticky columns; Find on page in the note; hide / show the list.
119. **Docs and checks**: FEATURES.md, CLAUDE.md, this plan's status; UI audit screens (the list with sections, the sections sheet on the iPhone, a note beside the list on the Mac and the iPad in landscape, the list hidden); deploy.

### Status 2026-12-12
117–119 built, one commit each. **Changed from the plan while building**: the open/close arrow of a tag with sub-tags sits after its count (on the left it pushed tags out of line with the sections), and every row keeps its space so the counts line up; the keyboard bar, the reading dock and the timer dock sit over the note column when the list is beside it (`--beside`); the open note's row is scrolled into sight in the list. **Checked**: typecheck, the build, the tests (68 files, 693; new: `tests/notelist.test.ts`, 13), the UI audit on the iPhone, iPad (both ways) and Mac: the sections sheet and column, Todo, a nested tag (`#ideas/app`, added to the fixture), select mode, a note beside the list (another row opens in place with the list kept, the row marked), no note open, the list hidden and shown, ⌘F finding nothing from the list's rows, and the note screens (editing, the floating Done, Listen, the Aa panel) in the new column; the findings left are older ones (the iPad sidebar's headings, the title field, the reminder line). **Not checked here** (needs the user): real use on the iPad with its keyboard, the Mac app's window at other sizes.

## 32. Notes always editable, a live preview like Bear's (planned 2026-12-12)

**Asked by the user**: notes open straight into the editor (no Edit / Done), and the live preview works and looks like Bear's: the heading's level shown in the margin on the line being edited, sections and list items folding. **Decided with the user**: Markdown's marks show only while the cursor is inside that span (not the whole line); a tap on a link opens it; opening a note doesn't bring up the keyboard unless it's empty; changes go to the vault a minute after typing stops (and on ⌘S, leaving the page and leaving the app).

- **Where**: notes, journal days, people, topic overviews and a saved link's My notes. Study paths, recipes, the shopping list, Anime's Edit as text, book chapters and the article Reader keep their own views.
- **Always on**: no Edit / Done, floating pencil or "edit where I'm reading" there; the reading view is the placeholder until CodeMirror has loaded (it's fetched at start); a saved link's `## Highlights` stays hidden in its notes (its own card shows them); the keyboard bar gets a hide-keyboard button.
- **Bear's live preview**: headings never show `#`; on the cursor's line (and on hover with a mouse) a level badge in the left margin opens H1 / H2 / H3 / Text; Backspace at a heading's start makes it text, at a list item's start drops its bullet; bullets in the accent colour (hollow circles one level down), the `- ` never shown; bold, italic, code, highlights, strikethrough, links show their marks only while the cursor is inside them; `#tags` as pills that open the tag; a link to a note that doesn't exist yet dimmed; the cursor steps over hidden marks.
- **Folding**: a chevron in the margin folds a heading's section (to the next heading of its level or higher) or a list item's sub-items; on hover or the cursor's line, always while folded; kept per page per device (`knowledgePath.folds`, by heading text, as the reading view kept them); `## Cards` starts folded; find opens a fold it finds a match in.
- **Blocks drawn in place** while the cursor isn't in them: images, sketches (a tap opens the drawing sheet), `![[Note]]` embeds, locked files, tables, callouts, footnote marks, `Q::A` card lines as "Q → A".
- **What the reading view did**: Listen reads the note's text (blocks with their lines) and marks the paragraph in the editor; Explain works on the editor's selection; a ticked box sinks as in the reading view.

### Milestones
120. **Always on** (built; its commit 9a088cc says "117" by mistake): the five pages, no Edit / Done, the reading view as the placeholder, focus only when empty, links on a tap, the Highlights section hidden, a minute after typing, the hide-keyboard button; Listen from the text (it can't read CodeMirror's DOM, which draws only what's on screen); the audit's screens.
121. **Bear's live preview**: span-level reveal, the heading badge and its menu, bullets, Backspace, atomic marks, tags, the look.
122. **Folding** by headings and list items, kept per page.
123. **Blocks drawn in place**: images, sketches, embeds, locked files, tables, callouts, footnotes, card lines.
124. **Explain and sinking ticks** in the editor; the outline and word count checked.
125. **Clean-up and docs**: the reading-view code these pages no longer use (EditToggle's place-keeping, FloatEdit, editspot, fold.ts if unused), CLAUDE.md, FEATURES.md, this plan's status; the UI audit; deploy.

### Status 2026-12-12
120–125 built, one commit each (120's commit says "117"). **Changed from the plan while building**: the level badge sits in the margin and CodeMirror's scroller is `overflow: visible` so it isn't clipped (on the iPhone it fits the 20 px margin); headings' sizes moved onto their lines (both editor modes) so the badge matches the heading's first line; a list item's chevron sits before its bullet, a heading's after its text (the margin is the badge's); a tap on a link or tag that the cursor is already in edits it instead of following; drawn blocks are rendered by the reading view's own `Markdown` in a React root (so sketches, embeds and locked files behave as they did); ticked boxes sink in the editor where they sank in reading; the Claude button for a selection sits above the keyboard bar, and on wide screens is centred over the note. **Removed**: the reading view on those pages (`NoteBody` is only the editor), "edit where I'm reading" (`lib/editspot.ts`, the editor's top-line report, `data-line` in rendered Markdown), the reading view's DOM folding (`fold.ts` keeps only the store), `cardsForReading`; the study path keeps Edit / Done and the floating button. **Checked**: typecheck, the build, the tests (70 files, 705; new `tests/live-preview.test.ts`, `tests/editor-folding.test.ts`, `tests/highlights-section.test.ts`), the UI audit on the iPhone, iPad and Mac (`edit-live`, `edit-live-heading`, `edit-fold`, `edit-explain`, `edit-sink`, the note screens, Listen); the findings left are older ones. **Tried on the devices 2026-12-16**: typing on the real iPhone and iPad (the keyboard with atomic marks, Backspace, the badge menu by touch), Hebrew headings' badge and chevrons (right-to-left), long notes' speed.

## 33. A calmer look, like Bear (planned 2026-12-12)

**Asked by the user**: make the hub look sleeker and simpler, like Bear (screenshots of Bear on the Mac: its sidebar, list, note, the ⓘ panel and the ⋮ menu). **Decided with the user**: Linked from, Unlinked mentions and Related all move into the ⓘ panel's Links tab; the sidebar stays light (no dark sidebar); the plum accent stays.

- **Quieter chrome everywhere**: sidebar links in a regular weight, tighter rows, the page you're on a grey fill (not the accent's wash), icons muted; Add, search and Aa as three faint icon buttons; the selected note row grey with a thin accent bar at its start; smaller radii; Home's cards flatter (no 📝 tiles on rows); the sync status a cloud icon at the sidebar's top, red only when it failed. Filled accent buttons only for a sheet's main action.
- **The note as a page**: no card; a centred column (~680 px) on the plain surface, more space between lines. At the top right only **BIU** (the format bar), **ⓘ** and **⋯**; lock, pin, graph, sketch, attach, listen, Aa and the layouts (hide the sidebar, hide the list) are in ⋯. No eyebrow or dates line above the title; a reminder stays a line under the title when there is one. **Topics at the end of the note** as grey chips with + Topic, like Bear's tags. Scrolled past the title, a slim bar shows it at the top.
- **The ⓘ panel** (a popover from the button on wide screens, a sheet on the iPhone): **Statistics** (words, characters, paragraphs, read time, created, updated; the word count under the note goes), **Contents** (the outline, the heading you're in marked, a click goes there; the outline button goes), **Links** (Linked from, Unlinked mentions with Link / Link all, Related; off the page).
- **The format bar on the Mac**: the keyboard bar's buttons in a floating capsule at the bottom of the note (heading and list as small menus); BIU shows or hides it, per device. Touch screens keep the keyboard bar.
- **Notes in three columns**: in Notes the sections and the tag tree are in the main sidebar under Notes (no column of their own); the list's head one row, "Notes ▾" (the section, sort, Journal, Graph, Select) with new note and search icons (search opens the filter field); rows with clean previews (no Markdown marks), the date under them, a thumbnail when the note has a picture or sketch.
- **The editor's details**: fold chevrons in the left margin, a code block's ``` lines hidden while the cursor is outside it, a small mark after web links, hairline rules, lighter checkboxes.
- **The Mac window**: the title bar merged into the sidebar (overlay title bar, the window buttons over the sidebar's top).
- **Not in this plan**: a dark sidebar, a new accent, Bear's history navigation and "open in new window".

### Milestones
126. **Quieter chrome**: sidebar, icon buttons, selected rows, radii, Home's cards, the sync cloud.
127. **The note as a page**: no card, the column, BIU · ⓘ · ⋯, the ⋯ menu's new items, topics at the end, the slim title bar.
128. **The ⓘ panel**: Statistics, Contents, Links; the word count, the outline button and the page's link cards removed.
129. **The format bar on the Mac**.
130. **Notes in three columns**: sections and tags in the sidebar, the one-row head, clean previews, thumbnails.
131. **The editor's details**.
132. **The Mac window**; docs (FEATURES.md, CLAUDE.md, this plan's status), the UI audit, deploy.

### Status 2026-12-12
All seven milestones are built (126–132). What changed while building:
- **Aa stays out of ⋯**: it's in the sidebar's row of icons and the iPhone's top bar, where it already was for every page.
- **Page heads' add buttons** (Library, Inbox, Paths, Recipes, Topics, Habits, Anime, People, Reminders) became grey pills; a filled accent button is left only for a sheet's main action.
- **The layouts** in a note's ⋯: hide / show the sidebar, and beside the Notes list Bear's three (the note only, notes and the note, all three); the old button above the note that hid the list is gone.
- **The sections column** stays where the sidebar can't hold them: with the sidebar narrowed to its rail, Notes shows its own column again (and on the iPhone the section's name opens them).
- **Journal and Graph** keep their Notes · Journal · Graph tabs; the Notes list reaches them from its ⋯.
- **Thumbnails** come from a note's first sketch (drawn without its paper) or first `https` image; a locked note never shows one, and locked files aren't shown.
- **The word count** left notes, journal days and people for the ⓘ panel; topic overviews and a saved link's notes keep it under the editor.
- **Rules** were already a hairline; nothing changed there.
- **The Mac window** needs the app built again (`npm run mac:build`); the page only makes room for the traffic lights when the new build tells it to (`html.mac-overlay`), so an older build that loads the site looks as before. Still to check by hand: dragging the window, double-click to zoom, the lights over a narrowed sidebar.

## 34. Planning a trip (planned and built 2026-12-12)

**Asked by the user**: for now only planning a trip, not documenting it (§8 waits): the places I want to visit, a map, and how to get to each one. **Decided with the user**: directions open Google Maps (no Apple Maps, no setting); links plus Claude on tap are enough for getting around (no routes drawn in the app); place names in English; bookings (flights, stays, the rest) are part of the trip. The note is the same `Trips/` note §8 describes, so a planned trip can later become the record of it.

### The vault
```
Trips/Lisbon 2027.md     frontmatter: status (idea | planned | done), start, end (both optional: an idea has no dates),
                         cities, countries, with, topics, tags
```
```markdown
## Places
- [ ] [Time Out Market](geo:38.7069,-9.1459) tag:eat — the croquettes
- [ ] [LX Factory](geo:38.7032,-9.1789) tag:shop · Sundays a market

## Day 1 · Sat 3 May · Belém
- [ ] 09:30 [Jerónimos Monastery](geo:38.6979,-9.2068) tag:see · 2 h · €12 · closed Mondays
  - 🚶 12 min · 900 m
- [ ] [Belém Tower](geo:38.6916,-9.2160) tag:see
  - 🚋 tram 15E to Cais do Sodré · 25 min · €3

## Bookings
- ✈️ 2026-05-02 06:10 · TLV → LIS · TP 1234 · ref K7XQ2P · €310 · [booking](https://…)
- 🏠 2026-05-02 → 2026-05-06 · [Hotel Lis](geo:38.7155,-9.1406) · ref 4471-889 · €520 · check-in 15:00
- 🎟️ 2026-05-03 09:30 · Jerónimos Monastery tickets · €24
- ✈️ 2026-05-06 18:40 · LIS → TLV · TP 1235

## Packing
- [ ] Adapter
```
- **One line a place**, written the way Obsidian's **Map View** plugin reads it (`[name](geo:lat,lng)`, `tag:` for its marker), so the trip shows on a map in Obsidian too. `## Places` holds the places not yet on a day; moving one to a day moves its line, never copies it. The box is ticked when I've been there.
- **A leg** is the indented line under a stop: how I get from it to the next stop (mode, line, time, cost, my words).
- **Kinds**: see, eat, drink, shop, stay, do, other (a colour and an icon each); unknown `tag:`s are kept.
- **A booking** is one line in `## Bookings`: an icon for its kind (✈️ flight, 🚆 train, 🚌 bus, ⛴️ ferry, 🚗 car, 🏠 stay, 🎟️ ticket, 🍽️ table, 📌 other), when (a day and a time; a stay from → to), then `·` parts: what (a route like `TLV → LIS`, or a place with `geo:` for a stay), the flight or train number, `ref` the confirmation, a price, a link, and my words. Unknown parts are kept. A stay with a place is the map's 🏠 and where **Order the day** starts from.
- Everything else in the note (intro, `## Notes`, links) is kept as written. Booking references are why a trip note can be **locked** (§25): offered when the first `ref` is added.

### Screens
- **#trips**: upcoming trips with a countdown, then ideas (no dates); past trips folded (they're §8's later).
- **A trip's page**: dates, cities and countdown at the top; **Bookings** in time order (the next one first while the trip is on; a ref copies on tap, a link opens); **Plan**: the unplanned places, then the days, each with its stops and legs; move a place to a day (drag on wide screens, "Move to…" on the iPhone), reorder, tick visited. **Map** beside the plan on wide screens, a tab on the iPhone. **Packing** as a checklist. The note itself is a tap away, editable as Markdown.
- **Home**: "Lisbon in 12 days · 18 places · 3 of 4 days planned" while a trip is coming up or under way, with the next booking ("✈️ Tomorrow 06:10 · TLV → LIS"); during the trip, today's day.
- **Reminders** (§17, by push): a booking's ⋯ has "Remind me" (the day before, 3 hours before, or a time); nothing is set by itself.
- Search finds places by name; the launcher opens a trip and adds a place to one.

### Adding a place
1. **Search by name** with **Photon** (komoot's free geocoder, made for search-as-you-type; Nominatim's rules forbid that), biased to the trip's cities, **names in English** (`lang=en`; a place with no English name keeps its local one). Only what I type and the trip's area leave the device.
2. **Paste a Google Maps link**: a full link carries the name and coordinates and is read on the device. A short `maps.app.goo.gl` link can't be followed from a web page (CORS): the Mac app can follow it (Tauri), otherwise search by name. (iOS doesn't let a web app appear in the Share sheet, so it's copy and paste.)
3. **Drop a pin**: long-press the map.
4. Then a small sheet: name, kind, a note (hours, price, why), which day or unplanned.

### The map
MapLibre GL with **OpenFreeMap** tiles (free, no key), loaded on first use through `lazyPart`. Markers in each kind's colour; a day's stops numbered and joined in the day's order; the stay as a 🏠. Show one day or all. A marker's card: name, note, **Directions** from the stop before it, open in Google Maps, Move to day. **Where I am** (the browser's location, asked only when I tap it). Tiles I've looked at are kept by the service worker, so the map works on the trip with what I've already seen; the plan itself is already offline.

### Getting from place to place
- **On the device, free**: each leg shows the straight-line distance and a walking estimate (×1.3 for streets, 4.8 km/h), until I write the real one.
- **Directions**: each leg has a button that opens **Google Maps** with directions from this stop to the next (`google.com/maps/dir/?api=1`, transit by default, walking or driving from the leg's ⋯). Live times and lines, no key; on the iPhone it opens the Google Maps app.
- **Order the day**: put a day's stops in the shortest walking order from the stay (nearest neighbour, then 2-opt; on the device). Times already written keep their place.
- **Claude, only when I tap**: "How do I get there?" on a leg, or "Plan the legs" for a day, writes options (tram 15E, 25 min, €3; or a 20-minute walk) into the leg lines, using web search through the existing `/ask`, with Undo.

### Milestones (133–138)
133. **Trips**: `shared/trips.ts` (DOM- and Node-free, tested: read and write places, kinds, days, legs, bookings, packing; move and reorder lines without touching the rest), the `Trips/` kind, #trips, the trip's page (Bookings, Plan, Packing), new trip from +, Home card, search, launcher.
134. **Adding places**: Photon search, Google Maps links (and short links in the Mac app), the place sheet.
135. **The map**: MapLibre + OpenFreeMap through `lazyPart`, markers by kind and day, the marker card, where I am, the map beside the plan, tiles kept for offline.
136. **Getting there**: leg distances and estimates, Google Maps directions, Order the day, Claude's "How do I get there?" and "Plan the legs".
137. **Bookings**: the booking sheet (add, edit, by kind), copy a ref, lock offered, booking reminders by push, the next booking on Home.
138. **Docs** (FEATURES.md, CLAUDE.md, this plan's status), the UI audit, deploy.

Status 2026-12-12: 133–138 built, one commit each. Changed while building: Claude's legs don't go through `/ask` but a sheet of their own (`components/LegsSheet.tsx`, the device's key, web search; its answer is checked and edited before Save); booking reminders are `alerts:` in the trip's frontmatter, not in the booking line, so a locked trip's reminders read the same on a device without the passphrase (the push sync removes what a device doesn't work out). Checked: typecheck, the tests (trips, geo, ordering, legs, alerts), the UI audit's trip screens on every device and theme (the map with WebGL in headless Chrome). Tried on the devices 2026-12-16: drag and drop, long-press to drop a pin, the real tiles and where I am, a booking reminder arriving. Still to check: short Google links in the Mac app (needs a rebuild, `npm run mac:build`).

### Ideas noted (not in 133–138)
- **Places from a saved link**: "Lisbon's 20 best cafés" → Claude lists its places (on tap) → I tick which go into the trip.
- **Suggest places** for a city or near a stop (Claude on tap, web search).
- **A packing template** in `Templates/` copied into each trip; reminders before the flight (§17).

### Not in this plan
- Routes drawn on the app's map (decided 2026-12-12: Google Maps links and Claude on tap are enough), Apple Maps, documenting a trip afterwards (§8).

## 35. Everything else like Bear (planned 2026-12-12)

**Asked by the user**: give the rest of the app the Bear look the notes got in §31–33: Home, Topics and the other pages. **Decided with the user**: no cards on any page (sheets and dialogs keep theirs); Training and Finance stay as they are for now (their own stylesheets; a later plan); the Library doesn't become three columns (a feature, not a look); topics and habits keep their emoji, bare, without the grey tile.

- **The page is Bear's plain surface** (`--surface`, as a note already is), the sidebar stays on `--bg`. A page's sections are a small grey heading (with its fold chevron where it folds) and rows on the page, hairlines between them, space between sections; no card, no shadow.
- **One row** across the app, the Notes list's: the title, a line or two of quiet text, the date and meta in grey, a thumbnail at the end when there is one; a grey wash on hover with a mouse.
- **Page heads**: the title and a quiet count; Select, Add, Ask Claude and the rest as faint icon buttons with a tooltip, like the Notes list's head.
- **Filters**: status, type, topic and sort as small menu buttons in one row ("In progress ▾"), not pills and big select boxes; no emoji on them.
- **Banners** ("22 in the Inbox", "Shopping list") as one quiet line with a chevron.
- **Home**: the cards become sections (folding, order and hiding as before); widgets keep their controls, flat.
- **Topics**: a list (the bare emoji, the name, a line of description, counts at the end, subtopics as grey tag pills). **A topic's page** is a page like a note's: the overview on the surface in the column, its tabs as plain text tabs, Explore and the roadmap as quiet sections.
- **Library, Inbox, Feed** and **the other list pages** (Study paths, People, Habits, Recipes, Trips, Anime, Reminders, Flashcards, Shopping list): the same rows, heads and filters. Recipes keep their pictures, without card frames.
- **The other pages** (a saved link, study path, recipe, habit, trip) without cards, in the note's column; what's inside them stays.
- **Not in this plan**: Training and Finance, sheets and dialogs, the Mac launcher, three columns for the Library.

### Milestones
139. **The shared pieces**: the plain surface, sections without cards, the row, page heads, filter menus, banners as lines.
140. **Home**.
141. **Topics and a topic's page**.
142. **Library, Inbox and Feed**.
143. **The other list pages**.
144. **The other pages** as pages.
145. **The iPhone's bars**, every device and theme checked; docs (FEATURES.md, CLAUDE.md, this plan's status), the UI audit, deploy.

### Status 2026-12-12
All seven milestones are built (139–145), one commit each except 139–141, which went in together (the shared pieces were shaped on Home and Topics). What changed while building:
- **Select stays a word** ("Select" / "Cancel") in page heads; Add, New …, and Ask Claude became icons with a tooltip. Study paths and People on the Topics page stay as quiet words.
- **A page's accent buttons** (Cook, Start, + Place, Show, Keep, +1) are the soft accent (`--accent-soft` with the accent's text), not removed: §33's rule (filled only for a sheet's main action) now holds on every page.
- **Section headings** are small and grey in sentence case, not capitals (a button inside a heading doesn't take `text-transform`, and sentence case is calmer).
- **Detail pages** keep the page's 760 px column (not the note's 700 px); they lost their cards and the emoji tile beside the title.
- **A topic's word count** stays under its overview (a topic page has no ⓘ).
- **The iPhone's bars** were already glass with quiet icons; only the tab names got lighter.
- Checked: the full UI audit (13 devices and themes, 1404 screens), 143 findings against 231 before, no new kind. Left as they were (older than this plan): the Training card's "Week plan" link and a recipe's stars are under 44 px on the iPhone.

## 36. Training and Finance like Bear (planned 2026-12-12)

**Asked by the user**: give Training and Finance the look §35 gave the rest of the app. The same decisions hold: no cards on a page (sheets keep theirs), emoji bare, a page's accent buttons soft, quiet heads.

- **The plain surface** for `#train` and `#finance` too (`.main.flat` on every view). The workout player stays as it is (full screen, its own big controls).
- **Training**: workouts, routines, the exercises' groups, a workout's blocks in the builder and history as rows with hairlines, not a box each; the selected routine and the next in a rotation marked by an accent strip at the start, like the open note in Notes; the week strip, set logs and charts as they are.
- **Finance**: its cards (`FinCard`) as sections with a small grey heading (folding and Arrange as before); the examples banner as a quiet line; the tiles (income, expenses…) and charts as they are; the bar's Lock and sync quiet.
- **Heads**: New, Add, Templates, Send to Garmin as quiet buttons or icons.

### Milestones
146. **Training**.
147. **Finance**.
148. Every device and theme checked; docs (FEATURES.md, CLAUDE.md, this plan's status), the UI audit, deploy.

### Status 2026-12-12
All three built. Training: its lists are rows with hairlines, a superset or circuit, the routine followed and the next in a rotation have an accent strip, the head buttons are quiet and the search and filters are grey wells; the player is unchanged. Finance: its cards are sections through §35's card rule, the examples note is a quiet line and the ghost buttons have no ring; tiles and charts are unchanged. The full UI audit (13 variants, 1404 screens) found 143 findings, the same as after §35, all older ones (small tap targets such as Week plan, recipe stars, the Projection's 1y, the token links, drag handles; the fin-folded flow's "No Upcoming payments card").

## 37. Recurring expenses on their own (planned and built 2026-12-14)

**Asked by the user**: besides all expenses on Overview and Cash flow, a split view for recurring expenses.

- **What counts as recurring**: a transaction made by a recurring item or a loan's monthly payment. A purchase in payments is one-off (one purchase, split up); recurring income isn't an expense.
- **Cash flow** gets a third tab, **Recurring**: the month's expenses as one bar, recurring then one-off, with amounts and shares; what recurring costs come to in an average month now (a bill every few months or once a year counts its share, loans their next payment); each recurring item or loan with what it cost that month (a row opens it); the items not due that month with their next date; the one-off spending by category. While the tab is open, the 12-month chart shows recurring against one-off expenses.
- **Overview**: This month shows the same split bar under its tiles when there are recurring expenses.
- Recurring is violet (`--s7`), one-off keeps the expense orange.

### Status 2026-12-14
Built (one milestone): tests in `tests/finance-split.test.ts`, the audit screen `fin-cashflow-recurring` (no findings on the iPhone, iPad and Mac in light and dark). Tried on the devices 2026-12-16.

## 38. Books from Apple Books and Kindle (planned and built 2026-12-16; removed 2027-01-01, §70)

**Asked by the user**: my book collection and how far I am in each, from what Kindle and Apple Books know. I read Kindle in the app on the iPad (no Kindle device); Books' iCloud sync is on.

**What can be had** (2026-12-15): neither has an export. *Apple Books* keeps its library on the Mac in SQLite (`~/Library/Containers/com.apple.iBooksX/Data/Documents/BKLibrary/BKLibrary-*.sqlite`, table `ZBKLIBRARYASSET`: title, author, `ZREADINGPROGRESS` 0–1, `ZISFINISHED`, dates in Core Data seconds, sample, content type) and highlights in `AEAnnotation/AEAnnotation*.sqlite` (`ZAEANNOTATION`); with iCloud sync on, the iPad's reading is there too. Unofficial but stable for years (readstor reads the same). *Kindle*: the web reader (read.amazon.com) loads the library as JSON (`/kindle-library/search`, 50 a page, `percentageRead` per book, which one report calls unreliable: it's Amazon's figure as last synced) and the notebook page has the highlights; Amazon's data request takes days and has no progress; My Clippings needs a device.

**Decisions** (the user went with the recommendations): books are ordinary saved links (`type: book`), found again by `kindle: <ASIN>` / `applebooks: <asset id>`, else by title and author (`titleKey`: no subtitle, edition or leading article; any of the author's names or surname), so a book saved by hand is linked, not copied. A sync sets `progress`, moves `status` only forward (saved → in progress → done; a status set by hand is never undone), fills `started` / `finished` / `author` / `image` only where missing, and removes nothing. **Books never opened stay out** unless the switch brings them in (as Saved); samples, PDFs and audiobooks never come. Highlights come by default (a switch), into `## Highlights` with `loc. 1234` / `p. 56` / the chapter as the comment and my note under it, repeats skipped. **Sync on a button and when the Mac app starts** (each source synced before, quietly, after the first vault sync; a toast with Undo when something changed). **Kindle through a Mac app window** with its own Amazon login, the bookmarklet as the fallback in a browser. Nothing goes to Claude; Open Library sees a title and an author when a cover is missing.

### How
- `shared/bookimport.ts` (DOM- and Node-free, `tests/bookimport.test.ts`): `SourceBook`, the readers (`readKindleItems`, `readAppleRows`, `readAppleAnnotations`, `readKindleNotebook`, `kindleWhere`, `cleanAuthor` ("Aurelius, Marcus:" → "Marcus Aurelius"), `coreDataDate`), matching (`titleKey`, `authorKeys`, `planBooks` → create / update / same / samples / unread / matched, `bookPatch`, `statusFrom`), `withHighlights`.
- `shared/kindle-script.ts` (`tests/kindle-script.test.ts` against a stand-in read.amazon.com): `kindleReader(send, want)`, self-contained and turned into text: the library page by page, then `/notebook`'s books and each one's annotation pages; messages progress / signin / error / done. `kindleScript` (the Mac window: sends with `kindle_data`), `kindleBookmarklet` (opens `#books/kindle` inside the click, waits for its "kindle-ready", posts each message to the app's origin).
- The Mac app (src-tauri): `apple_books` (copies the two databases with their -wal / -shm to a temp folder, reads them with `/usr/bin/sqlite3 -json`, a column this version of Books lacks reads as NULL; errors `permission` / `missing`), `kindle_open` (a `kindle` window on read.amazon.* only, hidden until Amazon wants a sign-in; each finished page load is told to the main window as `kp:kindle-page`), `kindle_run` (evaluates the script there; can show or hide it), `kindle_close`, and `kindle_data`, the one command the Kindle page may call (`capabilities/kindle.json`: the `kindle` window, read.amazon.* only), which hands what it read to the main window as `kp:kindle-data`.
- `src/state/books.ts`: per source a sync state (reading / signin / ready / done / error), `previewOf`, `applySync` (one `writeFiles`, one Undo that removes the new files and puts the changed ones back), `fillCovers` (Open Library for books coming in without one; misses remembered a month per device), `syncApple`, `syncKindle` (runs the script when the window reaches `/kindle-library`, shows it on Amazon's sign-in unless quiet; 90 s quiet / 10 min timeout), `kindleMessage` (also fed by #books/kindle), `startBooks` (Mac app start). Settings: `books: { unread?, highlights? }` in `.hub/settings.json`; per device `knowledgePath.books` (`auto`, `last` per source).
- UI: `views/Books.tsx` (`#books`, `#books/want`, `#books/read`; `#books/kindle` takes the bookmarklet's messages and shows its preview), `components/BooksSync.tsx` (Vault & settings → **Books**: each source with when it last synced, Sync now, the preview (new, to update, highlights; left out) with Bring them in / Not now; the switches; the bookmarklet outside the Mac app), Home's **Reading** card (books in progress; In progress leaves them out while it shows), the sidebar's More and the Library's book button, the launcher's Books page.

### Milestones (150–154)
150. **The format and the shelf**: `shared/bookimport.ts` with tests; `#books`; Home's Reading card.
151. **Apple Books**: the Mac app's `apple_books`; Sync Apple Books; covers from Open Library.
152. **Kindle**: the reading script with tests, the Kindle window and its capability, the bookmarklet and `#books/kindle`.
153. **Highlights**: Apple Books' annotations and Kindle's notebook into `## Highlights` (milestone 72's Kindle part, the Apple Books follow-up).
154. **Docs and checks**: FEATURES.md, CLAUDE.md, this plan's status; the UI audit's screens; a Mac app build; deploy.

### Status 2026-12-16
150–154 built. Checked: tests (`tests/bookimport.test.ts`, `tests/kindle-script.test.ts`), the Rust side compiles, the UI audit's new screens (`books`, `books-want`, `books-read`, `books-kindle`, `books-kindle-in`: a Kindle preview brought in and the files checked, `sh-settings-books`, `sh-settings-books-preview`) on the iPhone, iPad and Mac with no new findings but a text link under 44 px. **Not yet tried for real**: neither source has been read on this Mac (macOS holds a shell's read of Books' folder behind its "data from other apps" prompt, so the Apple Books schema beyond readstor's columns is from community write-ups, and every column but the id and title is optional); Amazon's library JSON and notebook pages are undocumented, so the first real Kindle sync is the test (the preview shows what it found before anything is written).

### Follow-ups
- A book's page: "Open in Kindle / Books" links (kindle://book?action=open&asin=…, ibooks://assetid/…).
- Kindle covers are Amazon's image links; Apple Books' own cached covers (on the Mac) instead of Open Library.
- Reading time and sessions from Amazon's data request, if ever wanted.

**2026-12-16, later**: the shelf can show only books from Kindle and Apple Books (`only` in the `books` setting; chips All books / Kindle & Apple Books, shown once both kinds exist). Home's Reading card follows it; other books in progress stay in In progress. Audit screen `books-only`.

**2026-12-16, PDFs**: Apple Books has no way to mark a PDF as a book, so PDFs come in from one of my own collections (`books.pdfs`, "PDF books" by default; collections sync over iCloud, so it's set up on the iPad). The Mac app reads `ZBKCOLLECTION` / `ZBKCOLLECTIONMEMBER` (from one unofficial description of the schema, so read defensively: nothing when they differ); a PDF from it comes in even unopened (as Saved), its title cleaned of `_` and `.pdf`. Unknown until tried: whether Books fills `ZREADINGPROGRESS` for PDFs, and whether a PDF's highlights are in AEAnnotation (they come along if so). Needs the new Mac app. Audit screen `sh-settings-books-pdfs`.

**2026-12-16, Highlights**: a Highlights tab on the shelf (`#books/highlights`): every book's highlights by book, search and a book picker, a tap opens the book at the highlight, the card button. Syncing only ever reads Kindle and Apple Books; a highlight deleted in the app used to come back on the next sync (only quotes still on the page counted as had), so `.hub/books/highlights.json` now remembers every highlight a sync brought in, per book, and those stay out (merged across devices as a union). Highlights deleted before this existed come back once. Audit screens `books-highlights`, `books-highlights-search`, `books-highlights-jump`; `books-kindle-in` checks the record.

## 39. Black-and-white line icons (planned and built 2026-12-16)

**Asked by the user**: a more muted, minimal look for topics' and icons' colours, along the lines of Bear, maybe black-and-white icons; shown as examples first (grey emoji, line icons, line icons with a muted tint), then **line icons in black and white** chosen, for habits too, and the habit checks made subtle (they were 44 px circles filled with the accent).

- **One set of line icons** (`shared/icons.ts` names and the emoji each stands for, `src/components/LineIcons.tsx` the drawings, in the sidebar icons' style). A topic's or habit's `icon:` holds a name (`icon: dna`); an emoji written before, or in Obsidian, maps to its nearest icon (`iconOf`); none is #, a habit's the repeat arrow (a timer for a timed one). Text with no pictures (push notifications, the Mac app's menus) gets an emoji back (`iconText`), so those keep working.
- **Topics**: the icon in the list and beside the page title in the ink; topic chips and pickers show the topic's small grey icon where the coloured dot was. The topic sheet picks from a grid; the colour circles are gone. A topic keeps its `color:` (the graph colours by topic) and a new one still gets an unused one.
- **Habits**: the same icons in the list, on the page and on Home, picked from a grid of habit-minded ones in the habit sheet. An emoji already set stays as written until another icon is picked.
- **Kinds**: rows, the sidebar's pins, search and the launcher show line icons for a note, a journal day, a path, a saved link's type and so on, and the launcher's pages the sidebar's icons; an emoji with no icon (a site's keyword, a clipboard command) shows in grey.
- **Habit checks**: a 24 px grey ring in the same 44 px tap target, filled grey with the check when done; the timer and session buttons the same size with a grey progress ring; the week strip's days 32 px, done ones grey; the small dots and the heatmap in greys.
- Left as they were: the accent (links, the roadmap and Explore marks, bullets), trip places' and bookings' emoji (they're the file's format and the map's pins), Finance's category emoji.

### Status 2026-12-16
Built (milestone 155): tests in `tests/icons.test.ts`, audit screens `sh-topic-icons` and `sh-habit-icons`. Tried on the devices 2026-12-16.

**Revised the same day** (milestone 156), after the user saw it: the grey rings looked like outlines, so a habit's check is a 30 px soft grey disc with no outline, **red (the accent) when done** again, a bit bigger than the ring and smaller than the old 44 px circle; the play / start buttons lose their disc (the icon alone, grey); the week strip (36 px), mini week and heatmap back to the accent. Roadmap and Explore heading icons grey. Ask the vault: the question box one bordered field with the text area bare inside (it was a grey field flush with a floating card), the model and Ask kept together at the end, suggestions a quiet **Try asking** list instead of grey pills; audit screen `ask-key` (with a key). Then the emoji left in rows and page heads: study paths (🧭 → compass), trips (🧳 → the suitcase icon, flat with no tile), recipes without a photo (🍲), a person's To read list (🔗 / 📕), the launcher preview's 🔒, bookings and trip places (their emoji drawn by `Glyph`, with new icons for pin, bag, ticket, train, bus, ship, car and lock); a booking reminder's ⏰ is the bell. The trip map's pins stay emoji for now.

## 40. Reading a saved link with Claude (planned and built 2026-12-16)

The user's ask: a saved link whose page the vault's Action couldn't read (blocked, built by scripts) had nothing to ask Claude about or read in the app. `/ask` on its page sent only my notes, Summarise only the text the Action saved, and Ask the vault's web search never opens that one link.

Built, all from the device with its own key and only on a tap (the user's rule):
- **Ask about this link** (the page's Ask button and More menu; sheet `askLink`): the saved article if there's one (at least 200 characters), else Claude opens the page with Anthropic's web fetch tool (`web_fetch_20250910` on every model, at most 2 fetches, 30k tokens of page). Model "Ask about a link", Sonnet by default. The answer can be kept in my notes (a callout, like `/ask`), and when Claude had to open the page, **Save the article too** saves what the fetch returned at no extra cost.
- **Save the article with Claude** (a nudge on article / paper / other links with nothing saved, and the More menu): a short job; Claude calls web fetch once and the text that comes back in the tool's result is saved as the article (`.hub/articles/<name>.md`, the enricher's format, `article:` on the link; `enrich: failed` becomes `done`), so Read here, highlights, Summarise and Ask the vault work on it. Claude never writes the article out, so the cost is reading the page once (model "Save a page", Haiku by default). A PDF, a login or a block gives a message that offers pasting instead.
- **Paste the article** (sheet `pasteArticle`): my own copy of the text, saved the same way; no Claude.
- Not for rsarchive.org links (its robots.txt) or locked pages; both saves have Undo.

Same day, the user asked whether Claude knows their topics and tags (it knew topics only in Summarise, and only suggested them for a link with none). Built:
- **Summarise suggests what's missing, always**: topics the link isn't filed under (`<filed>`), and up to 3 of the library's **own tags** (`<tags>`, the 200 most used on pages that aren't locked; `<has-tags>` what it has), never a new tag. `pickSuggestions` keeps only real, missing ones; they're written as `suggestedTopics` / `suggestedTags`, chips to tap (Claude never files anything itself).
- **On the link's page**: suggested tags as `+ #tag` chips under the topic picker (a tap adds it to `tags:`, Undo) and **Not these** (clears both kinds of suggestion, Undo).
- **After saving an article** (with Claude or pasted) the toast offers **Summarise** beside Undo (toasts take a second button, `more`); still only on a tap.


## 41. Learning to write (planned 2026-12-16)

**Asked by the user**: a section of the hub for learning to write, from no experience, for three kinds of writing: a **journal** (reflecting on the day, digging into what came up so it can grow into an insight outside the entry), **insights** (gathering material on a subject, learning it, generating insights and writing them) and **articles** about subjects of interest. Researched before planning (the conversation of 2026-12-16 has the sources); the user's choices: **English**, the **existing journal**, everything **private**, Claude's example rewrite **only when asked**, **no Self-Authoring** for now.

### What the research says, and what it changes
- **The goal is knowledge-transforming, not knowledge-telling** (Bereiter & Scardamalia, Kellogg 2008): beginners write down what they already think; skilled writers use writing to change it. Every exercise makes something transform: a claim, a contradiction, a reorganisation from memory. Skill comes from deliberate practice (tailored tasks, feedback, repetition over years), so the 12 weeks are an on-ramp to a lifelong rhythm.
- **Explicit strategies win** (Writing Next, grades 4–12: strategy instruction 0.82, summarising 0.82, a specific goal per piece 0.70, sentence combining 0.50; SRSD in college ≈ 0.67): each lesson goes model → the steps as flashcards → guided practice with a checklist → alone; each piece starts with a specific goal.
- **Close the book** (Arnold et al. 2017; closed-book essays teach as much as open-book in less time; writing-to-learn 0.30, 0.40 with metacognitive prompts): an insight's first version is written with its sources hidden, then checked; it ends with "What I understand now" and "Still unclear".
- **Journal**: expressive writing helps modestly (r ≈ .075, Frattaroli 2006), most for those whose reasoning words grow over several sessions on one theme (Pennebaker); a distanced, third-person "why" reflects where a first-person one ruminates (Kross); analyse hard moments but replay good ones (Lyubomirsky 2006); let fresh pain rest before digging. Seeds come from Klein's five triggers: connection, coincidence, curiosity, contradiction, desperation.
- **Peterson's essay process** (essay.app's guide) for articles: a question that grips, a 10–15 sentence outline, a bad draft 25% long, three genuinely different versions of each sentence, reorder, **rest a few days**, then a new outline **from memory** and rebuild from the draft's good parts; stop when nothing improves it. His Self-Authoring suite: mixed evidence (Schippers 2015/2020 vs Dobronyi 2019), left out by choice.
- **AI as a coach, not a writer**: LLM feedback helps revision a little (d ≈ 0.19 vs none); drafting with one lowers engagement, ownership and recall (Kosmyna 2025, preliminary). So I score myself first, Claude gives at most 3 priorities that I accept or decline, a "naive reader" mode says what it understood without rewriting, and an example rewrite only on an explicit tap. Rubrics help most as write → self-assess → revise (g = 0.45).
- **Habit**: brief daily sessions (Boice; contested), recording output; habits take ~66 days and one missed day doesn't matter (Lally 2010), so "never miss twice", not a streak that resets; the course is 12 weeks ≈ 84 days.

### The course (12 weeks, ~25 min a day + one longer session a week)
| Weeks | Focus | Each day / week | Drill |
|---|---|---|---|
| 1–2 | Writing every day, plain words | 10 min freewrite + What? So what? Now what? | Cut it |
| 3–4 | Digging, seeds | a charged moment, dig or savour, one seed; weekly: re-read seeds | Summary in 100 words |
| 5–7 | Insight notes | 3 a week, closed book first, a claim for a title, 2+ links | Summary; Franklin |
| 8–10 | Mini essays | 2–3 a week, ~300 words, one claim from an insight, a goal each | Reverse outline; combining; three versions |
| 11–12 | The first article | 1,200–2,000 words, Peterson's process | Outsider; three versions |
| After | The rhythm | journal daily, an insight and a mini essay weekly, an article monthly | one a week |

Two lessons a week (24), each: the idea, an annotated example, the steps, an exercise, `## Cards`.

### The vault
- `Writing/Course/NN Title.md`: a lesson, written into the vault from the app's copy the first time it's opened (`writing: lesson`, `lesson: <id>`, `done:` when finished, `inbox: false`); its `## Cards` join Flashcards.
- `Writing/Insights/<claim>.md`: `writing: insight`, `stage: seedling | budding | evergreen`, `seeds:`, `sources:` (links), `checks:` (the checklist ticked), `topics`.
- `Writing/Essays/<title>.md`: `writing: essay`, `form: mini | article`, `stage: question | draft | revise | done`, `goal:`, `target:` (words), `drafted:` (for the rest), and for articles `## Outline` / the draft / `## Old draft` after a rebuild.
- `Writing/Drills/YYYY-MM-DD <drill>.md`: `writing: drill`, `drill: summary | franklin | combine | versions | cut | outsider`.
- Seeds are lines in the journal (or any note) with `#seed` or `#seed/<trigger>`; grown ones get `→ [[Insight]]`, dropped ones `#seed/dropped`.
- Snapshots of a draft: `.hub/writing/drafts/<key>/<stamp>.md`. Coach feedback: `.hub/writing/feedback/<key>.json` (priorities, my answers, scores both ways).
- `.hub/settings.json` `writing`: `{ started, thirdPerson, name, reflect }`.

### Milestones (157–166)
157. **The Writing page**: `shared/writing.ts` (the course's weeks, what's due today and this week, words per day from the journal and pieces), `#writing` (This week, the course, pieces), the sidebar, Home's Writing card, Start the course.
158. **The lessons**: 24 lessons bundled with the app, written into the vault when opened, with flashcards; Mark done.
159. **Reflect in the journal**: a Reflect card on today's (and recent) journal days: Freewrite, Dig (third person optional), Savour, Seed; `/reflect`, `/dig`, `/savour`, `/seed…` slash commands; the fresh-pain note.
160. **Seeds**: `shared/seeds.ts`; `#writing/seeds`: open seeds by trigger and age; Grow into an insight, Write more today, Drop; the weekly review.
161. **Insight notes**: new insight (blank or from a seed), the writing panel on its page: stage, checklist, closed-book sources then Check against sources, the two closing prompts.
162. **Essays**: mini essays and articles; goal, target, stage, word count; reverse outline; snapshots and compare.
163. **Articles, Peterson's way**: outline, bad draft, the sentence workbench (three versions), the rest, rebuild from memory.
164. **Drills**: summary, Franklin, combining, three versions, cut, outsider; kept as notes.
165. **The coach**: self-score first, Claude's feedback (≤ 3 priorities, accept / decline), naive reader, dig deeper (journal), strongest counterargument (insight), an example rewrite only on a tap; model "Writing coach", Sonnet by default; never a locked page.
166. **Progress and checks**: words a week, never miss twice, the 84-day window, the portfolio, self vs coach scores; FEATURES.md, CLAUDE.md; audit screens; deploy.

### Status 2026-12-16 (§41 built)

All of 157–166 are built, committed and deployed: the Writing page, the 24 lessons, Reflect on journal days, seeds, insight notes, essays and articles with snapshots and the workbench, the six drills, the coach (on a tap only, never a locked page), and Progress. Each milestone ran `npx vitest run` and `npx tsc --noEmit`; the UI audit covers the writing screens (`writing*`, `sh-coach`) on every device and theme with no findings left on them.

Follow-ups:
- In the audit, something writes an empty `{}` to `.hub/settings.json` at start, after the fixture is seeded; `hook.ts` writes the fixture's settings again to work around it. Find out what writes it, in case a real first start can do the same.
- Try the course for a week on the iPhone: the Reflect card's place on the journal page, the keyboard with `¦` cursor placement, and the coach sheet's length.

## 42. The iPhone's More tab and choosing tabs (planned and built 2026-12-16)

**Asked by the user**: on the iPhone only four places were a tap away, while the Mac's sidebar shows everything. Study paths, People, Writing, the Inbox, the More section, Pinned, Training and Finance were reachable only through Home cards and links inside pages (and hiding a Home card hid its page on the iPhone).

Built (the user chose a More tab plus choosing the tabs, over sub-section rows and search as a menu, which can come later):
- **One list of places** (`src/lib/nav.ts`) for the sidebar, the tab bar and More, so they can't drift apart; `destOf` gives the most specific place a page belongs to (#habits is Habits, not Home), which also marks the sidebar's link.
- **A fifth tab, More** (`#more`): a grid of every place that isn't a tab, with counts (Inbox, cards due, reminders to clear, things to buy), then Pinned, Training's and Finance's sections. A page whose place isn't a tab marks More; More gets a dot when the Inbox, cards due or reminders are waiting behind it.
- **Edit tabs** on that page: 1 to 4 tabs from any place (Training and Finance included), moved left and right, removed, added; back to the usual four. Per device (localStorage `knowledgePath.tabs`), since the iPhone and a narrow iPad window may want different ones. Chosen tabs show a count badge (Inbox, Flashcards, Reminders); long names are shortened in the bar (Paths, Ask, Cards, Shopping).
- Supersedes §11's "the four tabs stay" (Training can now be a tab).

Follow-ups: try it on the iPhone (the five tabs' widths beside +, the dot on More); maybe sub-section rows inside tabs (Notes · Journal · Graph) and the pages listed in an empty search.


## 43. My own sync: encrypted, live, with room for big files (planned and built 2026-12-17; every device moved by 2026-12-18)

**Asked by the user**: is the hub's storage (the GitHub vault plus gists) enough as it grows, for data and for security? They want to keep full books, images and bigger files, and a sync that just works, like Apple Notes or iCloud.

### Where it stood (2026-12-17)
- **Text is fine for years**: the vault was 627 files, ~1.2 MB (2.9 MB with history, 647 commits); GitHub asks for repos under 1 GB (5 GB at most).
- **Big files don't belong in git**: every version stays in the history forever (deleting a book frees nothing), GitHub blocks files over 100 MiB, and the app caps PDFs and locked files at 20 MB (`PDF_LIMIT`, `ATTACH_LIMIT`). Bigger PDFs stay on one device.
- **Sync is safe but not seamless**: the three-way merge never loses anything, but another device sees a change only when it re-reads the whole tree (on start, on coming to the front); uploads wait for ⌘S, leaving or the 10-minute timer because each one is a commit; on iOS only one small change can go out while the app is being hidden. The gists (Finance, the watch, Language Path, Piano Path) rewrite one whole JSON file on every save.
- **Security gaps**:
  1. **One origin for every app**: knowledge-path, piano-path and language-path are all `https://itzik-a.github.io`, and browsers keep storage per origin, not per path. Either of the others, or a bad npm package in it, can read the hub's IndexedDB (the whole vault) and localStorage: the vault token, the Claude key and the locked-notes passphrase in plain text (`knowledgePath.passphrase`).
  2. **Most of the vault is readable on GitHub**: a private repo isn't encrypted; GitHub, a leaked token and the vault's Actions see notes, the journal, and locked notes' titles and frontmatter.
  3. **Long-lived GitHub tokens on every device**; the classic gist token can read and write every gist.

### The decision
A small sync service of my own on Cloudflare (where the push Worker already runs), end to end encrypted: a **Durable Object** (SQLite) for the notes, **R2** for files. Chosen over:
- **Keeping GitHub, files only in R2**: fixes files, but text stays readable on GitHub and sync stays whole-tree comparisons.
- **iCloud / CloudKit** (the real Apple Notes way): native iPhone/iPad apps and a $99/yr Apple developer account, Apple-only, and it replaces the web app I chose to keep (§7, 2026-12-03).
- **Ready-made sync** (Jazz, Evolu, Yjs, PowerSync, Supabase, Obsidian Sync): notes become their format instead of Markdown, a lifelong archive tied to young projects; Supabase isn't end to end encrypted; Obsidian Sync has no API the app can use.

What stays the same: the data is still **Markdown files with paths** (Obsidian's format, app data in `.hub/`); the app keeps the vault on the device (IndexedDB) and works offline; `merge3` and the per-kind merges (sketches, cards, habit logs, feed, foods, workout) still decide conflicts; Claude still runs only from the device, only on a tap.

What changes: GitHub stops being where the vault lives (it becomes a read-only backup, then goes); git history becomes the service's version history; Obsidian Git stops working on the vault. Obsidian isn't a deciding factor (the user, 2026-12-17): the app is enough, and the files staying Markdown means an export can open in Obsidian or anything else later.

**Where the vault lives, encrypted or not** (asked 2026-12-17):
- **In Cloudflare**: only sealed. The service never holds a key, a passphrase or a plain path.
- **On my devices**: the text vault in full and the files I've opened, in IndexedDB, **plain** as now (locked notes and locked files stay sealed), so search, links and the graph work at once. What guards it: the device's own encryption (FileVault, the iPhone's passcode), and from 168 an origin no other app shares. Sealing the device copy too, behind a PIN like Finance, was declined (2026-12-17).
- **On GitHub**: the read-only vault keeps everything as it was at the move, **plain**, history included, until the repo is deleted. Only then is the vault sealed everywhere outside my devices.

One limit no web app escapes: on iOS it can't sync while closed (Safari has no silent push or background sync). With the change log it catches up within a second or two of opening. "Already current when I open it" would take a native shell (Tauri on iOS, plus the $99/yr account) on the same service, a later step, not a different design.

### How it works
- **The service** (`hub-sync`, a Worker in its own private repo like `itzik-a/push-worker`): one Durable Object per vault. Its SQLite holds `files` (id, version, sealed body, deleted, size, time) and `log` (seq, id, version): every accepted change gets the next number.
  - `GET /changes?since=N`: what changed after #N (ids, versions, sealed bodies), and the latest number.
  - `POST /push`: a batch of `{ id, base, body | deleted }`. A change whose `base` isn't the current version is refused for that file (the others land); the device pulls it, merges with `merge3`, and sends again. Nothing is overwritten silently, as now.
  - `GET /live` (WebSocket, hibernating, so an idle connection costs nothing): each open device hears "#N changed" at once and pulls.
  - Old versions of a file are kept for 90 days (restore), then thinned out.
- **On the device**: a new `Remote` for the service beside the GitHub one (`src/lib/vaultsync.ts`), the same local store. Changes go out **a second or two after typing stops** (a small message, not a commit), plus on leaving, as now; there's no 10-minute timer any more. The sync pill and Sync now stay.
- **Encryption** (Web Crypto only, like the rest):
  - One random **vault key** (AES-256-GCM). Each file goes up as one sealed blob holding its path and its text, so the service sees only a random-looking id, a size and times. The id is an HMAC of the path under the vault key, so two devices making the same path meet on one id; a rename is a removal plus a new file, as in git.
  - The vault key is wrapped by the passphrase (PBKDF2-SHA-256, 600,000 rounds) in the service for setting up a new device. On each device it's kept as a **non-extractable CryptoKey** in IndexedDB, so the app can use it but nothing can read it out, and **the passphrase is never stored**. Forget this device clears it.
  - Locked (`private: true`) notes keep their meaning: sealed on the device too (a device without the passphrase can't open them), kept in Meld Encrypt's format in an export, never to Explore or Claude.
- **Sign-in**: a **passkey** on the hub's own address (Face ID / Touch ID); the Worker checks it with Web Crypto and gives a session that lasts 30 days on that device. Adding a device: sign in with the passkey (iCloud Keychain carries it to my other Apple devices), then type the passphrase once. A printed recovery code in case every passkey is lost. No GitHub tokens on devices for the vault.
- **Files in R2**:
  - Any file (book, PDF, image, audio, anything else) is encrypted on the device in 8 MiB chunks, each sealed separately, and each chunk is its own R2 object, sent through the Worker (each well under the Workers 100 MB request limit), so an upload resumes from the chunks already there. Its vault entry is a small **manifest** (name, type, size, chunk ids, the file's own key, sealed like any file), so it syncs like a note.
  - **Downloaded when opened**, kept in a device cache with **Keep offline** per file, book or folder; the rest is cleared, oldest first, when the cache passes a size set per device. The iPhone copy is only a cache (Safari gives a Home Screen app plenty of room but can still clear it); the service is the real copy.
  - The 20 MB limits go; device-only PDFs (`pdfLocal`) go up like the rest; EPUBs are kept as files instead of temporary branches.
- **Backups, only on a tap** (the user's choice: nothing scheduled). Sync isn't a backup: it copies a mistake everywhere within a second (a bulk delete, a bug that empties notes, a wrong key), and everything sits in one Cloudflare account. So there are three layers:
  - **Versions** in the service (90 days, More → Versions…): for "I changed or deleted the wrong thing".
  - **Cloudflare's own point-in-time recovery** of the Durable Object (30 days): for a bug that breaks the service's data; restored by hand.
  - **Back up now** (Vault & settings): one encrypted file of the whole vault, written **outside Cloudflare**: the Mac app saves it to a folder (Time Machine then keeps it); on the iPhone/iPad it goes to the share sheet (Files, iCloud Drive). Sealed with the vault key, opened by the passphrase; files (books, PDFs) included or not, my choice per backup. Restore from one reads it back and sends what's missing or different. Settings show when the last one was made. This is the copy that survives losing the Cloudflare account.
- **The Actions jobs move to the Worker**, still only on a tap: reading a link's page (the fetch proxy), Run now for the feed (the feed's entries become vault files instead of the `feed` branch), and rsarchive books. The vault's workflows are then removed.
- **Cost**: Durable Objects on the Workers free plan (SQLite-backed; 5 GB per account, 100,000 requests a day); R2 free up to 10 GB, then $0.015 per GB a month (100 GB ≈ $1.35), downloads free.

### Milestones (168–178)
168. **The hub's own address**: deploy from Cloudflare Pages to a free `pages.dev` address (`minervault-hub.pages.dev`; `pages.dev` is a public suffix, so each project is its own origin and passkeys can belong to it). No domain to buy (the user, 2026-12-17); a bought domain can come later, but moving again means setting up each device and passkey again. The GitHub Pages site is kept until the switch. The Mac app's address and capability (`tauri.conf.json`, `capabilities/default.json`) and the push Worker's allowed origin move with it. A last github.io release (like Finance Path's) sends any unsent changes, then says "Moved to <address>" and writes nothing. Each device sets up once more on the new address: vault token, passphrase, Home Screen icon, reminders. Piano Path and Language Path move to their own addresses later, the same way. **Done** 2026-12-17: `minervault-hub.pages.dev` deployed by hand (`npm run deploy:cf`); the Mac app, the push Worker and the watch link point there; the old address was retired instead of a Moved page (the user's choice: nobody uses it): it serves only `old-address/`, which clears the app's copy in that browser, until GitHub Pages is turned off.
169. **No passphrase in localStorage**: the locked-notes key and the files key become non-extractable CryptoKeys in IndexedDB; the stored passphrase is removed on first start. The Claude key and the vault token sealed under a per-device key the same way. Settings say what's kept on this device. **Done**: `src/lib/secrets.ts` (a device AES key in IndexedDB seals the vault token, Claude and Google keys, push and gist configs); the passphrase is kept only as non-extractable PBKDF2 / HMAC keys (`PassKeys`).
170. **The service**: `hub-sync` Worker + Durable Object (files, log, versions), `/changes`, `/push` with the version check, `/live`; tests against Miniflare with two pretend devices (refused stale write, merge and resend, removal, a burst of changes, reconnecting after a gap). Private repo created and deployed with my OK. **Done**: private repo `itzik-a/hub-sync`, deployed to `hub-sync.knowledge-hub-worker-ia.workers.dev`; tests in workerd with a software passkey.
171. **Passkey sign-in**: register, sign in, sessions, a recovery code, a list of signed-in devices with Sign out; adding a device. **Done**: the Sync service section (`components/SyncService.tsx`): set up, sign in with a passkey or a pairing code (the Mac app, whose window can't make passkeys), the recovery code, devices, passkeys.
172. **Sealing**: `shared/sealed.ts`: the vault key, ids by HMAC of the path, seal / open of path + text, the passphrase wrap; tests (round trips, wrong key, tampered bytes, the same path on two devices meets on one id). **Done**: `shared/sealed.ts`, tests in `tests/hubsync.test.ts`.
173. **Syncing through the service**: the new `Remote`, the change number kept in IndexedDB, the live connection with reconnecting, changes out a second or two after typing stops; the per-kind merges unchanged; a switch in Vault & settings between GitHub and the service while both exist. **Done**: `src/state/hubsync.ts` (`serviceRemote`, the mirror, live updates); `sync.ts` picks GitHub or the service per device. Deleted files keep their version in the mirror; a roll-back epoch from the service makes a device read it afresh.
174. **Files in R2**: chunked sealing, resumable multipart uploads, manifests, download on opening, the cache with Keep offline and a size per device, Storage in settings (what's here, what's kept offline, what waits to go up); attachments, PDFs and EPUBs move to it; the 20 MB limits go. **Built, waiting on R2**: chunks, manifests and downloads are in hub-sync and the app; R2 needs turning on in the Cloudflare dashboard (a payment method on file, the free tier), then `wrangler r2 bucket create minervault-files` and the binding in `wrangler.jsonc`. PDFs and locked files take up to 512 MB on the service, PDFs kept only on a device go up; Vault & sync → On this device frees the space of files that are in the vault. Keep offline per file and EPUBs as vault files are left for later.
175. **Moving the vault over**: on the Mac, one run reads the whole GitHub vault (attachments included: already encrypted with the files key, their bytes go as they are, sealed once more as R2 files), uploads it sealed, and checks every file back. The GitHub vault becomes read-only (the token made read-only, the app stops writing) and stays as a backup until I decide (the user, 2026-12-17: decide later, read-only for now). **Built, not run**: `src/state/move.ts` (`moveVault`, `joinVault`); the move writes `.hub/moved.json` to GitHub and every device's GitHub sync then refuses to push.
176. **History and backups**: a note's earlier versions (More → Versions…) with Restore; deleted files for 90 days; Back up now (the Mac app to a folder, the share sheet on touch screens), with or without files; Restore from a backup; when the last backup was made, in settings. How to use Cloudflare's point-in-time recovery written in hub-sync's README. **Done**: Versions… (`components/Versions.tsx`), deleted files, Back up now / Restore (`src/state/backup.ts`, a `.khbackup` sealed with the vault key), Roll the whole vault back (hub-sync's `/auth/restore-to`, with the setup code).
177. **Jobs on the Worker**: the fetch proxy for reading links, the feed's Run now, rsarchive books; the enricher and feed code move from the vault's Actions; the vault's workflows removed (with my OK). **Done; the vault's workflows removed 2026-12-17 with my OK (knowledge-vault 266e14b)**: hub-sync's `/fetch` proxy; the enricher's steps (`enricher/steps.ts`), the feed run (`feed/collect.ts`) and EPUBs run on the device once it syncs with the service (`src/jobs/`); the iPhone Shortcut posts to hub-sync's capture inbox. The vault's workflows stay until the move has run a while (they do nothing once nothing is pushed there).
178. **Wrap-up**: GitHub vault code paths and token settings removed once the service has run for a while; FEATURES.md, CLAUDE.md, README; audit screens for the new settings, Storage, Versions, the passkey and passphrase sheets; deploy and a new .dmg. **In part**: docs, audit screens `sh-settings-hub-*`, deploy. The GitHub code paths stay until the service has run a while.

### Later, if wanted
- Finance's gist, Language Path's and Piano Path's on the same service (one service for all apps, like the push Worker); the watch's gist stays as it is. **Finance done** 2026-12-17: hub-sync's `/x/<name>` (one versioned sealed text per app), Move to the sync service in Finance settings, other devices follow by themselves, Delete the old gist.
- Export as Markdown on a tap (a folder or a zip, plain, for Obsidian or another app; **done** 2026-12-17 as a .zip, locked notes kept locked); a live Mac copy of the vault for Obsidian, Spotlight and Time Machine (not wanted for now, 2026-12-17).
- A domain of my own instead of `pages.dev`.
- Face ID unlocking the vault key through the passkey (the WebAuthn PRF extension; iOS / macOS 18+, uneven reports, to try on my devices first).
- A native shell on iOS for syncing while closed, a share sheet and widgets ($99/yr Apple developer account).

### Decided 2026-12-17
- **Address**: a free `pages.dev` one, no domain bought.
- **The service**: its own Worker and private repo, `hub-sync` (not inside push-worker).
- **Backups**: only on a tap, nothing scheduled; the backup file goes outside Cloudflare.
- **The GitHub vault**: read-only after the move; how long it stays is decided later.
- **No Mac copy**: only the app needs to see the vault; the files stay Markdown so an export can open elsewhere later.
- **The name** (2026-12-17): `minervault-hub` (Pages project, so `minervault-hub.pages.dev` unless Cloudflare adds letters).
- **The device copy** (2026-12-17): plain in IndexedDB as now; locked notes and locked files stay sealed.
- **GitHub sync removed** (2026-12-18, once the iPad had moved too): the app syncs only with the service. Gone: the GitHub client and its settings, the move, the Action's entry points (`enricher/run.ts`, `feed/run.ts`, `feed/files.ts`, `vault-template/`, `scripts/enrich-vault.sh`), Run now and EPUB requests in `.hub/requests/` and the EPUB and feed branches. Devices drop the old GitHub token from their secrets, and the first device to sync clears `.hub/requests/` and `.hub/moved.json` from the vault. The repo stays a read-only copy from the move. Also removed: Training's Bring in from Workout Path and the switch-over (the watch's files now follow the gist token alone), and the one-time `migrateLocked`.
- **Finance's gist removed** (2026-12-18, every device confirmed on the service): `src/finance/state/sync.ts` talks only to `/x/finance`; the token connect, Move to the sync service, following, Delete the old gist and Training's token shortcut are gone, and an old gist connection is dropped when Finance opens (a moved one keeps its key, without the token). Finance's sync pill shows only when something needs attention.

## 44. Images in notes (planned and built 2026-12-17)

Pictures in a note the way Apple Notes and Bear have them: dropped in on the Mac, pasted, or picked from Photos or the camera on the iPhone and iPad, shown in place, opened full screen.

- **Where they live**: each image is its own file in `Images/` (`Images/Image 2026-12-17 21.04.33.jpg`), embedded the Obsidian way, `![[Image 2026-12-17 21.04.33.jpg]]`, with an optional alt text and width after bars (`![[… .jpg|A sunset|480]]`), so the notes still open in Obsidian. On the sync service it's a big file like a PDF: sealed on the device, chunked into R2. Each device keeps a copy once it has shown it (IndexedDB `blobs`), so it shows offline.
- **Locked notes**: an image put in one becomes a locked file (`Attachments/<hex>.enc`, sealed with the files key, PLAN.md §25), shown as a picture. No plain copy anywhere.
- **Prepared on the device first**: at most 2400 px on the long side; photos as JPEG (quality 0.85), screenshots and pictures with transparency as PNG while small (a PNG over 1.5 MB without transparency becomes JPEG), GIFs as they are (they may move); HEIC turned into JPEG. Drawing it again drops the file's metadata, **the GPS location included**.
- **Not now**: reading an image's text with Claude (a later button, only on a tap); drawing on a picture (a sketch can hold one already).

### Milestones (179–184)
179. **Preparing an image**: `shared/images.ts` (DOM- and Node-free: the folder, names, the embed and its `|alt|width`, finding the embeds in a body, changing one, removing one, resolving a name to a path, the output format) with tests; `src/lib/imageprep.ts` (decode with the photo's orientation, shrink, the format, encode).
180. **Ways in**: dropping files on a note (the Mac: from Finder, Photos or a web page; a drop line shows where; dropped elsewhere on a note page they go at the end; any other file becomes a locked file), ⌘V / paste, `/image`, an image button on the keyboard bar and the format bar (Photos, camera, Files). Shown at once, uploaded in the background (offline too). The Mac app stops taking file drops itself (Tauri's handler would keep them from the page), and nothing dropped outside a note opens in the window.
181. **Showing them**: the editor and the reading view draw the image (its size remembered per device so it doesn't jump); a tap opens the viewer (full screen, pinch or double-tap to zoom, Share or save, Copy, Delete).
182. **Size and details**: an image's ⋯ in a note: Small, Medium, Full width (writes `|width`), Alt text (searched with the note), Replace, Open, Remove.
183. **Clean-up**: removing an image keeps its file for Undo; deleting a note takes its own images (like its sketches); Vault & settings → Files lists images no note uses, with their size, and removes them.
184. **Around the app**: the first image as the note's square in the Notes list (from this device's copy only); export and backups already take every file; audit screens and tests; FEATURES.md, CLAUDE.md.

## 45. EPUBs in the reader, and a word's meaning like Kindle's (planned 2026-12-19, built 2026-12-20)

Reading a book as an EPUB in the app, page by page like a Kindle, and a drawer from the bottom when one word is selected: what it means and its translation. Asked by the user, who chose: Google Translate for the drawer's translation (with Claude only on a tap, in context), pages rather than scrolling, and the drawer in the EPUB and PDF readers, the article reader and book chapters. This replaces milestone 69's plan (an EPUB turned into chapter notes, the file on the device only): the EPUB is now kept as a file, like a PDF, and read as it is.

- **Where an EPUB lives**: `EPUBs/<Title>.epub` in the vault's file storage (sealed and chunked into R2 like a PDF, kept on each device once opened). Its page is a saved link of `type: book` with `epub: "[[EPUBs/x.epub]]"`, so status, rating, topics, notes and highlights work as for any book, and it shows on the Books shelf and Home's Reading card. Title, author, language and cover come from the EPUB's own metadata (the cover goes to `Images/`). A book already on the shelf (from Apple Books or Kindle, same title and author) gets the EPUB added to it rather than a second page; a book page's More menu has **Add the EPUB…**. DRM-protected EPUBs (store purchases) can't be read, and the + sheet says so.
- **The reader** (the PDF reader's sheet, a second kind): the book's chapters in its spine order, each one's XHTML cleaned (no scripts, styles, forms or outside resources; headings, paragraphs, lists, tables, emphasis, images and links kept; images from inside the EPUB), set in the app's reading type with the Aa panel's size, font and theme, never the book's own CSS. **Pages**: CSS columns the height of the screen, one page (two side by side on a wide iPad or the Mac); turn with a swipe, a tap on the left or right edge, the arrow keys or Space; a tap in the middle shows or hides the bars. The bars: Contents (the book's table of contents), the chapter's title, "page 4 of 12 · 23%". A right-to-left book (Hebrew) turns the other way. Links inside the book go there (Back returns). Where I am is kept per book and synced (`.hub/books/places.json`, one book a line, the latest wins), so another device opens at the same place, and `progress:` on the book's page follows.
- **Highlights**: selecting a passage offers Highlight and Claude, as in the PDF reader; a highlight goes into the book page's `## Highlights` with its chapter as the comment (`[[EPUBs/x.epub#chapter=7|Chapter title]]`), shows marked in the reader (the CSS Custom Highlight API, so the page's text is never changed), and its chapter button on the book's page opens the reader there.
- **The word drawer**: selecting a single word (a long press on the iPhone and iPad, a double-click on the Mac) opens a drawer from the bottom over the page, which stays readable above it: the word, Say it (Google's voice when on), **its translation** (Google Translate, with the Google Cloud key the voices use; into Hebrew by default, into English when the word is Hebrew; one choice for all devices), **its definition** (Wiktionary, in the language Google detected; a form like "ran" or "Häuser" also shows its dictionary form's), then Highlight, **Save as a card** (into that language's Words note, as ⌘K does), **In this sentence** (on a tap only: Claude, from this device's key, says what it means here, with the sentence around it), and More (the full lookup in ⌘K). Several words selected: the Highlight and Claude buttons as today. Only the word goes to Google and Wiktionary; the sentence goes to Claude only on that tap. Not in a locked file, and **no Claude button on rsarchive.org text** (its robots.txt says `ai-train=no`; CLAUDE.md's Books rule); Google and Wiktionary get only the word there.
- **Google Translate**: Vault & settings → Voices becomes **Google** (voices and translation): a switch for translating words, Test, and the month's characters (a word is a few). It needs the Cloud Translation API turned on for the key; the drawer says so if Google refuses.
- **Not now**: reading an EPUB aloud (Listen), fixed-layout EPUBs (comics, picture books). Until the follow-ups below, a footnote link goes to the note and Back returns (a pop-up since §46).

### Milestones (185–190)
185. **Reading an EPUB**: `shared/epubs.ts` (DOM- and Node-free: the folder and names, `epubOf`, the chapter link and `chapterOf`, paths inside the zip, the place's format) and `src/lib/epub.ts` (unzipped with fflate; `container.xml` → the package: metadata, manifest, spine, the table of contents from `nav.xhtml` or `toc.ncx`, the cover, DRM found in `encryption.xml`; a chapter cleaned by an allowlist), with tests on small EPUBs made in the tests.
186. **Adding EPUBs**: the + sheet's file picker takes an EPUB too (`addEpub`, the PDF code made to carry both kinds: kept here, uploaded in the background, a page made or an existing book found), Add the EPUB… on a book's page, EPUBs in the vault without a page offered like PDFs, the cover into `Images/` and on the shelf.
187. **The reader, in pages**: the chapters in columns, turning (swipe, edges, keys), two pages when wide, the bars, Contents, links inside the book, right-to-left books, the Aa panel's type and theme, the place per book (synced, `progress:`).
188. **Highlights in an EPUB**: Highlight and Claude on a selection, the chapter link, marked in the reader, the book page's chapter buttons opening it there.
189. **The word drawer**: `src/lib/translate.ts` (Google Translate v2 from the browser with the device's key, cached for the session, characters counted), `components/WordDrawer.tsx`, the Google settings page, in the EPUB and PDF readers.
190. **Everywhere one reads**: the drawer in the article reader and book chapters; audit screens (an EPUB in the fixture, the reader, a highlight, the drawer with Wiktionary, Google and Claude answered by `mocks.ts`), tests, FEATURES.md, CLAUDE.md.

**As built** (2026-12-20): the drawer's last button opens Wiktionary's page for the word (the ⌘K lookup sits behind the reader's dialog); while it shows, the tab bar and + hide under it and Esc closes it, not the reader; on the Mac a click on a page edge waits a moment so a double-click on a word there selects it instead of turning. A second copy of an EPUB already on a page gets a page of its own ("… 2.epub").

### Follow-ups (asked by the user 2026-12-19: later, not forgotten)
- **Searching inside a book** (built 2026-12-23, §46): a search field in the reader's bar; matches listed with the words around them, by chapter; a tap turns to the page, the match marked.
- **Footnotes in a pop-up** (built 2026-12-23, §46): a footnote link (EPUB 3's `epub:type="noteref"`, or a link to a short note at a chapter's end) opens the note in a small pop-up over the page instead of going there.
- **Wikipedia in the drawer** (built 2026-12-23, §47): for a name or a term (a person, a place, an idea), Wikipedia's summary of it under the definition (its REST API, no key, only the word sent), most useful when Wiktionary has nothing.

## 46. Searching inside a book, footnotes in a pop-up; EPUBs from Apple Books (planned and built 2026-12-23)

The first two of §45's follow-ups, asked by the user on 2026-12-23, with two bugs they found first: an EPUB dragged onto a note on the Mac became a locked file named “The Three-Body Problem.epub.zip” that didn't open, and that file's ⋯ menu opened under the format bar, its last item hidden.

- **Apple Books' EPUBs**: Apple Books keeps an EPUB as a folder (`x.epub/`), and WebKit (Safari, the Mac app) zips a folder when it's dropped or picked, so the app got a zip of the folder. `unwrapEpub` (src/lib/epub.ts) makes it an EPUB again (the folder's files at the top, `mimetype` first and stored, `__MACOSX/` left out); `addEpub` always passes the file through it, and `.epub.zip` counts as an EPUB (`isEpubName`). **An EPUB dropped on a note** (not a locked one) goes to the Library as the + sheet adds it, or to the book already there with it, and the note gets a `[[link]]` to the book page; in a locked note it stays a locked file. **A locked file that is an EPUB** (`fileKind` "epub") shows as EPUB with a book icon and opens in the EPUB reader: the shelf's book with this EPUB, else one made then (my call: the reader keeps the place and highlights on a book page, so it needs one), with a toast.
- **Menus above the format bar**: a ⋯ `Menu` measures its room down to the top of a bar floating over the page (`.fmt-bar`, `.tabbar`), not the window's bottom, so it opens upward when the bar would cover it.
- **Searching inside a book**: a magnifier in the reader's bar (and ⌘F) opens a panel like Contents: a field, then every match (up to 500) by chapter, with the words around it and the match marked. It searches on the device over each chapter's text as the reader shows it, folded so case, accents and Hebrew points don't matter, a few chapters at a time. A tap closes the panel, turns to the match's page and marks it (the CSS Custom Highlight API, `kp-epub-find`); the footer then shows “3 of 19 · “query”” with previous / next (⌘G, ⇧⌘G) and × in place of the page count, and Back returns to where the search started.
- **Footnotes in a pop-up**: a link inside the book that is a note opens it in a small card by the link (below it, or above when there's no room) instead of going there: an EPUB 3 `noteref`, a link to an element marked as a note (`footnote`, `endnote`, `rearnote`, `note`), or a footnote's mark (a number, a sign such as * or †, a Roman numeral, or in a superscript) pointing at a short paragraph, list item, aside or definition (under 2,500 characters). The card has **Go to the note** (the old way, with Back) and closes on ×, Esc, a turn of the page, or a tap beside it (which doesn't also turn the page). Links in the note go there. Anything else (a link to a chapter or a heading) goes there as before.

### Milestones (191–193)
191. **Apple Books' EPUBs and the file menu**: `unwrapEpub`, `isEpubName` / `epubBaseName`, `addEpub` through it, `bookPageFor`, EPUBs dropped on a note to the Library with a link, the EPUB file card opening the reader, the Menu's room to the floating bars; tests (a zipped folder unwrapped and read, `fileKind`).
192. **Searching inside a book**: `foldForSearch`, `findInText`, `excerptOf` (shared/epubs.ts), `chapterText`, components/EpubSearch.tsx (`useBookSearch`, the panel), the reader's button, ⌘F, the marked match, the footer's steps, Back.
193. **Footnotes in a pop-up**: `footnoteOf` and `isNoteMark` (src/lib/epub.ts), the pop-up in the reader; tests; audit screens `epub-link` (the pop-up), `epub-note-go`, `epub-note-close`, `epub-search`, `epub-search-go`, `note-file-epub-menu`, `note-file-epub-open`, `note-drop-epub`; FEATURES.md, CLAUDE.md.

**As built** (2026-12-23): all of it in the UI audit on the iPhone, iPad and Mac in each theme, not yet on the real devices (the Mac app's drop of an Apple Books EPUB is what to try first). Wikipedia in the word drawer followed the same day (§47).

## 47. Wikipedia in the word drawer (planned and built 2026-12-23)

The last of §45's follow-ups, asked by the user on 2026-12-23: for a name or a term, Wikipedia's summary in the word drawer, under the definition.

- **What's asked**: Wikipedia's REST API page summary (`/api/rest_v1/page/summary/<word>`, redirects followed), no key, only the word sent, as with Google and Wiktionary (so on rsarchive.org text too). The wiki is the word's language: Google's answer when there is one (the lookup waits for it), else the book's, else English; for a word in Latin letters English is asked after the word's own wiki. Kept in memory for the session.
- **How it shows** (my call): under the definitions, **open** (Wikipedia, the article's title · its short description, the first paragraph clamped to five lines, a small picture when it has one, Read on Wikipedia) when Wiktionary has nothing for the word or the word looks like a name (a capital first letter, not all capitals); otherwise **one line** (Wikipedia · title · description) that opens it, so common words aren't crowded. A disambiguation page says the word has several articles, with a link. Nothing is shown when there's no article or Wikipedia doesn't answer.

### Milestone (194)
194. **Wikipedia in the word drawer**: `shared/wikipedia.ts` (`wikiLang`, `wikipediaApi`, `wikipediaPage`, `readWikiSummary`, `wikisFor`, `looksLikeName`; `tests/wikipedia.test.ts`), `src/lib/wikipedia.ts` (`lookupWikipedia`), the drawer's section and row; `mocks.ts` answers Wikipedia for “skill” and “cairn”; screens `epub-word` (the line), `epub-word-wiki` (open); FEATURES.md, CLAUDE.md.

**As built** (2026-12-23): checked in the UI audit on the iPhone, iPad and Mac in each theme, not yet on the real devices.

## 48. Words from the drawer to Language Path (planned in Language Path's PLAN.md §7h M8, built 2026-12-23)

Asked by the user on 2026-12-23, as part of Language Path's round of improvements: a word met in a book here should land in Language Path's queue.

- **How**: the word drawer gets **To Language Path** for a word in one of Language Path's eleven languages (`LP_LANGS`) on a device signed in to the sync service. It sends the word, its sentence (none on rsarchive.org text or a locked file: the same rule as Claude's In this sentence), the meaning a card would get, and the book's title to hub-sync's `/x/lp-inbox`, **sealed for Language Path's public key** (ECDH P-256 with a fresh key per word → HKDF-SHA-256 → AES-256-GCM): only Language Path, whose private key lives inside its own encrypted data, can open it. Language Path puts its public key there when "Words from Knowledge Hub" is turned on (its Settings → Sync), takes the words in after each sync and empties the inbox. A write names the version it read (409 → read again).
- Without Language Path's key in the inbox the drawer says to turn it on there. At most 300 words wait.

### Milestone (195)
195. **To Language Path**: `src/lib/lpInbox.ts` (`sealFor`, a copy of language-path's `src/lib/inbox.ts`: change both together; `canSendToLp`, `sendToLp`, `LpInboxOff`), the drawer's button and its sent / error line; `tests/lpInbox.test.ts`.

**As built** (2026-12-23): tests here and in Language Path (`tests/inbox.test.ts`), and a one-off check that a word sealed here opens with Language Path's code; not yet on the real devices (needs Language Path paired with the sync service).

## 49. A clean-up, the week ahead in Flashcards, a nudge to back up (planned and built 2026-12-23)

A review of the whole app on 2026-12-23 listed fixes, improvements, things to remove and features to consider. The user picked the fixes, the improvements, the removals, the dead code and two of the features, and asked for the Anime page to go: it wasn't used.

- **Edits survive this device's storage failing.** When IndexedDB refuses a write (a full disk, or iOS closing the database behind the app), the change stays in memory and is tried again, 2 s later and then less often, up to once a minute; a toast says to keep the app open, with Try now, and another says when it's saved. When the vault can't be read at start, the app says so and offers Reload. It never starts as an empty vault, which would have looked like everything was gone.
- **Removed**:
  - the Anime page, its Home card, the launcher's +1 rows, AniList and the imports. `Anime.md` stays in the vault as an ordinary note.
  - from the feed: 👍 / 👎, scores, thresholds, the Top order, what Claude's reading cost, and the automatic-run settings. All of it was left from before §21, when Claude read the feed. Old files still read.
  - star ratings on saved links (their control went on 2026-11-21; a `rating:` in a file is left alone).
  - what the move off GitHub left: the source of the old address's page and its workflow, and the code that cleared the old vault's files. The page already published there stays up until GitHub Pages is turned off, which waits for the user, like deleting the old vault repo.
  - functions only tests used, and unused CSS.
- **The week ahead** (Flashcards): a bar a day for seven days with the reviews due, today with everything overdue, for all cards or the page picked. New cards have no day until they're first answered, so they're only counted beside the total. Not shown until a card has been reviewed.
- **A nudge to back up** (my call on the details): Home shows a notice when no device has made a backup in 30 days, or ever. The date travels between devices as `lastBackup` in `.hub/settings.json`, so a backup on the Mac counts on the iPhone. Back up opens Vault & sync at Backup; Later hides the notice on that device for a week. Nothing is backed up by itself, and the notice waits for the first sync, so it doesn't ask for a backup another device has just made.

### Milestones (196–201)
196. **Storage failures**: `db()` reopens a closed database, `flush()` puts back what didn't save and retries, `init()` retries and then returns false, `onSaveTrouble`, `NotRead` in App.tsx; `tests/store-storage.test.ts`. The Google key's help names the app's own address. Tests run before a deploy.
197. **Lighter start**: the Shortcuts sheet, and with it the editor, load on demand (the startup file went from 1.45 MB to 1.06 MB); the audit keeps its last 10 runs; CLAUDE.md's details moved to `docs/` by area.
198. **Removals** and dead code, as above; one copy of the network code (`enricher/net.ts`); the shelf styles Books and Writing shared with Anime are now `shelf-*`.
199. **The week ahead**: `dueByDay` (shared/cards.ts), `WeekAhead` in views/Review.tsx.
200. **The backup nudge**: `lastBackup`, `backupLate`, `backupMade`, `shareLastBackup` (src/state/backup.ts), `components/BackupNudge.tsx`; audit screens `home-backup`, `home-backup-open`, `home-backup-later`.
201. **The audit signs in** (`hub: true` on a screen): the feed's screens had only ever shown "Connect the vault".

**As built** (2026-12-23): checked by the tests and the UI audit, not yet on the real devices.

## 50. A bug and security hunt (2026-12-23, fixed 2026-12-24)

Asked by the user on 2026-12-23: hunt for bugs and security issues. 17 found (by reading, and by running the parts on made-up data), all fixed after the user's yes.

- **Losing something**: Undo after a deletion had synced lost the note at the next sync; Undo couldn't bring back a PDF or EPUB this device had never opened; leaving the app right after a failed sync could push over another device's edit; once a sync found nothing new, the list of the vault's PDFs and pictures could be emptied, or keep the last one after it was deleted elsewhere.
- **Links**: renaming a note re-pointed links meant for a topic or another note of the same name.
- **Claude**: pictures from the web in an answer loaded by themselves, so a saved page with planted text could have sent words from the notes away inside a picture's address; and a link with a question in it asked Claude without a press.
- **Locked notes**: reminders showed a locked note's title; locking a device could leave a readable copy of the text last sent; `private: yes` or `"true"` didn't lock.
- **Passphrases**: a change that failed halfway (the vault's, or Finance's) left the key and the data apart.
- **The shell**: no Content-Security-Policy; the service worker could keep the wrong page for offline; two live connections at once; a freeze on a note with thousands of blank lines; footnotes doubled in embedded notes; an outdated message on the Unlock page.

### Milestones (202–206)
202. **Undo, renames and sync**: `removeFiles`, `renameFile` + `linkOpens`, `removePdf` + `isLeaving`, `SyncResult.other`, `knownVersion`, `startLive`; `tests/{hubsync,rename,pdf-undo,hub-client}.test.ts`.
203. **Claude's text and Ask links**: `noImages`, `<Markdown answer>`, `askNow` / `wasPressed`; `tests/no-images.test.ts`, `tests/nav.test.ts`.
204. **Locked notes and passphrases**: `privateIn`, `lockDevice`, `lockedTitle`, `changePassphrase` (both), `rewrapVaultKey`; `tests/{private,locked-device,finance-sync}.test.ts`.
205. **The Content-Security-Policy**: `public/_headers`, `tests/headers.test.ts`, the audit's `--site`.
206. **The rest**: `excerpt`, footnotes in embeds, the service worker's page (`tests/service-worker.test.ts`).

**As built** (2026-12-24): each fix has a test that fails on the code before it, except the Unlock message; every screen of the UI audit run under the new policy on the iPhone and the Mac layout (523), nothing blocked and nothing new found. With `--site` the locked PDF opens in the audit too (from `file://` it never did); the contrast check then flags its text layer, which is transparent on purpose. Not yet on the real devices, nor in the Mac app's window. **Found and left**: `readLine` in shared/nutrition.ts is slow on a line with hundreds of `[[`.

### Two more, found while checking (milestones 207–208, 2026-12-24)
207. **Opening offline**: since milestone 169 (2026-12-17) the service worker was never registered (the app starts after the page's "load" event, which it waited for), so a device set up since then didn't open offline unless reminders were turned on there. Behind it, two more: on install it kept only files named `boot-*`, not the others the app is now split into (a blank page offline after one launch), and not what the page had loaded before it took over (Finance, Training and Nutrition). `openOffline` (src/lib/offline.ts), `NEEDS` in public/sw.js; `tests/offline.test.ts`, `tests/service-worker.test.ts`.
208. **A trip page with a code block never closed**: adding a booking, a place or packing failed ("Maximum call stack size exceeded") or was written but not shown, and the sections after it were hidden. Such a fence now hides nothing (`fencesOf`, `codeLines` in shared/trips.ts); a fence is closed only by its own mark, as in Obsidian; `tests/trips.test.ts`.

**As built**: in Chrome, with the server stopped after one launch, the build before shows the browser's error page; this one opens, with the editor, cook mode, the session timer, sketches, the shortcuts, Training, Finance and Nutrition, also when every file took 0.4 s to come. On 280,000 made-up changes to trip pages without such a fence the result is the same as before. UI audit with `--site`, iPhone and Mac layouts: 523 screens, nothing failed, blocked or new. The audit itself now runs a device's screens in parts side by side, and its command fails when a screen is missing, didn't open or (with `--site`) logged an error. Not yet on the real devices.

## 51. Cook mode without timers (2026-12-24)

Asked by the user: the recipe timers weren't used. **Removed**: the timer buttons on a step's times, the running timers in cook mode and their dock elsewhere in the app, their ringing, and their notifications (a cook timer still running on a device is forgotten; its pending notification is taken off the server when that device next opens the app). A step's times are in bold in cook mode, as on the recipe's page. The kind of reminder "Cook and session timers" is now "Session timer" (its id stays `timers`, so each device keeps its choice). The session timer and fasts are as they were; the two pieces they shared with the cook timers moved: `unlockAudio` to `src/lib/bell.ts`, `fmtLeft` to `src/lib/dates.ts`.

## 52. The launcher without the app (2026-12-25)

Asked by the user: the launcher should open independently of the app and always be available on the Mac. Until now it worked only while the app ran: opening at login was off unless switched on (and then opened the window too), ⌘Q ended it, and closing the launcher hid the whole app, so the next ⌃⌥Space brought the app's window back with it.

- **Still one process**, not a second app: the launcher has no vault of its own, the main window's page answers it. A separate one would need its own copy of the vault and its own sync. So the app always runs and its *window* is what opens and closes.
- **Starts with the Mac**, in the background: no window, no Dock icon; again after a crash. On by default, one switch (Launcher always available) in place of Open at login.
- **⌘W, ⌘Q and the Dock's Quit** close the window; the Dock icon goes with it. **Quit Completely**, in the menu bar icon's menu, ends everything; logging out does too.
- **The app's window stays where it is** while the launcher is used: behind other windows, on another desktop, or hidden with ⌘H.
- **Up to date without a window**: the page syncs when the launcher opens and every 30 minutes, and an update of the site reloads it.

### Milestone (209)
209. `src-tauri/src/stay.rs`; `leave`, `settle_dock`, `give_back`, `tuck`, `keep_loading` in lib.rs; `set_always`; the setting; `catchUp` in mac.ts. The autostart plugin is gone.

**As built**: checked with a test copy of the app (its own identity, a local page in its windows) driven by a script, reading from macOS which app is in front, whose menus are showing and which windows are on the screen: starting before the network, ⌘Q, the Dock's Quit, a log out, full screen, another desktop, ⌘H, the Scratchpad, the switch off. Not yet tried by hand: the installed app with the real vault, a restart of the Mac, and the start after a crash.

## 53. Opening apps from the launcher (2026-12-25)

Asked by the user, who put the launcher on ⌘Space in Raycast's place. Agreed first:

- **Which**: everything in the Applications folders and macOS's own, with its icon, read again each time the launcher opens. ↩ opens an app or brings it forward.
- **Order**: first when its name starts with what's typed, the vault's results below; the apps opened most move up. A page of the hub with exactly the name typed ("notes") stays first, the app right under it.
- **⌘K**: Show in Finder, Quit.
- **Safety**: only apps from that list can be opened, not any file or command, and only by the launcher window. The list and what I open stay on this Mac.
- **Not in it**: finding files, a clipboard history, arranging windows.

### Milestones (210–211)
210. **Recording a shortcut in the Mac app**: WebKit doesn't focus a clicked button, so the recorder never heard the keys. Heard on the window now.
211. **Apps**: `src-tauri/src/apps.rs`, `capabilities/apps.json`, `shared/apps.ts`, `src/lib/apps.ts`, the rows in `Launcher.tsx`; `tests/apps.test.ts`. Added to the plan while building: a name typed in the other keyboard layout. Found while testing: the launcher and scratch windows made a device key they don't use, and could stand still on a Keychain question after a new build; they skip it.

**As built**: tried in a test copy of the app with the real page: 112 apps listed in about 70 ms; opening Chess (cold), switching to it with the app's window open behind, and quitting it from ⌘K. Not tried live: Show in Finder. Not yet tried by hand in the installed app.

## 54. Only EPUBs from rsarchive.org, made with the app closed (2026-12-25)

Asked by the user: no notes from the scraper any more, only an EPUB; it should go on when the app is closed, and offer to save the file when it's done.

- **Chapter notes gone**: "Make it a book" and the enricher's step for it. Chapters already in the vault stay and still open, with their highlights; nothing deletes them.
- **Made by the sync service**, not the page: until now the scraper ran in the open app, a page a second, and closing it lost everything. hub-sync gets a Durable Object of its own (apart from the vault's) that fetches a few pages a run and goes on from what it has. The scraper moves there; this repo's copy goes.
- **Offered on every device** until it's saved or discarded, a week at most: a card on Home, the link's page, and a message when it's ready while the app is open. Save needs a tap (the share sheet), so nothing is saved by itself. No push notification: it shows when the app is next opened.
- **What the service sees**: which book, and its public pages, kept until the EPUB is saved. Until now it passed the pages on and kept nothing; the vault stays sealed as before.
- **Pictures** stay in the EPUB. The scraper can leave them out (`images: false`), which only its command line's Markdown uses.

### Milestone (212)
212. hub-sync `src/epubs.ts`, `src/rsarchive/`; here `src/state/epubjobs.ts`, `components/Epub.tsx`; `enricher/book.ts`, `enricher/rsarchive/`, `src/jobs/epub*.ts` and their tests removed.

**As built**: GA 233 made from the real site by the service's own code in its test runtime (9 chapters, 25 pictures, 23 footnotes, 37 s; the file passes the structural check). Tested with made-up books: 73 pages over several runs with none fetched twice, a crash in the middle of a page, a page missing or busy, cancelling, a week unsaved.

## 55. A second bug and security hunt, with hub-sync and claude-jobs (2026-12-25)

Asked by the user on 2026-12-25: hunt for bugs and security issues in this app, hub-sync and claude-jobs. 22 found (by reading, and by running the parts on made-up data), all fixed after the user's yes. The numbers are the report's.

- **Typed text lost**: a note without a title kept only the first 60 characters of its first line (1); Done, Esc or a tap outside dropped what was typed in the + sheet and about thirty other forms (2); edits to a new link made while its page was being read went when it got its name, and a deleted one came back (6); a version put back didn't show in the open editor, and the next key wrote over it (7); the Mac's Scratchpad wrote over a line added on another device, and lost what was typed while the app's window reloaded, saying Saved (16).
- **The wrong thing done**: ↩ in the launcher ran the row of an earlier letter when the answer was a moment late (17); a corrected or removed recurring payment went back when another device opened Finance (9); a refresh of the dollar rate dropped settings made on another device (13); opening a book sent the other devices back to this one's page (15); a timed session that ended with the app closed was logged on the day it was next opened, or not at all (18).
- **The app or a page down**: a name cut in the middle of an emoji took down every page that linked to it (8); a character code that's no character lost the page or the feed it was in (21).
- **Locked notes**: Export backup had them in readable text (3); their text could go to Claude and to Google's voices (4); locking left readable copies: the pictures, an essay's snapshots, the coach's feedback, an insight grown from a locked day (5); a locked file's name let someone who knew the old one guess at the passphrase about 44,000 times faster than the note does (20).
- **hub-sync**: two devices saving an app's data at once could both be told it worked, and one was lost (10); the last text of a note left alone for 90 days was gone a day after it was changed or deleted, not 90 (11); 20 wrong requests an hour from anybody closed every way to sign in (12); a wrong setup code when rolling back signed the device out (14); Cloudflare's logs kept the address of every page read through `/fetch` (19).
- **claude-jobs**: deleting a job didn't stop Claude, and the job came back (22).

**Decided on the way**: Done becomes Cancel and Save once something has changed (saving on Done would also save what I meant to drop); a draft is kept only on the device, never of a locked note; "Plan the legs with Claude" stays on a locked trip (only the stops' names go, and the button says Claude); locked files' names are random, so two devices that lock one note before syncing give it two names, and the sync then keeps both.

### Milestones (213–220)
213. **Typed text and names**: `src/lib/{unsaved,draft}.ts`, `titleAndBody` / `noteParts`, `cutAt`, `mendNames`, `uri`; `tests/{unsaved,odd-names}.test.ts`.
214. **The launcher and the Scratchpad**: the held ↩, the kept forms, `ontoNote`, answered saves; `tests/{launcher,scratchpad}.test.tsx`.
215. **Edits meanwhile**: `asNow`, `inUse`, `follow`; `editor/filetext.ts`; `tests/{enrich-edits,editor-file}.test.ts`.
216. **Locked notes**: `isLocked`, `src/state/lockparts.ts`, `outgoing` / `openJson`, `newLockedName`; `tests/{locked-asks,locked-parts,export}.test.ts`.
217. **Finance**: `addedBy`, `mergeSettings`; `tests/finance-auto.test.ts`.
218. **The rest here**: `setPlace` and the reader's anchor, `ABOUT_CODE`, the session's day, `charOf`; `tests/{book-places,epub,signed-out,sit,entities}.test.ts`.
219. **hub-sync**: `rightCode`, `versions.until`, the version read after the body, 403s, no invocation logs or traces.
220. **claude-jobs**: `remove()` stops the call.

**As built** (2026-12-25): each fix has a test that fails on the code before it, except the log setting (19), which follows Cloudflare's docs. The audit's check for (15) found one more, fixed too: a picture that came while a book was opening left it a page early (2 openings in 12), and turning the phone or a new text size kept the page's number, not its words; the place is now the anchor of every layout (`land` in `EpubReader`, `firstWordOn`). Looking through the audit's pictures showed that what comes into a form without typing (a pasted map link, a product looked up, Claude's legs, cards and recipe) could still be dropped by Done; it counts as unsaved now. The whole UI audit (2,011 screens in 13 layouts) opened every screen with no error in the console, and has nothing the runs before it didn't have, but for a false alarm of its own on a PDF's invisible text, which it skips now. The launcher and the Scratchpad were run in Chrome with a main window beside them that answers late or reloads, not in the Mac app itself; claude-jobs against a stand-in for Claude. Not yet on the real devices. What was lost before can't be brought back. Also as they were: backups exported before (`knowledge-path-YYYY-MM-DD.json`) hold locked notes in readable text; locked notes keep the file name they have until they're locked again; pictures of notes locked before wait for "Lock them too".

**The four left at first** (2026-12-25, on the user's yes to those too):
- **Rolling the vault back** takes back the vault only. Cloudflare's recovery puts the whole database back, so hub-sync sets the rest aside in a second object just before (sign-ins, passkeys, the recovery code, the capture key, Finance's, Piano Path's and Language Path's data) and takes it again before it answers anything; if it can't, it answers nothing. The vault's wrapped key does go back: the locked notes of that time are sealed with the passphrase of that time. The settings page says both, and a roll-back that couldn't be done is told rather than shown as done.
- **A pairing code** is made for Knowledge Hub, Piano Path or Language Path and works only there. Which page a request comes from is only what the caller says, so before this a code meant for Piano Path could open the vault to whoever got hold of it.
- **Room to think** for "In this sentence" and Save a page: 2,000 tokens in place of 300 and 400; an answer that was cut is told, not shown as whole.
- **claude-jobs** no longer answers itzik-a.github.io.

Checked: tests for each, the roll-back's with Cloudflare's own recovery stood in for (it doesn't run outside Cloudflare); it hasn't been done on the live service.

## 56. A picture's size by dragging (2026-12-25)

Asked by the user, who no longer found how to size a picture: its ⋯ showed only while the mouse was over it.

- **⋯ always shown** on a picture in a note, on the Mac too.
- **A corner handle**: drag it with the mouse, a finger or the Pencil; the picture follows, and the width is written once, on release, as the `|480` Obsidian reads. 80 px at least; past the edge it's full width, with no number, so it stays full on a wider screen. ← → with the keyboard.

### Milestone (221)
221. `draggedWidth` in `shared/images.ts`, `SizeHandle` in `components/Images.tsx`, the audit's `note-image-drag` (touch, Pencil and mouse events). Pictures in a locked note are locked files and have no sizes, as before.

## 57. A better writing course (2026-12-25)

Asked by the user after a check of the course (§41) against its own lessons; items 1–4 and the small fixes approved, "baseline pieces" and "sample pieces" not yet.

- **The course waits for me.** A week lasts until I go on to the next one, offered when its lessons are read and its writing done; a lesson passed over stays on This week. Until now weeks followed the calendar and an unread lesson vanished with its week. A course started before this follows the calendar until I choose a week, but waits at a lesson not read.
- **14 weeks, not 12**: the first article gets four (question and outline, a bad draft, rest and rebuild, finish), one lesson each, and is about 800 words, not 1,500. No drill comes before the lesson that teaches it.
- **Only real work counts**: an empty insight note, seed, drill or article no longer does; after the course a week asks for an insight note *and* a mini essay.
- **The app does what the lessons say**, each step leads to the next, and the coach's feedback leads to a rewrite (milestones 223–225).

### Milestones (222–225)
222. **Pace and fixes**: `shared/course.ts`, `WEEKS`, `DRILL_LESSON`; a piece's tools fold to a line (an article's text began below the first screen of a phone); no ready-made goal on a mini essay; word counts in lessons 3 and 8, Klein's triggers (5: connections were the commonest in his cases, not contradictions) and Graham's "edge" (15) corrected, also in lessons already in the vault that I haven't changed (`hashes.json`); Hebrew sentences split in the workbench.
223. **The app does what the lessons say**: Freewrite runs ten minutes with a bell, then asks the questions (2); Franklin's passage comes from my highlights, is hidden, and comes back to compare (14); the reverse outline takes my own line per paragraph and can reorder the draft (17); the workbench in mini essays (20); a reading list on essays (21); rebuilding hides the draft while the new outline is written, and rests two days in both places (23). Names in lessons 18, 20, 22 and 23 match the buttons.
224. **From one step to the next**: a mini essay from an insight note's open questions, an article from a mini essay with its reading list; This week's buttons offer both.
225. **From feedback to a rewrite**: what I accept is a checklist on the piece; the next round of feedback, still only on a tap, is told and says what's fixed; the weakest criterion picks the next drill.

Not yet tried with a real answer from Claude: the new part of the feedback round (tested with made-up answers).

## 58. A PIN for locked notes (2026-12-25)

Asked by the user, who asked what locking a note adds when the whole vault is encrypted. Until now: on the device, nothing. A device with the passphrase kept locked notes readable and opened them without asking.

- **What a lock means now**, once the PIN lock is on for a device: locked notes stay encrypted on it and open with a 6-digit PIN, Face ID or Touch ID, together, until they lock again: 5 minutes away, the app restarting, or Lock now.
- **The second encryption stays for locked notes** (it's what keeps them closed on the device, in exports and in Obsidian) **and goes from the food log**, which the vault's encryption covers; a PIN to log lunch would be a nuisance. Exports, which leave that encryption, still lock it.
- **Off until it's turned on, and nothing changes before that.** Turning it on offers a backup first, asks for the passphrase (which also proves it isn't lost), and checks every note on the disk before the old way in goes.
- **A forgotten PIN loses nothing**: the passphrase opens the notes. So do 10 wrong tries.
- **What it's for**: somebody holding the unlocked phone or Mac, and a copy of the app's data. A program already running inside the app while the notes are open can still read them.

### Milestones (226–228)
226. **The food log**: `src/state/foodlog.ts`, the setting `foodOpen`, exports.
227. **The PIN lock**: `src/lib/notelock.ts`, `src/state/privacy.ts`, `sealOnDisk` in the store, `Codec.waits`, `components/NoteLock.tsx`; `tests/note-lock.test.ts`, the audit's `note-pin*`, `sh-notelock*`.
228. **Face ID and Touch ID** in the browser and the Home Screen app: a passkey's PRF output. Touch ID in the Mac app is not built (its window has no passkeys).

**Found while testing**: an interrupted turning on left a note that had been deleted, and not synced yet, readable; the new PIN after a forgotten one was never asked for. Both fixed. **Not tried yet**: Face ID on a real iPhone or iPad, Touch ID on a real Mac (tested with Chrome's made-up passkey device), and the lock in the Mac app itself. An older readable copy can stay in the browser's own database files until it tidies them.

## 59. No more food log (2026-12-25)

**Asked by the user**: remove the nutrition and food tracking; it isn't used.

- **Removed**: the Nutrition page, its Home card and sidebar link, a recipe's Nutrition per serving card, the launcher's "ate 2 eggs", the food database (USDA, 1.8 MB) and the script that made it, the targets, Open Food Facts, Claude's meal estimate and label lookup with their model choices, and the food log's own question when the PIN lock is turned on.
- **Kept**: recipes, the shopping list, and fasting in Habits. `Nutrition/` files stay their own kind: never in the notes, search, the graph or what Claude may read, and locked in exports.
- **What was logged** stays in the vault until I delete it: Vault & settings → Backup and more says how many files there are, with Delete them (asked first, with Undo; it goes from every device).

### Milestone (229)
229. **The removal**, `deleteFoodLog` (`src/state/foodlog.ts`), `lastJson` moved to `shared/last-json.ts` (roadmaps and trips use it); audit screen `settings-old-food`.

## 60. Quick actions on a note in the list (2026-12-25)

**Asked by the user**: quick actions when swiping or scrolling sideways on a note in the list.

- **Swiped right**: Pin / Unpin. **Swiped left**: Remind, More (Lock / Unlock, Move to folder, Add a topic, Select) and Delete. All of them were in the app already; nothing new in the files.
- **A finger or the Pencil**: a short swipe leaves the buttons open, a long one runs the outermost (Pin at once, Delete still asks). **A trackpad** (two fingers sideways, or Shift and the wheel) opens and closes them and never runs one, since its momentum would.
- **It gets out of the way**: a slanted scroll stays a scroll; a touch that starts within 20 px of the screen's edge is the system's (back); over a row the browser's own Back swipe is held off. A press elsewhere, a scroll or Esc closes the row, and that press opens nothing. Off in select mode.
- **The sides are the screen's**, for Hebrew notes too, so Delete is always in the same place.
- **Only the Notes list** (every section, tag and folder, and beside an open note). The Journal, the Library and the Inbox got it the same day (§61).

### Milestones (230–232)
230. **By touch**: `src/lib/swipe.ts` (the rules, `tests/swipe.test.ts`), `components/SwipeRow.tsx`, `quickActs` in `views/NotesView.tsx`; `Menu` can open on the page itself (`lift`) from a button of any look (`button`).
231. **By trackpad**: one gesture lasts until its scroll events stop for 140 ms, momentum included. (Changed the same day: the user found it laggy, as a second swipe was ignored until the first one's momentum had stopped. It now ends when the row is open or closed, and `newPush` tells the next push from the momentum.)
232. **Checks and docs**: audit screens `swipe-*`.

**Not tried yet**: a real iPhone, iPad or trackpad (tested with Chrome's made-up touches and scroll events), so the distances may want tuning (`src/lib/swipe.ts`).

## 61. Quick actions in the Journal, the Library and the Inbox (2026-12-25)

**Asked by the user**, after §60: the same swipe there.

- **The same buttons on the same sides**: Pin on the left; Remind, More and Delete on the right; a trackpad as in §60.
- **More follows the row**: a saved link has Set status and no Lock or Move; a journal day has Lock and no Move; in the Inbox there's also Keep without a topic. A journal day is deleted by its date ("the entry for Friday…").
- **Not the Inbox's Feed tab**: its entries aren't in the vault yet, so none of these fit; they keep Keep and Dismiss.

### Milestone (233)
233. `useQuickActs` (`components/quickacts.tsx`, the Notes list's too), `acts` on `NoteRow`, `ResourceRow` and `DocRow`; the More menu stops above the tab bar; audit screens `swipe-journal`, `swipe-library`, `swipe-library-status`, `swipe-inbox`, `swipe-inbox-topic`.

## 62. Dead code and a few bugs (2026-12-25)

**Asked by the user**: look for dead code and bugs in this app, Piano Path and Language Path. Read here: what had changed since §55, and Writing, the coach and sync; not the whole app. All fixed after the user's yes.

- **The sentence workbench could rewrite the wrong text**: it changed the first place in the note with the paragraph's words, so also the outline or part of an earlier paragraph. It now changes the paragraph picked, only in the draft. Found beside it: putting a mini essay in a new order failed when its outline was in the middle, and could leave the first paragraph under the outline's heading.
- **Two rounds with the coach in the same minute** were mixed up: Accept, Decline and the ticks did nothing. Rounds now go by the second.
- **Names of exports and backups** had the day and time in UTC: just after midnight, yesterday's.
- **Sync**: a request on a dead connection could hold up every later one; it's given up after 30 seconds of silence. A live connection that died without closing is noticed and opened again. (Found by reading; not seen happening.)
- **Dead code**: `currentMirror`, `seedsBetween`.

### Milestone (234)
234. **The fixes**: `replaceParagraph`, `reorderDraft`, `roundStamp`, `feedbackAt`, `localStamp`, `restartLive`, `src/lib/patient.ts`; `tests/{essay,coach,export,hub-client,patient}.test.ts`.

## 63. The rest of the app read for bugs and dead code (2026-12-26)

**Asked by the user**, after §62: check the rest of Knowledge Path too; then fix everything found.

- **What was saved could be lost**:
  - A link added to an exercise replaced its locked note, on a device that didn't have the passphrase (the PIN lock already refused it). Such a note is no longer written at all, and changing an exercise's links leaves the rest of its Links section alone.
  - An EPUB added to a book already on the shelf took away its author, cover and language.
  - Editing a loan added without its earlier payments took the ones added since out of Cash flow.
  - A text box still being typed in a sketch could be lost on Done; a sketch changed on another device while it was open here was overwritten.
  - A finished workout's RPE and note were lost on leaving its summary.
- **Links after a rename**: a link written with its folder, or to a subtopic of a renamed topic, could open another page of the same name, or none. Every link now opens after a rename, a move or a new topic what it opened before.
- **Did the wrong thing**: a question from ⌘K joined the conversation that was open, with its topic and locked notes; reminders turned on in their settings came only after a reload; "Top of the vault" made a folder called Untitled; Esc in a title kept what was typed; Explore's Try again forgot the question; dictation on the Mac went on after leaving the note; the Mac app links inside settings did nothing.
- **Coming twice**: a new feed source brought its backlog on its second run; a link in the service's inbox could be filed again.
- **Amounts**: "8-10 oz" and "1/2 inch" in recipes, "12,50" in an expense, "5 in to cm" in the launcher, "2 apples" and "1 apple" on the shopping list.
- **Smaller ones**, about thirty: ⌘B on bold text takes the marks off; the second copy of a picture in a note is the one that changes; ⌘V in a sketch pastes what was copied last; the next booking of a trip after midnight; the second paragraph of a highlight's comment; hints and labels that were wrong.
- **Dead code**: about twenty properties nothing passed, Training's old theme setting, stale comments. File sizes, Claude's prices, saving a copy of a file and "is this screen wide" were each written two to six times, now once.

**Loan payments the old bug had already taken out don't come back by themselves**: nothing in the file says whether the app or I removed them. From now on it does (`dropped`).

**Not tried**: a real iPhone, iPad, Apple Pencil or watch.

### Milestone (235)
235. **The fixes**: `keepLinks`, `writeNamed`, `withLinks`, `loanAddFrom`, `typedAmount`, `splitItems`, `nextBooking`, `src/lib/{format,media,status}.ts`; `tests/{rename,workout,finance-loan,finance-auto,finance-sync,epub-add,inbox,jobs,recipes,shopping,calc,expense,sketch,trips,linkread,editor,preview,reminders-sync,bulk,drills}.test.ts`.

## 64. The session timer goes on past its end (2026-12-26)

**Asked by the user**: keep the meditation timer going after the chosen time, so the whole time meditated can be logged; not by itself, with a button.

- At the end bell the chosen minutes are logged, as before, so a session never depends on the button. The clock goes on: "+3:12 since the end", on the timer, its dock and the habit's row.
- **Add 3 min · 23 in all** adds the extra to the same day, with Undo. **Keep 20 min** closes the timer. The minutes are the whole session rounded.
- It counts for two hours; after that it was forgotten, and nothing is offered. No bells after the end one.

### Milestone (236)
236. **Built**: `sitExtra`, `extraMinutes`, `addExtra` in `src/state/sit.ts`; `tests/sit.test.ts`; audit screen `sh-sit-extra`.

## 65. Habits in my own order (2026-12-29)

**Asked by the user**: make the habits reorderable, with the order showing on Home.

- **Reorder** on the Habits page shows a handle on each habit; drag (or ↑ ↓), then Done. The same on every device.
- Home's Habits card follows it, and so do the habits with their own card, unless Home's cards were put in order in Vault & settings → Home.
- By name until an order is chosen; a new habit goes last; a renamed or archived one keeps its place.

### Milestone (237)
237. **Built**: `habitsOf`, `setHabitOrder`, `moveHabitInOrder` in `src/state/settings.ts`; `HabitOrder` in `views/Habits.tsx`; `tests/habit-order.test.ts`; audit screen `habits-order`.

## 66. Opening the hub no longer stops YouTube (2026-12-29)

**Reported by the user**: on the iPhone, opening the hub while listening to YouTube stops the video.

- The first tap anywhere played a moment of silence, to get iOS ready for Google voices (§29), whether they were on or not. iOS takes any play as this app's sound and stops the other app's.
- Now only a tap that asks for speech does it (Listen, Say it, a voice sample). Those still stop YouTube, as they should.

### Milestone (238)
238. **The fix**: `unlockCloud` in `src/lib/cloudTts.ts`; `tests/audio-unlock.test.ts`.

## 67. A projection from another starting value (2026-12-30)

**Asked by the user**: a field on Finance's Projection for an absolute value, taken as if it were the asset's price now, so the projection starts from it and not from the market price.

- **Starting value**, first on the What if card. Empty is today's value. The chart, tiles and tables start from what's typed, with "Your plan" (from today's value) as the dashed line; the investments don't change.
- It's the value of what's picked. With several picked, it's split between them as they are today.
- It's kept for that pick only: an amount typed for one investment doesn't start another one, or the total.
- The tax counts the gain from the starting value. For RSUs, the shares still to vest change by the same percent.

### Milestone (239)
239. **Built**: `startValues` and `Tweaks.startTotal` in `src/finance/lib/projection.ts`; `startOf` in `components/WhatIf.tsx`; `tests/finance-whatif.test.ts`; audit screen `fin-whatif-start`.

## 68. A flashcard comes back when its button said (2026-12-31)

**Reported by the user**: the times on the answer buttons, and in the message after, aren't when the cards come back.

- FSRS moves each date by a few days at random, so cards learned together don't all come back together. It drew once for the button and again for the answer, so the two differed. Now the draw comes from the card and how often it was answered: the button, the message and the date kept are the same.
- The times never depend on how many cards there are.
- **Not explained**: the user also saw cards that had said a month come back after 10 minutes. Review sessions run through the app's own answering, saving and syncing, on two devices, never did that.

### Milestone (240)
240. **The fix**: `review` and `preview` in `src/lib/srs.ts` take the card's key; `tests/srs.test.ts`.

## 69. Pages that turn like paper (2027-01-01)

**Asked by the user**: a paper flip animation in the PDF and EPUB reader, like Kindle's and Apple Books'.

- **The curl**: the page folds over along a slanted line, with its shadows, and its print shows faintly through the back. With two pages side by side, the next page is on the back. A swipe holds the page under the finger: let go early, or move back, and it lies down again. Taps, keys and the trackpad turn it by themselves in about half a second. A key held down flips through without it.
- **PDFs page by page**: the reader was one long scroll, so it had no page to turn. Now it shows one page, or two on a wide screen (the first alone, then 2–3, 4–5), with a slider to go anywhere. The reader's **View** menu goes back to **Scroll**; the choice is kept on the device. Zoomed in, a finger moves about the page, and taps on the edges and the keys turn it.
- A PDF that reads right to left (its own setting, or mostly Hebrew or Arabic text in its first pages) turns that way.
- **Off**: Page turn → None in the Aa panel, or Curl pages as they turn in a PDF's View menu (one setting for both). Also off when the device asks for less motion, and in a chapter of more than 1 MB (a whole book in one file), where it would hold each turn up.

### Milestone (241)
241. **Built**: `src/lib/curl.ts`, `pageTurn.ts`, `pdfSpread.ts`; `components/PdfPages.tsx`, `PdfPage.tsx`; `turn` in `src/lib/reading.ts`; `tests/curl.test.ts`; audit screens `epub-curl…` and `pdf-…`. Measured in Chrome on the Mac, 60 frames a second; not tried in Safari or on the iPhone and iPad yet.

## 70. No more Books page (2027-01-01)

**Asked by the user**: drop the Books screen and the code only it needs; it isn't used.

- **Removed**: the Books page (`#books`, an old link opens Home) with its tabs and highlights list, its places in the sidebar, More, the Library and the launcher, Home's Reading card, Vault & settings → Books, and the sync with Apple Books and Kindle (§38): the readers, the bookmarklet, and in the Mac app the command that read Books' library and the Kindle window.
- **Kept**: every book in the vault, with its progress, notes and highlights. Books stay in the Library, and the ones being read are in Home's In progress card. The PDF and EPUB readers, EPUBs from rsarchive.org and imported chapters don't change.
- Books no longer come in from Apple Books and Kindle by themselves, and progress there no longer reaches the hub.

### Milestone (242)
242. **The removal**; `titleKey` and `authorKeys` moved to `shared/epubs.ts` (an added EPUB finds its book by them). The Mac app already installed works as before; the next build drops its part.
