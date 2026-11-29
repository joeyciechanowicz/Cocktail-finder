---
name: ingest-cocktails
description: Clean up and ingest cocktail recipes into the Cocktail Finder dataset (data/cocktails, data/ingredients.json) using parallel subagents and the cocktail CLI. Use when asked to add, import, ingest or re-clean recipes from a file, web page or pasted text.
---

# /ingest-cocktails

Arguments: `<path, URL or description of the source> [--source-name "<Name>"] [--batch <name>]`

You're the **orchestrator**. You run the phases below, hand the per-recipe work to subagents, and
own the final result. Read `docs/ingestion.md` (the overview) and `docs/data-style-guide.md` (the
rules) before you start. Subagent definitions are in `.claude/agents/`. If those agent types aren't
available in this session, spawn `general-purpose` agents and tell each one to read and follow its
definition file (for example, "Read `.claude/agents/recipe-cleaner.md` and act as that agent")
before the task details.

Throughout, use `npm run -s cocktail -- …` (`help` lists every command).

## Phase 1: Preflight

1. Run `npm run check` (typecheck, unit tests, validate). If it fails, stop and report: never start
   a batch on top of an invalid dataset.
2. Check `git status`, so that what this batch changes stays reviewable.

## Phase 2: Stage

1. If the source isn't already a JSON file in `data/sources/` in the raw recipe shape (see
   `docs/ingestion.md`), transcribe it into that shape **as written**, with no cleaning, and save it
   as `data/sources/<source-slug>-<YYYY-MM-DD>.json`. Ask the user for a source name if it isn't
   obvious.
2. `npm run -s cocktail -- stage data/sources/<file>.json --source-name "<Name>" [--batch <name>]`
3. Read the summary. **Possible duplicates** need a decision from the user, unless the user already
   said what to do: for each one, ask whether to skip it, replace the existing record, or record it
   as a variation of the existing cocktail. Recipes that will be skipped stay staged but aren't
   handed to cleaners.

## Phase 3: Curate ingredients (one subagent)

Spawn **one** `ingredient-curator` with the batch name. Only one may run at a time, because it owns
`data/ingredients.json`. When it returns:
- `npm run -s cocktail -- batch status <batch>` must show the ingredient map fully resolved with
  no unknown ids.
- Read its judgement calls. If any contradict the style guide, send it back with specific
  corrections (use SendMessage to continue the same agent).

## Phase 4: Clean recipes (parallel subagents)

1. Split the recipes to ingest into chunks of about 10, keeping a recipe and any recipe that names it
   as a variation in the same chunk. Use at most 8 chunks; make them bigger for large batches.
2. Spawn one `recipe-cleaner` per chunk, **in parallel, in a single message**, each with the batch
   name and its exact list of staged files. Chunks must not overlap.
3. When they return, collect from the reports: renamed slugs, skipped recipes, mapping problems and
   warnings left in place.
4. Mapping problems go back to the curator (phase 3, same agent through SendMessage). After it fixes
   them, the affected cleaner re-checks those recipes.

## Phase 5: Review (parallel, read-only subagents)

1. Spawn `recipe-reviewer`s **in parallel** over all written slugs, about 15–25 slugs each.
   Reviewers mustn't review chunks they cleaned. They're separate agents, so that holds
   automatically.
2. Merge the findings:
   - `error` and `style` findings go back to the cleaner that owns the slug (SendMessage, so it
     keeps its context), as a fix round.
   - `question` findings: decide yourself if the style guide answers them. Otherwise collect them
     for the user.
3. At most **two** fix rounds. After that, report anything still unresolved instead of looping.

## Phase 6: Finish

1. `npm run -s cocktail -- batch status <batch>`: nothing pending (other than skipped recipes) and no
   errors.
2. `npm run check`, then `npm run -s cocktail -- validate --strict`. Explain every warning left.
3. Spot-check the matching behaviour with two or three `can-make` queries that exercise the new
   hierarchy (for example, `--have rum` versus `--have white-rum`).
4. Delete `data/staging/<batch>/` (it's gitignored anyway).
5. Report to the user:
   - counts: recipes ingested, skipped, renamed; ingredients added
   - duplicate decisions made
   - open questions
   - suggested follow-ups, such as rules the style guide should gain because they came up more than
     once

   Commit only if the user asked.

## Rules for you as orchestrator

- Don't clean recipes yourself, except to apply a reviewer's fix after two rounds have already
  failed. The point of the workflow is independent clean → review.
- Never let two agents write the same file. The catalogue belongs to the single curator; each
  cocktail file belongs to one cleaner.
- Never change amounts to make validation pass, and never weaken a validator rule to get a batch
  through. If a rule is wrong, propose the change to the user.
