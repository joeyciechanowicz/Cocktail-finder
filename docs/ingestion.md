# Ingesting and cleaning recipes

The curated dataset lives in `data/cocktails/<slug>.json` (one file per cocktail) and
`data/ingredients.json` (the canonical ingredient catalogue). Raw sources are kept untouched in
`data/sources/` for provenance.

Recipes are added by an **agent-driven workflow**: the `/ingest-cocktails` skill. It splits the work
between specialised subagents and uses the `cocktail` CLI to check every step.

```
/ingest-cocktails data/sources/<file>.json --source-name "<Source>"
```

## Workflow

```
            ┌────────────────────────── orchestrator (/ingest-cocktails skill) ───────────────────────────┐
 raw file ─►│ 1 preflight   2 stage ─► 3 ingredient-curator ─► 4 recipe-cleaner ×N ─► 5 recipe-reviewer ×M │─► 6 fix, validate, report
            │  npm run check  cocktail    (one agent; owns        (parallel; one file      (parallel; read-only;   │
            │                 stage       data/ingredients.json   per cocktail, never      compares each record    │
            │                             + ingredient-map.json)  edits the catalogue)     with its source)        │
            └──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Phase | Who | What | Checked by |
|---|---|---|---|
| 1 Preflight | orchestrator | The dataset must be valid before starting. | `npm run check` |
| 2 Stage | orchestrator | Split the source into `data/staging/<batch>/recipes/*.json`, list possible duplicates of existing cocktails, and list every distinct raw ingredient string with fuzzy candidates. | `cocktail stage` |
| 3 Curate ingredients | `ingredient-curator` (one, because the catalogue is shared state) | Resolve every raw ingredient string to canonical ids in `ingredient-map.json`, adding or updating catalogue entries through the CLI. | `cocktail batch status`, `validate` |
| 4 Clean recipes | `recipe-cleaner` × N in parallel, about 10 recipes each | Write one cleaned record per staged recipe, following `docs/data-style-guide.md`. | `name check`, `validate --only` |
| 5 Review | `recipe-reviewer` × M in parallel, read-only | Check each record against its source for fidelity (amounts, nothing lost or invented) and the style rules. Return findings. | `cocktail source`, `cocktail show` |
| 6 Finish | orchestrator | Send findings back to the cleaners (at most two rounds), run the full checks, report, delete the staging batch. | `npm run check`, `validate --strict` |

The orchestrator never decides on **duplicates**. If staging flags a recipe as a possible duplicate
of an existing cocktail, the orchestrator asks the user whether to skip it, replace the existing
record, or record it as a variation.

## Raw recipe shape

`cocktail stage` accepts a JSON array (or `{ "recipes": [...] }`) of objects in the IBA file's
shape:

```json
{
  "name": "Negroni",
  "category": "The Unforgettables",
  "method": "Pour all ingredients directly into a chilled old fashioned glass filled with ice. Stir gently.",
  "garnish": "Half orange slice",
  "ingredients": [
    { "direction": "30 ml Gin", "quantity": "30", "unit": "ml", "ingredient": "Gin" }
  ]
}
```

Only `name` and `ingredients[].direction` are required. For a web page, a book or pasted text, the
orchestrator first transcribes the recipes as written into this shape and saves the result in
`data/sources/<source>-<date>.json`. Transcription doesn't clean anything up: that happens in
phase 4.

## CLI

Run `npm run cocktail -- help` for the full list. The commands the workflow relies on:

| Command | Use |
|---|---|
| `validate [--only a,b] [--strict] [--json]` | Schema, references, duplicates, hierarchy cycles, name and method style. Exits non-zero on errors. |
| `stage <file> --source-name <name> [--batch <name>]` | Phase 2. |
| `batch status <batch>` | Map coverage, records written, validation for the batch. |
| `ingredient search <text>` | Fuzzy search the catalogue (uses the same matcher as the website). |
| `ingredient show <id>` / `ingredient tree [id]` | Hierarchy, usage, what else an ingredient covers. |
| `ingredient add` / `update` / `rename` | The only way the catalogue is changed. |
| `cocktail search <text>` | Duplicate check by name and alias. |
| `cocktail show <slug>` / `cocktail source <slug>` | A cleaned record and its original side by side. |
| `name check <name>...` | Title Case suggestion, lint issues, slug. |
| `can-make --have a,b,c` | Check hierarchy and `madeFrom` decisions against real recipes. |
