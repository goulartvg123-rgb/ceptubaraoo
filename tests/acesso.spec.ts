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

test('Administrador Geral entra no painel principal e acessa a gestão pelo menu', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/listar_usuarios_administracao', route => route.fulfill({
    json: [{ usuario_id: 'alvo', nome: 'Conta de teste', ativo: true }],
  }));
  await page.route(base + '/rest/v1/rpc/listar_solicitacoes_administracao', route => route.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/alterar_permissao_equipagem', async route => {
    expect(route.request().postDataJSON()).toEqual({ eq: equipagem.id, alvo: 'alvo', novo: 'administrador' });
    await route.fulfill({ status: 204 });
  });
  await simularSessao(page, 'visitante', true);
  await page.getByRole('link', { name: 'Administração' }).click();
  await expect(page.getByRole('heading', { name: 'Administrador Geral' })).toBeVisible();
  await page.getByRole('button', { name: 'Designar' }).click();
  await expect(page.getByText('Administrador designado.')).toBeVisible();
});

test('usuário sem permissão envia solicitação e acompanha o estado', async ({ page }) => {
  let pedidos: object[] = [];
  await page.route(base + '/rest/v1/rpc/minhas_solicitacoes', route => route.fulfill({ json: pedidos }));
  await page.route(base + '/rest/v1/rpc/solicitar_operador', async route => {
    expect(route.request().postDataJSON()).toEqual({ p_equipagem: equipagem.id, p_justificativa: 'HML: conferência' });
    pedidos = [{ id: 10, equipagem_id: equipagem.id, status: 'pendente', justificativa: 'HML: conferência' }];
    await route.fulfill({ json: 10 });
  });
  await simularSessao(page);
  await expect(page.getByRole('link', { name: 'Administração' })).toBeHidden();
  await page.getByRole('link', { name: 'Solicitar acesso' }).click();
  await page.getByLabel('Justificativa').fill('HML: conferência');
  await page.getByRole('button', { name: 'Enviar solicitação' }).click();
  await expect(page.getByText('Ponte Bailey · pendente · HML: conferência')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar solicitação' })).toBeDisabled();
});

test('administrador de equipagem decide pedidos e não vê a gestão geral', async ({ page }) => {
  const pedidos = [10, 11].map(id => ({
    id, equipagem_id: equipagem.id, status: 'pendente', usuario_id: 'teste-' + id,
  }));
  await page.route(base + '/rest/v1/rpc/listar_solicitacoes_administracao', route => route.fulfill({ json: pedidos }));
  await page.route(base + '/rest/v1/rpc/decidir_solicitacao_acesso', async route => {
    const { p_id, p_aprovar } = route.request().postDataJSON();
    expect(p_aprovar).toBe(p_id === 10);
    pedidos.find(p => p.id === p_id)!.status = p_aprovar ? 'aprovada' : 'recusada';
    await route.fulfill({ status: 204 });
  });
  await simularSessao(page, 'administrador');
  await page.getByRole('link', { name: 'Administração' }).click();
  await expect(page.getByRole('heading', { name: 'Administrador Geral' })).toBeHidden();
  await page.getByRole('listitem').filter({ hasText: 'teste-10' }).getByRole('button', { name: 'Aprovar' }).click();
  await expect(page.getByText(/aprovada · Solicitante teste-10/)).toBeVisible();
  await page.getByRole('listitem').filter({ hasText: 'teste-11' }).getByRole('button', { name: 'Recusar' }).click();
  await expect(page.getByText(/recusada · Solicitante teste-11/)).toBeVisible();
});

test('sessão expirada é removida quando o servidor recusa a renovação', async ({ page }) => {
  await page.addInitScript(() => {
    if (location.pathname.endsWith('/index.html')) {
      sessionStorage.setItem('cep_supabase_session', JSON.stringify({
        access_token: 'expirado', refresh_token: 'expirado', expires_at: 1,
      }));
    }
  });
  await page.route(base + '/auth/v1/token?grant_type=refresh_token', route => route.fulfill({ status: 400, json: {} }));
  await page.goto('./index.html');
  await expect(page).toHaveURL(/entrada\.html$/);
  expect(await page.evaluate(() => sessionStorage.getItem('cep_supabase_session'))).toBeNull();
});

test('operador consulta saldos e abre a calculadora Bailey existente', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais: [{ codigo: 'HML', nome: 'Material de teste', carga: 20, fisico: 18, apto: 15 }], conferencias: [] },
  }));
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Material-carga e conferências' }).click();
  await expect(page.getByRole('row', { name: /HML Material de teste.*20 18 15/ })).toBeVisible();
  await page.getByRole('link', { name: 'Página principal' }).click();
  await page.getByRole('button', { name: 'Capacidade Operacional' }).first().click();
  await expect(page.locator('#v12-result')).not.toBeEmpty();
});

test('Data API de homologação recusa consulta de materiais sem autenticação', async () => {
  const proxy = process.env.HTTPS_PROXY;
  const api = await http.newContext({ proxy: proxy ? { server: proxy } : undefined });
  try {
    const response = await api.post(base + '/rest/v1/rpc/consultar_material_carga', {
      headers: { apikey: 'sb_publishable_mgfOXdvaWZVx8eEEXGlHVg_tr0PG3dl' },
      data: { p_equipagem: '00000000-0000-0000-0000-000000000000' },
    });
    expect([401, 403]).toContain(response.status());
    expect(await response.json()).toMatchObject({ code: '42501' });
  } finally {
    await api.dispose();
  }
});

test('operador registra a contagem física parcial e consulta a divergência', async ({ page }) => {
  const material = { id: 'material-1', codigo: 'HML', nome: 'Pranchão', carga: 10, fisico: 10, apto: 10 };
  const conferencias: object[] = [];
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais: [material], conferencias },
  }));
  await page.route(base + '/rest/v1/rpc/registrar_conferencia_fisica', async route => {
    const { p_id, p_equipagem, p_tipo, p_itens } = route.request().postDataJSON();
    expect(p_equipagem).toBe(equipagem.id);
    expect(p_tipo).toBe('parcial');
    expect(p_itens).toEqual([{ material_id: material.id, contada: 8 }]);
    conferencias.push({ id: p_id, tipo: p_tipo, estado: 'finalizada', criado_em: '2026-12-05T12:00:00Z' });
    await route.fulfill({ json: p_id });
  });
  await page.route(base + '/rest/v1/rpc/detalhar_conferencia', route => route.fulfill({
    json: [{ codigo: 'HML', nome: 'Pranchão', esperada: 10, contada: 8, divergencia: -2 }],
  }));
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Material-carga e conferências' }).click();
  await page.getByLabel('HML · Pranchão').fill('8');
  await page.getByRole('button', { name: 'Registrar conferência' }).click();
  await expect(page.getByText('Conferência registrada.', { exact: true })).toBeVisible();
  await page.getByLabel('Conferência para detalhar').selectOption({ index: 1 });
  await expect(page.getByRole('row', { name: /HML Pranchão.*10 8 -2/ })).toBeVisible();
});

test('histórico apresenta cautelas, devoluções, manutenção e auditoria para administrador', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_operacao_equipagem', route => route.fulfill({
    json: {
      cautelas: [{ id: 'cautela-teste', finalidade: 'Ensaio HML', situacao: 'parcial', pendente: 2, perdido: 0 }],
      devolucoes: [{ cautela_id: 'cautela-teste', aptos: 1, alterados: 1 }],
      manutencao: [{ codigo: 'HML', nome: 'Material', descricao: 'Aguardando inspeção', estado: 'avaliacao' }],
      bloqueios: [],
    },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_auditoria_equipagem', route => route.fulfill({
    json: [{ ator: 'operador-hml', tabela: 'conferencias', acao: 'INSERT' }],
  }));
  await simularSessao(page, 'administrador');
  await page.getByRole('link', { name: 'Histórico operacional' }).click();
  await expect(page.getByRole('row', { name: /Ensaio HML.*parcial/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /cautela-teste.*1 1/ })).toBeVisible();
  await expect(page.getByText('Aguardando inspeção')).toBeVisible();
  await expect(page.getByRole('row', { name: /operador-hml conferencias INSERT/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Imprimir ou salvar relatório em PDF' })).toBeVisible();
});

test('operador registra recuperação e atualiza a ocorrência de manutenção', async ({ page }) => {
  const ocorrencia = { id: 'ocorrencia-hml', codigo: 'HML', nome: 'Material', descricao: 'Ensaio', estado: 'avaliacao', pendente: 1, recuperado: 0 };
  await page.route(base + '/rest/v1/rpc/consultar_operacao_equipagem', route => route.fulfill({
    json: { cautelas: [], devolucoes: [], manutencao: [ocorrencia], bloqueios: [] },
  }));
  await page.route(base + '/rest/v1/rpc/registrar_resultado_manutencao', async route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_equipagem: equipagem.id, p_ocorrencia: ocorrencia.id, p_quantidade: 1,
      p_resultado: 'recuperado', p_observacao: 'Reparo HML',
    });
    Object.assign(ocorrencia, { estado: 'recuperado', pendente: 0, recuperado: 1 });
    await route.fulfill({ json: 'resultado-hml' });
  });
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Histórico operacional' }).click();
  await page.getByLabel('Quantidade', { exact: true }).fill('1');
  await page.getByLabel('Observação').fill('Reparo HML');
  await page.getByRole('button', { name: 'Registrar resultado' }).click();
  await expect(page.getByText('Resultado de manutenção registrado.')).toBeVisible();
  await expect(page.getByRole('row', { name: /Ensaio recuperado 0 1/ })).toBeVisible();
});

test('administrador emite cautela e registra devolução parcial de item alterado', async ({ page }) => {
  const materiais = [{ id: 'material-1', codigo: 'HML', nome: 'Pranchão', apto: 10 }];
  const pendencias: object[] = [];
  await page.route(base + '/rest/v1/rpc/preparar_cautelas', route => route.fulfill({
    json: {
      vinculado: true, pode_emitir: true, materiais, pendencias,
      militares: [{ id: 'militar-1', nome: 'HML militar' }],
    },
  }));
  await page.route(base + '/rest/v1/rpc/emitir_cautela', async route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_equipagem: equipagem.id, p_documento: 'HML-1', p_finalidade: 'Ensaio',
      p_itens: [{ material_id: materiais[0].id, quantidade: 4 }],
    });
    pendencias.push({ id: 'item-1', codigo: 'HML', nome: 'Pranchão', finalidade: 'Ensaio', pendente: 4 });
    await route.fulfill({ json: 'cautela-1' });
  });
  await page.route(base + '/rest/v1/rpc/registrar_devolucao_item', async route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_equipagem: equipagem.id, p_item: 'item-1', p_quantidade: 2,
      p_condicao: 'alterado', p_observacao: 'Avaria HML',
    });
    await route.fulfill({ json: 'devolucao-1' });
  });
  await simularSessao(page, 'administrador');
  await page.getByRole('link', { name: 'Cautelas e devoluções' }).click();
  await page.getByLabel('Recebedor').selectOption('militar-1');
  await page.getByLabel('Entregador').selectOption('militar-1');
  await page.getByLabel('Referência do documento').fill('HML-1');
  await page.getByLabel('Finalidade').fill('Ensaio');
  await page.getByLabel('HML · Pranchão').fill('4');
  await page.getByRole('button', { name: 'Emitir cautela' }).click();
  await expect(page.getByText('Cautela emitida.')).toBeVisible();
  await page.getByLabel('Quantidade', { exact: true }).fill('2');
  await page.getByLabel('Condição').selectOption('alterado');
  await page.getByLabel('Observação').fill('Avaria HML');
  await page.getByRole('button', { name: 'Registrar devolução' }).click();
  await expect(page.getByText('Devolução registrada.')).toBeVisible();
});
