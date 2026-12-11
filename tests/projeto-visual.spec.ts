import { expect, test } from '@playwright/test';

const views = {
  inicio: 'Painel Geral da CEP',
  equipagem: 'Ponte Bailey',
  material: 'Material-carga',
  manutencao: 'Manutenção',
  capacidade: 'Capacidade operacional',
  cautelas: 'Cautelas',
  acervo: 'Acervo técnico',
  admin: 'Administração',
};

for (const [dispositivo, width, height] of [
  ['computador', 1440, 1000], ['tablet', 834, 1080], ['celular', 390, 844],
] as const) {
  test(`protótipo visual em ${dispositivo}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const erros: string[] = [];
    const externos: string[] = [];
    page.on('pageerror', erro => erros.push(erro.message));
    page.on('request', req => {
      if (!new URL(req.url()).pathname.startsWith('/prototipo-visual/')) externos.push(req.url());
    });
    for (const [view, titulo] of Object.entries(views)) {
      await page.goto(`./prototipo-visual/#view=${view}&eq=bailey`);
      await expect(page.getByRole('heading', { name: titulo, exact: true, level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (process.env.CEP_CAPTURAR_VISUAL === '1') {
        await page.screenshot({
          path: `docs/evidencias-projeto-visual/${dispositivo}-${view}.jpg`,
          fullPage: true, type: 'jpeg', quality: 83,
        });
      }
    }
    await page.goto('./prototipo-visual/#view=material&eq=bailey');
    await page.getByLabel('Pesquisa').fill('DEM-02');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await page.getByRole('button', { name: 'DEM-02' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.goto('./prototipo-visual/#view=manutencao&eq=bailey');
    await expect(page.locator('#calendario button')).toHaveCount(30);
    await page.getByRole('button', { name: 'Dia 8', exact: true }).click();
    await expect(page.locator('#dia')).toContainText('atividade');
    await page.goto('./prototipo-visual/#view=capacidade&eq=bote');
    await expect(page.getByText('Motor validado não disponível para esta equipagem.')).toBeVisible();
    if (dispositivo === 'celular') {
      await page.getByRole('button', { name: 'Mais', exact: true }).click();
      await page.getByRole('dialog').getByRole('link', { name: 'Administração' }).click();
      await expect(page.getByRole('heading', { name: 'Administração', level: 1 })).toBeVisible();
    } else {
      await page.getByRole('button', { name: 'Recolher menu' }).click();
      await expect(page.locator('#lateral')).toBeHidden();
      await page.getByRole('button', { name: 'Expandir menu' }).click();
    }
    await page.getByRole('button', { name: 'Configurações da conta' }).click();
    await page.getByLabel('Perfil de demonstração').selectOption('visitante');
    await page.goto('./prototipo-visual/#view=admin&eq=bailey');
    await expect(page.getByRole('heading', { name: 'Acesso restrito', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Administração' })).toHaveCount(0);
    expect(erros).toEqual([]);
    expect(externos).toEqual([]);
  });
}
