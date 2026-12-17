# Knowledge Path

My knowledge hub: topics of interest, the material I collect for each (articles, videos, books, podcasts), study paths and highlights, and my notes and journal, all filed under the same topics.

- Installable web app for iPhone and Mac: https://minervault-hub.pages.dev/ (it used to be https://itzik-a.github.io/knowledge-path/)
- The data is Markdown files (the vault). Until it moves: a private GitHub repo that also opens in Obsidian, where a GitHub Action fills in saved links and recipes, fetches books and EPUBs, and reads the feed's sources (a browser can't read other sites; it never calls Claude and needs no secret).
- After the move (PLAN.md §43): my own sync service, [hub-sync](https://github.com/itzik-a/hub-sync) on Cloudflare, which keeps only sealed files (encrypted on each device with a key my passphrase opens), sends changes to open devices within seconds, keeps versions for 90 days and signs in with passkeys. The app then does the Action's work itself, reading pages through the service.
- Claude is asked from each device with its own key (Vault & settings → Claude): Ask the vault, /ask, Explain, link summaries, profiles, Explore, flashcards, recipes, Nutrition, handwriting.
- Reminders (fasts, habits, flashcards, timers, and your own on any note) come by Web Push from a small Cloudflare Worker in its own private repo, `itzik-a/push-worker` (its README has the one-time setup); then Vault & settings → Reminders on each device.

## The Mac app

`src-tauri/` is a small [Tauri 2](https://tauri.app) app around the live site: a launcher with a global shortcut (⌃⌥Space: search, go to, make and do, capture; PLAN.md §26) and `knowledgehub://` links, a menu bar icon, links opening in the default browser, open at login (PLAN.md §7). It needs Rust (`rustup`, once) and the Xcode command-line tools.

```sh
npm run mac          # the app against the dev server (npm run dev starts with it)
npm run mac:build    # src-tauri/target/release/bundle/macos/Knowledge Hub.app and dmg/*.dmg
```

Install: open the `.dmg` and drag **Knowledge Hub** to Applications. The app isn't signed (no Apple Developer account), so a build downloaded from a GitHub Release is blocked the first time: open it once, then System Settings → Privacy & Security → **Open Anyway**. A build made on this Mac opens as is. Pushing a tag `mac-v*` builds a universal `.dmg` (Intel and Apple Silicon) into a Release. The app changes only when the Rust side does; the web app reaches it on every deploy.

See [PLAN.md](PLAN.md) for the concepts and decisions and [CLAUDE.md](CLAUDE.md) for how it's built.

```sh
npm install
npm start      # dev server (nvm use + vite)
npm test       # vault format and sync tests
npm run build
```
