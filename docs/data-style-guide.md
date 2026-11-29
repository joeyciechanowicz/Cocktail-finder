# Data style guide

These are the editorial rules for `data/cocktails/*.json` and `data/ingredients.json`. The schema
(`src/lib/schema.ts`) and `npm run validate` enforce the structure. This guide covers the decisions
that need judgement. The ingestion agents (`.claude/agents/`) follow it word for word, so keep it
precise. When you change a rule, change the matching check in `scripts/lib/validate.ts` too, if
there is one.

## 1. Principles

1. **Fidelity first.** Never change an amount, add an ingredient or step, or drop an instruction
   the source gives. Cleaning changes how a recipe is written, never what it is.
2. **The `direction` text is authoritative.** In the IBA file, the `quantity`, `unit` and
   `ingredient` fields were derived from `direction` by someone else and are sometimes wrong (for
   example, `"Tabasco"` was given `"1 dash"`). Use them as hints only.
3. **Consistency over taste.** If a rule below covers a case, apply it even if you'd write it
   differently.
4. **Provenance.** Every record says where it came from (`source`) and can be compared with the
   original using `npm run cocktail -- cocktail source <slug>`.

## 2. Cocktail names

- Use **Title Case** as `npm run cocktail -- name check "<name>"` produces it. Minor words (`and`,
  `on`, `the`, `of`, `de`, `'n'`, …) are lower-case unless they start the name. All-caps words become
  Title Case (`KIR` → `Kir`). Stylised names with dots are kept as they are (`VE.N.TO`).
- Use a plain apostrophe `'`, never `‘ ’` or backticks: `Dark 'n' Stormy`, `Bee's Knees`.
- Use the **most widely recognised spelling** of the name, with correct accents. If that differs
  from the source by more than case, accents or punctuation, put the source spelling in `aliases`.

  | Source | Name | Alias |
  |---|---|---|
  | `KIR` | `Kir` | — (only the case differs) |
  | `Lemon drop Martini` | `Lemon Drop Martini` | — |
  | `Dark ‘n' stormy` | `Dark 'n' Stormy` | — |
  | `Mai-Tai` | `Mai Tai` | — (only punctuation differs) |
  | `Pina Colada` | `Piña Colada` | — (only accents differ) |
  | `Vieux Carrè` | `Vieux Carré` | — |
  | `Long Island Ice Tea` | `Long Island Iced Tea` | `Long Island Ice Tea` |

- Also add an alias for any other name the source gives ("Also known as Buck's Fizz" → alias
  `Buck's Fizz`). Never add an alias that only differs from the name, or from another alias, by case,
  accents or punctuation: search already ignores those differences, and the validator flags it.
- `slug` is always `slugify(name)`. `name check` prints it. The file is `data/cocktails/<slug>.json`.

## 3. Category, glass, garnish

- **category:** copy it from the source if it is one of the values in `CATEGORIES`
  (`src/lib/schema.ts`), otherwise use `Other`.
- **glass:** take it from the method text and use the first glass if there's a choice ("Mule Cup or
  rocks glass" → `mule-mug`). Leave it out only if the source genuinely doesn't say.

  | Source wording | `glass` |
  |---|---|
  | cocktail glass, martini glass, "chilled glass" for a strained and shaken drink | `cocktail` |
  | coupe | `coupe` |
  | old fashioned glass, rocks glass | `rocks` |
  | double old fashioned, double rocks | `double-rocks` |
  | highball | `highball` |
  | Collins | `collins` |
  | flute, Champagne flute, Champagne glass | `flute` |
  | Champagne saucer | `champagne-saucer` |
  | wine glass, goblet for wine drinks | `wine` |
  | goblet (other drinks), cobbler glass | `goblet` |
  | Hurricane, "large glass" for blended tiki drinks | `hurricane` |
  | Irish coffee glass | `irish-coffee` |
  | julep cup | `julep-cup` |
  | Mule cup / copper mug | `mule-mug` |
  | tumbler, tall tumbler | `tumbler` |
  | tiki or branded mug (Suffering Bastard mug) | `tiki-mug` |
  | clay or terracotta mug | `clay-mug` |

- **garnish:** a noun phrase in sentence case with no "Garnish with": `"Orange zest and maraschino
  cherry"`. Write optional parts as `(optional)`: `"Lemon wedge (optional)"`. If there's no garnish
  (`N/A`), leave the field out. `"N/A, optional mint leaf"` becomes `"Mint leaf (optional)"`. Keep the
  source's meaning: `"Few dashes of Amargo bitters on top as an aromatic garnish."` becomes
  `"A few dashes of Amargo bitters on top"`.

## 4. Ingredient lines

Each source ingredient becomes one line, in the source's order. Ice and garnish are never ingredient
lines.

| Field | Rule |
|---|---|
| `ids` | Canonical ids from the batch's `ingredient-map.json`. "X or Y" uses both ids, unless one is an ancestor of the other, in which case use only the generic one. |
| `label` | What the recipe asks for, in Title Case, with no quantity or unit. Keep the recipe's own specificity: `Fresh Lime Juice`, `Cointreau`, `London Dry Gin`, `Lagavulin 16 Whisky`. Correct obvious misspellings (`Ron` → `Rum` in `White Cuban Ron`), and move qualifiers in brackets to `note`. Drop decorative prefixes such as `DOM` / `D.O.M.` (`DOM Bénédictine` → `Bénédictine`). Drop prep phrases: `Lime cut into small wedges` becomes label `Lime` with note `cut into small wedges`. |
| `quantity` | A number from `direction`. Fractions become decimals (`1/2` → `0.5`). Ranges (`6-8`, `6/8 pcs`, `2-3`) become `{ "min": 6, "max": 8 }`. Use `null` when the source gives no amount (`few drops`, `Tabasco`, `Top up`). **Never convert units.** |
| `unit` | `ml`; `dash` (dashes); `drop` (drops); `bar-spoon`; `teaspoon` (tsp); `tablespoon`; `piece` for counted things (a lime, a sugar cube, an egg white, mint sprigs or leaves, slices, "1 strong espresso"); `pinch`; `splash`; `top-up` ("top up", "fill up", "top with"). If the source gives no amount, pick the natural unit (Tabasco: `dash`; celery salt or pepper: `pinch`) and set `quantity: null`. |
| `optional` | `true` when the source says optional, "if preferred" or "if desired". Otherwise leave it out. "Up to taste" is **not** optional; put it in a note instead. |
| `note` | A short lower-case qualifier. When the source says "few" with no number ("few drops", "few dashes"), write exactly `a few` here, because the unit already says drops or dashes. Other examples: `chilled`, `white`, `green`, `brown`, `to taste`, `Shiraz or Malbec`, `cut into small wedges`. Don't repeat the label, and don't write "optional" here. |

## 5. Method

- Keep the source's instructions and order. Fix spelling and typos (`Poor` → `Pour`, mint
  `springs` → `sprigs`, `Malbech` → `Malbec`), spacing and punctuation. Use sentence case and end
  with a full stop. Don't rewrite for style.
- Remove every `Note:` / `NOTE:` / `Notes:` prefix:
  - **Variations** ("Note: WHITE RUSSIAN – Float fresh cream on top…") go into `variations` (§6) and
    are taken out of the method.
  - **Serving instructions** stay as a normal last sentence ("If requested with ice, pour into a
    highball glass.").
  - **Background** (history, "Also known as …") stays as a short last sentence, unless it was
    turned into an alias. Information is never dropped.

## 6. Variations

`{ "name": "<Title Case>", "description": "<one sentence saying what changes>" }`

| Source note | Variation |
|---|---|
| `WHITE RUSSIAN - Float fresh cream on the top and stir in slowly.` | `White Russian`: "Float fresh cream on top and stir in slowly." |
| `PUCCINI - Fresh Mandarin Orange Juice` (in Bellini) | `Puccini`: "Use fresh mandarin orange juice instead of white peach purée." |
| `CAIPIROSKA - Instead of Cachaça use Vodka` | `Caipiroska`: "Use vodka instead of cachaça." |
| `KIR ROYAL - Use Champagne instead of white wine` | `Kir Royal`: "Use Champagne instead of dry white wine." |

Variations are never separate cocktail records. If a variation is already a cocktail in the
dataset, keep it here anyway and report it to the orchestrator.

## 7. Source

`source` is copied unchanged from the staged record: `{ name, file, originalName[, url] }`. Never
edit it, even when you correct the name.

## 8. Ingredient catalogue (`data/ingredients.json`)

Only change the catalogue through `npm run cocktail -- ingredient add|update|rename`. These commands
check for collisions, keep the file sorted and validate every entry.

### 8.1 What becomes a canonical ingredient

- One entry per **distinct thing you would buy or make**. Merge spelling, case, accent and
  "fresh"/"freshly squeezed"/"chilled" variants: `Fresh lime juice`, `Lime Juice`, `Fresh Lime` and
  `Freshly Squeezed Lime Juice` all become `lime-juice`; `Chilled Champagne` becomes `champagne`.
- **Fruit and its juice are separate:** `lime` (the fruit, as in the Caipirinha) and `lime-juice`
  with `madeFrom: ["lime"]`. If you have limes you can make lime juice, but bottled lime juice is no
  use for a Caipirinha.
- **Brands:**
  - Map interchangeable brands to the generic ingredient and add the brand as an alias where it's a
    common way to ask for it: `Smirnoff Vodka` → `vodka`; `Kahlúa` → `coffee-liqueur` (alias
    `Kahlúa`); `Maraschino Luxardo` → `maraschino-liqueur` (alias `Luxardo`); `Monin Honey Syrup` →
    `honey-syrup`; `Goslings Rum` → `dark-rum`.
  - Proprietary products with no real substitute get their own entry: `cointreau`, `aperol`,
    `campari`, `galliano`, `green-chartreuse`, `yellow-chartreuse`, `lillet-blanc`, `benedictine`,
    `drambuie`, `fernet-branca`, `amaro-nonino`, `grand-marnier`.
- **Not ingredients:** ice, glassware and garnish-only items. Map them in `ingredient-map.json` as
  `{ "ids": [], "skip": "<reason>" }`.

### 8.2 Fields

| Field | Rule |
|---|---|
| `id` | Kebab-case of the name: `london-dry-gin`, `creme-de-cassis`. |
| `name` | Title Case, singular, as a shopper would say it: `Lime Juice`, `Angostura Bitters`, `Simple Syrup`, `Crème de Cassis`. Use correct accents. |
| `group` | One of `INGREDIENT_GROUPS` in `src/lib/schema.ts`. |
| `aliases` | Other things people type: other spellings (`Whiskey`/`Whisky`, `Rhum`, `Ron`), regional names, a well-known brand that stands for the category. Not prep phrases, and not variants that only differ by case, accents or punctuation. |
| `staple` | Only `water`, `sugar`, `salt`, `black-pepper`. Assume everyone has these. |
| `description` | Optional. One line, only when the name is ambiguous. |

### 8.3 Hierarchy (`parent`)

The site matches as follows (PLAN.md §6.2):

- **having a generic ingredient covers recipes for more specific ones:** if you have Rum, you'll see
  White Rum and Dark Rum recipes
- **having a specific ingredient covers recipes for the generic one:** White Rum covers "Rum"
- **siblings never cover each other:** White Rum doesn't cover Dark Rum

So set `parent` only when **the child is a kind of the parent and a recipe asking for the parent
could reasonably be made with the child.**

- A parent must be a real ingredient someone could own (`rum`, `whisky`, `gin`, `sugar`,
  `sparkling-wine`), never an abstract category such as "Spirits". Categories go in `group`.
- Styles and grades are children: `rum` > `white-rum`, `gold-rum`, `aged-rum`, `dark-rum`;
  `whisky` > `scotch-whisky` > `islay-scotch-whisky`; `whisky` > `bourbon`, `rye-whiskey`,
  `irish-whiskey`; `gin` > `london-dry-gin`, `old-tom-gin`; `tequila` > `tequila-reposado`;
  `sparkling-wine` > `champagne`, `prosecco`; `brandy` > `cognac`; `sugar` > `powdered-sugar`,
  `superfine-sugar`, `sugar-cube`, `white-cane-sugar`.
- **Orange liqueurs:** `orange-liqueur` > `triple-sec` > `cointreau`; `orange-liqueur` >
  `orange-curacao` > `grand-marnier`.
- **Flavoured spirits are not children** of their base spirit (`citrus-vodka`, `vanilla-vodka` have
  no parent). A vanilla vodka Bloody Mary is not a Bloody Mary.
- **Distinct products are not children** even if technically related: `calvados` and `pisco` have
  no parent; `sweet-vermouth` and `dry-vermouth` have no shared "Vermouth" parent.
- Keep chains to three levels at most. Check with `npm run cocktail -- ingredient tree`.

### 8.4 Preparations (`madeFrom`)

Use `madeFrom` for **trivial home preparations** (squeeze, stir, dissolve) where owning all the
inputs means you can make it in a minute: `simple-syrup` ← `sugar` + `water`; `honey-syrup` ←
`honey` + `water`; `agave-syrup` ← `agave-nectar` + `water`; `lime-juice` ← `lime`; `lemon-juice` ←
`lemon`; `orange-juice` ← `orange`; `grapefruit-juice` ← `grapefruit`. Don't use it for anything
that needs cooking, infusing or special equipment (grenadine, falernum, orgeat, cordials).
