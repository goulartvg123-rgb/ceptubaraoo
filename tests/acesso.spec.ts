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
  await expect(page.getByRole('link', { name: 'Gerar QR de identificação' })).toBeHidden();
  await page.getByRole('link', { name: 'Administração', exact: true }).click();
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
  await expect(page.getByRole('link', { name: 'Administração', exact: true })).toBeHidden();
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
  await page.getByRole('link', { name: 'Administração', exact: true }).click();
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

test('operador consulta saldos e carrega Bailey pela rota protegida', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais: [{ codigo: 'HML', nome: 'Material de teste', modelo: 'M2', carga: 20, fisico: 18, apto: 15 }], conferencias: [] },
  }));
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Material-carga e conferências' }).click();
  await expect(page.getByRole('row', { name: /HML Material de teste.*20 18 15/ })).toBeVisible();
  await page.getByRole('link', { name: 'Página principal' }).click();
  const privados = process.env.CEP_PRIVATE_DIR;
  await page.route('**/privado/bailey', async route => {
    expect(route.request().headers().authorization).toBe('Bearer token-ficticio');
    const body = privados ? await readFile(join(privados, 'bailey.html'), 'utf8') : '<h1>Calculadora de teste</h1>';
    await route.fulfill({ contentType: 'text/html', body });
  });
  await page.getByRole('button', { name: 'Capacidade Operacional Bailey' }).click();
  const frame = page.frameLocator('#motor-bailey');
  if (privados) {
    await frame.getByRole('button', { name: 'Capacidade Operacional' }).first().click();
    await expect(frame.locator('#v12-result')).not.toBeEmpty();
    if (process.env.CEP_BAILEY_REGRESSAO) {
      const caso = JSON.parse(await readFile(process.env.CEP_BAILEY_REGRESSAO, 'utf8'));
      const camposDivergentes = await frame.locator('body').evaluate((_body, caso) => {
        const calculado = (window as any).BaileyCalculate(V12, caso.saldos, caso.cenario).result;
        return Object.keys(caso.esperados).filter(celula => calculado[celula] !== caso.esperados[celula]);
      }, caso);
      expect(camposDivergentes).toEqual([]);
    }
    await frame.locator('#m-model').selectOption('M2');
    await page.route('**/privado/mapa-bailey', route => route.fulfill({
      json: [{ codigo: 'HML', linha: 9, modelo: 'M2' }],
    }));
    const estadoAnterior = await page.evaluate(() => localStorage.getItem('pontes-v3'));
    await frame.locator('body').evaluate(() => {
      const w = window as any;
      const motorOriginal = w.BaileyCalculate;
      w.hmlEntradas = [];
      w.BaileyCalculate = (workbook, snapshot, scenario) => {
        if (snapshot.dataset?.startsWith('supabase-bailey-')) {
          w.hmlEntradas.push({ disponivel: snapshot.groups['bailey-9|M2'].pool.available, scenario });
        }
        return motorOriginal(workbook, snapshot, scenario);
      };
    });
    await page.getByRole('button', { name: 'Comparar capacidades com saldo Supabase' }).click();
    await expect(page.getByRole('heading', { name: 'Capacidade de Referência', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Capacidade Operacional Imediata', exact: true })).toBeVisible();
    const entradas = await frame.locator('body').evaluate(() => (window as any).hmlEntradas);
    expect(entradas.map(e => e.disponivel)).toEqual([20, 15]);
    expect(entradas[0].scenario).toEqual(entradas[1].scenario);
    expect(await page.evaluate(() => localStorage.getItem('pontes-v3'))).toBe(estadoAnterior);
    await expect(page.getByRole('button', { name: 'Imprimir relatório de capacidade' })).toBeVisible();
    await page.goto('./index.html');
    const painel = page.locator('#capacidade-painel');
    await expect(painel.getByText('Recalculado com o material-carga')).toBeVisible();
    await expect(painel.locator('dd').first()).toContainText('Classe na condição');
  } else {
    await expect(frame.getByRole('heading', { name: 'Calculadora de teste' })).toBeVisible();
  }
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
  await page.getByRole('spinbutton', { name: 'HML · Pranchão', exact: true }).fill('8');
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
  await expect(page.getByRole('cell', { name: 'Aguardando inspeção', exact: true })).toBeVisible();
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

test('operador emite cautela e separa a devolução parcial e conclui a inspeção', async ({ page }) => {
  const materiais = [{ id: 'material-1', codigo: 'HML', nome: 'Pranchão', apto: 10 }];
  const pendencias: object[] = [];
  await page.route(base + '/rest/v1/rpc/preparar_cautelas', route => route.fulfill({
    json: {
      vinculado: true, pode_emitir: true, materiais, pendencias,
      entregador: { numero: '008', graduacao: 'Sd', nome_guerra: 'Entrega' },
      autorizador: { numero: '009', graduacao: 'Sgt', nome_guerra: 'Autoriza' },
      participantes_historico: [{ numero: '007', graduacao: 'Cb', nome_guerra: 'HML' }],
      cautelas: pendencias.length ? [{ id: 'cautela-1', referencia: 'HML-1', finalidade: 'Ensaio',
        situacao: 'aberta', pendente: 4, data: '2026-12-05' }] : [],
    },
  }));
  await page.route(base + '/rest/v1/rpc/emitir_cautela_com_participantes', async route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_equipagem: equipagem.id, p_documento: 'Emissão pelo sistema', p_finalidade: 'Ensaio',
      p_destino: 'Local de ensaio', p_previsao_devolucao: '2200-01-01',
      p_recebedor: { numero: '007', graduacao: 'Cb', nome_guerra: 'HML' },
      p_entregador: null,
      p_itens: [{ material_id: materiais[0].id, quantidade: 4 }],
    });
    pendencias.push({ id: 'item-1', codigo: 'HML', nome: 'Pranchão', finalidade: 'Ensaio', pendente: 4 });
    await route.fulfill({ json: 'cautela-1' });
  });
  await page.route(base + '/rest/v1/rpc/documento_cautela', r => r.fulfill({
    json: { id: 'cautela-1', documento: 'HML-1', data: '2026-12-05', itens: [], pendencias },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_perdas_cautela', r => r.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/registrar_devolucao_item', async route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_equipagem: equipagem.id, p_item: 'item-1', p_quantidade: 2,
      p_condicao: 'pendente_inspecao', p_observacao: 'Lote HML',
    });
    await route.fulfill({ json: 'devolucao-1' });
  });
  let inspecionado = false;
  await page.route(base + '/rest/v1/rpc/consultar_retornos_para_inspecao', route => route.fulfill({
    json: inspecionado ? [] : [{ id: 'lote-1', referencia: 'HML-1', codigo: 'HML', nome: 'Pranchão', quantidade: 2 }],
  }));
  await page.route(base + '/rest/v1/rpc/inspecionar_retorno_plano', route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_item: 'lote-1', p_livre: 1, p_trimestral: 1, p_adicional: 1, p_impeditivo: 0,
    });
    inspecionado = true;
    return route.fulfill({ json: 'inspecao-1' });
  });
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Cautelas e devoluções' }).click();
  await expect(page.getByText(/Conferi e entreguei.*Entrega/)).toBeVisible();
  await expect(page.getByText(/Autorização presencial.*Autoriza/)).toBeVisible();
  await page.getByLabel('Número do recebedor').fill('007');
  await expect(page.getByLabel('Nome de guerra do recebedor')).toHaveValue('HML');
  await page.getByLabel('Finalidade').fill('Ensaio');
  await page.getByLabel('Destino ou local').fill('Local de ensaio');
  await page.getByLabel('Previsão de devolução').fill('2200-01-01');
  await page.getByLabel('HML · Pranchão').fill('4');
  await page.getByRole('button', { name: 'Emitir cautela' }).click();
  await expect(page.getByText('Cautela emitida.')).toBeVisible();
  await page.getByLabel('Buscar cautela').fill('HML-1');
  await page.getByRole('button', { name: 'Devolver itens', exact: true }).click();
  await expect(page.locator('#documento-cautela #devolver')).toBeVisible();
  await page.getByLabel('Quantidade', { exact: true }).fill('2');
  await page.getByLabel('Observação', { exact: true }).fill('Lote HML');
  await page.getByRole('button', { name: 'Registrar devolução' }).click();
  await expect(page.getByText('Devolução registrada. O lote aguarda inspeção.')).toBeVisible();
  await page.getByText('Inspecionar lotes devolvidos').click();
  await page.getByLabel('Aptas para estoque livre').fill('1');
  await page.getByLabel('Aptas separadas para demanda trimestral').fill('1');
  await page.getByLabel('Peças já atendidas que precisam de nova cobertura mensal').fill('1');
  await page.getByRole('button', { name: 'Concluir inspeção do lote' }).click();
  await expect(page.getByText('Inspeção concluída e saldos atualizados.')).toBeVisible();
  await expect(page.getByText('Nenhum lote aguardando inspeção.')).toBeVisible();
});

test('Cautelas explica o bloqueio de emissão e aponta para o cadastro de militares', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/preparar_cautelas', route => route.fulfill({
    json: { pode_emitir: false, vinculado: false, militares: [], materiais: [], cautelas: [], pendencias: [] },
  }));
  await simularSessao(page, 'administrador', true);
  await page.goto('./cautelas.html');
  await expect(page.getByText(/Vincule sua conta a um militar ativo/)).toBeVisible();
  await expect(page.locator('#orientacao-emissao a')).toHaveAttribute('href', /administracao.html#militares$/);
  await expect(page.getByRole('button', { name: 'Emitir cautela' })).toBeHidden();
});

test('administrador cadastra material com carga oficial e saldo apto conferido no celular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const materiais: object[] = [];
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais, conferencias: [], condicoes: { 'm-1': { cautelado: 1 } } },
  }));
  await page.route(base + '/rest/v1/rpc/cadastrar_material', async route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_equipagem: equipagem.id, p_codigo: 'HML', p_carga: 10, p_aptos: 7, p_documento: 'HML-01',
    });
    materiais.push({ id: 'm-1', codigo: 'HML', nome: 'Material fictício', carga: 10, fisico: 8, apto: 7 });
    await route.fulfill({ json: 'm-1' });
  });
  await page.route(base + '/rest/v1/rpc/registrar_comprovante_material', route => route.fulfill({ json: null }));
  await simularSessao(page, 'administrador', true);
  await page.getByRole('link', { name: 'Material-carga e conferências' }).click();
  await page.getByText('Cadastrar material', { exact: true }).first().click();
  await page.getByLabel('Código', { exact: true }).fill('HML');
  await page.getByLabel('Nome do material').fill('Material fictício');
  await page.getByLabel('Carga oficial inicial').fill('10');
  await page.getByLabel('Quantidade apta conferida').fill('7');
  await page.getByLabel('Documento de origem', { exact: true }).fill('HML-01');
  await page.getByLabel('Justificativa de cadastro').fill('HML documento fictício');
  await page.locator('#cadastro-material input[name=comprovante]').setInputFiles({
    name: 'hml.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  await page.getByRole('button', { name: 'Cadastrar material' }).click();
  await expect(page).toHaveURL(/material=m-1$/);
  await expect(page.getByRole('heading', { name: 'Material fictício' })).toBeVisible();
  await expect(page.locator('#saldos-ficha-material dd').first()).toHaveText('10');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Administrador Geral cadastra e vincula militar', async ({ page }) => {
  let registros: object[] = [];
  await page.route(base + '/rest/v1/rpc/listar_usuarios_administracao', route => route.fulfill({
    json: [{ usuario_id: 'conta-hml', nome: 'Conta de teste', ativo: true }],
  }));
  await page.route(base + '/rest/v1/rpc/listar_solicitacoes_administracao', route => route.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/listar_militares', route => route.fulfill({ json: registros }));
  await page.route(base + '/rest/v1/rpc/salvar_militar', async route => {
    const dados = route.request().postDataJSON();
    expect(dados).toMatchObject({ p_graduacao: 'HML', p_nome_completo: 'Nome fictício', p_ativo: true });
    registros = [{ id: dados.p_id, graduacao: 'HML', nome_completo: 'Nome fictício', nome_guerra: 'HML', ativo: true }];
    await route.fulfill({ json: dados.p_id });
  });
  await page.route(base + '/rest/v1/rpc/vincular_militar', async route => {
    expect(route.request().postDataJSON()).toMatchObject({ p_usuario: 'conta-hml' });
    await route.fulfill({ status: 204 });
  });
  await simularSessao(page, 'visitante', true);
  await expect(page.getByRole('link', { name: 'Gerar QR de identificação' })).toBeHidden();
  await page.getByRole('link', { name: 'Administração', exact: true }).click();
  await page.getByText('Cadastro de militares', { exact: true }).click();
  await page.getByLabel('Graduação').fill('HML');
  await page.getByLabel('Nome completo').fill('Nome fictício');
  await page.getByLabel('Nome de guerra').fill('HML');
  await page.getByRole('button', { name: 'Salvar militar' }).click();
  await expect(page.getByText('Cadastro salvo.')).toBeVisible();
  await page.getByLabel('Conta para vincular').selectOption('conta-hml');
  await page.getByRole('button', { name: 'Vincular militar à conta' }).click();
  await expect(page.getByText('Conta vinculada.')).toBeVisible();
});

test('manutenção abre o ano do link e identifica calendário vazio', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => {
    if (route.request().frame().url().includes('preventiva.html')) {
      expect(route.request().postDataJSON().p_ano).toBe(2027);
    }
    return route.fulfill({ json: { administracao: true, materiais: [], agenda: [], metas: [], bloqueios: [], execucoes: [] } });
  });
  await simularSessao(page, 'administrador');
  await page.goto('./preventiva.html?ano=2027#metas');
  await expect(page.getByLabel('Ano', { exact: true })).toHaveValue('2027');
  await expect(page.getByRole('status').filter({ hasText: 'O banco ativo não tem registros' })).toContainText('2027');
  await expect(page.getByRole('heading', { name: 'Metas da agenda preventiva' })).toBeVisible();
});

test('calendário mensal destaca meta e saldo por componente', async ({ page }) => {
  const ano = new Date().getFullYear();
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: {
      administracao: false, materiais: [{ id: 'm', codigo: 'HML', nome: 'Peça' }],
      agenda: [{ data: ano + '-04-20', codigo: 'HML', nome: 'Peça', periodicidade: 'T', procedimento: 'Manual de ensaio' }],
      bloqueios: [], execucoes: [], metas: [{ mes: ano + '-04-01', codigo: 'HML', nome: 'Peça', meta: 5, realizado: 2, cumprido: 2, saldo: 3 }],
    },
  }));
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Manutenção', exact: true }).click();
  await page.getByRole('combobox', { name: 'Mês', exact: true }).selectOption('04');
  await expect(page.getByRole('row', { name: /Peça Trimestral Manual de ensaio/ })).toBeVisible();
  await page.getByRole('link', { name: 'Metas', exact: true }).click();
  await expect(page.getByRole('row', { name: /Peça 5 2 2 3/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Peça Trimestral Manual de ensaio/ })).toBeHidden();
  await expect(page).toHaveURL(/#metas$/);
  await page.getByRole('combobox', { name: 'Mês', exact: true }).selectOption('05');
  await expect(page.getByRole('row', { name: /Peça 5 2 2 3/ })).toHaveCount(0);
});

test('acervo diferencia conhecimento prático e gera QR sem incluir o conteúdo', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000001';
  await page.route(base + '/rest/v1/rpc/consultar_acervo', route => route.fulfill({
    json: [{ id, titulo: 'HML acervo', tipo: 'conhecimento_pratico', referencia: 'Referência interna de teste' }],
  }));
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Acervo e missões' }).click();
  await expect(page.locator('#registros').getByText('Conhecimento prático', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Link do registro' })).toHaveAttribute('href', new RegExp('registro=' + id + '$'));
  await page.getByRole('button', { name: 'Mostrar QR Code' }).click();
  await expect(page.getByRole('img', { name: /QR Code/ })).toHaveAttribute('src', /^data:image\/gif;base64,/);
});

test('operador libera parte da demanda apta na tela de cautelas', async ({ page }) => {
  let livre = 70;
  let separado = 30;
  await page.route(base + '/rest/v1/rpc/preparar_cautelas', r => r.fulfill({
    json: { vinculado: true, pode_emitir: false, materiais: [], pendencias: [], cautelas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_demanda_apta_plano', r => r.fulfill({
    json: [{ id: 'painel-hml', codigo: 'HML', nome: 'Painel', livre, T: separado, S: 0, A: 0 }],
  }));
  await page.route(base + '/rest/v1/rpc/movimentar_demanda_apta_plano', r => {
    expect(r.request().postDataJSON()).toMatchObject({
      p_material: 'painel-hml', p_periodicidade: 'T', p_acao: 'liberar',
      p_quantidade: 10, p_justificativa: 'HML', p_equipagem: equipagem.id,
    });
    livre += 10;
    separado -= 10;
    return r.fulfill({ json: 'mov-hml' });
  });
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Cautelas e devoluções' }).click();
  await page.getByText('Material apto separado para manutenção', { exact: true }).click();
  await expect(page.getByText('70 livres · 30 separados nesta periodicidade')).toBeVisible();
  await page.getByLabel('Quantidade a movimentar').fill('10');
  await page.getByLabel('Justificativa do movimento').fill('HML');
  await page.getByRole('button', { name: 'Registrar movimento' }).click();
  await expect(page.getByText('80 livres · 20 separados nesta periodicidade')).toBeVisible();
});

test('administrador baixa o DIEx pela cautela', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/preparar_cautelas', route => route.fulfill({
    json: { vinculado: true, pode_emitir: false, militares: [], materiais: [], pendencias: [],
      cautelas: [{ id: 'c-1', finalidade: 'HML', pendente: 1, data: '2026-12-05' }] },
  }));
  await page.route(base + '/rest/v1/rpc/documento_cautela', route => route.fulfill({
    json: { id: 'c-1', finalidade: 'HML', situacao: 'parcial', data: '2026-12-05', itens: [],
      ficha: { destino: 'Local de ensaio', previsao_devolucao: '2026-12-20' },
      participantes: { autorizador: { nome_completo: 'Administrador HML' } } },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_perdas_cautela', route => route.fulfill({
    json: [{ id: 'p-1', referencia: 'HML-DIEX', quantidade: 1, tem_anexo: true }],
  }));
  await page.route(base + '/rest/v1/rpc/baixar_diex', route => route.fulfill({ json: 'JVBERi0xLjQK' }));
  await simularSessao(page, 'administrador');
  await page.getByRole('link', { name: 'Cautelas e devoluções' }).click();
  await page.getByRole('button', { name: 'Abrir documento' }).click();
  await expect(page.getByRole('heading', { name: /Cautela de material/i })).toBeVisible();
  await expect(page.getByText('Administrador HML')).toBeVisible();
  await expect(page.getByText('Local de ensaio')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar DIEx HML-DIEX' }).click();
  expect((await download).suggestedFilename()).toBe('DIEx-p-1.pdf');
});

test('conferência reenviada após perda da resposta conserva a chave de idempotência', async ({ page }) => {
  const ids: string[] = [];
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais: [{ id: 'peca-hml', codigo: 'HML', nome: 'Peça de ensaio', carga: 10 }], conferencias: [] },
  }));
  await page.route(base + '/rest/v1/rpc/registrar_conferencia_fisica', async route => {
    const payload = route.request().postDataJSON();
    ids.push(payload.p_id);
    if (ids.length === 1) await route.abort('connectionreset');
    else await route.fulfill({ json: payload.p_id });
  });
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Material-carga e conferências' }).click();
  await page.getByRole('spinbutton', { name: 'HML · Peça de ensaio' }).fill('8');
  const registrar = page.getByRole('button', { name: 'Registrar conferência' });
  await registrar.click();
  await expect(registrar).toBeEnabled();
  await registrar.click();
  await expect(page.getByText('Conferência registrada.', { exact: true })).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
});

test('acervo permite baixar anexo privado de um registro autorizado', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_acervo', route => route.fulfill({
    json: [{ id: 'anexo-hml', titulo: 'Registro HML', tipo: 'documento', referencia: 'HML' }],
  }));
  await page.route(base + '/rest/v1/rpc/acervo_anexo', route => route.fulfill({
    json: { tipo: 'application/pdf', base64: route.request().postDataJSON().p_conteudo ? 'JVBERi0xLjQK' : null },
  }));
  await simularSessao(page, 'operador');
  await page.getByRole('link', { name: 'Acervo e missões' }).click();
  await page.getByText('Anexo privado', { exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar anexo' }).click();
  expect((await download).suggestedFilename()).toBe('Acervo-anexo-hml.pdf');
});

test('Administrador Geral tem consulta filtrada à auditoria', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/listar_usuarios_administracao', route => route.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/listar_solicitacoes_administracao', route => route.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/consultar_auditoria_geral', route => {
    const tabela = route.request().postDataJSON().p_tabela;
    return route.fulfill({ json: tabela === 'perdas_material' ? [
      { tabela, acao: 'INSERT', ator: null, ocorrido_em: '2026-12-06T12:00:00Z' },
    ] : [] });
  });
  await simularSessao(page, 'visitante', true);
  await expect(page.getByRole('link', { name: 'Gerar QR de identificação' })).toBeHidden();
  await page.getByRole('link', { name: 'Administração', exact: true }).click();
  await page.getByText('Auditoria geral', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Tipo de registro' }).selectOption('perdas_material');
  await expect(page.getByRole('row', { name: /perdas_material INSERT Sistema/ })).toBeVisible();
});

test('lote documental aparece como presumido e pendente de conferência', async ({ page }) => {
  const materiais: object[] = [];
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais, conferencias: [] },
  }));
  await page.route(base + '/rest/v1/rpc/lancar_carga_presumida', async route => {
    const { p_documento, p_itens } = route.request().postDataJSON();
    expect(p_documento).toBe('HML carga 2026');
    expect(p_itens).toEqual([{ codigo: 'HML-1', nome: 'Componente', carga: 10 }]);
    materiais.push({ ...p_itens[0], id: 'hml', fisico: 10, apto: 10, saldo_inicial_presumido: true });
    await route.fulfill({ json: 1 });
  });
  await page.route(base + '/rest/v1/rpc/registrar_comprovante_material', route => route.fulfill({ json: null }));
  await simularSessao(page, 'administrador', true);
  await page.getByRole('link', { name: 'Material-carga e conferências' }).click();
  await page.getByText('Lançar carga documental como saldo presumido', { exact: true }).click();
  await page.getByLabel('Documento de origem do lote').fill('HML carga 2026');
  await page.getByLabel('Arquivo JSON da equipagem').setInputFiles({
    name: 'hml.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([{ codigo: 'HML-1', nome: 'Componente', carga: 10 }])),
  });
  await expect(page.getByText(/1 item na prévia/)).toBeVisible();
  await page.locator('#carga-presumida input[name=comprovante]').setInputFiles({
    name: 'hml.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  await page.getByRole('button', { name: 'Lançar lote presumido' }).click();
  await expect(page.getByText(/Componente · Apto presumido · conferência pendente/)).toBeVisible();
});

test('navegação preserva a equipagem escolhida em outro módulo', async ({ page }) => {
  const segunda = { id: 'hml-bote', nome: 'Bote HML', codigo: 'bote', papel: 'operador' };
  await simularSessao(page, 'operador');
  await page.route(base + '/rest/v1/rpc/contexto_equipagens', route => route.fulfill({
    json: { geral: false, equipagens: [{ ...equipagem, papel: 'operador' }, segunda] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais: [], conferencias: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: false, materiais: [], agenda: [], bloqueios: [], execucoes: [], metas: [] }
  }));
  await page.getByRole('link', { name: 'Material-carga e conferências' }).click();
  await page.getByRole('combobox', { name: 'Equipagem', exact: true }).selectOption(segunda.id);
  const consultaDaSelecao = page.waitForRequest(req =>
    req.url().endsWith('/rpc/consultar_preventiva') && req.postDataJSON()?.p_equipagem === segunda.id);
  await page.getByRole('navigation', { name: 'Módulos' }).getByRole('link', { name: 'Manutenção', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Equipagem', exact: true })).toHaveValue(segunda.id);
  await consultaDaSelecao;
});

test('QR administrativo usa identidade fixa e leitura bloqueia outra equipagem', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000011';
  const mat = '00000000-0000-4000-8000-000000000022';
  await simularSessao(page, 'administrador');
  await page.route(base + '/rest/v1/rpc/contexto_equipagens', route => route.fulfill({
    json: { geral: false, equipagens: [{ ...equipagem, id, papel: 'administrador' }] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais: [{ id: mat, nome: 'Componente HML', codigo: 'HML-01', carga: 50 }], conferencias: [] },
  }));
  await page.getByRole('link', { name: 'Gerar QR de identificação' }).click();
  await page.getByRole('combobox', { name: 'Módulo', exact: true }).selectOption('materiais');
  await page.getByRole('combobox', { name: 'Material do cadastro' }).selectOption(mat);
  await page.getByRole('button', { name: 'Gerar QR', exact: true }).click();
  await expect(page.getByRole('img', { name: /QR para/ })).toBeVisible();
  const link = page.getByRole('link', { name: 'Abrir identificação' });
  const url = new URL((await link.getAttribute('href'))!);
  expect([...url.searchParams.keys()]).toEqual(['equipagem', 'modulo', 'material']);
  await link.click();
  await expect(page.getByText('HML-01 · Componente HML')).toBeVisible();
  url.searchParams.set('equipagem', '00000000-0000-4000-8000-000000000033');
  await page.goto(url.href);
  await expect(page.getByText('Identificação inválida ou sem acesso à equipagem.')).toBeVisible();
  await expect(page.getByText('HML-01 · Componente HML')).toHaveCount(0);
});

test('exportação administrativa preserva dados locais sem enviá-los ao Supabase', async ({ page }) => {
  await page.route('**/privado/bailey', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>HML</title><script>window.BaileyStore={ready:Promise.resolve(),get:()=>({lote:"HML"})}</script><h1>Acervo de ensaio</h1>',
  }));
  await simularSessao(page, 'administrador');
  await page.evaluate(() => localStorage.setItem('pontes-v3', '{"notas":["HML"]}'));
  await page.getByRole('button', { name: 'Capacidade Operacional Bailey' }).click();
  await expect(page.frameLocator('#motor-bailey').getByRole('heading', { name: 'Acervo de ensaio' })).toBeVisible();
  const arquivo = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar registros locais do Bailey' }).click();
  const caminho = await (await arquivo).path();
  const conteudo = JSON.parse(await readFile(caminho, 'utf8'));
  expect(conteudo.estado_bailey.lote).toBe('HML');
  expect(conteudo.armazenamento_local['pontes-v3']).toBe('{"notas":["HML"]}');
  expect(await page.evaluate(() => localStorage.getItem('pontes-v3'))).toBe('{"notas":["HML"]}');
});

test('identificação de grupo conserva o endereço após renomeação e bloqueia visitante', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000011';
  const grupo = '00000000-0000-4000-8000-000000000044';
  let papel = 'administrador';
  let nome = 'Grupo HML';
  let consultas = 0;
  await simularSessao(page, papel);
  await page.route(base + '/rest/v1/rpc/contexto_equipagens', route => route.fulfill({
    json: { geral: false, equipagens: [{ ...equipagem, id, papel }] },
  }));
  await page.route(base + '/rest/v1/rpc/listar_grupos_material', route => {
    consultas++;
    return route.fulfill({ json: [{ id: grupo, nome, materiais: [] }] });
  });
  await page.getByRole('link', { name: 'Gerar QR de identificação' }).click();
  await page.getByRole('combobox', { name: 'Módulo', exact: true }).selectOption('grupo');
  await page.locator('#qr-administrativo select[name=grupo]').selectOption(grupo);
  await page.getByRole('button', { name: 'Gerar QR', exact: true }).click();
  const link = page.getByRole('link', { name: 'Abrir identificação' });
  const url = new URL((await link.getAttribute('href'))!);
  expect(url.searchParams.get('grupo')).toBe(grupo);
  nome = 'Grupo HML revisado';
  await link.click();
  await expect(page.getByText(nome, { exact: true })).toBeVisible();
  papel = 'visitante';
  const anteriores = consultas;
  await page.goto(url.href);
  await expect(page.getByText('Identificação inválida ou sem acesso à equipagem.')).toBeVisible();
  expect(consultas).toBe(anteriores);
});

test('painel consolida saldos autorizados e abre a visão da equipagem', async ({ page }) => {
  const id = 'material-demonstracao';
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => {
    expect(route.request().postDataJSON()).toEqual({ p_equipagem: equipagem.id });
    return route.fulfill({ json: { materiais: [{ id, carga: 10, apto: 6, ultima_conferencia: '2026-11-12T12:00:00Z' }],
      condicoes: { [id]: { manutencao: 3, avaliacao: 1 } }, conferencias: [] } });
  });
  await page.route(base + '/rest/v1/rpc/consultar_operacao_equipagem', route => route.fulfill({
    json: { cautelas: [{ id: 'demonstracao', situacao: 'parcial', finalidade: 'HML' }], manutencao: [] }
  }));
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({ json: { metas: [] } }));
  await simularSessao(page, 'operador');
  const metricas = page.locator('#painel-operacional .metric strong');
  await expect(metricas).toHaveText(['1', '1', '1', '3']);
  await expect(page.locator('#lateral a[aria-current]')).toHaveText(['Painel Geral']);
  await expect(page.getByRole('link', { name: 'Abrir cautela' })).toHaveAttribute('href', /cautela=demonstracao/);
  await page.getByRole('link', { name: 'Ver equipagem', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ponte Bailey', exact: true, level: 2 })).toBeVisible();
  await expect(metricas).toHaveText(['10', '6', '4', '1']);
  await expect(page.locator('#lateral a[aria-current]')).toHaveText(['Ponte Bailey']);
});

test('painel lista a capacidade de cada equipagem e Gestão abre páginas próprias', async ({ page }) => {
  await simularSessao(page, 'administrador', true);
  const outras = ['Bote','Motor de Popa','Ponte Portada Leve','Passadeira de Alumínio','Seção de Cordas']
    .map((nome,i)=>({ id:'eq-hml-'+i,codigo:'hml-'+i,nome,papel:'visitante' }));
  await page.route(base + '/rest/v1/rpc/contexto_equipagens', r=>r.fulfill({
    json:{geral:true,equipagens:[{...equipagem,papel:'administrador'},...outras]},
  }));
  await page.reload();
  const lista = page.locator('#capacidade-painel .resumo-capacidade-equipagem');
  await expect(lista).toHaveCount(6);
  await expect(lista.filter({hasText:'Ponte Bailey'})).toContainText('Aguardando cálculo validado');
  await expect(lista.filter({hasText:'Ponte Portada Leve'})).toContainText('Em aberto · sem motor validado');
  await page.getByRole('link',{name:'Ver capacidade de Bote',exact:true}).click();
  await expect(page).toHaveURL(/capacidade\.html\?equipagem=eq-hml-0$/);
  await expect(page.getByText('Capacidades em aberto. Esta equipagem ainda não possui motor validado.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Capacidade Operacional Bailey'})).toBeHidden();
  const menu = page.getByRole('navigation',{name:'Navegação lateral'});
  for (const [rotulo,rota] of [['Material-carga e conferências','materiais'], ['Manutenção','preventiva'], ['Cautelas e devoluções','cautelas'],
    ['Histórico operacional','operacao'], ['Acervo e missões','acervo'], ['Administração','administracao']]) {
    await page.goto('./capacidade.html?equipagem=eq-hml-0');
    const atalho = menu.getByRole('link',{name:rotulo,exact:true});
    if (rota!=='administracao') await expect(atalho).toHaveAttribute('href',/equipagem=equipagem-bailey$/);
    await atalho.click();
    await expect(page).toHaveURL(new RegExp('/'+rota+'\\.html(?:\\?|$)'));
  }
});

test('simulação independente aparece no painel sem preencher a capacidade oficial', async ({ page }) => {
  await simularSessao(page, 'administrador');
  await page.route('**/privado/bailey', async route => {
    const arquivo = process.env.CEP_SIMULACAO_BAILEY;
    const body = arquivo ? await readFile(arquivo, 'utf8') : `<html data-motor="v12-simulacao">
      <button type="button" id="calcular">Calcular</button>
      <script>
        document.getElementById('calcular').addEventListener('click', () => {
          const origem = location.origin === 'null' ? new URL(document.baseURI).origin : location.origin;
          window.parent.postMessage({
            tipo:'cep-bailey-simulacao', modelo:'M2', config:'DS', vao:50, classe:25, conclusao:'Cenário de teste'
          }, origem);
        });
      </script></html>`;
    await route.fulfill({ contentType: 'text/html', body });
  });
  await page.goto('./capacidade.html?equipagem=' + equipagem.id);
  await page.getByRole('button', { name: 'Simulação independente' }).click();
  const motor = page.frameLocator('#motor-bailey');
  await motor.getByRole('button', { name: /Calcular/ }).click();
  if (process.env.CEP_SIMULACAO_BAILEY) {
    await expect(motor.locator('#v12-result table')).toBeVisible();
    await motor.getByText('Quantidades manuais do cenário', { exact: true }).click();
    await motor.locator('#quantidades input').first().fill('0');
    await motor.getByText('Capacidade adicional', { exact: true }).click();
    await motor.locator('input[data-base]').first().fill('15');
    await motor.getByRole('button', { name: /Calcular/ }).click();
    await expect(motor.getByText('Cenário com reforço', { exact: true })).toBeVisible();
  }
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('cep-bailey-ultima-simulacao'))).not.toBeNull();
  await page.goto('./index.html');
  const bailey = page.locator('#capacidade-painel article').filter({hasText:'Ponte Bailey'});
  await expect(bailey).toContainText('Última simulação nesta sessão');
  await expect(bailey.getByText('Em aberto', { exact: true })).toHaveCount(2);
});

test('menu móvel mantém solicitação de acesso e geração administrativa de QR', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await simularSessao(page);
  await page.getByRole('button', { name: 'Mais', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Mais' });
  await expect(menu.getByRole('link', { name: 'Solicitar acesso' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Gerar QR de identificação' })).toHaveCount(0);
  await menu.getByRole('link', { name: 'Solicitar acesso' }).click();
  await expect(page).toHaveURL(/solicitacoes\.html$/);
  await simularSessao(page, 'administrador');
  await page.getByRole('button', { name: 'Mais', exact: true }).click();
  await menu.getByRole('link', { name: 'Gerar QR de identificação' }).click();
  await expect(page).toHaveURL(/identificacao\.html$/);
});

test('administrador exporta registros antigos sem carregar o arquivo legado', async ({ page }) => {
  await simularSessao(page, 'administrador');
  await page.evaluate(async () => {
    localStorage.setItem('pontes-v3', '{"notas":["HML"]}');
    await new Promise<void>((resolve, reject) => {
      const abertura = indexedDB.open('bailey-central-v6', 1);
      abertura.onupgradeneeded = () => abertura.result.createObjectStore('state').put({ revisao: 7 }, 'master');
      abertura.onerror = () => reject(abertura.error);
      abertura.onsuccess = () => {
        abertura.result.close();
        resolve();
      };
    });
  });
  await page.goto('./capacidade.html?equipagem=' + equipagem.id);
  const arquivo = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar registros locais do Bailey' }).click();
  const caminho = await (await arquivo).path();
  const conteudo = JSON.parse(await readFile(caminho, 'utf8'));
  expect(conteudo.estado_bailey).toEqual({ revisao: 7 });
  expect(conteudo.armazenamento_local['pontes-v3']).toBe('{"notas":["HML"]}');
});


test('leitor interpreta QR de metas e abre a aba da equipagem', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000011';
  await simularSessao(page, 'administrador');
  await page.route(base + '/rest/v1/rpc/contexto_equipagens', route => route.fulfill({
    json: { geral: false, equipagens: [{ ...equipagem, id, papel: 'administrador' }] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: true, materiais: [], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.goto('./identificacao.html');
  await page.getByRole('combobox', { name: 'Módulo', exact: true }).selectOption('metas');
  await page.getByRole('button', { name: 'Gerar QR', exact: true }).click();
  const qr = page.getByRole('img', { name: /QR para/ });
  const png = Buffer.from((await qr.getAttribute('src'))!.split(',')[1], 'base64');
  const destino = await page.getByRole('link', { name: 'Abrir identificação' }).getAttribute('href');
  await page.getByRole('button', { name: 'Ler QR', exact: true }).click();
  await page.getByLabel('Ou selecione uma foto do QR').setInputFiles({
    name: 'qr.gif', mimeType: 'image/gif', buffer: png,
  });
  await expect(page).toHaveURL(new RegExp('preventiva[.]html[?]equipagem=' + id + '#metas$'));
  await expect(page.getByRole('heading', { name: 'Metas da agenda preventiva' })).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem('cep_supabase_session'));
  await page.goto(destino!);
  await page.getByRole('link', { name: 'Entrar para consultar' }).click();
  await page.getByLabel('E-mail').fill('cep-hml@example.invalid');
  await page.getByLabel('Senha', { exact: true }).fill('senha-ficticia-hml');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('preventiva[.]html[?]equipagem=' + id + '#metas$'));
  await expect(page.getByRole('heading', { name: 'Metas da agenda preventiva' })).toBeVisible();
});

test('Qnt sem modelo alimenta apenas M2 e a barra móvel abre a calculadora', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await simularSessao(page, 'operador');
  await page.route('**/privado/bailey', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><html data-motor="v12-simulacao"><body><form id="simulacao">
       <input id="m-config" value="DS"><input id="m-span" value="50">
       <input id="m-vehicle" value="RODAS"><input id="m-floor" value="MADEIRA">
       <input id="m-model" value="M2"><input id="m-condition" value="N"><input id="m-desired" value="25">
       <details id="saldos"><summary>Quantidades manuais</summary></details>
       <div id="quantidades"></div><button type="submit">Calcular</button></form>
       <div id="v12-result"></div>
       <script>
       window.V12 = { Carga_NOV26: Object.fromEntries(Array.from({length:59},(_,i)=>['A'+(i+7),i+9])) };
       V12.Base_Nariz = { A2:'DS', B2:50, A3:'DS', B3:60 };
       V12.Base_Classes = { AA36:'DS_50_N', AK36:'TRANSCRITO E CONFERIDO', AF36:20,
                            AA37:'DS_60_N', AK37:'TRANSCRITO E CONFERIDO', AF37:10 };
       window.BaileyCalculate = (_planilha,saldo,cenario)=>{
         const q = saldo.groups['bailey-9|'+cenario.model].pool.available;
         return {
           result:{H21:q, H24:q>=cenario.desired?'VIÁVEL COM RESERVA':'DÉFICIT MONTAGEM', H22:q>=cenario.desired?'ATENDE':'NÃO ATENDE'},
           material:[
             {A:'Pranchão', B:12, C:q, I:'OBRIGATÓRIO', K:3, L:15, O:Math.max(0,12-q), P:Math.max(0,15-Math.max(12,q))},
             {A:'Pino', B:4, C:10, I:'OBRIGATÓRIO', K:1, L:5, O:0, P:0},
           ],
         };
       };
       </script></body></html>`,
  }));
  const vinculos = Array.from({length:59}, (_, i) => ({
    codigo:'HML-'+i, linha:i+9, modelo:'M2', modeloCadastro:null,
  }));
  await page.route('**/privado/mapa-bailey', route => route.fulfill({ json: {regraQnt:true,vinculos} }));
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route => route.fulfill({
    json: { materiais:vinculos.map(v=>({codigo:v.codigo,modelo:null,carga:20,apto:15})), condicoes:{}, conferencias:[] },
  }));
  await page.reload();
  const painel = page.locator('#capacidade-painel');
  await expect(painel).toContainText('Cenário padrão do motor · M2');
  await expect(painel.locator('dd').first()).toContainText('Madeira · Classe 20 · DS 50 pés');
  await expect(painel.locator('dd').nth(1)).toContainText('Madeira · Classe 10 · DS 60 pés');
  await page.getByRole('navigation', { name: 'Acessos móveis' }).getByRole('link', { name:'Capacidade operacional' }).click();
  await expect(page.locator('#classe-referencia')).toContainText('Madeira · Classe 20 · DS 50 pés');
  await expect(page.locator('#classe-imediata')).toContainText('Madeira · Classe 10 · DS 60 pés');
  await page.getByRole('button', { name:'Capacidade Operacional Bailey' }).click();
  await page.frameLocator('#motor-bailey').locator('#m-model').fill('M1');
  const calculadora = page.frameLocator('#motor-bailey');
  await expect(calculadora.getByText('Quantidades manuais', {exact:true})).toBeHidden();
  await calculadora.getByRole('button', { name:'Calcular com material disponível' }).click();
  await expect(calculadora.locator('#v12-result')).toContainText('Sem classe apta comprovada');
  const tabela = calculadora.getByRole('table', { name:'Quantidades e faltas por peça' });
  const pranchao = tabela.getByRole('row', { name:'Pranchão 12 3 15 0 15' });
  await expect(pranchao).toHaveClass('bailey-material-em-falta');
  await expect(tabela.getByRole('row', { name:'Pino 4 1 5 10 0' })).not.toHaveClass('bailey-material-em-falta');
  await expect(calculadora.getByText(/Pranchão · faltam 15 \(12 para montagem e 3 para reserva\)/)).toBeVisible();
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.impressao = String(document.body.classList.contains('cep-imprimir-capacidade'));
    };
  });
  await calculadora.getByRole('button', {name:'Imprimir relatório do cálculo'}).click();
  await expect(page.locator('body')).toHaveAttribute('data-impressao', 'true');
  await page.emulateMedia({media:'print'});
  await page.locator('body').evaluate(el => el.classList.add('cep-imprimir-capacidade'));
  await expect(page.locator('#comparacao-bailey').getByRole('row', { name:'Pranchão 12 3 15 0 15' })).toBeVisible();
  await expect(page.locator('#motor-bailey')).toBeHidden();
  await expect(page.locator('#comparacao-bailey')).toContainText('Classe solicitada 25');
  await page.emulateMedia({media:'screen'});
  await page.locator('body').evaluate(el => el.classList.remove('cep-imprimir-capacidade'));
  await expect(page.locator('#comparacao-bailey .card').first()).toContainText('Classe na condição 0');
  const frame = await page.locator('#motor-bailey').boundingBox();
  const principal = await page.locator('main').boundingBox();
  expect(frame!.width / principal!.width).toBeGreaterThan(.85);
});

test('ficha de peça fixa o material no lançamento e mostra a foto do acervo', async ({ page }) => {
  let carga = 15;
  const itens = () => [
    { id:'travessa', codigo:'BAILEY-TRAVESSA-M2', nome:'Travessa Bailey', modelo:'M2', carga, fisico:12, apto:10 },
    { id:'pranchao', codigo:'P', nome:'Pranchão', modelo:'M2', carga:20, fisico:20, apto:20 },
  ];
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', r=>r.fulfill({json:{materiais:itens(), conferencias:[]}}));
  await page.route(base + '/rest/v1/rpc/lancar_material', r=>{
    const dados = r.request().postDataJSON();
    expect(dados).toMatchObject({p_material:'travessa',p_quantidade:17,p_tipo:'retificacao',p_equipagem:equipagem.id});
    carga=17;
    return r.fulfill({json:dados.p_id});
  });
  await page.route(base + '/rest/v1/rpc/registrar_conferencia_fisica', r=>{
    expect(r.request().postDataJSON()).toMatchObject({p_tipo:'parcial',p_itens:[{material_id:'travessa',contada:12}]});
    return r.fulfill({json:'conferencia-hml'});
  });
  let vinculada = false;
  await page.route(base + '/rest/v1/rpc/referencia_material', r=>r.fulfill({
    json:vinculada ? {id:'foto',titulo:'Foto do manual da travessa',referencia:'p. 12',tipo_anexo:'image/png'} : null,
  }));
  await page.route(base + '/rest/v1/rpc/consultar_acervo', r=>r.fulfill({
    json:[{id:'foto',titulo:'Foto do manual da travessa',tipo:'foto'}],
  }));
  await page.route(base + '/rest/v1/rpc/vincular_referencia_material', r=>{
    expect(r.request().postDataJSON()).toMatchObject({p_material:'travessa',p_registro:'foto'});
    vinculada=true;
    return r.fulfill({status:204});
  });
  await page.route(base + '/rest/v1/rpc/acervo_anexo', r=>r.fulfill({
    json:{tipo:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1kAAAAASUVORK5CYII='},
  }));
  await page.route('**/privado/manual-fichas-bailey', r=>r.fulfill({
    json:{fichas:{'BAILEY-TRAVESSA-M2':{paginas:[14]}},paginas:{'14':'/9j/4AAQSkZJRgABAQAAAQABAAD/2Q=='}},
  }));
  await page.route(base + '/rest/v1/rpc/registrar_comprovante_material', route => route.fulfill({ json: null }));
  await simularSessao(page, 'administrador', true);
  await page.goto('./materiais.html');
  await expect(page.getByText('Alterar carga ou saldo desta peça')).toBeHidden();
  await page.getByRole('link', {name:'Travessa Bailey',exact:true}).click();
  await expect(page).toHaveURL(/equipagem=equipagem-bailey&material=travessa$/);
  await expect(page.getByRole('heading', {name:'Travessa Bailey'})).toBeVisible();
  await expect(page.getByRole('img', {name:'Manual Bailey T 5-277 M2 · PDF p. 14'})).toBeVisible();
  await page.getByText('Alterar carga ou saldo desta peça', {exact:true}).click();
  await page.getByLabel('Tipo de alteração').selectOption('retificacao');
  await page.getByLabel('Nova quantidade da carga oficial').fill('17');
  await page.getByLabel('Documento da alteração').fill('Documento HML');
  await page.getByLabel('Justificativa da alteração').fill('Conferência de homologação');
  await page.locator('#lancamento-material input[name=comprovante]').setInputFiles({
    name: 'hml.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  await page.getByRole('button', {name:'Registrar alteração'}).click();
  await expect(page.getByText('Alteração registrada.')).toBeVisible();
  await expect(page.locator('#saldos-ficha-material dd').first()).toHaveText('17');
  await page.getByText('Conferir quantidade física', {exact:true}).click();
  await page.getByLabel('Quantidade contada').fill('12');
  await page.getByRole('button', {name:'Registrar conferência desta peça'}).click();
  await expect(page.getByText('Conferência registrada para esta peça.')).toBeVisible();
  await page.getByText('Vincular foto ou manual do acervo', {exact:true}).click();
  await page.getByLabel('Referência do acervo').selectOption('foto');
  await page.getByRole('button', {name:'Vincular à peça'}).click();
  await expect(page.getByRole('img', {name:'Foto do manual da travessa'})).toBeVisible();
  await page.getByRole('link', {name:'Voltar à lista de materiais'}).click();
  await expect(page.getByRole('link', {name:'Pranchão',exact:true})).toBeVisible();
  await simularSessao(page, 'operador');
  await page.goto('./materiais.html?equipagem=equipagem-bailey&material=travessa');
  await expect(page.getByRole('heading', {name:'Travessa Bailey'})).toBeVisible();
  await expect(page.getByText('Alterar carga ou saldo desta peça')).toBeHidden();
  await expect(page.getByText('Vincular foto ou manual do acervo')).toBeHidden();
});

test('missão recebe ZIP de fotos, documentos, relatórios e vídeos na seção correspondente', async ({ page }) => {
  const id = '00000000-0000-4000-8000-000000000019';
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1kAAAAASUVORK5CYII=';
  const anexos: { id: string; categoria: string; nome: string; tipo: string; base64: string }[] = [];
  await page.route(base + '/rest/v1/rpc/consultar_acervo', route => route.fulfill({
    json: [{ id, titulo: 'Missão fictícia', tipo: 'missao' }],
  }));
  await page.route(base + '/rest/v1/rpc/registrar_arquivo_missao', route => {
    const dados = route.request().postDataJSON();
    expect(dados).toMatchObject({ p_registro: id, p_equipagem: equipagem.id });
    const arquivoId = String(anexos.length + 1);
    anexos.push({ id: arquivoId, categoria: dados.p_categoria, nome: dados.p_nome, tipo: dados.p_tipo, base64: dados.p_base64 });
    return route.fulfill({ json: arquivoId });
  });
  await page.route(base + '/rest/v1/rpc/consultar_arquivos_missao', route => {
    const { p_arquivo } = route.request().postDataJSON();
    return route.fulfill({ json: p_arquivo ? anexos.find(arquivo => arquivo.id === p_arquivo) : anexos });
  });
  await simularSessao(page, 'operador');
  await page.goto('./acervo.html?equipagem=' + equipagem.id + '&registro=' + id);
  await page.getByText('Adicionar arquivos à missão', { exact: true }).click();
  await page.getByLabel('Tipo de arquivo').selectOption('zip');
  const zip = await page.evaluate(base64 => {
    const api = (window as any).fflate;
    const imagem = Uint8Array.from(atob(base64), caractere => caractere.charCodeAt(0));
    return Array.from(api.zipSync({ 'pasta': { 'campo.png': imagem }, 'outra.png': imagem, 'leia-me.txt': new Uint8Array([1]) }));
  }, png);
  await page.getByLabel('Arquivos da missão').setInputFiles({
    name: 'fotos.zip', mimeType: 'application/zip', buffer: Buffer.from(zip),
  });
  await page.getByRole('button', { name: 'Enviar para esta missão' }).click();
  await expect(page.getByRole('img', { name: 'campo.png' })).toHaveAttribute('src', 'data:image/png;base64,' + png);
  await expect(page.getByRole('img', { name: 'outra.png' })).toBeVisible();
  expect(anexos).toHaveLength(2);
  await expect(page.getByRole('option', {name: 'Documentos', exact: true})).toHaveCount(0);
  await simularSessao(page, 'administrador');
  await page.goto('./acervo.html?equipagem=' + equipagem.id + '&registro=' + id);
  await page.getByText('Adicionar arquivos à missão', { exact: true }).click();
  await expect(page.getByRole('option', {name: 'ZIP de fotos', exact: true})).toHaveCount(0);
  for (const [categoria, nome, tipo, conteudo] of [
    ['documento', 'registro.pdf', 'application/pdf', '%PDF-1.4 HML'],
    ['relatorio', 'relatorio.pdf', 'application/pdf', '%PDF-1.4 HML'],
    ['video', 'registro.mp4', 'video/mp4', '0000ftypHML'],
  ]) {
    await page.getByLabel('Tipo de arquivo').selectOption(categoria);
    await page.getByLabel('Arquivos da missão').setInputFiles({ name: nome, mimeType: tipo, buffer: Buffer.from(conteudo) });
    await page.getByRole('button', { name: 'Enviar para esta missão' }).click();
    await expect(page.getByRole('button', { name: 'Baixar ' + nome, exact: true })).toBeVisible();
  }
  await simularSessao(page, 'visitante');
  await page.getByRole('link', {name: 'Acervo e missões', exact: true}).click();
  await expect(page.getByText('Adicionar arquivos à missão', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Novo registro de acervo', { exact: true })).toBeHidden();
  await expect(page.getByText('Relatórios', { exact: true })).toHaveCount(0);
  await page.getByText('Galeria de fotos', { exact: true }).click();
  await expect(page.getByRole('img', { name: 'campo.png' })).toBeVisible();
});

test('registro fotográfico avulso abre a miniatura por teclado e oferece download', async ({ page }) => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1kAAAAASUVORK5CYII=';
  await page.route(base + '/rest/v1/rpc/consultar_acervo', route => route.fulfill({
    json: [{ id: 'foto-hml', titulo: 'Foto HML', tipo: 'foto', descricao: 'Descrição de teste da ponte' }],
  }));
  await page.route(base + '/rest/v1/rpc/acervo_anexo', route => route.fulfill({
    json: { tipo: 'image/png', base64: route.request().postDataJSON().p_conteudo ? png : null },
  }));
  await simularSessao(page, 'operador');
  await page.goto('./acervo.html');
  const miniatura = page.getByRole('button', { name: 'Ampliar foto — Foto HML' });
  await expect.poll(() => miniatura.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect((await miniatura.boundingBox())?.width).toBeLessThan(160);
  await miniatura.focus();
  await miniatura.press('Enter');
  const visor = page.getByRole('dialog', { name: 'Foto HML' });
  await expect(visor).toHaveAccessibleDescription('Descrição de teste da ponte');
  await expect(visor.getByRole('img', { name: 'Foto HML' })).toBeVisible();
  const download = page.waitForEvent('download');
  await visor.getByRole('button', { name: 'Baixar foto' }).click();
  expect((await download).suggestedFilename()).toBe('Acervo-foto-hml.png');
  await page.keyboard.press('Escape');
  await expect(visor).toHaveCount(0);
  await expect(miniatura).toBeFocused();
});

test('Administrador Geral confirma exclusão de foto avulsa no visualizador', async ({ page }) => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1kAAAAASUVORK5CYII=';
  let excluida = false;
  await page.route(base + '/rest/v1/rpc/consultar_acervo', route => route.fulfill({
    json: excluida ? [] : [{ id: 'foto-hml', titulo: 'Foto HML', tipo: 'foto' }],
  }));
  await page.route(base + '/rest/v1/rpc/acervo_anexo', route => route.fulfill({
    json: { tipo: 'image/png', base64: route.request().postDataJSON().p_conteudo ? png : null },
  }));
  await page.route(base + '/rest/v1/rpc/excluir_foto_acervo', route => {
    expect(route.request().postDataJSON()).toEqual({ p_equipagem: equipagem.id, p_registro: 'foto-hml' });
    excluida = true;
    return route.fulfill({ json: true });
  });
  await simularSessao(page, 'visitante', true);
  await page.goto('./acervo.html');
  const miniatura = page.getByRole('button', { name: 'Ampliar foto — Foto HML' });
  await miniatura.click();
  const excluir = page.getByRole('button', { name: 'Excluir foto' });
  page.once('dialog', dialogo => dialogo.dismiss());
  await excluir.click();
  expect(excluida).toBe(false);
  page.once('dialog', dialogo => dialogo.accept());
  await excluir.click();
  await expect(miniatura).toHaveCount(0);
  await expect(page.getByText(/Foto retirada do acervo/)).toBeVisible();
});

test('calendário do Plano Dinâmico mostra execução vigente e alterna periodicidade', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: false, materiais: [], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', route => {
    const dados = route.request().postDataJSON();
    expect(dados.p_equipagem).toBe(equipagem.id);
    expect(dados.p_ano).toBe(2027);
    const mensal = dados.p_periodicidade === 'M';
    return route.fulfill({ json: {
      mesesEncerrados: 1,
      componentes: [{ id: 'componente-hml', codigo: 'HML', nome: 'Painel', meta: mensal ? 300 : 30 }],
      lancamentos: mensal ? [{
        id: 'revisao-hml', equipagem: equipagem.id, componente: 'componente-hml', periodicidade: 'M',
        dataExecucao: '2027-01-08', quantidade: 15,
      }] : [{
        id: 'intervencao-hml', equipagem: equipagem.id, componente: 'componente-hml', periodicidade: 'T',
        dataExecucao: '2027-01-09', quantidade: 30,
      }],
      resultados: mensal ? [] : [{ componente: 'componente-hml', dataExecucao: '2027-01-09',
        submetidas: 30, recuperadas: 20 }],
    } });
  });
  await simularSessao(page, 'operador');
  await page.goto('./preventiva.html?ano=2027');
  const plano = page.locator('#plano-dinamico');
  await expect(plano.getByRole('heading', { name: 'Plano Dinâmico · Mensal' })).toBeVisible();
  for (const [width, height] of [[1440, 900], [800, 1333], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const grade = await page.locator('#grade-preventiva').boundingBox();
    const filtros = await page.getByRole('region', { name: 'Filtros de manutenção' }).boundingBox();
    expect(grade).not.toBeNull();
    expect(filtros).not.toBeNull();
    expect(grade!.y + 90).toBeLessThan(height);
    expect(filtros!.height).toBeLessThan(240);
    await expect(page.getByLabel('Mês', { exact: true })).toBeVisible();
  }
  await expect(plano.getByRole('cell', { name: '25 / 15', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Metas e execução por mês' })).toBeVisible();
  await expect(page.locator('.grafico-manutencao').getByText('Cota 25 · Executado 15 · Saldo 10')).toBeVisible();
  await page.getByLabel('Mês', { exact: true }).selectOption('01');
  await expect(plano.getByRole('row', { name: /HML · Painel 25 15 10 0 Mês encerrado/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Dia 8.*1 rotinas do plano/ })).toBeVisible();
  await page.getByRole('link', { name: 'Execuções', exact: true }).click();
  await expect(page.locator('#execucoes').getByRole('row', { name: /08\/01\/2027 HML · Painel 15/ })).toBeVisible();
  await page.getByRole('link', { name: 'Metas', exact: true }).click();
  await expect(page.locator('#metas').getByRole('heading', { name: 'Plano Dinâmico · Mensal' })).toBeVisible();
  await page.getByLabel('Periodicidade do plano').selectOption('T');
  await expect(plano.getByRole('heading', { name: 'Plano Dinâmico · Trimestral' })).toBeVisible();
  await expect(plano.getByText('15', { exact: true })).toHaveCount(0);
  await page.getByLabel('Mês', { exact: true }).selectOption('');
  await page.getByRole('link', { name: 'Execuções', exact: true }).click();
  const resultado = page.getByRole('row', { name: /HML · Painel 30 30 100% 30 20 66,67%/ });
  await expect(resultado).toBeVisible();
});

test('consulta do próximo exercício projeta as cotas mensais sem inicializar metas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const exercicio = Number(new Intl.DateTimeFormat('pt-BR', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date())) + 1;
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', r => r.fulfill({
    json: { administracao: true, materiais: [], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', r => r.fulfill({
    json: { mesesEncerrados: 0, podeInicializar: false, lancamentos: [], componentes: [
      { id: 'hml', codigo: 'HML', nome: 'Painel', meta: null, mesInicio: null },
    ] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', r => r.fulfill({
    json: { materiais: [{ id: 'hml', carga: 177 }] },
  }));
  await page.route(base + '/rest/v1/rpc/inicializar_cobertura_plano_dinamico', () => {
    throw new Error('A projeção tentou gravar metas');
  });
  await simularSessao(page, 'administrador');
  await page.goto('./preventiva.html?ano=' + exercicio);
  await expect(page.getByRole('heading', { name: 'Prévia do Plano Dinâmico · Mensal' })).toBeVisible();
  await expect(page.locator('#plano-dinamico').getByRole('cell', { name: '15 / 0', exact: true })).toHaveCount(9);
  await expect(page.locator('#plano-dinamico').getByRole('cell', { name: '14 / 0', exact: true })).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Gerar metas iniciais pela carga oficial' })).toBeHidden();
});

test('administrador inicializa a meta mensal pela carga e o calendário recarrega', async ({ page }) => {
  let inicializada = false;
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: true, materiais: [], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', route => route.fulfill({
    json: { mesesEncerrados: 0, podeInicializar: true, lancamentos: [], componentes: [{
      id: 'painel-hml', codigo: 'HML', nome: 'Painel', meta: inicializada ? 300 : null,
    }] },
  }));
  await page.route(base + '/rest/v1/rpc/inicializar_cobertura_plano_dinamico', route => {
    expect(route.request().postDataJSON()).toMatchObject({ p_equipagem: equipagem.id });
    inicializada = true;
    return route.fulfill({ json: 1 });
  });
  await simularSessao(page, 'administrador');
  await page.goto('./preventiva.html');
  const gerar = page.getByRole('button', { name: 'Gerar metas iniciais pela carga oficial' });
  await expect(gerar).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await gerar.click();
  await expect(page.getByText('Metas iniciais geradas: 1.')).toBeVisible();
  await expect(page.locator('#plano-dinamico').getByRole('cell', { name: '300', exact: true }).first()).toBeVisible();
  await expect(gerar).toBeHidden();
});

test('administrador confirma a virada do exercício encerrado no calendário', async ({ page }) => {
  let arquivado = false;
  await page.clock.setFixedTime(new Date('2027-01-02T15:00:00Z'));
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', r => r.fulfill({
    json: { administracao: true, materiais: [], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', r => r.fulfill({
    json: { mesesEncerrados: 12, podeInicializar: false, lancamentos: [], componentes: [{
      id: 'hml', codigo: 'HML', nome: 'Painel', meta: 25, mesInicio: 12,
      ...(arquivado ? { cotasArquivadas: [...Array(11).fill(0), 25],
        fechamento: { executado: 0, deficit: 25, excedente: 0 } } : {}),
    }] },
  }));
  await page.route(base + '/rest/v1/rpc/arquivar_exercicio_plano_dinamico', r => {
    expect(r.request().postDataJSON()).toEqual({ p_equipagem: equipagem.id, p_exercicio: 2026 });
    arquivado = true;
    return r.fulfill({ json: { metasArquivadas: 1, metasIniciadas: 1 } });
  });
  await simularSessao(page, 'administrador');
  await page.goto('./preventiva.html?ano=2026');
  const arquivar = page.getByRole('button', { name: 'Arquivar exercício encerrado' });
  await expect(arquivar).toBeVisible();
  page.once('dialog', d => d.accept());
  await arquivar.click();
  await expect(page.getByText('Metas arquivadas: 1. Novas metas mensais: 1.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Histórico do fechamento anual' })).toBeVisible();
  await expect(arquivar).toBeHidden();
});

test('descarga oficial envia as parcelas informadas por periodicidade', async ({ page }) => {
  const material = { id: 'peca-hml', codigo: 'HML', nome: 'Peça HML', carga: 300, fisico: 250, apto: 250 };
  await page.route(base + '/rest/v1/rpc/consultar_material_carga', route =>
    route.fulfill({ json: { materiais: [material], conferencias: [] } }));
  await page.route(base + '/rest/v1/rpc/registrar_comprovante_material', route => route.fulfill({ json: null }));
  await page.route(base + '/rest/v1/rpc/lancar_descarga_com_plano', route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_material: material.id, p_quantidade: 30,
      p_parcelas: { M: { atendidas: 15 }, T: { vinculadas: 10, atendidas: 5 } },
    });
    return route.fulfill({ json: route.request().postDataJSON().p_id });
  });
  await page.route(base + '/rest/v1/rpc/referencia_material', route => route.fulfill({ json: null }));
  await simularSessao(page, 'administrador', true);
  await page.goto('./materiais.html?equipagem=' + equipagem.id + '&material=' + material.id);
  await page.getByText('Alterar carga ou saldo desta peça', { exact: true }).click();
  await page.getByLabel('Tipo de alteração').selectOption('descarga');
  await page.getByLabel('Quantidade da alteração').fill('30');
  await page.getByLabel('Mensal · já atendida', { exact: true }).fill('15');
  await page.getByLabel('Trimestral · vinculada').fill('10');
  await page.getByLabel('Trimestral · já atendida').fill('5');
  await page.getByLabel('Documento da alteração').fill('HML descarga');
  await page.getByLabel('Justificativa da alteração').fill('Homologação sem gravação remota');
  await page.locator('#lancamento-material input[name=comprovante]').setInputFiles({
    name: 'hml.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  });
  await page.getByRole('button', { name: 'Registrar alteração' }).click();
  await expect(page.getByText('Alteração registrada.')).toBeVisible();
});

test('calendário separa o fechamento anual dos indicadores históricos recalculados', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: false, materiais: [], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', route => route.fulfill({
    json: {
      mesesEncerrados: 12,
      componentes: [{ id: 'painel', codigo: 'HML', nome: 'Painel', meta: 300,
        cotasArquivadas: Array(12).fill(25), fechamento: { executado: 280, deficit: 20, excedente: 0 } }],
      lancamentos: [{ id: 'rotina', componente: 'painel', equipagem: equipagem.id, periodicidade: 'M',
        dataExecucao: '2026-12-01', quantidade: 290 }],
    },
  }));
  await simularSessao(page, 'operador');
  await page.goto('./preventiva.html?ano=2026');
  const plano = page.locator('#plano-dinamico');
  await expect(plano.getByRole('heading', { name: 'Histórico do fechamento anual' })).toBeVisible();
  await expect(plano.getByRole('row', { name: /HML · Painel 300 280 20 0/ })).toBeVisible();
  await expect(plano.getByRole('cell', { name: '290', exact: true })).toBeVisible();
});

test('operador consulta procedimento ativo no lançamento de manutenção', async ({ page }) => {
  const material = { id: 'painel-hml', codigo: 'HML', nome: 'Painel fictício' };
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: false, materiais: [material], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', route => route.fulfill({
    json: { mesesEncerrados: 0, componentes: [], lancamentos: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_procedimentos_plano', route => {
    expect(route.request().postDataJSON()).toEqual({
      p_equipagem: equipagem.id, p_material: material.id, p_periodicidade: 'M',
    });
    return route.fulfill({ json: [{
      documento: 'anexo-hml', revisao: '2', acervo_id: '00000000-0000-4000-8000-000000000002',
      referencia: 'p. 7', procedimento: 'Texto fictício para teste', criterios: 'Critério fictício',
    }] });
  });
  await simularSessao(page, 'operador');
  await page.goto('./preventiva.html#registro');
  await page.getByText('Procedimentos da equipagem', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'anexo-hml · Revisão 2' })).toBeVisible();
  await expect(page.getByText('Texto fictício para teste')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Documento de origem — p. 7' }))
    .toHaveAttribute('href', /registro=00000000-0000-4000-8000-000000000002$/);
});

test('administração valida lote, salva revisão e ativa após confirmação', async ({ page }) => {
  let estado = '';
  let erro = true;
  const versao = { id: 'versao-hml', documento: 'HML', revisao: '1', acervo_id: 'pdf-hml' };
  await page.route(base + '/rest/v1/rpc/listar_solicitacoes_administracao', route => route.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/consultar_acervo', route => route.fulfill({
    json: [{ id: 'pdf-hml', titulo: 'PDF HML', tipo: 'manual', referencia: 'HML' }],
  }));
  await page.route(base + '/rest/v1/rpc/listar_versoes_procedimentos_plano', route =>
    route.fulfill({ json: estado ? [{ ...versao, estado }] : [] }));
  await page.route(base + '/rest/v1/rpc/validar_importacao_procedimentos_plano', route =>
    route.fulfill({ json: erro ? [{ linha: 1, erros: ['Referência inválida'] }] : [] }));
  await page.route(base + '/rest/v1/rpc/registrar_versao_procedimentos_plano', route => {
    estado = 'em_revisao';
    return route.fulfill({ json: versao.id });
  });
  await page.route(base + '/rest/v1/rpc/detalhar_versao_procedimentos_plano', route => route.fulfill({
    json: [{ componente: 'Painel HML', periodicidade: 'M', referencia: 'p. 7', procedimento: 'Texto fictício' }],
  }));
  await page.route(base + '/rest/v1/rpc/ativar_versao_procedimentos_plano', route => {
    estado = 'vigente';
    return route.fulfill({ json: versao.id });
  });
  await simularSessao(page, 'administrador');
  await page.goto('./administracao.html');
  await page.getByText('Documentos e procedimentos de manutenção', { exact: true }).click();
  await page.getByLabel('PDF oficial do acervo').selectOption('pdf-hml');
  await page.getByLabel('Código do documento').fill('HML');
  await page.getByLabel('Revisão do documento').fill('1');
  await page.getByLabel('Arquivo JSON de procedimentos').setInputFiles({
    name: 'hml.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([{ material_id: 'painel', periodicidade: 'M', referencia: 'p. 7', procedimento: 'Texto fictício' }])),
  });
  await page.getByRole('button', { name: 'Prévia da importação' }).click();
  await expect(page.getByText('Linha 1 · Referência inválida')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Salvar versão em revisão' })).toBeDisabled();
  erro = false;
  await page.getByRole('button', { name: 'Prévia da importação' }).click();
  await page.getByRole('button', { name: 'Salvar versão em revisão' }).click();
  await expect(page.getByText('HML · 1 · Em revisão')).toBeVisible();
  await page.getByText('Revisar procedimentos', { exact: true }).click();
  await expect(page.getByText('Painel HML · M · p. 7 · Texto fictício')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Ativar revisão' }).click();
  await expect(page.getByText('HML · 1 · Vigente')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrir documento desta versão' }))
    .toHaveAttribute('href', /equipagem=equipagem-bailey&registro=pdf-hml$/);
});

test('administrador prepara uma versão manual com procedimento e referência', async ({ page }) => {
  const linha = { material_id: 'painel', periodicidade: 'T', referencia: 'p. 7',
    procedimento: 'Procedimento fictício HML', criterios: 'Critério fictício HML' };
  await page.route(base + '/rest/v1/rpc/listar_solicitacoes_administracao', r => r.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/consultar_acervo', r => r.fulfill({
    json: [{ id: 'pdf-hml', titulo: 'PDF HML', tipo: 'manual', referencia: 'HML' }],
  }));
  await page.route(base + '/rest/v1/rpc/listar_versoes_procedimentos_plano', r => r.fulfill({ json: [] }));
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', r => r.fulfill({
    json: { materiais: [{ id: 'painel', codigo: 'HML', nome: 'Painel' }] },
  }));
  await page.route(base + '/rest/v1/rpc/validar_importacao_procedimentos_plano', r => {
    expect(r.request().postDataJSON()).toEqual({ p_equipagem: equipagem.id, p_itens: [linha] });
    return r.fulfill({ json: [] });
  });
  await page.route(base + '/rest/v1/rpc/registrar_versao_procedimentos_plano', r => {
    expect(r.request().postDataJSON()).toMatchObject({ p_equipagem: equipagem.id, p_acervo: 'pdf-hml', p_itens: [linha] });
    return r.fulfill({ json: 'versao-hml' });
  });
  await simularSessao(page, 'administrador');
  await page.goto('./administracao.html');
  await page.getByText('Documentos e procedimentos de manutenção', { exact: true }).click();
  await page.getByLabel('PDF oficial do acervo').selectOption('pdf-hml');
  await page.getByLabel('Código do documento').fill('HML');
  await page.getByLabel('Revisão do documento').fill('1');
  await page.getByText('Preencher procedimentos manualmente').click();
  await page.getByRole('button', { name: 'Adicionar procedimento' }).click();
  await page.getByRole('combobox', { name: 'Componente', exact: true }).selectOption('painel');
  await page.getByRole('combobox', { name: 'Periodicidade', exact: true }).selectOption('T');
  await page.getByLabel('Referência no documento').fill(linha.referencia);
  await page.getByLabel('Procedimento', { exact: true }).fill(linha.procedimento);
  await page.getByLabel('Critérios de inspeção ou recuperação').fill(linha.criterios);
  await page.getByRole('button', { name: 'Prévia dos procedimentos manuais' }).click();
  const salvar = page.getByRole('button', { name: 'Salvar versão em revisão' });
  await expect(salvar).toBeEnabled();
  await page.getByLabel('Procedimento', { exact: true }).fill('Alteração em teste');
  await expect(salvar).toBeDisabled();
  await page.getByLabel('Procedimento', { exact: true }).fill(linha.procedimento);
  await page.getByRole('button', { name: 'Prévia dos procedimentos manuais' }).click();
  await salvar.click();
  await expect(page.getByRole('status').filter({ hasText: 'Versão salva em revisão' })).toBeVisible();
});

test('rotina do plano envia o vínculo da versão técnica escolhida', async ({ page }) => {
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: false, materiais: [{ id: 'painel-hml', codigo: 'HML', nome: 'Painel' }],
      agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', route => route.fulfill({
    json: { mesesEncerrados: 0, componentes: [], lancamentos: [] },
  }));
  await page.route(base + '/rest/v1/rpc/procedimentos_plano_na_data', route => {
    expect(route.request().postDataJSON().p_data).toBe('2026-12-15');
    return route.fulfill({ json: [{ id: 'procedimento-hml', documento: 'anexo', revisao: '2', referencia: 'p. 7' }] });
  });
  await page.route(base + '/rest/v1/rpc/registrar_rotina_com_procedimento', route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_material: 'painel-hml', p_quantidade: 4, p_procedimento: 'procedimento-hml', p_tipo: 'inspecao',
    });
    return route.fulfill({ json: 'registro-hml' });
  });
  await simularSessao(page, 'operador');
  await page.goto('./preventiva.html#registro');
  await page.getByLabel('Tipo de registro').selectOption('rotina');
  await page.locator('input[name=p_data]').fill('2026-12-15');
  await page.locator('input[name=p_quantidade]').fill('4');
  await page.getByLabel('Procedimento utilizado').selectOption('procedimento-hml');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByText('Registro de manutenção salvo.')).toBeVisible();
});

test('operador registra da linha da meta e acompanha o saldo sem mudar de aba', async ({ page }) => {
  const material = { id: 'painel-hml', codigo: 'HML', nome: 'Painel' };
  const navegadorHoje = new Date('2026-12-17T15:00:00Z');
  const lancamentos: object[] = [];
  await page.clock.setFixedTime(navegadorHoje);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: false, materiais: [material], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', route => route.fulfill({
    json: { mesesEncerrados: 11, componentes: [{ ...material, meta: 25, mesInicio: 12 }], lancamentos },
  }));
  await page.route(base + '/rest/v1/rpc/procedimentos_plano_na_data', route => route.fulfill({
    json: [{ id: 'procedimento-hml', documento: 'anexo', revisao: '2', referencia: 'p. 7' }],
  }));
  await page.route(base + '/rest/v1/rpc/registrar_rotina_com_procedimento', route => {
    const dados = route.request().postDataJSON();
    expect(dados).toMatchObject({ p_material: material.id, p_periodicidade: 'M', p_quantidade: 4,
      p_data: '2026-12-17', p_procedimento: 'procedimento-hml', p_observacao: 'Uma peça alterada observada.' });
    lancamentos.push({ id: dados.p_id, equipagem: equipagem.id, componente: material.id, periodicidade: 'M',
      dataExecucao: dados.p_data, quantidade: dados.p_quantidade });
    return route.fulfill({ json: dados.p_id });
  });
  await simularSessao(page, 'operador');
  await page.goto('./preventiva.html?ano=2026#metas');
  await page.getByLabel('Mês', { exact: true }).selectOption('12');
  await page.getByRole('button', { name: 'Registrar manutenção de HML · Painel' }).click();
  const painel = page.locator('#metas #registro');
  await expect(painel.getByText('HML · Painel · Cota do mês: 25 · Saldo: 25')).toBeVisible();
  await expect(painel.getByLabel('Componente')).toBeDisabled();
  await expect(painel.getByRole('combobox', { name: 'Periodicidade', exact: true })).toHaveValue('M');
  await painel.getByLabel('Quantidade', { exact: true }).fill('4');
  await painel.getByLabel('Observações, incluindo peças alteradas').fill('Uma peça alterada observada.');
  await painel.getByLabel('Procedimento utilizado').selectOption('procedimento-hml');
  await painel.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(painel.getByText('Registro de manutenção salvo.')).toBeVisible();
  await expect(painel.getByText('HML · Painel · Cota do mês: 25 · Saldo: 21')).toBeVisible();
  await painel.getByRole('button', { name: 'Fechar registro da peça' }).click();
  await expect(page.locator('#registro')).toBeHidden();
  await expect(page).toHaveURL(/#metas$/);
});

test('correção de intervenção conserva a versão utilizada e revisa os resultados', async ({ page }) => {
  const material = { id: 'painel-hml', codigo: 'HML', nome: 'Painel' };
  await page.route(base + '/rest/v1/rpc/consultar_preventiva', route => route.fulfill({
    json: { administracao: false, materiais: [material], agenda: [], bloqueios: [], execucoes: [], metas: [] },
  }));
  await page.route(base + '/rest/v1/rpc/consultar_calendario_plano_dinamico', route => route.fulfill({
    json: { mesesEncerrados: 0, componentes: [], lancamentos: [] },
  }));
  await page.route(base + '/rest/v1/rpc/listar_rotinas_corrigiveis_plano', route => route.fulfill({
    json: [{ id: 'rotina-anterior', material_id: material.id, codigo: material.codigo, nome: material.nome,
      periodicidade: 'T', tipo: 'intervencao', data_execucao: '2026-12-15', quantidade: 6,
      observacao: '', procedimento_id: 'versao-usada', documento: 'HML', revisao: '1',
      recuperadas: 3, permanecem: 3, indicadas: 0 }],
  }));
  await page.route(base + '/rest/v1/rpc/procedimentos_plano_na_data', route => route.fulfill({
    json: [{ id: 'versao-mais-recente', documento: 'HML', revisao: '2', referencia: 'p. 7' }],
  }));
  await page.route(base + '/rest/v1/rpc/registrar_intervencao_plano_dinamico', route => {
    expect(route.request().postDataJSON()).toMatchObject({
      p_anterior: 'rotina-anterior', p_procedimento: 'versao-usada', p_justificativa: 'Ajuste da conferência',
      p_quantidade: 6, p_recuperadas: 4, p_permanecem: 2, p_indicadas: 0,
    });
    return route.fulfill({ json: 'rotina-corrigida' });
  });
  await simularSessao(page, 'operador');
  await page.goto('./preventiva.html?ano=2026#registro');
  await page.getByLabel('Tipo de registro').selectOption('rotina');
  await page.getByText('Corrigir uma rotina registrada', { exact: true }).click();
  await page.getByLabel('Rotina a corrigir').selectOption('rotina-anterior');
  await expect(page.getByLabel('Procedimento utilizado')).toHaveValue('versao-usada');
  await page.getByLabel('Justificativa da correção').fill('Ajuste da conferência');
  await page.getByLabel('Quantidade recuperada').fill('4');
  await page.getByLabel('Quantidade que permanece em manutenção').fill('2');
  await page.getByRole('button', { name: 'Registrar', exact: true }).click();
  await expect(page.getByText('Registro de manutenção salvo.')).toBeVisible();
});
