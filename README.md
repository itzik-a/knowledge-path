# Knowledge Path

My knowledge hub: topics of interest, the material I collect for each (articles, videos, books, podcasts), study paths and highlights, and my notes and journal, all filed under the same topics.

- Installable web app for iPhone and Mac: https://minervault-hub.pages.dev/
- The data is Markdown files (the vault), which also open in Obsidian through Export as Markdown. They sync through my own service, [hub-sync](https://github.com/itzik-a/hub-sync) on Cloudflare (PLAN.md §43): it keeps only sealed files (encrypted on each device with a key my passphrase opens), sends changes to open devices within seconds, keeps versions for 90 days and signs in with passkeys. The app fills in saved links and recipes, fetches books and reads the feed's sources itself, reading pages through the service.
- Claude is asked from each device with its own key (Vault & settings → Claude): Ask the vault, /ask, Explain, link summaries, profiles, Explore, flashcards, recipes, Nutrition, handwriting.
- Reminders (fasts, habits, the session timer, and your own on any note) come by Web Push from a small Cloudflare Worker in its own private repo, `itzik-a/push-worker` (its README has the one-time setup); then Vault & settings → Reminders on each device.

## The Mac app

`src-tauri/` is a small [Tauri 2](https://tauri.app) app around the live site: a launcher with a global shortcut (⌃⌥Space: search, go to, make and do, capture, open an app; PLAN.md §26, §53) and `knowledgehub://` links, a menu bar icon, links opening in the default browser (PLAN.md §7), the launcher there from login on, with or without the app's window (PLAN.md §52). It needs Rust (`rustup`, once) and the Xcode command-line tools.

```sh
npm run mac          # the app against the dev server (npm run dev starts with it)
npm run mac:build    # src-tauri/target/release/bundle/macos/Knowledge Hub.app and dmg/*.dmg
```

Install: open the `.dmg` and drag **Knowledge Hub** to Applications. The app isn't signed (no Apple Developer account), so a build downloaded from a GitHub Release is blocked the first time: open it once, then System Settings → Privacy & Security → **Open Anyway**. A build made on this Mac opens as is. Pushing a tag `mac-v*` builds a universal `.dmg` (Intel and Apple Silicon) into a Release. The app changes only when the Rust side does; the web app reaches it on every deploy.

See [PLAN.md](PLAN.md) for the concepts and decisions and [CLAUDE.md](CLAUDE.md) for how it's built (its details by area are in [docs/](docs/)).

```sh
npm install
npm start      # dev server (nvm use + vite)
npm test       # the tests (also run before every deploy)
npm run build
```
