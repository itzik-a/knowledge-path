#!/bin/sh
# Runs the vault's Enrich step on this Mac, the same as the vault's Enrich workflow does on GitHub:
# a fresh clone of itzik-a/knowledge-vault, `enricher/run.ts` over it, then one commit pushed to main.
# For when a run on GitHub failed and you want to retry by hand (there is no daily retry any more).
#   npm run enrich:vault            fill in, commit and push
#   npm run enrich:vault -- --dry   only show what it would do (no commit, no push)
# Needs: Node 22 (`nvm use`), `npm install` done in this repo, and gh signed in with access to the vault.
set -e

APP=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
VAULT="$WORK/knowledge-vault"
trap 'rm -rf "$WORK"' EXIT

echo "Cloning the vault…"
gh repo clone itzik-a/knowledge-vault "$VAULT" -- --depth 1 --quiet

node "$APP/enricher/run.ts" --vault "$VAULT" "$@"

case " $* " in *" --dry "*) echo "Dry run: nothing committed."; exit 0 ;; esac

cd "$VAULT"
git add -A
if git diff --cached --quiet; then echo "Nothing changed."; exit 0; fi
git -c user.name="Knowledge Path enricher" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit -q -m "Enrich: $(git diff --cached --name-only | grep -c '^Resources/') resources, $(git diff --cached --name-only | grep -c '^Recipes/') recipes (local run)"
git push -q
echo "Pushed: $(git log -1 --format=%s)"
