import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/** WCAG 2.2 A and AA, plus best practices. */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa', 'best-practice'];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map((n) => `  - ${n.target.join(' ')}: ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`).join('\n')}`,
  );
  expect(summary, summary.join('\n\n')).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${colorScheme})`, () => {
    test.use({ colorScheme });

    test('explorer: empty', async ({ page }) => {
      await page.goto('./');
      await expect(page.locator('[data-empty]')).toBeVisible();
      await expectNoViolations(page);
    });

    test('explorer: results and open suggestions', async ({ page }) => {
      await page.goto('./?have=gin,lemon,cointreau');
      await expect(page.locator('[data-missing="0"]')).toBeVisible();
      await page.locator('details[data-group="spirit"] summary').click();
      await page.getByRole('combobox').fill('ver');
      await expect(page.getByRole('listbox')).toBeVisible();
      await expectNoViolations(page);
    });

    test('A–Z, filtered to nothing', async ({ page }) => {
      await page.goto('cocktails/');
      await expectNoViolations(page);
      await page.goto('cocktails/?q=zzzz');
      await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
      await expectNoViolations(page);
    });

    test('recipe page, with and without a bar', async ({ page }) => {
      await page.goto('cocktails/whiskey-sour/');
      await expectNoViolations(page);
      await page.goto('./?have=bourbon,lemon');
      await page.goto('cocktails/whiskey-sour/');
      await expect(page.locator('.bar-status__summary')).toBeVisible();
      await expectNoViolations(page);
    });

    test('404', async ({ page }) => {
      await page.goto('cocktails/negorni/');
      await expect(page.getByRole('link', { name: 'Negroni' })).toBeVisible();
      await expectNoViolations(page);
    });
  });
}
