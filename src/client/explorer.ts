/**
 * Client-side singleton for the explorer: the embedded dataset, the ingredient graph, search index and the
 * user's bar. Every explorer custom element imports this module; Vite bundles it once, so they share state.
 */
import { type Bar, barFromParams, barFromStorage, barToParams, barToStorage, EMPTY_BAR } from '../lib/bar.ts';
import { IngredientGraph } from '../lib/ingredients.ts';
import type { ExplorerData, ExplorerIngredient } from '../site/explorer-data.ts';

const STORAGE_KEY = 'cocktail-finder:bar';

/** Holds the bar, persists it to localStorage and (on the explorer page) the URL, and emits `change`. */
export class BarStore extends EventTarget {
  #bar: Bar;
  readonly #isKnown: (id: string) => boolean;
  readonly #syncUrl: boolean;

  constructor(isKnown: (id: string) => boolean, syncUrl: boolean) {
    super();
    this.#isKnown = isKnown;
    this.#syncUrl = syncUrl;
    const fromUrl = syncUrl ? barFromParams(new URLSearchParams(location.search), isKnown) : null;
    this.#bar = fromUrl ?? barFromStorage(readStorage(), isKnown) ?? { ...EMPTY_BAR };
    if (fromUrl) writeStorage(barToStorage(fromUrl));
    else if (syncUrl) this.#writeUrl();
    // Keep tabs in sync: a change made in another tab arrives as a storage event.
    addEventListener('storage', (event) => {
      if (event.key !== STORAGE_KEY) return;
      this.#bar = barFromStorage(event.newValue, isKnown) ?? { ...EMPTY_BAR };
      if (this.#syncUrl) this.#writeUrl();
      this.dispatchEvent(new Event('change'));
    });
  }

  get bar(): Readonly<Bar> {
    return this.#bar;
  }

  has(id: string): boolean {
    return this.#bar.have.includes(id);
  }

  add(...ids: string[]): void {
    const next = [...this.#bar.have, ...ids.filter((id) => this.#isKnown(id) && !this.has(id))];
    if (next.length !== this.#bar.have.length) this.#commit({ ...this.#bar, have: next });
  }

  remove(id: string): void {
    if (this.has(id)) this.#commit({ ...this.#bar, have: this.#bar.have.filter((x) => x !== id) });
  }

  toggle(id: string, on: boolean): void {
    on ? this.add(id) : this.remove(id);
  }

  setAssumeStaples(assumeStaples: boolean): void {
    if (assumeStaples !== this.#bar.assumeStaples) this.#commit({ ...this.#bar, assumeStaples });
  }

  clear(): void {
    if (this.#bar.have.length) this.#commit({ ...this.#bar, have: [] });
  }

  #commit(next: Bar): void {
    this.#bar = next;
    writeStorage(barToStorage(next));
    if (this.#syncUrl) this.#writeUrl();
    this.dispatchEvent(new Event('change'));
  }

  #writeUrl(): void {
    const url = new URL(location.href);
    // Commas are valid in a query string; keep them readable in shared links (?have=gin,lemon-juice).
    url.search = barToParams(this.#bar, url.searchParams).toString().replaceAll('%2C', ',');
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }
}

function readStorage(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // storage disabled (private mode, blocked cookies)
  }
}

function writeStorage(value: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Not persisting is fine; the URL still carries the bar.
  }
}

export interface Explorer {
  data: ExplorerData;
  graph: IngredientGraph;
  byId: Map<string, ExplorerIngredient>;
  /** Display name for an ingredient id. */
  name: (id: string) => string;
  store: BarStore;
}

let instance: Explorer | undefined;
let loading: Promise<Explorer | undefined> | undefined;

function create(data: ExplorerData, syncUrl: boolean): Explorer {
  const byId = new Map(data.ingredients.map((i) => [i.id, i]));
  return {
    data,
    graph: new IngredientGraph(data.ingredients),
    byId,
    name: (id) => byId.get(id)?.name ?? id,
    store: new BarStore((id) => byId.has(id), syncUrl),
  };
}

/** Shows the page's `[data-explorer-error]` message (if any) instead of the explorer. */
function showError(error: unknown): void {
  console.error(error);
  for (const el of document.querySelectorAll<HTMLElement>('[data-explorer], [data-explorer-fallback]')) el.hidden = true;
  for (const el of document.querySelectorAll<HTMLElement>('[data-explorer-error]')) el.hidden = false;
}

/**
 * The explorer page's instance: reads the embedded `#explorer-data` JSON and syncs the bar to the URL.
 * Returns undefined (and shows the page's error message) if the data is missing or corrupt.
 */
export function explorer(): Explorer | undefined {
  if (instance) return instance;
  try {
    const el = document.getElementById('explorer-data');
    if (!el?.textContent) throw new Error('Explorer data (#explorer-data) is missing from the page.');
    instance = create(JSON.parse(el.textContent) as ExplorerData, true);
    for (const el of document.querySelectorAll<HTMLElement>('[data-explorer]')) el.hidden = false;
    for (const el of document.querySelectorAll<HTMLElement>('[data-explorer-fallback]')) el.hidden = true;
    return instance;
  } catch (error) {
    showError(error);
    return undefined;
  }
}

/** Cheap check, without loading any data, for whether the visitor has saved any ingredients. */
export function hasSavedBar(): boolean {
  const saved = barFromStorage(readStorage(), () => true);
  return Boolean(saved && saved.have.length > 0);
}

/**
 * For pages other than the explorer (recipe pages, A–Z, 404): fetches the shared dataset
 * (`/explorer-data.json`, cached by the browser) and reads the bar from localStorage without touching the URL.
 * Resolves to undefined if the data can't be loaded; callers then simply don't enhance the page.
 */
export function loadExplorer(dataUrl: string): Promise<Explorer | undefined> {
  if (instance) return Promise.resolve(instance);
  loading ??= fetch(dataUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`${dataUrl}: HTTP ${response.status}`);
      return response.json() as Promise<ExplorerData>;
    })
    .then((data) => {
      instance = create(data, false);
      return instance;
    })
    .catch((error: unknown) => {
      console.warn('Could not load cocktail data; continuing without it.', error);
      return undefined;
    });
  return loading;
}
