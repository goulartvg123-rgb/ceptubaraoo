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

test('servidor protege arquivos Bailey e não publica a árvore do repositório', async ({ request }) => {
  for (const path of ['./privado/bailey', './privado/planilha-bailey', './privado/conferencia-bailey', './privado/validacao-mapa-bailey', './privado/manual-fichas-bailey']) {
    expect((await request.get(path)).status()).toBe(401);
  }
  for (const path of ['./Motor_Bailey_Editavel_v12.xlsx', './.git/config', './server.mjs']) {
    expect((await request.get(path)).status()).toBe(404);
  }
});

test('servidor valida a autorização antes de ler a versão privada', async ({ request }) => {
  const { servidor } = await import('../server.mjs');
  const { mkdir, mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const diretorio = await mkdtemp(join(tmpdir(), 'cep-hml-'));
  await writeFile(join(diretorio, 'bailey.html'), 'HML documento privado');
  const instrumentos = join(diretorio, 'validacao-missao05');
  await mkdir(instrumentos);
  await writeFile(join(instrumentos, 'bailey-conferencia-privado.xlsx'), 'HML instrumento');
  const servidorTeste = servidor({
    privateDir: diretorio,
    autorizarInstrumentos: async token => token === 'Bearer geral' ? 200 : 403,
    autorizar: async token => token === 'Bearer permitido' ? 200 : token === 'Bearer expirado' ? 401 : 403,
  });
  try {
    await new Promise<void>(resolve => servidorTeste.listen(0, '127.0.0.1', resolve));
    const endereco = servidorTeste.address();
    if (!endereco || typeof endereco === 'string') throw new Error('Porta indisponível');
    const url = 'http://127.0.0.1:' + endereco.port + '/privado/bailey';
    for (const [token, status] of [['expirado', 401], ['outro', 403]] as const) {
      const response = await request.get(url, { headers: { Authorization: 'Bearer ' + token } });
      expect(response.status()).toBe(status);
      expect(await response.text()).toBe('');
    }
    const response = await request.get(url, { headers: { Authorization: 'Bearer permitido' } });
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(await response.text()).toBe('HML documento privado');
    const urlInstrumento = new URL('/privado/conferencia-bailey', url).href;
    expect((await request.get(urlInstrumento, { headers: { Authorization: 'Bearer permitido' } })).status()).toBe(403);
    const instrumento = await request.get(urlInstrumento, { headers: { Authorization: 'Bearer geral' } });
    expect(instrumento.status()).toBe(200);
    expect(instrumento.headers()['content-disposition']).toBe('attachment; filename="bailey-conferencia-privado.xlsx"');
    expect(instrumento.headers()['cache-control']).toBe('no-store');
    expect(await instrumento.text()).toBe('HML instrumento');
  } finally {
    servidorTeste.closeAllConnections();
    await new Promise<void>(resolve => servidorTeste.close(() => resolve()));
    await rm(diretorio, { recursive: true, force: true });
  }
});

test('saúde do servidor responde sem autenticação e sem detalhes do acervo', async ({ request }) => {
  const resposta = await request.get('./saude');
  expect(resposta.status()).toBe(200);
  expect(await resposta.json()).toEqual({ status: 'ok' });
});

test('fallback privado fornece simulação e mapa apenas com autorização Bailey', async ({ request }) => {
  const { servidor } = await import('../server.mjs');
  const leituras: string[] = [];
  const app = servidor({
    privateDir: '',
    autorizar: async token => token === 'Bearer bailey' ? 200 : 403,
    lerRemoto: async (_token, arquivo) => {
      leituras.push(arquivo);
      return Buffer.from(arquivo === 'mapa-bailey.json' ? '{"parcial":true,"vinculos":[]}' : 'Simulação fictícia');
    },
  });
  try {
    await new Promise<void>(resolve => app.listen(0, '127.0.0.1', resolve));
    const endereco = app.address();
    if (!endereco || typeof endereco === 'string') throw new Error('Porta indisponível');
    const base = 'http://127.0.0.1:' + endereco.port;
    expect((await request.get(base + '/privado/bailey')).status()).toBe(401);
    expect((await request.get(base + '/privado/bailey', { headers: { Authorization: 'Bearer outro' } })).status()).toBe(403);
    const opts = { headers: { Authorization: 'Bearer bailey' } };
    expect((await request.get(base + '/privado/planilha-bailey', opts)).status()).toBe(503);
    expect(leituras).toEqual([]);
    const resposta = await request.get(base + '/privado/bailey', opts);
    expect(resposta.status()).toBe(200);
    expect(resposta.headers()['cache-control']).toBe('no-store');
    expect(await resposta.text()).toBe('Simulação fictícia');
    expect((await request.get(base + '/privado/mapa-bailey')).status()).toBe(401);
    expect((await request.get(base + '/privado/mapa-bailey', { headers: { Authorization: 'Bearer outro' } })).status()).toBe(403);
    const mapa = await request.get(base + '/privado/mapa-bailey', opts);
    expect(mapa.status()).toBe(200);
    expect(mapa.headers()['cache-control']).toBe('no-store');
    expect(await mapa.json()).toEqual({ parcial: true, vinculos: [] });
    expect(leituras).toEqual(['simulacao-v12.html', 'mapa-bailey.json']);
  } finally {
    app.closeAllConnections();
    await new Promise<void>(resolve => app.close(() => resolve()));
  }
});
