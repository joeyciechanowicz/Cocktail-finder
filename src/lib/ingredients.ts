/**
 * Ingredient hierarchy helpers.
 *
 * Matching rule (agreed in PLAN.md §6.2): an ingredient you own covers a recipe ingredient when it is
 * the same ingredient, a more generic one (you have Rum → Daiquiri asking for White Rum is shown), or a
 * more specific one (you have White Rum → a recipe asking for Rum is shown). Siblings never match
 * (White Rum does not cover Dark Rum).
 */
import type { Ingredient } from './schema.ts';

export class IngredientGraph {
  readonly byId: ReadonlyMap<string, Ingredient>;
  readonly #children = new Map<string, string[]>();

  constructor(ingredients: readonly Ingredient[]) {
    this.byId = new Map(ingredients.map((i) => [i.id, i]));
    for (const i of ingredients) {
      if (!i.parent) continue;
      const list = this.#children.get(i.parent) ?? [];
      list.push(i.id);
      this.#children.set(i.parent, list);
    }
  }

  get(id: string): Ingredient | undefined {
    return this.byId.get(id);
  }

  children(id: string): readonly string[] {
    return this.#children.get(id) ?? [];
  }

  /** Nearest first; stops if the parent chain is broken or cyclic. */
  ancestors(id: string): string[] {
    const out: string[] = [];
    const seen = new Set([id]);
    let current = this.byId.get(id)?.parent;
    while (current && !seen.has(current)) {
      out.push(current);
      seen.add(current);
      current = this.byId.get(current)?.parent;
    }
    return out;
  }

  descendants(id: string): string[] {
    const out: string[] = [];
    const seen = new Set([id]);
    const stack = [...this.children(id)];
    while (stack.length) {
      const next = stack.pop()!;
      if (seen.has(next)) continue;
      seen.add(next);
      out.push(next);
      stack.push(...this.children(next));
    }
    return out;
  }

  /** The ingredient itself plus its ancestors and descendants: everything that covers, or is covered by, it. */
  related(id: string): Set<string> {
    return new Set([id, ...this.ancestors(id), ...this.descendants(id)]);
  }

  /** Returns the ids that form a cycle in the parent chain, or null. */
  findCycle(id: string): string[] | null {
    const path = [id];
    let current = this.byId.get(id)?.parent;
    while (current) {
      if (current === id) return path;
      if (path.includes(current)) return null; // a cycle further up; reported from its own members
      path.push(current);
      current = this.byId.get(current)?.parent;
    }
    return null;
  }

  staples(): string[] {
    return [...this.byId.values()].filter((i) => i.staple).map((i) => i.id);
  }
}
