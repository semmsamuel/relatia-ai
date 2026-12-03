import { expect, test } from '@playwright/test';

test.describe('Relatia AI Studio E2E', () => {
  test('renders ERD studio canvas, toolbar actions, and SQL preview', async ({ page }) => {
    await page.goto('/');

    // Toolbar is visible with core studio actions
    await expect(page.getByRole('textbox', { name: 'Project title' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Add Table/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Auto Layout/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Import SQL/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Export SQL/i })).toBeVisible();

    // Open Add Table modal
    await page.getByRole('button', { name: /Add Table/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('can toggle SQL Preview panel and view generated PostgreSQL DDL', async ({ page }) => {
    await page.goto('/');

    const exportBtn = page.getByRole('button', { name: /Export SQL/i });
    await exportBtn.click();

    await expect(page.getByText(/CREATE TABLE/i).first()).toBeVisible();
  });
});
