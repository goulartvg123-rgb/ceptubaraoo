import { test, expect } from '@playwright/test';

test('página de entrada carrega sem erro HTTP', async ({ page }) => {
  const response = await page.goto('/entrada.html');
  expect(response?.status()).toBeLessThan(400);
  await expect(page.locator('body')).not.toBeEmpty();
});

test('visitante não encontra página indisponível', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.status()).toBeLessThan(400);
  await expect(page.locator('body')).not.toBeEmpty();
});
