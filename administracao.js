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
      const atualizado = { id, codigo: dados.p_codigo, nome: dados.p_nome, estado: dados.p_estado };
      if (existente < 0) registros.push(atualizado);
      else registros[existente] = atualizado;
      listar(id);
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
