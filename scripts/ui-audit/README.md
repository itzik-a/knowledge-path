# UI audit

`npm run audit` opens the app in headless Chrome as an iPhone 16, an iPad Air (portrait and landscape) and a Mac,
in light and dark (Sepia, Graphite and Crimson on a short list). It visits every screen, sheet and flow in
`screens.ts`, screenshots each one and runs the checks in `checks.ts` on the page. The report is
`.ui-audit/latest/report.html`. Run it outside the sandbox, because Chrome can't start inside it.

- **The app**: `vite.audit.ts` builds the real app into `.ui-audit/app` with `hook.ts` imported first. The hook
  gives the harness `window.__audit`, which seeds the vault, opens sheets, and sets up Training and Finance.
  The site's own build never has the hook. The app runs from a `file://` URL because the sandbox can't open a
  local port.
- **The vault**: `fixture.ts`, made up and dated from today. It has Hebrew and English, a long note, a locked
  note, saved links with highlights, a roadmap, people, recipes, habits with a running fast, flashcards, some
  old food log files and a feed. None of it is my data. Finance uses the PIN 1234 and its own examples.
- **Chrome**: `chrome.ts` drives Chrome over `--remote-debugging-pipe`. It handles touch or mouse input, the
  coarse pointer, an iOS user agent and the safe areas (`Emulation.setSafeAreaInsetsOverride`). To simulate the
  on-screen keyboard it shrinks the viewport by 336px, as iOS does.
- **What the checks look for**:
  - the page scrolling sideways, or something past the screen's edge
  - text cut off without an ellipsis (fields included)
  - floating bars overlapping each other
  - the end of a list under a bottom bar
  - tap targets under 44px (touch devices)
  - text contrast below 4.5:1 (3:1 for large text)
  - buttons under the status bar or in the home indicator's strip
  - Hebrew laid out left to right
  - text on top of text
  - broken images and buttons with no name
  - steps that didn't work (`fail` in a flow)

  They report what a rule can see. Some reports are false alarms, so the screenshots and contact sheets
  (`contact/*.png`) still need a look.
- **The run's folder**: `.ui-audit/runs/<time>/` holds `shots/<variant>/<screen>.png` (and `-end.png`, the page
  scrolled to its end), `results.json`, `contact/` and `report.html`. Screenshots that differ from the run before
  are outlined in the report.
- **Signed in**: a screen with `hub: true` is signed in to the sync service (`mocks.ts` answers for it; the vault
  key doesn't open, so its sync ends in an error). The others are signed out.
- **Old runs**: a new run deletes all but the newest 10 (`KEEP_RUNS`), never one with a `review.json`.
- **A review**: put `review.json` in the run's folder, in the form `[{ title, severity, detail, shots, fix }]`.
  Then `npm run audit:report` puts it at the top of the report.

Options: `--only=iphone-light,mac` (variant ids or prefixes) · `--screens=home,note-long` · `--jobs=5` ·
`--no-build` · `--site`.

`--site` serves the build at an https address (answered inside Chrome, so no port) with the headers in
`public/_headers`, as Cloudflare Pages does. What the Content-Security-Policy blocks then shows as an error, listed at
the end of the run (all but the service worker, which the audit can't answer for). Use it after changing the policy, the inline script in `index.html`, or anything that loads
from a new kind of address (a frame, a worker, a font). Its runs are kept apart, in `.ui-audit/site/`.

Each device's screens run in parts of 45, each in its own Chrome, `--jobs` of them at a time (4). The command exits
with 1 when a screen is missing or didn't open, and with `--site` also when one logged an error.

To add a screen, add it to `SCREENS` in `screens.ts`. A new sheet or page should get one. A step can call
`ctx.fail("…")` when the app doesn't do what it should.
