import { expect, type Page, test } from '@playwright/test';

const visibleCards = (page: Page) => page.locator('[data-cocktail]:visible');

test.describe('A–Z', () => {
  test('lists every cocktail grouped by letter', async ({ page }) => {
    await page.goto('cocktails/');
    await expect(page.getByRole('heading', { level: 1, name: 'Cocktails A–Z' })).toBeVisible();
    await expect(page.locator('[data-cocktail]')).toHaveCount(90);
    await expect(page.locator('#letter-p').getByRole('link', { name: 'Piña Colada' })).toBeAttached();
  });

  test('filters by name and category, mirrored in the URL', async ({ page }) => {
    await page.goto('cocktails/');
    await page.getByRole('searchbox', { name: 'Search by name' }).fill('sour');
    await expect(visibleCards(page)).toHaveCount(4);
    await expect(page.getByRole('status').filter({ hasText: 'Showing' })).toHaveText('Showing 4 of 90 cocktails');
    await expect(page).toHaveURL(/q=sour/);

    await page.getByRole('searchbox', { name: 'Search by name' }).fill('');
    await page.getByRole('search').getByText('New Era Drinks', { exact: true }).click();
    await expect(visibleCards(page)).toHaveCount(26);
    await expect(page.locator('.rail a[data-letter="A"]')).toHaveAttribute('aria-disabled', 'true');
    await expect(page).toHaveURL(/category=new-era/);
  });

  test('empty state and reset', async ({ page }) => {
    await page.goto('cocktails/?q=zzzz');
    await expect(visibleCards(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(visibleCards(page)).toHaveCount(90);
  });

  test('filters from the URL on load', async ({ page }) => {
    await page.goto('cocktails/?q=martini');
    await expect(visibleCards(page)).toHaveCount(4);
  });

  test('letter rail jumps to a section', async ({ page }) => {
    await page.goto('cocktails/');
    await page.locator('.rail a[data-letter="S"]').click();
    await expect(page).toHaveURL(/#letter-s$/);
    await expect(page.locator('#heading-s')).toBeInViewport();
  });
});

test.describe('A–Z without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('is a complete plain list', async ({ page }) => {
    await page.goto('cocktails/');
    await expect(page.locator('[data-cocktail]:visible')).toHaveCount(90);
    await expect(page.getByRole('search')).toBeHidden();
  });
});

test.describe('recipe pages', () => {
  test('show ingredients, method, variations and structured data', async ({ page }) => {
    await page.goto('cocktails/bellini/');
    await expect(page.getByRole('heading', { level: 1, name: 'Bellini' })).toBeVisible();
    await expect(page.locator('.ingredients li')).toHaveText([/100 ml\s*Prosecco/, /50 ml\s*White Peach Purée/]);
    await expect(page.getByText('Glass: Champagne flute')).toBeVisible();
    await expect(page.locator('.variations dt')).toHaveText(['Puccini', 'Rossini', 'Tintoretto']);

    const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(jsonLd).toMatchObject({ '@type': 'Recipe', name: 'Bellini', recipeIngredient: ['100 ml Prosecco', '50 ml White Peach Purée'] });
  });

  test('formats unusual amounts', async ({ page }) => {
    await page.goto('cocktails/tuxedo/');
    await expect(page.locator('.ingredients')).toContainText('½ bar spoon');
    await page.goto('cocktails/old-cuban/');
    await expect(page.locator('.ingredients')).toContainText('6–8');
  });

  test('previous and next links walk the A–Z', async ({ page }) => {
    await page.goto('cocktails/alexander/');
    await page.getByRole('link', { name: /Next\s*Americano/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Americano');
  });

  test('new visitors download no bar data', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => r.url().includes('explorer-data.json') && requests.push(r.url()));
    await page.goto('cocktails/negroni/');
    await page.goto('cocktails/');
    await page.waitForLoadState('networkidle');
    expect(requests).toEqual([]);
    await expect(page.locator('.bar-badge')).toHaveCount(0);
  });
});

test.describe('with a saved bar', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./?have=gin,lemon,cointreau');
    await expect(page.locator('ingredient-picker .chip')).toHaveCount(3);
  });

  test('recipe pages mark what you have and what is missing', async ({ page }) => {
    await page.goto('cocktails/corpse-reviver-2/');
    await expect(page.locator('.bar-status__summary')).toHaveText("You're missing 2 ingredients: Lillet Blanc, Absinthe.");
    await expect(page.locator('.ingredients li[data-status]')).toHaveCount(5);
    await expect(page.locator('.ingredients li[data-status="missing"]')).toHaveCount(2);

    await page.getByRole('button', { name: 'I have Lillet Blanc' }).click();
    await expect(page.locator('.bar-status__summary')).toHaveText("You're missing 1 ingredient: Absinthe.");
    await expect(page).toHaveURL(/corpse-reviver-2\/$/);

    await page.goto('cocktails/white-lady/');
    await expect(page.locator('.bar-status__summary')).toHaveText('✔ You have everything for this cocktail.');
  });

  test('either/or lines offer each option', async ({ page }) => {
    await page.goto('cocktails/boulevardier/');
    await expect(page.getByRole('button', { name: 'I have Bourbon' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'I have Rye Whiskey' })).toBeVisible();
  });

  test('A–Z shows badges and a summary', async ({ page }) => {
    await page.goto('cocktails/');
    await expect(page.locator('bar-badges')).toContainText('With your bar you can make 1 of these.');
    await expect(page.locator('[data-cocktail="white-lady"] .bar-badge')).toHaveText('✔ You can make this');
    await expect(page.locator('[data-cocktail="gin-fizz"] .bar-badge')).toHaveText('Missing Soda Water');
  });

  test('other tabs update when the bar changes', async ({ page, context }) => {
    const recipe = await context.newPage();
    await recipe.goto('cocktails/negroni/');
    await expect(recipe.locator('.bar-status__summary')).toContainText('missing 2');
    await page.goto('./?have=gin,campari,sweet-vermouth');
    await expect(recipe.locator('.bar-status__summary')).toHaveText('✔ You have everything for this cocktail.');
  });
});

test('404 suggests the closest cocktail', async ({ page }) => {
  const response = await page.goto('cocktails/negorni/');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Nothing in this glass' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Negroni' })).toHaveAttribute('href', /cocktails\/negroni\/$/);
});
