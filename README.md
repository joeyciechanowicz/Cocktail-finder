# Cocktail Finder

Find cocktails by the ingredients you have. A static site built from the IBA official cocktail list.
The plan is in [PLAN.md](PLAN.md).

## Data

| Path | What |
|---|---|
| `data/cocktails/<slug>.json` | Cleaned cocktail records (source of truth) |
| `data/ingredients.json` | Canonical ingredient catalogue with hierarchy (`parent`) and preparations (`madeFrom`) |
| `data/sources/` | Raw sources, unchanged |
| `docs/data-style-guide.md` | Editorial rules for the data |
| `docs/ingestion.md` | How recipes are cleaned and added |

New recipes are added with the agent-driven workflow, by running this in Claude Code:

```
/ingest-cocktails data/sources/<file>.json --source-name "<Source>"
```

## Commands

Requires Node 22.18 or later. TypeScript runs natively, with no build step.

```sh
npm install
npm run dev                   # local dev server at http://localhost:4321
npm run build                 # static site in dist/ (set BASE_PATH=/Cocktail-finder for GitHub Pages)
npm run check                 # typecheck + lint + unit tests + data validation
npm run check:links           # after a build: every internal link resolves (same BASE_PATH as the build)
npm run format                # apply Biome formatting and safe fixes
npm run cocktail -- help      # data CLI: validate, search, show, stage, can-make, …
npm run cocktail -- can-make --have gin,lemon-juice,cointreau
```
