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

/** Lazily reads the embedded `#explorer-data` JSON and creates the shared store. */
export function explorer(): Explorer {
  if (instance) return instance;
  const el = document.getElementById('explorer-data');
  if (!el?.textContent) throw new Error('Explorer data (#explorer-data) is missing from the page.');
  const data = JSON.parse(el.textContent) as ExplorerData;
  const byId = new Map(data.ingredients.map((i) => [i.id, i]));
  instance = {
    data,
    graph: new IngredientGraph(data.ingredients),
    byId,
    name: (id) => byId.get(id)?.name ?? id,
    store: new BarStore((id) => byId.has(id), true),
  };
  for (const el of document.querySelectorAll<HTMLElement>('[data-explorer]')) el.hidden = false;
  return instance;
}
