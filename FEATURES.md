# Knowledge Path: features

A personal knowledge hub that runs as an installable web app on the MacBook, iPhone and iPad (with Apple Pencil). Everything (topics, saved material, notes, journal, habits, recipes and more) lives in a private GitHub repo of Markdown files, the **vault**, which also opens in Obsidian. This document lists what the app does, grouped by area. For how it's built see [CLAUDE.md](CLAUDE.md); for concepts and decisions see [PLAN.md](PLAN.md).

---

## Contents

1. [The app and the vault](#1-the-app-and-the-vault)
2. [Topics, the Library and the Inbox](#2-topics-the-library-and-the-inbox)
3. [Notes, the journal and the editor](#3-notes-the-journal-and-the-editor)
4. [Drawing with the Apple Pencil](#4-drawing-with-the-apple-pencil)
5. [Reading, highlights and flashcards](#5-reading-highlights-and-flashcards)
6. [Books and PDFs](#6-books-and-pdfs)
7. [Study paths and roadmaps](#7-study-paths-and-roadmaps)
8. [People](#8-people)
9. [Links between things: graph, mentions, related](#9-links-between-things-graph-mentions-related)
10. [The feed](#10-the-feed)
11. [Habits and timers](#11-habits-and-timers)
12. [Recipes, cooking and the shopping list](#12-recipes-cooking-and-the-shopping-list)
13. [Nutrition](#13-nutrition)
14. [Anime](#14-anime)
15. [Training](#15-training)
16. [Finance](#16-finance)
17. [Claude in the app](#17-claude-in-the-app)
18. [Privacy and locked notes](#18-privacy-and-locked-notes)
19. [Organising: search, pins, select mode](#19-organising-search-pins-select-mode)
20. [Home, appearance and settings](#20-home-appearance-and-settings)
21. [Reminders](#21-reminders)
22. [The Mac app](#22-the-mac-app)
23. [Trips](#23-trips)
24. [Writing](#24-writing)

---

## 1. The app and the vault

- **Installable web app (PWA)** on the iPhone, iPad and Mac Home Screen / Dock; works **offline** (a service worker caches the app; the whole vault is kept on the device in IndexedDB).
- **Layout**: on the iPhone a top bar, up to four tabs (**Home · Topics · Library · Notes** unless you choose others) then **More**, and a **+** button. **More** shows everything the sidebar has that isn't a tab, as a grid (Study paths, People, Writing, Ask the vault, the Inbox with its count, Graph, Flashcards, Reminders, Habits, Recipes, Trips, Shopping list, Nutrition, Books, Anime), then Pinned, Training and Finance; its tab gets a dot when the Inbox, cards due or a reminder is waiting behind it. **Edit tabs** there chooses this device's tabs (any of those places, Training and Finance too), in order, with a way back to the usual four; a chosen tab shows its count; from 768 px a light sidebar, like Bear's: quiet rows, the page you're on in grey, Add, search, Aa and a sync cloud (struck through when offline, red when sending failed) along its top; it scrolls as one, with foldable More, Pinned, Training and Finance sections, and can narrow to a rail of icons (⌘\\).
- **Every page like Bear's**: the pages sit on one plain surface, with no cards. Sections have a small grey heading, and items are rows with hairlines between them: the title, a line or two of text, the date, and a picture at the end when there is one. Page heads have faint icon buttons, and filters are small menus in one row ("Any status ▾ · Every topic ▾ … Newest first ▾"). The Inbox and the feed are lines rather than banners. Topics are a list, with subtopics as grey pills. Emoji sit bare, with no tile, and a page's buttons use the soft accent. Training and Finance too: workouts, routines and a workout's blocks are rows, with an accent strip on the routine you follow, the next workout in a rotation and a superset; Finance's cards are sections with small grey headings, its examples note a quiet line; the workout player, the tiles and the charts stay as they were.
- **Sync with GitHub** (until the vault moves to the sync service, below): every change is kept on the device at once and goes to the vault on **⌘S**, on leaving the app or switching to another app or window, on Done (the editor, the drawing sheet), on leaving a page, and at the latest 10 minutes after the first change; a request to Claude or a link to fill in goes at once. The vault is read on start, when the app comes back, on **⌘⇧S** (a toast says what came in), and every minute while an answer from the vault's Action is due. Leaving with one small change sends it in a single request that finishes even as the iPhone suspends the app. Only changed files download; each device's changes go up as one commit. A file changed on two devices is merged line by line; if the same lines changed, a `(conflict <date>)` copy is kept beside it, so nothing is lost. Habit logs, recipe "cooked" logs, the anime list, flashcards, sketches and app data merge item by item without conflict copies. A status pill shows the sync state.
- **The sync service** (your own, on Cloudflare; Vault & settings → Vault & sync → Sync service): every file is sealed on the device (AES-256-GCM with the vault's key, the file names hidden too) before it goes, so the service holds only sealed data; changes reach the other open devices within seconds; sign in with a **passkey** (Face ID, Touch ID), or with a code from a signed-in device (the Mac app), with a **recovery code** for when every passkey is lost; the devices signed in, each with Sign out; passkeys added and removed. The vault's key opens with your passphrase. **Move the vault here** (once, from the device with the newest copy) seals and sends every note and file, checks each one back, and stops the other devices writing to GitHub until they switch (Use it on this device); GitHub keeps a read-only copy. PDFs and locked files up to 512 MB once the service's file storage is on. **Versions…** (More, on any page): earlier versions for 90 days, compared word by word with now, any one put back. **Deleted in the last 90 days**, brought back with a tap. **Back up now**: one sealed file of the whole vault (PDFs and files too if you like) to Files or iCloud Drive, or Downloads on the Mac; it opens with the passphrase alone; **Restore from a backup** adds what's missing and puts back what differs, with Undo. **Export as Markdown**: the whole vault as plain .md files in their folders, in a .zip (PDFs and files too if you like), to open in Obsidian or any editor; locked notes stay locked (Meld Encrypt's format). **Roll the whole vault back** to any minute in the last 30 days (with the setup code). On the sync service the app itself fills in saved links, fetches rsarchive.org books, makes EPUBs and runs the feed (reading pages through the service), and the iPhone Shortcut sends links to the service's inbox, filed by the next device that opens. **On this device** says how much is kept here and frees the space of files that are in the vault.
- **Obsidian-compatible**: plain Markdown and YAML frontmatter, `[[links]]`, `#tags`, callouts, footnotes, `![[embeds]]`, aliases, templates. App-only data lives in `.hub/`.
- **Hebrew and English** throughout: per-line text direction in notes, right-to-left lists, Hebrew-aware search, Hebrew recipe headings, ingredients and foods.
- **Capture from anywhere**: the + sheet (link, note, recipe, PDF), the launcher in the Mac app (⌃⌥Space over any app; also `knowledgehub://` links from Raycast, Alfred or Shortcuts), a Mac bookmarklet, an iOS Shortcut, and the share sheet (`#capture?url=…`).
- **Created and updated dates** are stamped on notes and saved links and shown on rows, under a saved link's title and in a note's ⓘ panel.
- **External links** open in a new tab (in Chrome on the iPhone and iPad Home Screen app, in the default browser from the Mac app).
- **Shortcuts sheet** (`?`) lists every key and editor command.

## 2. Topics, the Library and the Inbox

- **Topics**: nestable subjects (folders make subtopics), each with a black-and-white line icon (picked from a grid, like Bear's) and an overview note. A topic page gathers its subtopics, saved links by status, notes, journal entries that mention it, study paths, recipes, people and **Explore** (Claude's suggestions of what to read next).
- **A topic's Timeline** (a tab on every topic page, made for History): saved links and notes placed by the years they're *about* (`period:`, e.g. `1789–1799`, `27 BC–476`, `5th century BC`, `1960s`, `1948–present`), people by their lives, and subtopics with a period as bands behind them (Ancient, Medieval, Modern…), on one axis whose long empty stretches are squeezed. What has no period yet is listed below it, a tap away from the **Period** sheet (also in the More menu of saved links, notes and topics, and as a line under their title).
- An item belongs to a topic through its `topics:` property, a link to the topic's note, or the topic's tag, so journal entries and loose notes get filed just by linking.
- **Saved links (resources)**: articles, videos, books, podcasts, papers, courses, sites. Each has status (saved · up next · in progress · done), progress, rating, author, topics, summary, my notes and highlights.
- **The enricher** (a GitHub Action in the vault) fills in new links: title, author, image, site, the readable article text, and with a Claude key a summary and suggested topics. Summaries can be automatic or on request only. iOS Shortcut captures are renamed to their real title.
- **Videos**: YouTube (incl. Shorts, live, start times) and Vimeo links show a card that loads a privacy-friendly player only on tap.
- **Library**: every saved link, filtered by status, type and topic, sorted by date, title, author or recently updated.
- **Inbox**: items with no topic yet, with suggested topics one tap away, or "Keep without a topic". A second tab holds the **Feed** (§10).

## 3. Notes, the journal and the editor

- **Notes**, organised like Bear: sections (**Notes**, **Today** (made or changed today), **Todo** (a task left to tick), **Untagged**, **Locked**, **Other** (study paths, templates and the app's own notes)), then **tags as a tree** (`#philosophy/stoics` under `#philosophy`, pinned tags first) and, folded, folders. One list of rows: the title, two lines of the note's text without Markdown's marks, the date under them ("11:40", "Tue", "3 Dec") and a small picture of the note's first sketch or web image, pinned notes first. Above the list one row: the section and its count, then ⋯ (sort by updated, created or title; Journal; Graph; Select notes), search and a new note. On the Mac and iPad the sections and tags sit in the sidebar under Notes, as in Bear (a column of their own when the sidebar is narrowed); on the iPhone the section's name above the list opens them. New note in a tag's section gets that tag, in a folder's that folder. Remembered per device.
- **A note beside the list** on the Mac and the iPad in landscape (like Bear): the note opens in a third column and the list stays where it was; links, Back and ⌘K open notes there too. The note's ⋯ menu has Bear's three layouts: the note only, notes and the note, or the sidebar, notes and the note. ⌘F finds in the note only.
- A **Journal** with a calendar (one file per day) and the **Graph** tab. A tag's page (`#tag`) lists everything with it, saved links too.
- **A note is a page**, like Bear's: no card, a centred column, and at the top right only **BIU** (the format bar, on the Mac), **ⓘ** and **⋯** (find, listen, show in graph, pin, lock, add a sketch, attach, the layouts). Its topics and tags are grey chips at the end of the note. Scrolled past the title, a slim bar keeps it at the top.
- **The ⓘ panel**: **Statistics** (words, characters, paragraphs, read time, created, updated), **Contents** (the outline, the heading you're in marked; a click goes there) and **Links** (Linked from, Unlinked mentions with Link / Link all, Related). A popover on the Mac and iPad, a sheet on the iPhone.
- **The format bar** on the Mac: a floating capsule at the bottom of the note with headings, a task, lists, quotes and callouts, bold, italic, highlight, link, table, attach, sketch and more; BIU shows or hides it (per device). Touch screens keep the keyboard bar.
- **Notes open ready to write**, like Bear: notes, journal days, people, topic overviews and a saved link's notes are always in the editor (no Edit / Done); the keyboard comes up by itself only for an empty note, and changes go to the vault a minute after you stop typing (and when you leave the note or the app).
- **Live preview**, like Bear's: headings show no `#` (on the line you're on, a small H1 / H2 / H3 in the margin opens a menu to change the level or make it text); bullets in the accent colour, hollow one level down; **bold**, *italic*, ~~struck~~, `code`, ==highlights== and links show their Markdown only while the cursor is inside them; #tags are pills; a link to a note not written yet is dimmed; a tap on a link or tag opens it, a tap on a box ticks it (and ticked items sink, as in reading). Backspace at a heading's start makes it text, at a list item's start moves it out a level. Images, sketches (a tap draws on it), embedded notes, locked files and tables are drawn in place until you put the cursor in them; callouts get their colour, footnote marks are small numbers and card lines read “Question → Answer”. The Aa panel's Editor row switches to plain Markdown.
- **The editor** (CodeMirror): per-line direction, `[[` and `#` completion (aliases too), Markdown shortcuts (⌘B ⌘I ⌘K, ⌘↩ toggles a task, ⌘⌥1–3 headings, ⌥↑/⌥↓ moves list items), wrap-on-type for `*` `_` `=` `~` `` ` ``.
- **Slash commands**: `/todo`, `/h1`–`/h3`, lists, quotes, callouts, tables, code, dividers, `/footnote`, `/today` `/yesterday` `/tomorrow`, `/sketch`, `/dictate`, `/ask`, `/shortcuts`, and one per template.
- **Keyboard bar** above the iPhone/iPad on-screen keyboard: a floating rounded bar, like Apple Notes', that scrolls sideways and also shows the completion menu. On the iPad it sits over the page, beside the sidebar.
- **Find and replace** (⌘F); the outline and the word count with reading time are in the ⓘ panel (a word count stays under other editors).
- **Bear's small touches in the editor**: code blocks as a box with their ``` lines hidden until you're inside, light task boxes, grey tags, links in the accent colour without an underline, and with a mouse a heading's fold arrow in the left margin.
- **Edit Link**, like Bear's: the pencil after a web link opens a small panel with the link's text and address and **Show preview**, which draws the link as a card (the picture and site of your saved link with that address, else its text and site). The Markdown stays a plain link that Obsidian reads (`[text](url "preview")`).
- **Paste a URL over text** to make a link; a bare URL offers "Save as link".
- **Dictation** through the browser's speech recognition (Hebrew when the line is Hebrew).
- **Templates** in `Templates/` with `{{title}}`, `{{date}}`, `{{time}}` and formatted dates; built-in starters are offered.
- **Rendering**: `==highlights==`, Obsidian callouts, footnotes, embedded notes (`![[Note]]`, `![[Note#Heading]]`), clickable task boxes, hidden block ids.
- **Checklists sink** like Apple Notes: a ticked item moves below the unticked ones (can be turned off).

## 4. Drawing with the Apple Pencil

- **Pictures** in notes: drag them in on the Mac (from Finder, Photos or a web page; a line shows where they'll land, and dropped anywhere else on the note they go at the end), paste them (screenshots too), or tap the picture button on the keyboard bar or the format bar, or type `/image` (Photos, the camera or Files). Each one is made smaller on the device first (at most 2400 px, a JPEG for photos, PNG for screenshots, GIFs as they are) and loses its metadata, the location where a photo was taken included. It shows at once and goes to the vault in the background, offline too; other devices download it the first time they show it and keep it. Tap a picture for full screen (pinch, double-tap or ⌘+ to zoom; copy, share or save, remove; its alt text, which search finds). Its ⋯ in the note: Small, Medium, Full width, Alt text, Replace, Remove. A note's first picture is its square in the Notes list. Pictures are files in `Images/`, embedded as `![[Image 2026-12-17 21.04.33.jpg]]`, so Obsidian shows them too. In a locked note a picture becomes a locked file. Deleting a note takes its own pictures; Vault & settings → Vault & sync → Pictures lists the ones no note shows, to delete.
- **Sketches** are plain SVG files in `Sketches/`, embedded in notes as `![[Sketch ….svg]]` (Obsidian shows them as images). Tap one in a note to keep drawing.
- **Tools**: ballpoint, fountain pen, pencil (with graphite grain and **tilt shading**), highlighter, stroke eraser and partial eraser, lasso, text boxes, images.
- **Feel**: pressure-sensitive width, smoothing with three "Steady" levels, predicted strokes for low latency, pressure strength per pen.
- **Colours**: four inks, any colour from the system picker, and pinned colours shared across devices.
- **Lasso**: move, resize, rotate, recolour, copy / cut / paste / duplicate (also into another sketch), delete; **To text** turns selected handwriting into a text box.
- **Shapes**: hold the pen at the end of a stroke to snap it to a line, circle, ellipse or rectangle (snapped to the grid on grid and dot paper).
- **Ruler**: move with a finger, rotate with two, angles snap to 15°.
- **Paper**: blank, lined, grid, dots or music staff, in three spacings; a default for new sketches.
- **Zoom and gestures**: pinch to zoom and pan (1–4×), two-finger tap undo, three-finger redo, trackpad pinch and ⌘+/⌘− on the Mac.
- Two devices drawing on the same sketch merge stroke by stroke.
- **On the iPhone** the tools take one row: the drawing tools scroll sideways, a dot showing the colour and size opens a panel with both, ••• holds draw with a finger, ruler, image, paper and delete; undo and redo sit in the header.

## 5. Reading, highlights and flashcards

- **Article reader** for a saved link's text; **select a passage → Highlight** (with a comment), also in book chapters and PDFs.
- **Aa reading panel**: theme, font (System, New York, Iowan, Rounded), size, line spacing, justified text, page width and the editor (Live preview or Markdown), per device.
- **Listen**: read any article, chapter, note, journal entry or summary aloud with the device's own voices (Hebrew and English chosen per paragraph); the paragraph being read is marked (in a note, in the editor); a dock plays across pages with speed, skip and "pick up where I stopped".
- **Google voices**: with your own Google Cloud key (Vault & settings → Voices), Listen and a word's Say it use Google's most natural voices (Chirp 3 HD where a language has them), switched on and off there or in the Aa panel, with a voice per language there too; clips are saved on the device, the characters sent each month shown; off, or when Google can't be reached, the device's voice reads.
- **Find on page** (⌘F) with highlighted matches; a search result opens with its words found.
- **Flashcards**: turn any highlight into a card; `==words==` become a cloze. Spaced repetition with FSRS, a due count in the sidebar and on Home, cards that follow edited highlights.
- **Words, looked up and kept as cards**: in Search (⌘K) or the Mac launcher, `def kot` (or `define`, or one or two words alone → Look up) shows the word's meanings from Wiktionary in every language that has it, your languages first (Vault & settings → Search & launcher → Words), the rest folded; a form like *kota* offers its dictionary form. `tr cat to greek` translates English into another language with Claude, when you tap More with Claude (Claude is never asked by itself). **More with Claude** (⌘↩) adds gender, key forms and an example sentence. ↩ keeps a meaning as a flashcard (`kot (Polish, noun)::cat`) in that language's note, `Words/Polish words.md`, made on the first save; Tab edits the card first, ⌘Z undoes. A word note shows how many words and how many to review, with **Review**, which reviews that note's cards alone; the Flashcards page can show cards from one page; a word card has **Say it** (the device's own voice for the language).
- **Cards Claude writes**: More → **Make flashcards with Claude…** on a saved link, note, journal day, person or study path (one stage at a time, with what its steps link to): Claude drafts 5–15 question-and-answer and cloze cards, each with the passage it rests on; tick and edit, then they go into the page's `## Cards` section as plain Markdown (`Question::Answer`, the Obsidian Spaced Repetition format). Cards written there by hand count too. **Harder questions** uses Opus. In review, a question card shows its answer on Show; **Type the answer** asks for it first. In the page the cards read as a list and start folded; the Flashcards page's All cards starts folded and shows questions only.
- **Fold sections** while writing: a chevron after a heading folds its section, one before a list item folds its sub-items (Bear-style; on a touch screen a heading's chevron always shows); `…` opens it again; folds are remembered per page on each device, `## Cards` starts folded, and the cursor or a find going into a fold opens it.

## 6. Books and PDFs

- **Books** (`#books`; the sidebar's More, the Library's book button, Home's **Reading** card): the books among the saved links as a shelf: **Reading** (a cover, the author and a bar for how far, and where it comes from), **Want to read** (covers, Up next first) and **Read** (by the year finished) and **Highlights**: every book's highlights in one place, by book, with a search over the quotes and your notes, one book at a time if you like, a tap opening the book at that highlight, and the flashcard button on each. **All books / Kindle & Apple Books** chips choose whether books saved by hand or from study paths show too; the choice is the same on every device, and Home's Reading card follows it.
- **Apple Books and Kindle** (Vault & settings → Books): your books come into the Library with how far you've read, a finished book as Done with its date. **Apple Books** syncs from the Mac app, which reads Books' own library on the Mac (with iCloud sync on, that includes the iPad and iPhone); covers come from Open Library. **Kindle** syncs from the Mac app's own Kindle window (sign in to Amazon there once; it shows only when Amazon asks), or with a bookmarklet on read.amazon.com in any browser; progress is Amazon's own figure, as your Kindle app last synced it. A preview says what will change before anything does; a book you saved yourself is linked, not copied; a status you set is never moved back; nothing is removed, so it can run again any time, and one Undo takes a sync back. Highlights and notes come along into each book's Highlights (the location or chapter with each, repeats skipped); one you delete in the app stays deleted, and nothing is ever written back to Kindle or Apple Books. Books you haven't started stay out unless you turn them on; samples never come in. **PDFs** come in from one Apple Books collection of your own ("PDF books" unless you name another in Vault & settings → Books, where the collections found are offered), even unopened, their file-name titles tidied; other PDFs and audiobooks stay out. The Mac app syncs both again quietly when it starts.
- **Books from the Rudolf Steiner Archive**: "Make it a book" on an rsarchive.org link imports every chapter as a note (paragraph numbers, footnotes, dates, places, translator, German original), with a contents card, previous/next navigation and highlights that cite the paragraph. Nothing from rsarchive.org is sent to Claude.
- **EPUB on request**: the enricher builds an EPUB and the app hands it to Books or Files (never kept in the vault).
- **PDFs**: add a PDF as a saved link; it's stored in the vault (up to 20 MB, larger ones stay on the device) and read in a built-in reader with zoom, selectable text, highlights marked on the page, and "p. N" links back from each highlight.

## 7. Study paths and roadmaps

- **Study paths**: ordered checklists of saved links, notes and tasks, with progress bars; a page listing In progress / Not started / Done.
- **Roadmaps**: a path with `##` headings becomes stages, each with its own count and a "Now:" link to the current stage.
- **Make a roadmap**: a topic's Explore card has a Roadmap tab. A few questions (why, how deep, what you know, hours a week, formats, language; remembered for the topic), then Claude plans the stages from this device, searching the web so every title is real and using what you've already saved. The draft shows on every device; untick what you don't want, then Make the roadmap writes the path and a suggested saved link for each new work (with Undo).
- **Following one**: the topic page shows each roadmap's current stage and next step (tick it there); Home's In progress card shows roadmaps under way with their next step; Explore's "What to do next" follows the roadmap; finishing a stage says so and offers flashcards from it.
- Make a path (or add to one) from any selection of items.

## 8. People

- **A note per person** in `People/`: born / died (BC dates too), other names (aliases that `[[links]]` resolve to), role, picture, topics.
- **People page**: by era or name, a topic filter, find by name or role, and a **timeline** of lives on one axis (long empty stretches compressed).
- **Who wrote what**: saved links' authors are matched to people (handling "Last, First", co-authors), so a person page lists their **Works**, what's **About them**, and where they're **Mentioned in**; an author line offers **+ Person** for a new name.
- **Claude profiles** on request: a short profile with dates, aliases, role, topics and links into the vault, plus a **To read** list of sources to save.

## 9. Links between things: graph, mentions, related

- **Graph view**: every note and link on a force-directed canvas, coloured by topic or kind; optional tags, unresolved links and people; pan, zoom, drag; a **local graph** around any page.
- **Linked from** (backlinks) on every page (for notes, people and journal days in the ⓘ panel's Links, with their unlinked mentions and related pages).
- **Unlinked mentions**: places where a page's name or alias is written without a link (Hebrew prefixes understood), with Link and Link all; also mentions inside saved articles.
- **Find links in this note**: link every page a note names, in one step.
- **Related**: pages that share links, topics, tags, authors or words, with the reasons shown.

## 10. The feed

- **Sources** (RSS sites, YouTube channels, Google News searches) and **feed topics** that group them, all set up in the app.
- A **collector** runs in GitHub Actions on **Run now**, without Claude: each new item becomes an entry with its headline and the feed's own excerpt, under the feed topics its source covers; the same article from two feeds, and near-identical headlines, become one entry with every source.
- **Feed tab in the Inbox**: by day, topic chips, each entry with its sources; **Keep** (becomes a saved link with its summary, under topics you pick, with suggestions), **Dismiss**, 👍 / 👎.
- **Settings**: run history, source health, days to keep, feed topics with how many sources cover each.
- The feed's data lives on its own branch, so the vault's history never holds it.

## 11. Habits and timers

- **Habits**: daily, N times a week, or whenever; with an optional amount and unit; streaks, this week, the last 30 days, a heatmap and a log. Each has a line icon (meditation, reading, a pill, a walk…), and the checks are soft grey discs that turn red once done.
- **Timed habits** (e.g. a fast): Start asks for a length (12–48 h, other, open-ended; now or earlier), a ring shows progress, End logs the hours.
- **Meditation-style session timer** for habits counted in minutes: full-screen, settling time, singing-bowl bells (they ring even with the iPhone's silent switch on), pause, end and log; the screen stays on and sessions add up through the day.
- A habit can have **its own card on Home**.
- A habit can have a **reminder time**: a notification on days it's still due (see [Reminders](#21-reminders)).
- Logs from two devices merge without conflicts.

## 12. Recipes, cooking and the shopping list

- **Recipes** with servings, times, grouped ingredients, numbered steps, notes, rating, tags and a **Cooked** log; Hebrew or English.
- **Import** from a link (the enricher reads the page's recipe), from pasted text, or start from a name; turn a saved link into a recipe with **Make it a recipe**.
- **Scaling** by servings or ×, with proper fractions.
- **Units**: metric by default (cups → grams by ingredient, °F → °C, inches → cm), or as written.
- **Cook mode**: full screen, tick off ingredients, one step at a time in big type (swipe or arrows), tap a time in a step to start a timer, several timers at once that ring and vibrate, the screen kept awake, Done logs the day.
- **Shopping list**: add a recipe's ingredients at the chosen scale; items sorted into aisles (English and Hebrew), duplicates added up, tick off, clear with Undo, edit as text.
- **Ask Claude for a recipe** from what you have or want; save it, ask for another idea, or change the request.
- **Nutrition per serving** card on each recipe, with Log a serving.

## 13. Nutrition

- **A food log per day** (locked/encrypted from the start), by meal, in plain lines like `100 g tofu` or `200 גרם חזה עוף`, or a serving of a recipe.
- **7,283 foods** from USDA's SR Legacy database plus 354 common foods with English and Hebrew names; your own foods from a label.
- **Targets** from the National Academies' DRIs for your sex and age, protein by body weight, optional calories; supplements counted on days their habit is ticked.
- **Day and 7-day views**: protein and calories, macros, and every vitamin and mineral with over-limit / low / getting there / met, and which foods supplied it.
- **Adjust amounts** with steppers and multipliers; fix unmatched foods.
- **Look up a product** on Open Food Facts (name or barcode), from a **label photo**, or by having Claude find it on the web.
- **Claude's estimate** turns a free-text meal into lines to check.
- A Home card shows today's protein and calories and what's low this week.

## 14. Anime

- One note, `Anime.md`, with **Watching**, **Want to watch** and **Watched** lists (episodes, rating, date finished, notes).
- **AniList** integration: covers, episode counts, genres, studio, score, synopsis, and airing times ("2 new episodes", "Ep 15 tomorrow 17:30"); English, Romaji or Japanese titles.
- **+1** an episode from the page or Home's **Watching** card; the last episode asks "Finished?" with a rating.
- Drag to order Want to watch; sort Watched by date or rating.
- **Import** from an AniList username or a MyAnimeList export, safely repeatable.

## 15. Training

The former Workout Path app, built in:

- **Today**, workouts, routines, an exercise library (with notes as vault notes), history per session and per exercise.
- A full-screen **workout player** with timers and beeps that mix with music; a **Resume** bar if you leave mid-workout.
- **Garmin watch** app kept in sync through a gist: Training writes the watch's files after each change, and Update on the watch pulls them.
- A Home card with today's or the next workout per followed routine.
- Data stored in the vault (`.hub/workout/`) and merged item by item across devices.

## 16. Finance

The former Finance Path app, built in, and kept **out of the vault**:

- **PIN lock** (locks on start, after 5 minutes away, and after 10 wrong tries forgets the device's copy); data encrypted on the device and synced, encrypted with Finance's own passphrase, through your sync service (kept apart from your notes; changes reach open devices at once), or a GitHub gist before Move to the sync service.
- **Overview**: net worth over time (net of loans), this month (its expenses split into recurring and one-off), upcoming payments.
- **Choose what counts in the total**: each investment can be left out of the total (Investments → Choose the total, or the switch in its edit sheet). Net worth, its chart, the Home card and the combined projection then leave it out; it keeps its page, is marked "Not in total", and can still be picked on Projection.
- **Cash flow**: transactions by day or category, or **Recurring**: the month's expenses split into recurring (recurring items and loan payments) and one-off, each recurring item with what it cost that month, the ones not due that month (a yearly bill) with their next date, the one-off spending by category, what recurring costs come to in an average month, and the 12-month chart as recurring against one-off; categories, recurring items (every month, every 2 months or every year), purchases in payments, search, a 12-month chart.
- **Investments**: sources with balance history and projections.
- **What if** (Projection): try other numbers without changing the investments: every expected return changed by some points or set the same for all, monthly contributions at a percent of the plan, an extra amount each month, another inflation rate, and the tax on the gains (25% to start; keren hishtalmut and pension untaxed unless tapped). The chart, tiles and tables follow it, with "Your plan" as a dashed line and the difference; the result shows the tax, the total after tax and after tax in today's money. Each number can be stepped with − and + or typed in, with no upper limit (the period too, up to 100 years). Kept on the device; "Back to my plan" clears it.
- **Market value today**: an investment can list what it holds (US stocks and funds by ticker, coins by symbol, plus cash) and is then valued at market prices, with today's change and, from each holding's average price (in the currency it trades in), its gain and the gain in percent, with the total's; or, for a pension or keren hishtalmut track, its latest balance is moved with the fund it follows (SPY for an S&P 500 track) and the dollar, marked as an estimate. Net worth, the Home card and the projections start from today's values. Prices from Twelve Data (a free key, set once in Finance settings and synced) and CoinGecko; only ticker symbols leave the device. **Save as balance** keeps a market value in the history.
- **RSUs**: an RSU investment holds grants (the company's ticker, the grant date, and the vesting dates pasted from the equity portal: a date and the shares on each line, day/month or month/day, previewed before saving). Each batch is yours from its date: vested shares count in net worth at today's price, the rest shows as still vesting, with the next vest, a chart of what vests each year, and shares sold per batch. An after-tax estimate under Section 102's capital-gains track (the price at grant as income, the rise as capital gains; the 24-month date shown), beside net worth too. Future vests come into the projections on their dates. **Sell now or wait**: for each grant, at today's price or one you type, what selling would bring now, on the 102 date and once everything has vested, each before tax, the income tax and capital-gains tax (rate and the amount it's on), the tax in all and what's left; with the shares held now compared between selling today and on the 102 date. "Yours now" and "Still vesting" have their own colours.
- **Cards you arrange**: on Overview, Investments, an investment's page and Projection, a card folds from its heading (remembered on the device) and the page's Arrange button sets the order of its cards (drag, or the arrow keys; the same on every device).
- **Loans**: fixed or prime-linked (Shpitzer), with schedules and payments added to cash flow automatically.
- **10-year projection** with contributions, fees, inflation and low/high runs; ILS and USD with a daily exchange rate.
- Encrypted backup files; a Home card that hides amounts until you choose to show them.

## 17. Claude in the app

Always from the device, with its own key; the vault's GitHub Action never calls Claude.

- **Ask the vault** (`#ask`: the sidebar, ✦ in the phone's top bar, ⌘K → "Ask Claude: …" or ⌘↩, ✦ on a topic page): a question answered from my notes, journal, saved links (summaries and saved articles too), people, study paths and recipes, with numbered citations that open the page at the passage and a Sources list. Claude searches and reads on its own (the steps show while it works), cost and model under each answer. Follow-ups in a thread; the last 50 threads stay on the device. **Save as note** (Notes/Asked/, with footnotes and the shared topics) or **Add to note**; suggested questions; **Also the web**; **Include locked notes** (that thread isn't kept). Food days, habits, Finance and Training data, templates and rsarchive.org text are never sent.
- **From the device, with its own key** (never stored in the vault): **Ask the vault**, **/ask** in a note (streamed, then put where the cursor was), **Claude** on a selected passage (Explain / Define / Context / Ask, picked each time, then streamed; keep it in the note or as a highlight comment), **Summarise** a saved link (only when asked: a summary from the page text the Action saved, plus topics it isn't filed under and tags from your own tags, as chips to tap, or Not these), **Ask about this link** (from its saved article, else Claude opens the page itself; keep the answer in your notes) and, when nothing from the page was saved, **Save the article with Claude** (Claude opens the page and its text is saved for Read here, highlights and Summarise) or **Paste the article** yourself (no Claude; either way the toast then offers Summarise), **person profiles**, **Explore** for a topic and **roadmaps** (Opus by default; they run in the background, so you can leave the page, with a word count and Stop), **Read it with Claude** for a recipe page without recipe data, **Ask Claude for a recipe**, **flashcards** written by Claude, Nutrition's **meal estimate** and **food lookup**, **More with Claude** on a looked-up word, and the lasso's handwriting **To text**. The model per feature (Haiku / Sonnet / Opus) is chosen once for all devices, and the month's spend from each device is shown.

## 18. Privacy and locked notes

- **The whole vault is encrypted on the sync service**, locked or not; each device keeps a readable copy (protected by the device's own encryption).
- **Lock** any note or journal entry to go further: its body is encrypted with your passphrase (AES-256-GCM, compatible with Obsidian's Meld Encrypt plugin), its file gets a neutral name so the title is hidden too, and its sketches are encrypted as well. Only a device where the passphrase is typed can read it (there it's kept readable, like other notes, until **Forget the passphrase here**); an export keeps it encrypted; Ask the vault, Google voices and the Notes list's previews leave it out.
- One passphrase per device unlocks them; without it, locked notes stay sealed and are never sent in the clear.
- **Locked files**: attach PDFs, pictures, text or any file to a note or journal entry (the paperclip, More → Attach a file, `/file`, the keyboard bar, or Attach files in the + sheet's Note form). They're always encrypted, on the device as well as in the vault, with their names hidden, and open only in memory while shown. Pictures put in a locked note become locked files. Pictures show in the note, PDFs open in the reader, text files in a viewer, and anything else can be shared or downloaded. Up to 20 MB each on GitHub, 512 MB on the sync service. Changing the passphrase doesn't re-upload them.
- The food log is always locked; Finance never touches the vault.
- **Secrets on the device**: the vault token, the Claude and Google keys, the push and gist settings and the sync service's session are sealed with a key that never leaves the browser (IndexedDB, not readable text); the passphrase is kept only as keys that can't be read back. In the Mac app, whose window can't keep such keys, they're in the macOS Keychain instead.

## 19. Organising: search, pins, select mode

- **Search** (⌘K): instant, Hebrew-aware, ranks people by name, includes book chapters' full text and sketches' words. It also finds pages to go to (Shopping list, Flashcards with how many are due, Settings…) and things to do by name: log a habit today, start or end a fast, +1 on a show. Typed text offers a new note, a line in today's journal or items for the shopping list; a word first picks what to make (`buy milk, eggs`, `j …`, `remind me to …`, `ate …`, `person …`, `recipe …`); `def …` and `tr …` look a word up. Last, Ask Claude and a web search (Google unless changed in Vault & settings → Search & launcher; `yt …`, `w …`, `wh …`, `m …`, `gh …`, `ddg …` search one site). With nothing typed: today's journal, what's going on (cards due, a running fast, habits still to do) and what you use most.
- **Answers as you type** (⌘K and the Mac launcher): a sum (`12*3`, `15% of 340`, `340 + 17%`, `sqrt(2)`, `2k / 3`), a unit (`5 km in mi`, `350f to c`, `70 kg in lb`, `2 cups flour in g`, `100 km/h in mph`, `3 tb in gb`), a currency (`100 usd in ils`, `₪250 in $`, `50 eur`; the ECB's daily rates, fetched only when a currency is typed) or a time somewhere (`time in tokyo`, `3pm ny in tel aviv`, `15:00 london to israel`) shows as the first row; ↩ copies it. Nothing about you is sent for these.
- **Typed in the wrong layout**: `ahbv` (Hebrew typed on the English keyboard) or `,usv` finds what `שינה` or `תודה` would, with a "Did you mean" row that puts the right text in the field; the other way too.
- **A quick expense**: `spent 45 coffee`, `paid $12 lunch`, `₪45 coffee` or `שילמתי 30 קפה` → Add an expense: the amount and ₪ / $, what for, the day (⌘← ⌘→), the category guessed (the last expense with the same note, else a word like coffee → Eating out) and changeable (↑ ↓ or a tap); ↩ adds it to Finance, ⌘Z takes it back. When Finance is locked its PIN is asked right there; opened that way, Finance locks again 5 minutes after the last quick expense.
- **Claude on the clipboard**: `clip` lists Fix spelling and grammar, Translate (Hebrew ↔ English), Summarise, Explain; `clip what does this mean?` asks your own question. Claude answers only when you pick one (Haiku by default, this device's key); ↩ copies the answer, ⌘S keeps the text and the answer as a note, ⌘↩ asks again. In the launcher they show when there's text on the clipboard.
- **Preview** beside the rows (the Mac launcher, and ⌘K on a wide screen with a mouse): the chosen page's text, a saved link's summary and notes, a recipe's ingredients, a person, a topic's overview; a locked note shows only that it's locked. ⌘P hides or shows it.
- **Pins**: pin any item and tags; they show on Home, in the sidebar, at the top of every Notes section (notes) and first among Notes' tags (tags).
- **Select mode** in the Library, Notes, Journal, Recipes and the Inbox: delete, set status, add or remove a topic, make a study path, pin, lock, move to a folder, copy as links, all with one Undo.
- **Undo** toasts after every change; deletions always ask first.

## 20. Home, appearance and settings

- **Home**: today's journal, in progress and up next, a highlight to revisit, habits, Training, Finance, Nutrition, Watching, recipes to cook again, flashcards due, feed to review, pinned items, the notes and study paths changed last (Recent notes), reminders coming up. Cards fold per device; which ones show and their order is one choice for all devices.
- **Themes**: System, Light, Dark and Sepia per device; **accents** (Plum, Blue, Teal, Green, Amber, Indigo, Crimson, Graphite) shared across devices, with matching tab icons.
- **Vault & settings**: in three groups. Connections: the vault and sync (with locked notes and filling in saved links), Claude (the key, and a model per feature folded away), Google voices, reminders, the Mac app. The app: appearance and checklists, Home's cards, search. Other: saving from other apps, backup, shortcuts. Longer explanations fold under "How it works"; what can be typed in Search is in the Shortcuts sheet (?).
- **Robust updates**: parts that load on demand recover gracefully when a new version is deployed while the app is open.

## 21. Reminders

- **Notifications while the app is closed**, on the iPhone and iPad (the Home Screen app) and the Mac: a fast reaching the length chosen when it started (and halfway, if wanted), a habit not done by its reminder time on days it's still due, a cook or session timer ending on the device that started it, and **your own reminders on notes**. Flashcards never notify and nothing goes on the app's icon: the count of cards due is in the app (sidebar, Home).
- **A reminder on any page** (notes, saved links, journal days, people, study paths, recipes, topics, chapters): More → **Remind me…** with quick picks (later today, this evening, tomorrow morning, next Monday), a day and time, and a repeat (once, every day, week, month or year). The page shows 🔔 the next time under its title; a one-time reminder that has rung shows **Rang** with **Clear** until you clear it. It's kept in the note (`remind: 2026-12-08T09:00`, `repeat: weekly`), so Obsidian shows it too.
- **New reminder** (+ → Reminder): a title, a time and details make a note with the reminder on it, waiting in the Inbox.
- **Reminders page** (sidebar → More → Reminders, or from the settings): the ones to clear, then everything coming up; a **Reminders** card on Home for the next 7 days.
- **Set per device**: each device turns reminders on with a tap and chooses which kinds it gets.
- **Send a test**, now or in a minute (to lock the phone first); **Coming up** lists the next reminders for this device; other devices can be removed from any device.
- **Private by design**: each reminder is encrypted on the device for the device it goes to, so the reminders server (your own Cloudflare Worker) and Apple's or Google's push services see only sealed bytes and when to send them.
- The schedule reaches two weeks ahead and updates itself after a sync or a change (a tick, a fast, a review, a timer); a tap on a notification opens the habit, the review or the recipe.

## 22. The Mac app

- **Knowledge Hub for Mac**: the same app in its own window, with a Dock icon and its own menus (⌘N new, ⌘K search, ⌘, settings, Today's journal, Reload, Full screen). It shows the live site, so every update arrives without reinstalling; the vault is entered once, as on the iPhone.
- **The launcher, from any app**: **⌃⌥Space** (changeable) opens a Spotlight-like box over whatever you're doing, on the screen the pointer is on. It searches the vault like ⌘K (the same rows), and its first row saves the link on the clipboard or in the Safari or Chrome tab in front (optional) to the Inbox. ↩ runs a row, ⌘↩ asks Claude, **⌘K** lists a row's other actions (open the web page, copy as a `[[link]]` or the web address, add the clipboard to the end of a note, pin, ask Claude about it), **⌘Z** undoes what it just did, **Tab** opens the capture form (a link or a note, a topic, a status), `def kot` opens a word to keep as a flashcard, Esc closes, and you're back where you were. What it saves goes to the vault at once.
- **A floating Scratchpad**: **⌃⌥N** (changeable in Vault & settings → Mac app; also the menu bar icon, the launcher's "Scratchpad" and `knowledgehub://scratch`) shows a small note that stays on top on every desktop, for jotting while you work; again hides it. It's one note, `Scratchpad.md`, the same in the app on every device, saved as you type; ⌘↩ makes a new note from it (the first line the title) and empties it, ⌘Z right after brings it back.
- **Links from other apps**: `knowledgehub://search?q=…`, `note?text=…`, `journal?text=…`, `shop?text=…`, `capture?url=…&title=…&text=…`, `open?title=…` (or `?path=`), `scratch`, for Raycast or Alfred quicklinks, Shortcuts and scripts (the list is in the Shortcuts sheet, ?, under What you can type in Search).
- **Menu bar icon**: Search & capture, Scratchpad, Today's journal, Flashcards (with how many are due), a running fast's time so far, Open, Quit.
- **Links open in your browser** (Chrome) instead of inside the app.
- **Stays running**: closing the window (⌘W) keeps the app in the menu bar and the Dock, with the shortcut ready; ⌘Q sends anything unsent before quitting. Optionally **opens at login** (Vault & settings → Mac app, with the shortcut and the browser-tab option).
- **Bear's window**: no title bar; the window's buttons sit over the top of the sidebar and the window drags by the sidebar, the list's head and the note's top bar.
- **Small**: about 10 MB, drawn by the same engine as the iPhone and iPad (WebKit).

## 23. Trips

- **Planning a trip**: sidebar → More → Trips, or + → Trip: a name, the dates (optional; an idea has none), the cities and who's coming. Each day of the trip gets its own section. The trip is one Markdown note in `Trips/`, readable and editable in Obsidian, and the Trips page lists the trips under way, coming up, ideas and past ones.
- **Places**: + Place searches for a place by name, near the trip's places or its first city (place names in English), or takes a pasted Google Maps, Apple Maps or OpenStreetMap link (short `maps.app.goo.gl` links too in the Mac app); a long-press (or right-click) on the map drops a pin and names it from what's there. Each place has a kind (see, eat, drink, shop, do, stay), an optional time and a note, and stays in **Places** until it's put on a day.
- **The plan**: the places not on a day yet, then each day with its stops in order: drag a stop to another day or another place in the day on the Mac and iPad with a mouse, or use its ⋯ (Move up / down, To day N, Back to Places). Tick a stop when you've been. Name a day ("Belém"), add or remove days.
- **Getting there**: under each stop, how you get to the next one (🚶 12 min, 🚋 tram 15E…), how far it is with a walking time, and a **Directions** button that opens Google Maps (walking when it's close, public transport when not, or the way the leg says). **Order the day** (the day's ⋯) puts its stops in the shortest order from where you're staying; stops with a time keep their place, and Undo puts it back. **How do I get there?** (a stop's ⋯) and **Plan the legs with Claude** (a day's ⋯) ask Claude, only when you tap Ask Claude, from this device with its own key: it searches the web for lines, times and fares, and you check and change its answer before Save writes the legs.
- **The map**: every place with a location, numbered and coloured by day, with each day's route as a line; chips show all, the unplanned places, or one day; a tap on a pin shows its card (open it, Directions, Google Maps); "where I am" on request. Beside the plan on a wide screen, a tab on the iPhone. Map tiles you've seen stay on the device for offline use.
- **Bookings**: flights, trains, buses, ferries, cars, stays, tickets and tables, in time order: when, what, the reference (a tap copies it), the price, the link. The next one shows at the top of the trip and on Home. **Remind me** in a booking's sheet (the evening before, 3 or 1 hours before, or a time you choose) sends a push reminder; it follows the booking if its date or time changes. When you add the trip's first reference, the app offers to **lock** the trip so it's stored encrypted.
- **Packing**: a checklist; add several at once with commas.
- **Home**: a Trips card with the next trip, its next booking and today's stops while a trip is under way.

## 24. Writing

A course in learning to write, from no experience, for a journal, insight notes and articles (PLAN.md §41; the research behind it is there).

- **The Writing page** (`#writing`; the sidebar's Writing, Home's **Writing** card): **This week**: today's journal entry with what the day asks and a "never miss twice" line (one missed day doesn't matter, two do), the week's two lessons, what to make this week with a bar (6 journal days, 4 seeds, 3 insight notes, 2–3 mini essays, the article), the week's drill, and the last two weeks' words as squares. **Course**: the 12 weeks with their lessons, the current one marked. **Pieces**: insight notes, mini essays, articles and drills written so far. The ⋯ menu makes a new insight note, mini essay or article, starts the course again, or moves it a week back or ahead.
- **Start the course** begins it today (one choice for every device); weeks run from that day. After week 12 the page keeps the rhythm: journal daily, an insight and a mini essay each week, an article a month.
- **24 lessons**, two a week, each a short page: the idea, why it works (the research, in plain words), an example, the steps, an exercise, and **flashcards** for the steps (they join Flashcards once the lesson is opened). A lesson is copied into the vault the first time it's opened, so it can be annotated; its page shows the week and lesson number, **Mark done** and **Next**. Topics: writing as thinking, freewriting and What? So what? Now what?, plain words, characters and actions, moments worth digging into, digging from a distance, seeds, summaries, one idea per note, closed-book writing, reading around a question, own words, linking, Franklin's imitation, starting from a question, the mini essay, the reverse outline, the curse of knowledge, sentence combining, three versions of every sentence, Peterson's outline, the bad first draft, resting and rebuilding from memory, and finishing.
- **Reflect on journal days** (today and the two days before, once the course has started): a small card over the entry with **Freewrite** (What? So what? Now what?), **Dig** (a moment that bothered you, asked from a step back: as "you", or by your name with "Dig in the third person"; if it still hurts, it says to write what happened and dig in a day or two), **Savour** (a good moment replayed, not analysed) and **Seed** (a `#seed` line, or one of five kinds: connection, coincidence, curiosity, contradiction, stuck). Each puts its prompts at the end of the entry with the cursor on the first. The same as slash commands anywhere: `/reflect`, `/dig`, `/savour`, `/seed`, `/seed-connection`…. Hidden from the card's ⋯ or Writing's ⋯.
- **Seeds** (Writing → Seeds): every `#seed` line in the journal and notes, newest first, with its kind, where it was planted and how old it is; filter by kind. **Grow** makes an insight note from it (the seed quoted, its day in `seeds:`, the seed's line then ends `→ [[the note]]`), **Write more today** adds a line about it to today's entry, **Drop** makes it `#seed/dropped` (each with Undo). Grown and dropped seeds fold away below. Once a week a **weekly review** card asks to re-read the week's seeds. Seeds count toward weeks 3–4's goal.
- **Insight notes** (`Writing/Insights/`, one idea each, the title a claim): new from Writing's ⋯ or by growing a seed. Under the title a panel: the **stage** (Seedling, Budding, Evergreen), a **checklist** (the title is a claim; one idea; written from memory first; an example; 100+ words; 2+ links; what I understand now; what's still unclear; four of them it checks by itself, the rest I tick), and **sources**: added by name, kept **closed** (names only, no links) while the first version is written from memory, then **Check against sources** opens them as links to read again and correct (Close the book hides them again). The note ends with "What I understand now" and "Still unclear".
- **Essays** (`Writing/Essays/`: mini essays of ~300 words and articles): a panel under the title with the **stage** (Question, Draft, Revise, Done, each with what it means; Done records the day finished, the first move past Draft the day drafted), the piece's **goal** (a specific one helps most), **words** toward a target (300 to 3,000; an article counts its `## Draft` only), a **reverse outline** (each paragraph's first sentence and length, long ones marked) and **snapshots**: Keep a snapshot copies the text as it is, Compare shows what changed since word by word (+added / −removed), and a snapshot can be restored or deleted (Undo for each). Locked pieces have no snapshots.
- **Articles, Peterson's way**: an article's panel lists his steps, ticked as the article gets there: a question that grips you (the title), an **outline** of 10–15 sentences (counted from `## Outline`), a **bad draft** a quarter longer than the target (The draft is done starts the rest), **three versions of each sentence** in the **sentence workbench** (pick a paragraph; each sentence with up to three rewrites, the best one picked; Put it in the draft, with Undo), **rest** 3 days, then **Rebuild from memory**: a snapshot, then a new empty outline and draft with the old ones kept under `## Old draft` to rebuild from.
- **Drills**, each a note in `Writing/Drills/` (`2026-12-16 Cut it`), started from the week's card (Start) or Writing's ⋯, with a template and a measure in its panel: **Cut it** (a paragraph under Before, a third shorter under After), **Summary in 100 words** (80–110 counts; what was read added under Sources, closed until checked), **Franklin's imitation** (notes on a passage, the passage written from them, then the original pasted and compared word by word), **Sentence combining** (sets of short sentences written for the course, three ways to join them, Another set), **Three versions** (three versions of a sentence and the one kept), **Explain it to an outsider** (80+ words; words of 12+ letters listed as ones an outsider may stumble on).
- **The writing coach** (Claude as a coach, never the writer; only on a tap, from this device with its own key, the model chosen for "Writing coach", Sonnet by default; **never a locked page**): **Coach** on an insight note's, essay's or drill's panel, and Writing coach… in a journal day's ⋯ and Reflect ⋯. **Feedback**: you score the piece yourself first, 1–4 on four criteria for its kind (a journal day: concrete, feeling, meaning, next; an insight: a claim, own words, support, connected; an essay: one claim, support, order, plain), then Claude's scores sit beside yours with a reason each, one strength and **at most three priorities** (where, what, why, and a question to ask yourself), each to **Accept** or **Decline**. **A new reader** says what it understood and where it got lost, with no advice; **Dig deeper** (journal) asks questions grounded in what you wrote; **The case against** (insights, essays) makes the strongest argument against the claim and says what would settle it; **Example rewrite** rewrites only the one passage you pick, with the moves that matter, only when you ask. Each answer is kept with the piece (earlier ones folded below).
- **Progress** (Writing → Progress): **Words a week**, a bar for each of the course's 12 weeks (the journal and every writing piece, this week last); **The 84 days**, a square for each day of the course, filled where 50+ words were written, with the longest run and how often two days were missed in a row; the **Portfolio**, insight notes by stage, then finished essays and evergreen insight notes; **You and the coach**, your scores beside the coach's for each criterion, whether the gap is closing, and how many priorities you accepted or declined.
- Writing files live in `Writing/` in the vault (`Course/`, `Insights/`, `Essays/`, `Drills/`), as ordinary notes that open in Obsidian; the lessons sit in Notes' Other section.

