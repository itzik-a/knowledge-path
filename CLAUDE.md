# Knowledge Path

A personal knowledge hub (React, built with Vite, hosted on Cloudflare Pages at minervault-hub.pages.dev), used on a MacBook, an iPhone and an iPad with an Apple Pencil (installed to the Home Screen): topics of interest, the resources collected for each, study paths and highlights, and my notes and journal filed under the same topics. The data is a vault of Markdown files (it also opens in Obsidian, through Export as Markdown), synced end-to-end encrypted through my own sync service (PLAN.md §43; until 2026-12-17 a private GitHub repo, `itzik-a/knowledge-vault`, kept as a read-only copy). See `PLAN.md` for the concepts, milestones and decisions. `FEATURES.md` lists what the app does, by area, for a reader: when a feature is added or changes, update it there too.

## How it's built

Vite + React 19 + TypeScript. Node 22 (`.nvmrc`). On this Mac `npm start` runs `nvm use` and then the dev server; `npm run dev` alone runs the local server (also reachable from the iPhone on the same Wi-Fi); `npm run build` typechecks the app and the enricher and builds into `dist/`; `npm test` runs Vitest (`tests/`). `npm run audit` (outside the sandbox) is the **UI audit** (`scripts/ui-audit/`, its README): the real app plus a hook (`window.__audit`, only in the audit's build), a made-up vault (`fixture.ts`), headless Chrome over a pipe as an iPhone, iPad and Mac in each theme, every screen and flow in `screens.ts` screenshotted and checked by rule (`checks.ts`: overflow, clipping, overlaps, the end of a list under a bar, tap targets, contrast, safe areas, RTL, text on text); the report is `.ui-audit/latest/report.html` (gitignored), with my review from `review.json` on top (`npm run audit:report`); the last 10 runs are kept, and any with a review. A screen with `hub: true` is signed in to the sync service (the feed, the backup nudge). A new page, sheet or flow gets a line in `SCREENS`.

**The layout**: `shared/` is the vault's formats and logic, free of the DOM and Node so the app, the enricher and the tests share it; `src/state/` changes the vault (one write, one Undo toast); `src/lib/` is what the browser needs; `src/views/` pages, `src/components/` sheets and pieces; `src/workout/` and `src/finance/` are Training and Finance; `enricher/` and `feed/` read other sites, run on the device by `src/jobs/`.

**The details are in `docs/`, by area. Before changing a part, read its file, and update it there when the change is done** (a new feature goes in the file for its area, not here):

| File | Read it before touching |
|---|---|
| [docs/vault-and-sync.md](docs/vault-and-sync.md) | The vault, the store and sync: `shared/vault.ts`, `index.ts`, `seed.ts`, `sealed.ts`; `src/state/{store,db,actions,sync,hubsync,join,backup,history,exportmd}.ts`; `src/lib/{vaultsync,secrets,passphrase,route}.ts`; `src/jobs/start.ts`; the created / updated stamps |
| [docs/notes-and-editor.md](docs/notes-and-editor.md) | Notes and the editor: `components/Editor.tsx`, `components/editor/`, `NoteBody`, the Notes tab, live preview, slash commands, the keyboard bar, `src/lib/markdown.ts` |
| [docs/images-and-locked.md](docs/images-and-locked.md) | Pictures, locked notes and locked files: `shared/{images,private,attachments}.ts`, `src/state/{images,privacy,attachments,lockparts}.ts` |
| [docs/sketches.md](docs/sketches.md) | Sketches (Apple Pencil): `shared/sketch.ts`, `src/lib/{ink,handwriting}.ts`, `components/SketchSheet.tsx` |
| [docs/reading.md](docs/reading.md) | Saved links, books, PDFs, EPUBs, Listen: the article reader, `shared/{books,bookimport,pdfs,epubs,translate,wikipedia,video,linkread,summary}.ts`, `components/{PdfReader,EpubReader,WordDrawer,Listen,Mentions}.tsx`, `enricher/` |
| [docs/feed.md](docs/feed.md) | The feed: `shared/feed.ts`, `feed/`, `src/state/feed.ts`, `src/jobs/feed.ts`, `views/{Feed,FeedSettings}.tsx` |
| [docs/claude.md](docs/claude.md) | Claude in the app: `src/lib/claude.ts`, `src/state/{explain,vaultask}.ts`, Ask the vault, Explain (features with their own file keep their part there) |
| [docs/organising.md](docs/organising.md) | People, paths, links between things, pins: `shared/{people,mentions,graph,periods,roadmap}.ts`, select mode, pins, the sidebar, Home cards |
| [docs/daily.md](docs/daily.md) | Habits, recipes, trips, reminders: `shared/{habits,recipes,shopping,trips,reminders,webpush}.ts` and their views |
| [docs/cards-words-writing.md](docs/cards-words-writing.md) | Flashcards, words, Writing: `shared/{cards,cardmaker,words,writing,reflect,seeds,essay,drills,coach}.ts`, `views/{Review,Writing}.tsx` |
| [docs/training.md](docs/training.md) | Training and the watch: `src/workout/`, `watch/` |
| [docs/finance.md](docs/finance.md) | Finance: `src/finance/` |
| [docs/launcher-and-mac.md](docs/launcher-and-mac.md) | Search, the launcher, the Mac app: `src/state/launch.ts`, `src/lib/search.ts`, `shared/{launch,apps,calc,timezones,layout,expense,clip}.ts`, `src-tauri/` |
| [docs/look-and-shell.md](docs/look-and-shell.md) | Look, views, settings, loading: `src/styles.css`, `src/App.tsx`, `src/views/`, themes, icons, `lazyPart`, the PWA files |

## Rules for changes

- Design mobile-first (iPhone ~390 px), tap targets at least 44 px (a smaller-looking control gets an invisible absolute `::after` hit area under `pointer: coarse`; its inset counts from inside the border), safe-area padding. Below 768 px: top bar + bottom tab bar (up to 4 tabs chosen per device, then More) + the + button; from 768 px a sidebar. **The places** are one list, `src/lib/nav.ts` (`DESTS`: id, label, `short` for the tab bar, href, icon, group main / more / area; `destOf(route)` the place a page belongs to, most specific first; `cleanTabs`), read by the sidebar (its top links and More section), the tab bar and `#more` (`views/More.tsx`: a grid of the places not in the tab bar, Pinned, Training, Finance; Edit tabs; `NavCounts`, `ATTENTION` = inbox, review, reminders, whose counts put a dot on More); the chosen tabs are `src/state/tabs.ts` (localStorage `knowledgePath.tabs`, default Home, Topics, Library, Notes); a page whose place isn't a tab marks More. A new page goes in `DESTS` (and `destOf` if its route isn't its id); tests in `tests/nav.test.ts`; audit screens `more`, `more-edit`, `more-chosen`. Check both widths, light and dark.
- A popup that closes on a press outside it (a ••• `Menu`, the Aa panel) calls `swallowClick()` (`src/lib/backdrop.ts`) from that press, so the tap only closes it and doesn't open what's under it; a modal `<dialog>` uses `backdropClose`. The audit's `aa-tap-out` and `menu-tap-out` check it.
- **Nothing typed is lost**: a form in a sheet has `data-unsaved` (`src/lib/unsaved.ts`), so Done, Esc and a tap outside ask before they drop it. Read a file again after waiting for anything (a page, Claude, a picture) before writing it: it may have changed.
- **A locked page** (`isLocked(path)`): its text goes to neither Claude nor Google, and a new kind of file about a page is locked with it (docs/images-and-locked.md).
- Colours only from the CSS tokens in `:root`; light and dark both readable. Text never wears a series colour (use a swatch beside it).
- Hebrew and English both: `dir="auto"` on user text, per-line direction in notes; check mixed text. `dir="auto"` looks only at the element's own text (a child with its own `dir` is skipped) and Safari doesn't always right-align a row whose text is in children: on rows and flex rows with a badge (recipe ingredients and steps, cook mode) set the direction explicitly with `textDir()` (`src/lib/dir.ts`: the first strong letter). A Markdown list whose first item is Hebrew gets `dir="rtl"` (`src/lib/markdown.ts`), so its bullets sit inside on the right.
- **Stay Obsidian-compatible**: everything is plain Markdown + YAML frontmatter in the folders in docs/vault-and-sync.md; links are `[[Name]]`; app-only data goes in `.hub/`. Don't invent syntax Obsidian would show as junk.
- New frontmatter fields must be optional; old files must still read.
- Touching `shared/vault.ts`, `shared/index.ts`, `shared/sketch.ts`, `shared/private.ts` or `src/lib/vaultsync.ts`: add a test and run `npm test`.
- Run `npm run build` after edits; it must pass with no type errors.

## Deploy

**The hub's own address** (PLAN.md §43): https://minervault-hub.pages.dev, a Cloudflare Pages project (classic Pages, made with `--force`; don't pass it again). A push to main deploys it: `.github/workflows/cloudflare.yml` runs the tests, builds and runs `wrangler pages deploy` with the repository secrets `CLOUDFLARE_API_TOKEN` (Account → Cloudflare Pages → Edit) and `CLOUDFLARE_ACCOUNT_ID` (not for changes only to `watch/`, `src-tauri/`). `npm run deploy:cf` (outside the sandbox; wrangler is logged in on this Mac) does the same by hand. Wrangler is pinned to one version, the same in `package.json` and the workflow. The Mac app loads this address.

**The old address** (https://itzik-a.github.io/knowledge-path/) no longer serves the app. GitHub Pages still answers there with the last page published (2026-12-17), which clears the app's old copy in that browser and points to the new address. Its source (`old-address/`, `deploy.yml`) was removed from the repo on 2026-12-23 and is in git before that; turning off GitHub Pages for the repo takes the address down (the user's call, once each browser that used it has opened it).
