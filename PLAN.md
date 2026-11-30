# Cocktail Finder — Plan

A static website for exploring the 90 IBA cocktails in `iba-cocktails-web.json.txt`, either A–Z or by the ingredients you have at home.

---

## 1. Goals

1. **Browse A–Z.** A list of every cocktail, with jump-to-letter navigation, a category filter (The Unforgettables / Contemporary Classics / New Era Drinks) and a name search.
2. **"What can I make?"** You add the ingredients you have through a text box with fuzzy suggestions in a dropdown. The site then shows:
   - the cocktails you can make now
   - the cocktails that are one or two ingredients short, with the missing ones named
3. **Cocktail detail page.** Ingredients, method, garnish and category, with the ingredients you have marked.
4. **Static hosting.** No server and no runtime API. The output is plain HTML, CSS, JS and JSON that any static host can serve (GitHub Pages, Netlify, Cloudflare Pages).
5. **Modern and standards-based.** Built on browser features with good support. Works without JavaScript for browsing. Accessible and fast.

Not in scope: user accounts, a backend, editing recipes, images (the dataset has none).

---

## 2. What the data looks like (findings)

I analysed the file with a script:

| Fact | Value |
|---|---|
| Cocktails | 90 (33 Unforgettables, 31 Contemporary Classics, 26 New Era) |
| Fields | `category`, `name`, `method`, `ingredients[]`, `garnish` (on 64 of 90) |
| Ingredient rows | 356 (`direction`, `quantity`, `unit`, `ingredient`, `note` on 16) |
| **Distinct raw ingredient strings** | **168** |
| Units | ml (285), dash, piece, bar spoon, teaspoon, drops, top up, splash, tablespoon, shot, fill up, pinch |

The raw ingredient names can't be used as-is for filtering. They need **normalising into a curated list of canonical ingredients** (probably about 80–90). The problems:

- **Case and spelling duplicates.** `Angostura Bitters` / `Angostura bitters`, `Simple Syrup` / `Simple syrup`, `Fresh lime juice` / `Fresh Lime Juice` / `Lime Juice` / `Fresh Lime` / `Freshly Squeezed Lime Juice`.
- **Unicode duplicates.** `Crème de Cassis` appears twice, once with a precomposed `è` and once with a combining accent. NFC normalisation fixes this.
- **Quantity or prep text in the name.** `Lime cut into small wedges`, `quarter size Sliced Fresh Ginger`, `thin Slices Red Chili Pepper`, `strong Espresso`, `fresh Mint sprigs`.
- **Brands versus generic types.** `Smirnoff Vodka` → Vodka, `Kahlúa` → Coffee Liqueur, `Goslings Rum` → Dark Rum, `Monin Honey Syrup` → Honey Syrup, `Lagavulin 16 y Whisky` → Islay Scotch, `Maraschino Luxardo` / `Maraschino Liqueur`.
- **Alternatives.** `Cognac or Brandy`, `Rye Whiskey or Bourbon`, `Bourbon or Rye Whiskey`, `Brut Champagne or Prosecco`.
- **Specific versus generic.** `Rum`, `White Rum`, `Gold Rum`, `Aged Rum`, `Jamaican dark rum`, `White Cuban Ron`, `Martinique Molasses Rhum`. A recipe that says "Rum" should match someone who has White Rum.
- **Optional ingredients.** These are only marked in `note` or `direction` (`"optional"`, `"Up to taste"`). They shouldn't count as missing.
- **Pantry staples.** Water, sugar, salt, pepper, ice and so on. Most people have them, so by default they're treated as owned (the user can switch this off).
- **Variations buried in `method`.** For example `"Note: WHITE RUSSIAN - Float fresh cream…"`, `KIR ROYAL`, `CAIPIROSKA`. This is a nice-to-have (see Stretch goals).

---

## 3. Tech stack

**Recommendation: [Astro](https://astro.build) (static output) + TypeScript, with vanilla custom elements for the interactive parts.**

Why:
- Astro **pre-renders every page to plain HTML** at build time: the A–Z index, all 90 cocktail pages and the explorer page. They're fast, crawlable and work without JS.
- By default it ships **no JavaScript**. Only the ingredient explorer is hydrated, as a small island written as a standard **Web Component** (`customElements.define`). The interactive code has no framework lock-in.
- It uses Vite underneath, so TypeScript, a dev server with HMR, and hashed and minified assets need no setup.
- `output: 'static'` produces a `dist/` folder that can go on any host.

Other tooling:
- **Package manager:** npm (Node LTS, pinned in `.nvmrc` / `engines`)
- **Testing:** Node's built-in test runner (`node --test`, unit; no extra dependency), Playwright (e2e, already in the dev environment), `@axe-core/playwright` (accessibility)
- **Lint/format:** Biome (one fast tool for TS, Astro, CSS and JSON; Markdown and `data/` excluded)
- **CI/CD:** GitHub Actions, which build, test and deploy to GitHub Pages

No runtime dependencies are planned. With only about 90 canonical ingredients, a fuzzy matcher of about 60 lines is simpler and smaller than Fuse.js. If it turns out not to be good enough, Fuse.js can be dropped in behind the same interface.

---

## 4. Browser platform features to use

All of these have good support in current evergreen browsers (Baseline):

| Need | Feature |
|---|---|
| Interactive widgets | Custom Elements v1, `<template>`, ES modules |
| Layout | CSS Grid, Flexbox, **container queries** for cocktail cards, `clamp()` for fluid type |
| Styling | CSS custom properties, **CSS nesting**, `:has()`, `color-scheme` + `light-dark()` for dark mode, cascade layers (`@layer`) |
| Suggestion dropdown | ARIA combobox pattern on `<input>` + `<ul role="listbox">`. Popover API (`popover="manual"`) puts it in the top layer so it is never clipped |
| Page transitions | Cross-document **View Transitions** (`@view-transition { navigation: auto; }`) as progressive enhancement; ignored where unsupported |
| State in URL | `URLSearchParams` + `history.replaceState`, so `?have=gin,lemon-juice,cointreau` is shareable and bookmarkable |
| Persistence | `localStorage` for "My Bar" |
| Text matching | `String.prototype.normalize('NFD')` to strip diacritics (so "creme" matches "Crème"), `Intl.Collator` for locale-aware A–Z sorting |
| Motion and a11y | `prefers-reduced-motion`, `prefers-color-scheme`, `:focus-visible` |
| Offline (stretch) | Service Worker that caches the whole site, which is under 200 KB |

---

## 5. Data: curated dataset + agent-driven ingestion

> **Decision (review of v1):** names and recipes are cleaned by an agent-driven workflow, which is also how new
> recipes are added later. The cleaned records are therefore the source of truth, committed to the repo. Raw
> sources are kept untouched for provenance.

```
data/sources/iba-cocktails-web.json   raw source, never edited (one file per source/import)
data/ingredients.json                 canonical ingredient catalogue (id, name, group, parent, madeFrom, aliases, staple)
data/cocktails/<slug>.json            one cleaned record per cocktail (diff-friendly, parallel-editable)
data/staging/<batch>/                 temporary working area for an ingestion batch (gitignored)
```

- **Schema:** `src/lib/schema.ts` (zod). It covers cocktails (`slug, name, aliases?, category, glass?, ingredients[], method,
  garnish?, variations?, source`) and ingredient lines (`ids[]` (more than one means "any of"), `label, quantity
  (number | {min,max} | null), unit, optional?, note?`).
- **Editorial rules:** `docs/data-style-guide.md`, covering name casing and spelling, units, optional ingredients, variations
  pulled out of method notes, garnish and glass, brands, the ingredient hierarchy and `madeFrom` preparations.
- **Workflow:** the `/ingest-cocktails` skill (`.claude/skills/ingest-cocktails/SKILL.md`) orchestrates subagents
  (`.claude/agents/`). There is one `ingredient-curator` (it owns the catalogue), parallel `recipe-cleaner`s (one file
  each) and parallel read-only `recipe-reviewer`s (fidelity against the source). Full description: `docs/ingestion.md`.
- **CLI:** `npm run cocktail -- <command>` (`scripts/cli.ts`, Node's built-in TypeScript support, no build step).
  Commands: `validate`, `stage`, `batch status`, `ingredient search|show|tree|list|add|update|rename`,
  `cocktail search|show|source|list`, `name check`, `can-make`, `stats`. Agents use these to check every decision.
  `validate` runs in CI and blocks invalid data.
- **Site build:** Astro reads `data/` directly at build time, for example as a content collection with a `glob` loader
  using the same zod schema. No separate transform step is needed.

---

## 6. Core logic (pure TypeScript, unit-tested)

### 6.1 Fuzzy suggestion search: `src/lib/fuzzy.ts`

The user's query is matched against each ingredient's `name` and its `aliases`:

1. Normalise both sides: lowercase, strip diacritics, collapse punctuation and spaces.
2. Score in tiers, highest first:
   1. exact match
   2. prefix of the whole name
   3. prefix of a word in the name ("lime" → "Fresh **Lime** Juice")
   4. substring
   5. **subsequence** ("cntru" → Cointreau)
   6. **typo tolerance**: Damerau-Levenshtein ≤ 1 for queries of 4–7 characters, ≤ 2 for longer ones ("whiskey"/"whisky", "angustora")
3. Within a tier, break ties by popularity (`usedBy` count), then alphabetically.
4. Leave out ingredients already selected. Return the top 8 results with match ranges so the matched characters can be highlighted with `<mark>`.

### 6.2 "Can I make it?" matching: `src/lib/match.ts` (implemented)

> **Decision (review of v1):** White Rum is a subgroup of Rum. If you say you have **Rum**, you see recipes for White
> *and* Dark Rum. If you say you have **White Rum**, you see White Rum and generic Rum recipes, but **not** Dark Rum ones.

```
covered = ⋃ over owned (+ staples when "assume pantry staples" is on) of
            { the ingredient, its ancestors, its descendants }       ← hierarchy, both directions, never siblings
        + every ingredient whose madeFrom ⊆ covered, repeated until nothing changes
                                                                     ← Simple Syrup ← Sugar + Water, Lime Juice ← Lime
satisfies(line) = line.optional OR any id in line.ids ∈ covered
```

- Have Rum, recipe asks for White Rum: ✔. Have White Rum, recipe asks for Rum: ✔. Have White Rum, recipe asks for
  Dark Rum: ✘.
- `madeFrom` means that someone with limes can make the lime juice recipes, and that simple syrup is always
  available while staples are assumed. Bottled lime juice does **not** count as limes.

For each cocktail, compute `missing = requirements.filter(r => !satisfies(r))`. Then:
- **Can make:** `missing.length === 0`
- **Almost:** 1–2 missing, each named (for example "Missing: Lillet Blanc")
- Sort by fewest missing, then by most of your ingredients used, then by name.

**"Next best bottle":** across the "Almost" cocktails, find the one ingredient that would unlock the most new cocktails, and show it as a suggestion chip ("Add Cointreau to unlock 6 more"). A suggested bottle counts only as itself and its ancestors, so generic "Rum" doesn't claim every rum recipe.

This is O(cocktails × ingredients), roughly 356 checks, so it runs instantly on every keystroke and needs no index.

---

## 7. Pages and UX

```
/                      Home: ingredient explorer (primary use case) + link to A–Z
/cocktails/            A–Z index
/cocktails/<slug>/     Cocktail detail (90 pre-rendered pages)
/ingredients/<id>/     (stretch) All cocktails using an ingredient
404.html
```

### 7.1 Ingredient explorer (`/`)

```
┌──────────────────────────────────────────────┐
│  What's in your bar?                          │
│  ┌──────────────────────────────────────────┐ │
│  │ [Gin ×] [Lemon Juice ×] [Cointreau ×] co│ │  ← chips + input
│  └──────────────────────────────────────────┘ │
│   ┌──────────────────────┐                   │
│   │ ▸ **Co**gnac         │  ← fuzzy listbox  │
│   │   **Co**ffee Liqueur │                   │
│   │   **Co**la           │                   │
│   └──────────────────────┘                   │
│  ☑ Assume pantry staples (water, sugar, salt)│
│                                               │
│  You can make 4 ─────────────────────────────│
│  [White Lady] [Sidecar*] …                    │
│  Missing one ────────────────────────────────│
│  [Corpse Reviver #2 — needs Lillet Blanc] …   │
│  💡 Add Triple Sec to unlock 5 more           │
└──────────────────────────────────────────────┘
```

- **The `<ingredient-picker>` custom element** follows the [WAI-ARIA APG combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) (list autocomplete):
  - `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`
  - Keyboard: ↑/↓ to move, Enter to add, Esc to close, Backspace on empty input removes the last chip
  - Mouse and touch: tap a suggestion to add it
  - Chips are `<button>`s labelled "Remove Gin"
  - Results are debounced to about 50 ms. A polite `aria-live` region announces "8 suggestions" and "You can make 4 cocktails"
- **Quick-add groups.** Collapsible `<details>` sections per group (Spirits, Liqueurs, Juices…) with checkbox lists. These are useful for people who'd rather tick boxes than type.
- **State:** the selection is synced to `?have=` in the URL and to `localStorage`. On load, the URL wins, then localStorage.
- **Without JS:** the page shows a short message and a link to the A–Z list. The A–Z list and detail pages work fully.

### 7.2 A–Z index (`/cocktails/`)

- Pre-rendered list grouped by first letter (`Intl.Collator` sort), with a sticky **letter rail** (`<nav>` of anchor links; letters with no cocktails are disabled).
- Category filter (radio group) and a name filter. These are small enhancements that hide non-matching items using the `hidden` attribute.
- If the user has a saved bar, a badge on each card shows "✔ You can make this" or "Missing 1".

### 7.3 Cocktail detail (`/cocktails/<slug>/`)

- Name, category badge, ingredients (`direction` text, with quantity and unit shown clearly), method, garnish.
- With JS and a saved bar, each ingredient row shows ✔ / ✗, plus an "Add to my bar" button for missing ones.
- Prev/next navigation in alphabetical order, plus "Back to results", which keeps the query string.
- A `<title>` and meta description per page. Optional `Recipe` JSON-LD structured data for search engines.

### 7.4 Visual design

- Mobile-first, single-column cards that grow to a grid through container queries.
- System font stack, or one self-hosted variable font. No layout shift.
- Light and dark themes through `light-dark()`. Category colours are used for accents, and every colour pair passes WCAG AA contrast.

---

## 8. Project structure

```
/
├─ .claude/
│  ├─ skills/ingest-cocktails/     # orchestrator skill for the ingestion workflow
│  └─ agents/                      # ingredient-curator, recipe-cleaner, recipe-reviewer
├─ data/
│  ├─ sources/                     # raw sources, unchanged (iba-cocktails-web.json)
│  ├─ ingredients.json             # canonical ingredient catalogue
│  ├─ cocktails/<slug>.json        # cleaned records
│  └─ staging/                     # ingestion working area (gitignored)
├─ docs/{data-style-guide,ingestion}.md
├─ scripts/
│  ├─ cli.ts                       # `npm run cocktail -- …` data CLI
│  └─ lib/{data,validate}.ts
├─ src/
│  ├─ lib/                         # browser-safe, shared by the site and the CLI
│  │  ├─ schema.ts                 # zod schema + types
│  │  ├─ normalize.ts              # text normalisation, slugify
│  │  ├─ names.ts                  # Title Case + name lint
│  │  ├─ fuzzy.ts                  # suggestion scorer
│  │  ├─ ingredients.ts            # hierarchy graph
│  │  ├─ match.ts                  # makeable / missing / next-best logic
│  │  └─ state.ts                  # URL + localStorage sync, change events
│  ├─ components/
│  │  ├─ ingredient-picker.ts      # <ingredient-picker> custom element
│  │  ├─ cocktail-results.ts       # <cocktail-results> custom element
│  │  ├─ CocktailCard.astro
│  │  └─ LetterNav.astro
│  ├─ layouts/Base.astro
│  ├─ pages/
│  │  ├─ index.astro
│  │  ├─ cocktails/index.astro
│  │  ├─ cocktails/[slug].astro
│  │  └─ 404.astro
│  └─ styles/{reset,tokens,global}.css
├─ tests/
│  ├─ unit/{normalize,names,fuzzy,match}.test.ts
│  └─ e2e/{explorer,browse,a11y}.spec.ts
├─ .github/workflows/deploy.yml
└─ astro.config.mjs                # output: 'static', site/base for GitHub Pages
```

Custom elements talk through DOM `CustomEvent`s (`bar-change`). `state.ts` is the single source of truth, so the picker, the results and the A–Z badges stay in sync without a framework.

---

## 9. Testing strategy

| Layer | What |
|---|---|
| Data (`npm run validate`, in CI) | Schema, unknown ids, slug and file name, duplicate names and aliases, hierarchy cycles, name, label and method style, provenance (`source.originalName` exists in `source.file`). |
| Unit (`node --test`) | Fuzzy ranking cases (`"lim"` → Lime Juice first, `"creme de cass"` → Crème de Cassis, `"whisky"` ↔ `"whiskey"`, `"cntru"` → Cointreau). Matching cases (hierarchy, `anyOf`, optional, staples). "Next best bottle" calculation. |
| E2E (Playwright) | Type, pick with keyboard and mouse, results update, chip removal, URL round-trip, reload restores the bar from localStorage, A–Z letter jump, detail page ✔/✗. |
| Accessibility | axe scan on every page template. Keyboard-only walkthrough of the combobox. |
| Performance | Lighthouse CI budget: performance ≥ 95, JS under 15 KB gzipped on the explorer page, under 1 KB elsewhere. |

---

## 10. Deployment

> **Decision (review of v1):** GitHub Pages for now; probably Cloudflare Pages (static) later.

- A GitHub Actions workflow on push to `main` runs `npm ci` → `npm run check` (typecheck, unit tests, data validation) → `astro build` → `actions/deploy-pages`.
- **Host-agnostic build:** `astro.config.mjs` reads `SITE_URL` and `BASE_PATH` from the environment (GitHub Pages:
  `BASE_PATH=/Cocktail-finder`; Cloudflare Pages: `/`). Every internal link goes through `import.meta.env.BASE_URL`,
  so nothing is hard-coded to a sub-path. Nothing GitHub-specific goes into the output.
- **Live:** https://joeyciechanowicz.github.io/Cocktail-finder/ (deployed by `.github/workflows/deploy.yml` after CI passes on `main`).
- **Moving to Cloudflare Pages later:** connect the repo (build command `npm run build`, output `dist`, `BASE_PATH=/`),
  or deploy from the same Action with `wrangler pages deploy dist`. Cloudflare-only extras (`_headers` for long-lived
  caching of hashed assets, `_redirects`) are plain files in `public/` that GitHub Pages ignores, so they can be added
  at any time.

---

## 11. Milestones

1. **Data tooling.** ✅ Schema, CLI, validator, shared libraries (`fuzzy`, `ingredients`, `match`, `names`), unit tests, style guide, ingestion skill and agents.
2. **Data.** ✅ Ran `/ingest-cocktails` on the IBA source: 126 canonical ingredients and 90 cleaned records, with 0 validation errors.
3. **Scaffold.** ✅ Astro 7 static site (base layout, design tokens with `light-dark()`, cascade layers, view transitions), build-time data loader that re-validates every record, host-agnostic `SITE_URL`/`BASE_PATH`, Biome lint/format, link checker, and GitHub Actions CI running `npm run check` plus builds at `/` and `/Cocktail-finder/`.
4. **Browse.** ✅ A–Z index (cards grouped by letter, sticky letter rail, name and category filter as a progressive-enhancement custom element synced to `?q=&category=`) and 90 pre-rendered detail pages (ingredients with formatted amounts, method, garnish, glass, variations, prev/next, schema.org `Recipe` JSON-LD, view-transition title morph). Works fully without JS. Badges showing "can make" from the saved bar move to milestone 6, once `state.ts` exists.
5. **Explorer UI.** ✅ `<ingredient-picker>` (APG combobox with automatic selection, fuzzy suggestions with highlighted matches and aliases, chips, Backspace/Esc handling, live announcements), `<cocktail-results>` (can make / missing one / missing two, "next bottle to buy", example bars), `<bar-quick-add>` checklists by group, staples toggle, bar persisted to `?have=` and localStorage (URL wins). Data is embedded as JSON at build (no fetch); explorer JS is about 8 KB gzipped. The suggestion list is positioned with CSS instead of the Popover API: it never sits in a clipping container, and anchor positioning is not yet Baseline.
6. **Polish.** ✅ Recipe pages mark each ingredient ✔ have / ✗ missing against the saved bar, with a summary and "I have …" buttons. A–Z cards get "You can make this" / "Missing X" badges plus a summary. Both fetch the shared `/explorer-data.json` only when the visitor already has a saved bar, so new visitors download nothing extra. Also: an error state if the explorer data fails to load, cross-tab bar sync (`storage` event), 404 "Did you mean …?" suggestions from the URL, and print styles for recipes. Dark mode and view transitions were already in place.
7. **Quality gate.** ✅ 68 Playwright tests (desktop and mobile emulation) against the `/Cocktail-finder/` build: explorer, A–Z, recipes, saved bar, cross-tab, 404, error and no-JS states. axe checks every page type in light and dark mode against WCAG 2.2 AA plus best practices, with zero violations. A gzipped size budget per page (`npm run budget`) follows module imports. Lighthouse CI (3 runs, median) requires performance ≥ 0.95 and 100 for accessibility, best practices and SEO; all three pages score 100 after fixing two layout shifts (JS-only UI is now shown or hidden before first paint). CI runs three parallel jobs.
8. **Deploy.** ✅ `.github/workflows/deploy.yml` runs when CI completes successfully on `main` (or on manual dispatch). It builds the exact tested commit with `SITE_URL` and `BASE_PATH` taken from the Pages settings (`actions/configure-pages`), so a custom domain needs no change, re-checks links and the size budget, publishes with `actions/deploy-pages`, then smoke-tests the live site (key pages 200, unknown page 404, data file present). The site also gets `sitemap.xml`, `robots.txt` and absolute canonical URLs.

### Stretch goals
- Make **variations** (already in the data) searchable as cocktails in their own right.
- `/ingredients/<id>/` pages ("What can I make with Campari?").
- **Unit toggle**: ml ↔ oz, and serving-count scaling.
- Service Worker / PWA manifest for offline use.
- "Surprise me" random cocktail from your makeable set.

---

## 12. Decisions

1. **Generic ↔ specific matching:** a subgroup model. Having the generic ingredient covers its subgroups, and a
   subgroup covers the generic, but siblings never match (§6.2).
2. **Pantry staples:** assumed owned by default (water, sugar, salt, black pepper), with a toggle.
3. **Hosting:** GitHub Pages now, Cloudflare Pages later. The build is host-agnostic (§10).
4. **Name tidying:** done by the agent-driven ingestion workflow, which is also how new recipes are added (§5).
