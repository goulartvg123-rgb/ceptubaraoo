const el = id => document.getElementById(id);
const statusAdmin = el('status');
const resultado = el('resultado');

function item(texto) {
  const li = document.createElement('li');
  li.textContent = texto;
  return li;
}

async function carregarSolicitacoes(equipagens) {
  const pedidos = await CEP.rpc('listar_solicitacoes_administracao');
  const itens = pedidos.map(pedido => {
    const equipagem = equipagens.find(e => e.id === pedido.equipagem_id);
    const linha = item([
      equipagem?.nome || 'Equipagem', pedido.status, 'Solicitante ' + pedido.usuario_id,
      pedido.justificativa
    ].filter(Boolean).join(' · '));
    if (pedido.status === 'pendente' && equipagem?.papel === 'administrador') {
      const botoes = [true, false].map(aprovar => {
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.textContent = aprovar ? 'Aprovar' : 'Recusar';
        botao.addEventListener('click', async () => {
          botoes.forEach(b => { b.disabled = true; });
          try {
            await CEP.rpc('decidir_solicitacao_acesso', { p_id: pedido.id, p_aprovar: aprovar });
          } catch (error) {
            resultado.textContent = error.message;
            botoes.forEach(b => { b.disabled = false; });
            return;
          }
          resultado.textContent = aprovar ? 'Solicitação aprovada.' : 'Solicitação recusada.';
          try {
            await carregarSolicitacoes(equipagens);
          } catch {
            resultado.textContent += ' Recarregue para atualizar a lista.';
          }
        });
        return botao;
      });
      linha.append(...botoes);
    }
    return linha;
  });
  el('solicitacoes').replaceChildren(...(itens.length ? itens : [item('Nenhuma solicitação registrada.')]));
  el('gestao-acessos').hidden = false;
}

async function carregarGeral(equipagens) {
  const usuarios = await CEP.rpc('listar_usuarios_administracao');
  const label = u => u.nome || u.email || u.usuario_id;
  el('usuarios').replaceChildren(...usuarios.map(u => item(
    [label(u), u.nome && u.email, u.administrador_geral ? 'Administrador Geral' : u.ativo ? 'Ativo' : 'Sem perfil ativo']
      .filter(Boolean).join(' · ')
  )));
  el('equipagens').replaceChildren(...equipagens.map(e => item([e.nome, e.codigo, e.estado].join(' · '))));
  const elegiveis = usuarios.filter(u => u.ativo && !u.administrador_geral);
  el('usuario-alvo').replaceChildren(...elegiveis.map(u => new Option(label(u), u.usuario_id)));
  el('equipagem-alvo').replaceChildren(...equipagens.map(e => new Option(e.nome, e.id)));
  const form = el('designar');
  const botao = form.querySelector('button');
  botao.disabled = !elegiveis.length || !equipagens.length;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    botao.disabled = true;
    try {
      await CEP.rpc('alterar_permissao_equipagem', {
        eq: el('equipagem-alvo').value, alvo: el('usuario-alvo').value, novo: 'administrador'
      });
      resultado.textContent = 'Administrador designado.';
    } catch (error) {
      resultado.textContent = error.message;
    } finally {
      botao.disabled = false;
    }
  });
  configurarInstrumentos();
  configurarEquipagens(equipagens);
  configurarMilitares(usuarios, label);
  configurarAuditoria(usuarios, label);
  el('geral').hidden = false;
}

async function iniciar() {
  const { geral, equipagens } = await CEP.rpc('contexto_equipagens');
  CEPVisual.contexto({ geral, equipagens });
  if (!geral && !equipagens.some(e => e.papel === 'administrador')) {
    statusAdmin.textContent = 'Esta conta não possui acesso administrativo.';
    return;
  }
  statusAdmin.textContent = 'Acesso administrativo confirmado.';
  configurarProcedimentosPlano(equipagens);
  const paineis = [carregarSolicitacoes(equipagens)];
  if (geral) paineis.push(carregarGeral(equipagens));
  const resultados = await Promise.allSettled(paineis);
  if (resultados.some(r => r.status === 'rejected')) {
    resultado.textContent = 'Falha ao consultar parte do painel. Recarregue para tentar novamente.';
  }
}

iniciar().catch(error => { statusAdmin.textContent = error.message; });

function configurarMilitares(usuarios, label) {
  const painel = el('militares');
  if (location.hash === '#militares') painel.open = true;
  const selector = el('militar-edicao');
  const salvar = el('salvar-militar');
  const vincular = el('vincular-militar');
  const status = el('status-militares');
  let lista = [];
  let idNovo;
  vincular.elements.p_usuario.replaceChildren(new Option('Selecione', ''), ...usuarios.map(u => new Option(label(u), u.usuario_id)));

  function preencher() {
    const militar = lista.find(m => m.id === selector.value);
    salvar.reset();
    if (militar) {
      for (const campo of salvar.elements) {
        if (campo.type === 'checkbox') campo.checked = militar.ativo;
        else if (campo.name) campo.value = militar[campo.name.slice(2)] ?? '';
      }
    }
    vincular.hidden = !militar?.ativo;
    idNovo = undefined;
  }

  async function listar(id) {
    lista = await CEP.rpc('listar_militares');
    selector.replaceChildren(new Option('Novo militar', ''), ...lista.map(m => new Option(
      [m.graduacao, m.nome_completo, m.ativo ? '' : '(inativo)'].filter(Boolean).join(' '), m.id
    )));
    selector.value = id || '';
    preencher();
    salvar.hidden = false;
  }

  painel.addEventListener('toggle', () => {
    if (!painel.open) return;
    salvar.hidden = true;
    vincular.hidden = true;
    listar(selector.value).catch(error => { status.textContent = error.message; });
  });
  selector.addEventListener('change', preencher);
  salvar.addEventListener('input', () => { idNovo = undefined; });
  salvar.addEventListener('submit', async event => {
    event.preventDefault();
    const dados = Object.fromEntries(new FormData(salvar));
    const botao = event.submitter;
    botao.disabled = true;
    try {
      idNovo ??= crypto.randomUUID();
      const id = await CEP.rpc('salvar_militar', {
        ...dados, p_ativo: salvar.elements.p_ativo.checked, p_id: selector.value || idNovo,
      });
      status.textContent = 'Cadastro salvo.';
      await listar(id);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      botao.disabled = false;
    }
  });
  vincular.addEventListener('submit', async event => {
    event.preventDefault();
    const botao = event.submitter;
    botao.disabled = true;
    try {
      await CEP.rpc('vincular_militar', { p_militar: selector.value, p_usuario: vincular.elements.p_usuario.value });
      status.textContent = 'Conta vinculada.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      botao.disabled = false;
    }
  });
}

function configurarAuditoria(usuarios, label) {
  const painel = el('auditoria-geral');
  const filtro = el('filtro-auditoria');
  const status = el('estado-auditoria');
  const corpo = el('eventos-auditoria');
  const nomes = new Map(usuarios.map(u => [u.usuario_id, label(u)]));
  let consultaAtual = 0;
  async function consultar() {
    const consulta = ++consultaAtual;
    filtro.disabled = true;
    status.textContent = 'Consultando auditoria…';
    corpo.replaceChildren();
    try {
      const eventos = await CEP.rpc('consultar_auditoria_geral', { p_tabela: filtro.value || null });
      if (consulta !== consultaAtual) return;
      for (const registro of eventos) {
        const linha = corpo.insertRow();
        for (const valor of [new Date(registro.ocorrido_em).toLocaleString('pt-BR'), registro.tabela,
          registro.acao, registro.ator ? nomes.get(registro.ator) || registro.ator : 'Sistema']) {
          linha.insertCell().textContent = valor;
        }
      }
      status.textContent = eventos.length ? 'Até 100 eventos, dos mais recentes aos mais antigos.' : 'Nenhum evento encontrado.';
    } catch (error) {
      if (consulta === consultaAtual) status.textContent = error.message;
    } finally {
      if (consulta === consultaAtual) filtro.disabled = false;
    }
  }
  painel.addEventListener('toggle', () => { if (painel.open) consultar(); });
  filtro.addEventListener('change', consultar);
}

function configurarEquipagens(iniciais) {
  const form = el('configurar-equipagem');
  const { cadastro, codigo, nome, estado } = form.elements;
  const botao = form.querySelector('button');
  const status = el('estado-equipagem');
  const registros = iniciais.map(e => ({ ...e }));
  const prefixos = el('configurar-prefixo-cautela');
  const equipagemPrefixo = prefixos.elements.p_equipagem;
  const campoPrefixo = prefixos.elements.p_prefixo;
  const statusPrefixo = el('estado-prefixo-cautela');

  function listarPrefixos() {
    const anterior = equipagemPrefixo.value;
    equipagemPrefixo.replaceChildren(...registros.map(e => new Option(e.nome, e.id)));
    if (anterior) equipagemPrefixo.value = anterior;
    preencherPrefixo();
  }

  function preencherPrefixo() {
    campoPrefixo.value = registros.find(e => e.id === equipagemPrefixo.value)?.prefixo_cautela ?? '';
  }

  equipagemPrefixo.addEventListener('change', preencherPrefixo);
  prefixos.addEventListener('submit', async event => {
    event.preventDefault();
    const dados = Object.fromEntries(new FormData(prefixos));
    const salvarPrefixo = prefixos.querySelector('button');
    salvarPrefixo.disabled = true;
    try {
      const prefixo = await CEP.rpc('configurar_prefixo_cautela', dados);
      registros.find(e => e.id === dados.p_equipagem).prefixo_cautela = prefixo;
      preencherPrefixo();
      statusPrefixo.textContent = 'Prefixo salvo.';
    } catch (erro) {
      statusPrefixo.textContent = erro.message;
    } finally {
      salvarPrefixo.disabled = false;
    }
  });
  listarPrefixos();

  let novoId;

  function listar(id = '') {
    cadastro.replaceChildren(new Option('Nova equipagem', ''), ...registros.map(e => new Option(e.nome, e.id)));
    cadastro.value = id;
  }

  function preencher() {
    novoId = undefined;
    const atual = registros.find(e => e.id === cadastro.value);
    codigo.value = atual?.codigo ?? '';
    codigo.readOnly = Boolean(atual);
    nome.value = atual?.nome ?? '';
    estado.value = atual?.estado ?? 'preparacao';
  }

  listar();
  cadastro.addEventListener('change', preencher);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const id = cadastro.value || (novoId ??= crypto.randomUUID());
    const dados = { p_id: id, p_codigo: codigo.value, p_nome: nome.value.trim(), p_estado: estado.value };
    botao.disabled = cadastro.disabled = codigo.disabled = nome.disabled = estado.disabled = true;
    try {
      await CEP.rpc('salvar_equipagem', dados);
      const existente = registros.findIndex(e => e.id === id);
      const atualizado = { ...registros[existente], id, codigo: dados.p_codigo, nome: dados.p_nome, estado: dados.p_estado };
      if (existente < 0) registros.push(atualizado);
      else registros[existente] = atualizado;
      listar(id);
      listarPrefixos();
      preencher();
      el('equipagens').replaceChildren(...registros.map(e => item([e.nome, e.codigo, e.estado].join(' · '))));
      const destino = el('equipagem-alvo');
      const anterior = destino.value;
      destino.replaceChildren(...registros.map(e => new Option(e.nome, e.id)));
      destino.value = anterior || id;
      el('designar').querySelector('button').disabled = !el('usuario-alvo').options.length || !registros.length;
      status.textContent = 'Equipagem salva.';
    } catch (erro) {
      status.textContent = erro.message;
    } finally {
      botao.disabled = cadastro.disabled = codigo.disabled = nome.disabled = estado.disabled = false;
    }
  });
}

function configurarInstrumentos() {
  const arquivos = {
    'conferencia-bailey': 'bailey-conferencia-privado.xlsx',
    'validacao-mapa-bailey': 'bailey-mapa-privado.xlsx',
  };
  const status = el('estado-instrumentos');
  for (const botao of document.querySelectorAll('[data-instrumento]')) {
    botao.addEventListener('click', async () => {
      const instrumento = botao.dataset.instrumento;
      botao.disabled = true;
      status.textContent = 'Preparando download…';
      try {
        const resposta = await CEP.arquivo('/privado/' + instrumento);
        const url = URL.createObjectURL(await resposta.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = arquivos[instrumento];
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = 'Download solicitado.';
      } catch (erro) {
        status.textContent = erro.message;
      } finally {
        botao.disabled = false;
      }
    });
  }
}

function configurarProcedimentosPlano(equipagens) {
  const permitidas = equipagens.filter(e => e.papel === 'administrador');
  if (!permitidas.length) return;
  const painel = el('painel-procedimentos-plano');
  const form = el('form-versao-plano');
  const { equipagem, acervo, documento, revisao, lote } = form.elements;
  const status = el('status-versao-plano');
  const previa = el('previa-versao-plano');
  const lista = el('versoes-do-plano');
  const salvar = el('registrar-versao-plano');
  const carregarBailey = el('carregar-lote-bailey');
  const manuais = el('procedimentos-manuais');
  const adicionarManual = el('adicionar-procedimento-manual');
  const validarManuais = el('validar-procedimentos-manuais');
  let validado;
  let consulta = 0;
  let revisaoPrevia = 0;
  equipagem.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  painel.hidden = false;

  function limparPrevia() {
    revisaoPrevia++;
    validado = undefined;
    salvar.disabled = true;
    previa.replaceChildren();
  }

  function mostrarItens(destino, itens) {
    const registros = document.createElement('ol');
    for (const linha of itens) {
      const registro = item([linha.componente || linha.material_id, linha.periodicidade, linha.referencia,
        linha.procedimento, linha.criterios].filter(Boolean).join(' · '));
      registros.append(registro);
    }
    destino.replaceChildren(registros);
  }

  async function carregar() {
    const escopo = equipagem.value;
    const requisicao = ++consulta;
    lista.replaceChildren();
    try {
      const versoes = await CEP.rpc('listar_versoes_procedimentos_plano', { p_equipagem: escopo });
      if (requisicao !== consulta) return;
      if (!versoes.length) lista.append(item('Nenhuma versão registrada nesta equipagem.'));
      for (const versao of versoes) {
        const estados = { em_revisao: 'Em revisão', vigente: 'Vigente', substituida: 'Substituída' };
        const linha = item(versao.documento + ' · ' + versao.revisao + ' · ' + estados[versao.estado]);
        const origem = document.createElement('a');
        origem.href = './acervo.html?' + new URLSearchParams({ equipagem: escopo, registro: versao.acervo_id });
        origem.textContent = 'Abrir documento desta versão';
        linha.append(' · ', origem);
        const detalhes = document.createElement('details');
        const resumo = document.createElement('summary');
        resumo.textContent = 'Revisar procedimentos';
        const corpo = document.createElement('div');
        detalhes.append(resumo, corpo);
        detalhes.addEventListener('toggle', async () => {
          if (!detalhes.open) return;
          corpo.textContent = 'Consultando procedimentos…';
          try {
            mostrarItens(corpo, await CEP.rpc('detalhar_versao_procedimentos_plano', { p_equipagem: escopo, p_id: versao.id }));
            if (versao.estado !== 'em_revisao') return;
            const ativar = document.createElement('button');
            ativar.type = 'button';
            ativar.textContent = 'Ativar revisão';
            ativar.addEventListener('click', async () => {
              if (!confirm('Confirmar ativação desta revisão para a equipagem?')) return;
              ativar.disabled = true;
              try {
                await CEP.rpc('ativar_versao_procedimentos_plano', { p_equipagem: escopo, p_id: versao.id });
                if (escopo === equipagem.value) {
                  status.textContent = 'Revisão ativada.';
                  await carregar();
                }
              } catch (erro) {
                status.textContent = erro.message;
                ativar.disabled = false;
              }
            });
            corpo.append(ativar);
          } catch (erro) {
            corpo.textContent = erro.message;
          }
        });
        linha.append(detalhes);
        lista.append(linha);
      }
    } catch (erro) {
      if (requisicao === consulta) status.textContent = erro.message;
    }
  }

  async function trocarEquipagem() {
    limparPrevia();
    manuais.replaceChildren();
    const escopo = equipagem.value;
    carregarBailey.hidden = !permitidas.some(e => e.id === escopo && e.codigo === 'bailey');
    acervo.replaceChildren(new Option('Selecione', ''));
    status.textContent = '';
    try {
      const registros = await CEP.rpc('consultar_acervo', { p_equipagem: escopo, p_registro: null });
      if (escopo !== equipagem.value) return;
      acervo.append(...registros.filter(r => ['manual','documento','procedimento'].includes(r.tipo))
        .map(r => new Option(r.titulo + ' · ' + r.referencia, r.id)));
    } catch (erro) {
      if (escopo === equipagem.value) status.textContent = erro.message;
    }
    if (escopo === equipagem.value) await carregar();
  }

  painel.addEventListener('toggle', () => { if (painel.open && !acervo.options.length) trocarEquipagem(); });
  equipagem.addEventListener('change', trocarEquipagem);
  form.addEventListener('input', limparPrevia);
  adicionarManual.addEventListener('click', async () => {
    const escopo = equipagem.value;
    adicionarManual.disabled = true;
    try {
      const { materiais } = await CEP.rpc('consultar_preventiva', {
        p_equipagem: escopo, p_ano: new Date().getFullYear(),
      });
      if (escopo !== equipagem.value) return;
      const linha = el('linha-procedimento-manual').content.firstElementChild.cloneNode(true);
      linha.querySelector('select').append(new Option('Selecione', ''),
        ...materiais.map(m => new Option(m.codigo + ' · ' + m.nome, m.id)));
      linha.querySelector('button').addEventListener('click', () => {
        linha.remove();
        limparPrevia();
      });
      manuais.append(linha);
      limparPrevia();
      linha.querySelector('select').focus();
    } catch (erro) {
      if (escopo === equipagem.value) status.textContent = erro.message;
    } finally {
      adicionarManual.disabled = false;
    }
  });
  validarManuais.addEventListener('click', async () => {
    if (!form.reportValidity()) return;
    await validarPrevia(validarManuais, () => [...manuais.children].map(linha =>
      Object.fromEntries([...linha.querySelectorAll('[data-campo]')].map(campo =>
        [campo.dataset.campo, campo.value.trim()]))));
  });
  form.addEventListener('submit', async evento => {
    evento.preventDefault();
    const arquivo = lote.files[0];
    await validarPrevia(evento.submitter, async () => {
      if (!arquivo || arquivo.size > 2097152) throw new Error('Selecione um JSON de até 2 MiB.');
      return JSON.parse(await arquivo.text());
    });
  });

  carregarBailey.addEventListener('click', async () => {
    if (!documento.value.trim()) documento.value = 'BAILEY-ANEXO-A';
    if (!revisao.value.trim() || /^[-–—]$/.test(revisao.value.trim())) revisao.value = 'Original';
    if (!form.reportValidity()) return;
    await validarPrevia(carregarBailey, escopo => CEP.rpc('carregar_lote_procedimentos_bailey', { p_equipagem: escopo }));
  });

  async function validarPrevia(botao, obterItens) {
    limparPrevia();
    const requisicao = revisaoPrevia;
    const escopo = equipagem.value;
    const cabecalho = [documento.value, revisao.value, acervo.value];
    botao.disabled = true;
    status.textContent = 'Validando procedimentos…';
    try {
      const itens = await obterItens(escopo);
      const erros = await CEP.rpc('validar_importacao_procedimentos_plano', { p_equipagem: escopo, p_itens: itens });
      if (requisicao !== revisaoPrevia) return;
      if (erros.length) {
        const linhas = document.createElement('ul');
        linhas.append(...erros.map(r => item('Linha ' + r.linha + ' · ' + r.erros.join(' · '))));
        previa.replaceChildren(linhas);
        status.textContent = 'Corrija o arquivo antes de salvar.';
        return;
      }
      mostrarItens(previa, itens);
      validado = { p_id: crypto.randomUUID(), p_documento: cabecalho[0], p_revisao: cabecalho[1],
        p_acervo: cabecalho[2], p_equipagem: escopo, p_itens: itens };
      salvar.disabled = false;
      status.textContent = 'Prévia validada. Confira os ' + itens.length + ' vínculos antes de salvar em revisão.';
    } catch (erro) {
      if (requisicao === revisaoPrevia) status.textContent = erro.message;
    } finally {
      botao.disabled = false;
    }
  }

  salvar.addEventListener('click', async () => {
    if (!validado) return;
    const dados = validado;
    salvar.disabled = true;
    try {
      await CEP.rpc('registrar_versao_procedimentos_plano', dados);
      if (validado !== dados) return;
      limparPrevia();
      status.textContent = 'Versão salva em revisão. A ativação exige confirmação.';
      await carregar();
    } catch (erro) {
      status.textContent = erro.message;
      if (validado === dados) salvar.disabled = false;
    }
  });
}
