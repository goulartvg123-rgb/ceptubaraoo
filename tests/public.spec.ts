import { test, expect } from '@playwright/test';

test('visitante chega à área pública e encontra o caminho de volta', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveURL(/entrada\.html$/);
  await page.getByRole('link', { name: 'Entrar como visitante' }).click();
  await expect(page.getByRole('heading', { name: 'Área pública · Visitante' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Administração' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Entrar na conta' }).click();
  await expect(page).toHaveURL(/entrada\.html$/);
});

test('painel acessado diretamente exige sessão', async ({ page }) => {
  await page.goto('./administracao.html');
  await expect(page.getByText('Sessão encerrada. Entre novamente.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Administrador Geral' })).toBeHidden();
});
