import { expect, type Page, test } from '@playwright/test';

const combobox = (page: Page) => page.getByRole('combobox', { name: 'Add the ingredients you have' });
const chips = (page: Page) => page.locator('ingredient-picker .chip');
const canMake = (page: Page) => page.locator('[data-missing="0"]');

async function add(page: Page, query: string) {
  await combobox(page).fill(query);
  await expect(page.getByRole('option').first()).toBeVisible();
  await combobox(page).press('Enter');
}

test.describe('ingredient explorer', () => {
  test('adds ingredients with the keyboard and shows what you can make', async ({ page }) => {
    await page.goto('./');
    const input = combobox(page);
    await input.fill('gin');
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toHaveAttribute('aria-activedescendant', 'ingredient-option-gin');
    await input.press('Enter');
    await add(page, 'cointreau');
    await add(page, 'lemon juice');

    await expect(chips(page)).toHaveText(['Gin×', 'Cointreau×', 'Lemon Juice×']);
    await expect(input).toHaveValue('');
    await expect(canMake(page).getByRole('link', { name: 'White Lady' })).toBeVisible();
    await expect(page).toHaveURL(/[?&]have=gin,cointreau,lemon-juice(&|$)/);
  });

  test('arrow keys, Escape and Backspace', async ({ page }) => {
    await page.goto('./');
    const input = combobox(page);
    await input.fill('lem');
    const first = await input.getAttribute('aria-activedescendant');
    await input.press('ArrowDown');
    await expect(input).not.toHaveAttribute('aria-activedescendant', first!);
    await input.press('ArrowUp');
    await expect(input).toHaveAttribute('aria-activedescendant', first!);

    await input.press('Escape');
    await expect(page.getByRole('listbox')).toBeHidden();
    await expect(input).toHaveValue('lem');
    await input.press('Escape');
    await expect(input).toHaveValue('');

    await add(page, 'gin');
    await add(page, 'campari');
    await input.press('Backspace');
    await expect(chips(page)).toHaveText(['Gin×']);
  });

  test('finds typos, aliases and accent-free spellings', async ({ page }) => {
    await page.goto('./');
    const input = combobox(page);
    await input.fill('cointeau');
    await expect(page.getByRole('option').first()).toContainText('Cointreau');
    await input.fill('kahlua');
    await expect(page.getByRole('option').first()).toContainText('Coffee Liqueur');
    await input.fill('creme de cassis');
    await expect(page.getByRole('option').first()).toContainText('Crème de Cassis');
    // Short queries don't match scattered letters ("gin" → Grenadine).
    await input.fill('gin');
    await expect(page.getByRole('option', { name: /Grenadine/ })).toHaveCount(0);
  });

  test('mouse: pick a suggestion, remove a chip, focus stays nearby', async ({ page }) => {
    await page.goto('./');
    await combobox(page).fill('camp');
    await page.getByRole('option', { name: /Campari/ }).click();
    await add(page, 'gin');
    await page.getByRole('button', { name: 'Remove Campari' }).click();
    await expect(chips(page)).toHaveText(['Gin×']);
    await expect(page.getByRole('button', { name: 'Remove Gin' })).toBeFocused();
  });

  test('suggestions, quick-add and staples update the results', async ({ page }) => {
    await page.goto('./?have=gin,lemon,cointreau');
    const suggestion = page.getByRole('button', { name: /^Add Soda Water/ });
    await expect(suggestion).toBeVisible();
    await suggestion.click();
    await expect(chips(page)).toContainText(['Soda Water×']);
    await expect(canMake(page).getByRole('link', { name: 'Gin Fizz' })).toBeVisible();

    // Gin Fizz needs simple syrup, which comes from the assumed staples (sugar + water).
    await page.getByRole('checkbox', { name: /Assume I have/ }).uncheck();
    await expect(canMake(page).getByRole('link', { name: 'Gin Fizz' })).toHaveCount(0);
    await expect(page).toHaveURL(/staples=0/);

    await page.locator('details[data-group="mixer"] summary').click();
    await page.getByRole('checkbox', { name: 'Ginger Beer' }).check();
    await expect(chips(page)).toContainText(['Ginger Beer×']);
  });

  test('the bar persists in localStorage, and a shared URL wins', async ({ page }) => {
    await page.goto('./');
    await add(page, 'bourbon');
    await page.goto('./');
    await expect(chips(page)).toHaveText(['Bourbon×']);

    await page.goto('./?have=gin,not-a-real-ingredient,campari');
    await expect(chips(page)).toHaveText(['Gin×', 'Campari×']);

    await page.getByRole('button', { name: 'Clear all' }).click();
    await expect(chips(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Start with what you have' })).toBeVisible();
    await expect(page).not.toHaveURL(/have=/);
  });

  test('example bars give an instant result', async ({ page }) => {
    await page.goto('./');
    await page.locator('[data-example]').first().click();
    await expect(canMake(page).getByRole('link', { name: 'Negroni' })).toBeVisible();
  });

  test('shows an error instead of a broken page when the data is missing', async ({ page, baseURL }) => {
    await page.route(baseURL!, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace('id="explorer-data"', 'id="broken"');
      await route.fulfill({ response, body });
    });
    await page.goto('./');
    await expect(page.getByRole('alert')).toContainText('Something went wrong');
    await expect(combobox(page)).toBeHidden();
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the explorer is replaced by a link to the A–Z', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByText('The ingredient explorer needs JavaScript')).toBeVisible();
    await expect(combobox(page)).toBeHidden();
  });
});
