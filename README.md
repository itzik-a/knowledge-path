# Knowledge Path

My knowledge hub: topics of interest, the material I collect for each (articles, videos, books, podcasts), study paths and highlights, and my notes and journal, all filed under the same topics.

- Installable web app for iPhone and Mac: https://itzik-a.github.io/knowledge-path/
- The data is a private GitHub repo of Markdown files (the vault) that also opens in Obsidian.
- A GitHub Action in the vault fills in saved links and recipes, fetches books and EPUBs, and reads the feed's sources (a browser can't read other sites). It never calls Claude and needs no secret.
- Claude is asked from each device with its own key (Vault & settings → Claude): Ask the vault, /ask, Explain, link summaries, profiles, Explore, flashcards, recipes, Nutrition, handwriting.
- Reminders (fasts, habits, flashcards, timers, and your own on any note) come by Web Push from a small Cloudflare Worker in its own private repo, `itzik-a/push-worker` (its README has the one-time setup); then Vault & settings → Reminders on each device.

See [PLAN.md](PLAN.md) for the concepts and decisions and [CLAUDE.md](CLAUDE.md) for how it's built.

```sh
npm install
npm start      # dev server (nvm use + vite)
npm test       # vault format and sync tests
npm run build
```
