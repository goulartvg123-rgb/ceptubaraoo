import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect, request as http, type Page } from '@playwright/test';

const base = 'https://motfcjpncjqrkdwvxihw.supabase.co';
const equipagem = { id: 'equipagem-bailey', codigo: 'bailey', nome: 'Ponte Bailey', estado: 'preparacao' };

async function simularSessao(page: Page, papel = 'visitante', geral = false) {
  await page.route(base + '/auth/v1/token?grant_type=password', route => route.fulfill({
    json: { access_token: 'token-ficticio', refresh_token: 'renovacao-ficticia', expires_in: 3600 },
  }));
  await page.route(base + '/auth/v1/user', route => route.fulfill({ json: { id: 'usuario-ficticio' } }));
  await page.route(base + '/rest/v1/rpc/contexto_equipagens', route => route.fulfill({
    json: { geral, equipagens: [{ ...equipagem, papel }] },
  }));
  await page.goto('./entrada.html');
  await page.getByLabel('E-mail').fill('cep-hml@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('senha-ficticia-hml');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/index\.html#geral$/);
}

test('ficha institucional de cautela em A4 paisagem', async ({ page }, teste) => {
  let quantidade = 3;
  const pessoa = (graduacao: string, numero: string, nome_completo: string) => ({ graduacao, numero, nome_completo });
  const autorizador = pessoa('3º Sgt', '009', 'Administrador de exemplo');
  const entregador = pessoa('Cb', '008', 'Operador de exemplo');
  const recebedor = pessoa('Sd', '007', 'Recebedor de exemplo');
  const cautela = { id: 'c-1', referencia: 'BLY 201226 001', finalidade: 'Exemplo fictício de homologação',
    situacao: 'parcial', pendente: 1, data: '2026-12-20' };
  await page.route(base + '/rest/v1/rpc/preparar_cautelas', r => r.fulfill({
    json: { vinculado: true, pode_emitir: false, materiais: [], pendencias: [], cautelas: [cautela] },
  }));
  await page.route(base + '/rest/v1/rpc/documento_cautela', r => r.fulfill({ json: {
    ...cautela, documento: cautela.referencia,
    ficha: { destino: 'Pátio de ensaio', om_secao: 'Seção de exemplo', previsao_devolucao: '2026-12-22', observacao: 'Dados fictícios para revisão visual' },
    participantes: { autorizador, entregador, recebedor },
    ultima_devolucao: { data: '2026-12-21', conferente: entregador, observacao: 'Devolução parcial de exemplo' },
    itens: Array.from({ length: quantidade }, (_, i) => ({ codigo: 'HML-' + (i + 1), nome: 'Material fictício ' + (i + 1),
      carga: 30, quantidade: 10, devolvido: 2, pendente: 8, perdido: 0, alteracoes: '2 aptas' })),
  } }));
  await simularSessao(page, 'operador');
  await page.goto('./cautelas.html?equipagem=equipagem-bailey&cautela=c-1');
  for (const total of [3, 48]) {
    quantidade = total;
    if (total !== 3) await page.getByRole('button', { name: 'Abrir documento' }).click();
    await expect(page.locator('#conteudo-cautela tbody tr')).toHaveCount(total);
    await expect(page.locator('#conteudo-cautela .assinaturas-cautela > div')).toHaveCount(4);
    const autorizacao = page.locator('#conteudo-cautela .assinaturas-cautela > div')
      .filter({ hasText: 'Autorizado pelo Chefe da Equipagem (Administrador)' });
    await expect(autorizacao.getByText('3º Sgt · Nº 009 · Administrador de exemplo')).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(autorizacao.getByText('3º Sgt · Administrador de exemplo')).toBeVisible();
    await expect(autorizacao.getByText('3º Sgt · Nº 009 · Administrador de exemplo')).toBeHidden();
    await page.emulateMedia({ media: null });
    await page.evaluate(async () => {
      document.body.classList.add('imprimir-cautela');
      await Promise.all([...document.querySelectorAll<HTMLImageElement>('#conteudo-cautela img')].map(img => img.decode()));
    });
    await page.pdf({ path: teste.outputPath('ficha-' + total + '.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.evaluate(() => document.body.classList.remove('imprimir-cautela'));
  }
});
