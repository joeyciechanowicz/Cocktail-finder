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
- **Testing:** Vitest (unit), Playwright (e2e, already in the dev environment), `@axe-core/playwright` (accessibility)
- **Lint/format:** ESLint + Prettier (or Biome as a single faster tool)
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

## 5. Data pipeline (build time)

The raw file stays the source of truth. It is never edited by hand. A build step turns it into clean, typed data.

```
iba-cocktails-web.json.txt ─┐
                            ├─► scripts/build-data.ts ─► src/data/cocktails.json
data/ingredients.ts ────────┘     (validate + normalise)   src/data/ingredients.json
(curated canonical list +
 raw-name → id mapping)
```

### 5.1 Curated ingredient catalogue: `data/ingredients.ts`

This is a hand-maintained, typed list. Each canonical ingredient looks like this:

```ts
{
  id: 'white-rum',
  name: 'White Rum',
  group: 'spirit',          // spirit | liqueur | wine | bitters | juice | syrup | mixer | dairy-egg | fresh | pantry
  parent: 'rum',            // optional; builds a hierarchy for matching
  aliases: ['light rum', 'silver rum', 'blanco rum', 'ron blanco'],
  staple: false,            // true for water, sugar, salt, pepper…
  matches: ['White Rum', 'White rum', 'White Cuban Ron'], // raw strings from the IBA file
}
```

Alternatives are mapped to more than one id. For example `'Cognac or Brandy'` becomes `anyOf: ['cognac', 'brandy']`.

### 5.2 `scripts/build-data.ts`

1. Read the raw JSON and apply `normalize('NFC')` to every string.
2. For each ingredient row, look up the raw `ingredient` string in the mapping.
   - **If any string is unmapped, the build fails** and the error lists it. Adding new cocktails then can't silently break filtering.
3. Work out `optional: true` from `note` / `direction`, matching `/optional|to taste/i`.
4. Generate a URL slug per cocktail: `Dark ‘n' stormy` → `dark-n-stormy`, `Corpse Reviver #2` → `corpse-reviver-2`. Check that slugs are unique.
5. Tidy display text: title-case the names where the source is inconsistent (`KIR` → `Kir`, `Lemon drop Martini` → `Lemon Drop Martini`). Keep `direction` as the human-readable line.
6. Write the output:
   - `cocktails.json`: `{ slug, name, category, method, garnish?, ingredients: [{ ids: string[], direction, quantity, unit, optional }] }`
   - `ingredients.json`: the canonical list plus `usedBy` counts, which are used to rank suggestions.
7. Run it as `prebuild` / `predev` so the data is always fresh.

Unit tests cover the mapping coverage (every raw name maps), slug uniqueness and a few spot checks.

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

### 6.2 "Can I make it?" matching: `src/lib/match.ts`

```
have: Set<id>  (+ staples when "assume pantry staples" is on)

satisfies(requirement) =
  requirement.optional
  OR any id in requirement.ids is "owned", where an id is owned if
     the user has it, OR the user has a descendant of it
     (recipe says "Rum", user has "White Rum" ✔)
```

The reverse direction is **not** matched. If the recipe says "Islay Scotch" and the user only has "Scotch", the ingredient still shows as missing.

For each cocktail, compute `missing = requirements.filter(r => !satisfies(r))`. Then:
- **Can make:** `missing.length === 0`
- **Almost:** 1–2 missing, each named (for example "Missing: Lillet Blanc")
- Sort by fewest missing, then by most of your ingredients used, then by name.

**"Next best bottle":** across the "Almost" cocktails, find the one ingredient that would unlock the most new cocktails, and show it as a suggestion chip ("Add Cointreau to unlock 6 more").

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
├─ iba-cocktails-web.json.txt      # raw source (unchanged)
├─ data/ingredients.ts             # curated canonical ingredient catalogue + mapping
├─ scripts/build-data.ts           # raw → normalised JSON, validation
├─ src/
│  ├─ data/                        # generated (gitignored)
│  ├─ lib/
│  │  ├─ normalize.ts              # text normalisation helpers
│  │  ├─ fuzzy.ts                  # suggestion scorer
│  │  ├─ match.ts                  # makeable / missing logic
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
│  ├─ unit/{build-data,fuzzy,match}.test.ts
│  └─ e2e/{explorer,browse,a11y}.spec.ts
├─ .github/workflows/deploy.yml
└─ astro.config.mjs                # output: 'static', site/base for GitHub Pages
```

Custom elements talk through DOM `CustomEvent`s (`bar-change`). `state.ts` is the single source of truth, so the picker, the results and the A–Z badges stay in sync without a framework.

---

## 9. Testing strategy

| Layer | What |
|---|---|
| Unit (Vitest) | Every raw ingredient maps to a catalogue id. Slugs are unique. Fuzzy ranking cases (`"lim"` → Lime Juice first, `"creme de cass"` → Crème de Cassis, `"whisky"` ↔ `"whiskey"`, `"cntru"` → Cointreau). Matching cases (hierarchy, `anyOf`, optional, staples). "Next best bottle" calculation. |
| E2E (Playwright) | Type, pick with keyboard and mouse, results update, chip removal, URL round-trip, reload restores the bar from localStorage, A–Z letter jump, detail page ✔/✗. |
| Accessibility | axe scan on every page template. Keyboard-only walkthrough of the combobox. |
| Performance | Lighthouse CI budget: performance ≥ 95, JS under 15 KB gzipped on the explorer page, under 1 KB elsewhere. |

---

## 10. Deployment

- A GitHub Actions workflow on push to `main` runs `npm ci` → `npm run build:data` → `npm test` → `astro build` → `actions/deploy-pages`.
- `astro.config.mjs` sets `site` and `base: '/Cocktail-finder'` for GitHub Pages. All links go through `import.meta.env.BASE_URL`.
- The output is plain static files, so moving to Netlify or Cloudflare Pages only means changing `base`.

---

## 11. Milestones

1. **Scaffold.** Astro + TS project, lint/format, Vitest, CI build. *(small)*
2. **Data.** Curated `ingredients.ts` catalogue for all 168 raw strings, `build-data.ts` with validation, unit tests. *(largest manual effort: curating the mapping)*
3. **Browse.** A–Z index with letter rail and category filter, plus the cocktail detail pages. The site is useful at this point, even without JS.
4. **Explorer logic.** `fuzzy.ts` and `match.ts` with a full set of unit tests.
5. **Explorer UI.** `<ingredient-picker>` combobox, `<cocktail-results>`, URL and localStorage state, quick-add groups, "next best bottle".
6. **Polish.** Dark mode, view transitions, ✔/✗ on detail pages, A–Z badges, empty and error states, 404.
7. **Quality gate.** Playwright e2e, axe, Lighthouse budget.
8. **Deploy.** GitHub Pages workflow.

### Stretch goals
- Get **variations** out of the `method` notes (White Russian, Kir Royal, Caipiroska, Puccini/Rossini…) and show them on the parent cocktail, possibly as cocktails you can search for.
- `/ingredients/<id>/` pages ("What can I make with Campari?").
- **Unit toggle**: ml ↔ oz, and serving-count scaling.
- Service Worker / PWA manifest for offline use.
- "Surprise me" random cocktail from your makeable set.

---

## 12. Open questions / decisions to confirm

1. **Generic ↔ specific matching.** Should having only generic "Rum" satisfy a recipe that asks for "White Rum"? The plan says no, strict. A "lenient matching" toggle is an option.
2. **Default for pantry staples.** The plan assumes them owned by default, with a toggle.
3. **Hosting target.** The plan assumes GitHub Pages, which affects the `base` path.
4. **Name tidying.** Should the site show cleaned-up display names (`Kir`, `Lemon Drop Martini`), or keep the IBA spelling exactly?
