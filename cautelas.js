const el = id => document.getElementById(id);
const equipagem = el('equipagem');
const emitir = el('emitir');
const devolver = el('devolver');
const receberItem = devolver.elements.p_item;
const statusCautelas = el('status');
const resultado = el('resultado');
const painelDemanda = el('demanda-apta');
const formDemanda = el('movimentar-demanda-apta');
const painelInspecoes = el('inspecoes-retorno');
const formInspecao = el('inspecionar-retorno');
let lotesParaInspecao = [];
let consultaInspecoes = 0;
let materiaisDemanda = [];
let consultaDemanda = 0;
let pendencias = [];
let administradas = new Set();
let consultaAdministrativa = new Set();
const perda = el('registrar-perda');
const seletorCautela = el('cautela-documento');
const retorno = el('retorno');
const ancoraRetorno = document.createComment('posição do painel de devolução');
retorno.before(ancoraRetorno);
let cautelaEmDevolucao;
let pendenciasVisiveis = [];
let podeDevolver = false;
let historicoParticipantes = [];
const hojeCautela = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());

function texto(tag, valor) {
  const elemento = document.createElement(tag);
  elemento.textContent = valor;
  return elemento;
}

function identidade(pessoa, nomeCompleto = false, mostrarNumero = true) {
  return pessoa ? [pessoa.graduacao, mostrarNumero && pessoa.numero ? 'Nº ' + pessoa.numero : null,
    nomeCompleto ? pessoa.nome_completo || pessoa.nome_guerra : pessoa.nome_guerra || pessoa.nome_completo,
    pessoa.funcao].filter(Boolean).join(' · ')
    : 'Identificação histórica indisponível';
}

function dataCivil(valor) {
  if (!valor) return '—';
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor.split('-').reverse().join('/') :
    new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(valor));
}

function montarFicha(conteudo, documento) {
  const ficha = documento.ficha ?? {};
  const cabecalho = document.createElement('header');
  const brasao = document.createElement('img');
  brasao.src = './prototipo-visual/brasao-batalhao-cautela.png';
  brasao.alt = 'Brasão do 4º Batalhão de Engenharia de Combate';
  cabecalho.append(brasao, texto('p', 'MINISTÉRIO DA DEFESA'),
    texto('p', 'EXÉRCITO BRASILEIRO'), texto('p', '4º BATALHÃO DE ENGENHARIA DE COMBATE'),
    texto('p', 'COMPANHIA DE ENGENHARIA DE PONTES'),
    texto('h2', 'Cautela de Material Nº ' + (documento.documento || documento.id)));
  if (typeof qrcode === 'function') {
    const url = new URL('./cautelas.html', location.href);
    url.searchParams.set('equipagem', equipagem.value);
    url.searchParams.set('cautela', documento.id);
    const codigo = qrcode(0, 'M');
    codigo.addData(url.href);
    codigo.make();
    const imagem = document.createElement('img');
    imagem.src = codigo.createDataURL(3, 12);
    imagem.alt = 'QR Code do registro protegido de cautela';
    imagem.className = 'qr-ficha-cautela';
    cabecalho.append(imagem);
  }
  const detalhes = document.createElement('dl');
  detalhes.className = 'dados-ficha-cautela';
  const recebedor = documento.participantes?.recebedor;
  for (const [chave, valor] of [
    ['Posto/Graduação e nº', [recebedor?.graduacao, recebedor?.numero].filter(Boolean).join(' · ')],
    ['Responsável', recebedor?.nome_completo || recebedor?.nome_guerra],
    ['OM/Seção', ficha.om_secao], ['Finalidade/Missão', documento.finalidade],
    ['Destino/Local', ficha.destino], ['Data da cautela', dataCivil(documento.data)],
    ['Observações da emissão', ficha.observacao], ['Previsão de devolução', dataCivil(ficha.previsao_devolucao)],
  ]) {
    const campo = document.createElement('div');
    campo.append(texto('dt', chave), texto('dd', valor || '—'));
    detalhes.append(campo);
  }

  const tabela = document.createElement('table');
  const topo = tabela.createTHead();
  const painel = topo.insertRow().insertCell();
  painel.colSpan = 9;
  painel.className = 'cabecalho-ficha-cautela';
  painel.append(cabecalho, texto('p', 'Recebi do Encarregado de Material da Companhia de Engenharia de Pontes o material abaixo relacionado, ficando responsável por sua guarda, conservação e restituição.'), detalhes);
  const linhaCabecalho = topo.insertRow();
  for (const valor of ['Item', 'Material', 'Qtd. carga', 'Qtd. entregue', 'Qtd. devolvida',
    'Qtd. pendente', 'Perda', 'Estado / Alterações', 'Conf.']) {
    const coluna = texto('th', valor);
    coluna.scope = 'col';
    linhaCabecalho.append(coluna);
  }
  const corpo = tabela.createTBody();
  for (const [indice, item] of documento.itens.entries()) {
    const linha = corpo.insertRow();
    for (const valor of [indice + 1, item.codigo + ' · ' + item.nome, item.carga, item.quantidade, item.devolvido, item.pendente,
      item.perdido, item.alteracoes, item.conferencias]) {
      linha.insertCell().textContent = valor ?? '—';
    }
  }
  const relacao = document.createElement('div');
  relacao.className = 'table-scroll';
  relacao.append(tabela);

  const assinaturas = document.createElement('div');
  assinaturas.className = 'assinaturas-cautela';
  for (const [pessoa, rotulo, omitirNumeroNaImpressao] of [
    [recebedor, 'Responsável pelo material / Recebi'],
    [documento.participantes?.entregador, 'Conferi e entreguei'],
    [documento.participantes?.autorizador, 'Autorizado pelo Chefe da Equipagem (Administrador)', true],
    [documento.ultima_devolucao?.conferente, 'Conferência / devolução'],
  ]) {
    const assinatura = document.createElement('div');
    const identificacao = texto('p', pessoa ? identidade(pessoa, true) : '—');
    assinatura.append(texto('strong', rotulo), identificacao);
    if (omitirNumeroNaImpressao && pessoa?.numero) {
      identificacao.className = 'autorizador-identidade-tela';
      const impressa = texto('p', identidade(pessoa, true, false));
      impressa.className = 'autorizador-identidade-impressa';
      assinatura.append(impressa);
    }
    assinaturas.append(assinatura);
  }
  const resumo = document.createElement('section');
  resumo.className = 'resumo-ficha-cautela';
  const historico = documento.devolucoes ?? (documento.ultima_devolucao ? [documento.ultima_devolucao] : []);
  resumo.append(
    texto('p', 'Observações do retorno: ' + (historico.filter(d => d.observacao)
      .map(d => dataCivil(d.data) + ' · ' + d.observacao).join(' | ') || '—')),
    texto('p', 'Situação: ' + (documento.situacao || '—') + '   ·   Última devolução: ' +
      dataCivil(documento.ultima_devolucao?.data) + '   ·   Conferido no retorno: ' +
      (documento.ultima_devolucao?.conferente ? identidade(documento.ultima_devolucao.conferente, true) : '—')));
  if (historico.length > 1) {
    const lista = document.createElement('ul');
    lista.append(...historico.map(d => texto('li', dataCivil(d.data) + ' · ' + identidade(d.conferente, true))));
    resumo.append(texto('strong', 'Conferentes das devoluções'), lista);
  }
  conteudo.replaceChildren(relacao, resumo, assinaturas);
}

function opcaoCautela(cautela) {
  const data = new Date(cautela.data).toLocaleDateString('pt-BR');
  return new Option([cautela.pendente > 0 ? 'PENDENTE' : cautela.situacao, data, cautela.finalidade].join(' · '), cautela.id);
}

el('imprimir-cautela').addEventListener('click', () => {
  document.body.classList.add('imprimir-cautela');
  try {
    window.print();
  } finally {
    document.body.classList.remove('imprimir-cautela');
  }
});

window.addEventListener('beforeprint', () => {
  if (!document.body.classList.contains('imprimir-cautela')) return;
  const ficha = el('conteudo-cautela');
  const tabela = ficha.querySelector('table');
  if (!tabela || el('paginas-ficha-cautela')) return;
  const paginas = document.createElement('div');
  paginas.id = 'paginas-ficha-cautela';
  const linhas = [...tabela.tBodies[0].rows];
  const linhasPorPagina = 12;
  for (let inicio = 0; inicio < Math.max(linhas.length, 1); inicio += linhasPorPagina) {
    const pagina = document.createElement('article');
    const copia = tabela.cloneNode(false);
    copia.append(tabela.tHead.cloneNode(true));
    const corpo = copia.createTBody();
    corpo.append(...linhas.slice(inicio, inicio + linhasPorPagina).map(linha => linha.cloneNode(true)));
    pagina.append(copia);
    if (inicio + linhasPorPagina >= linhas.length) {
      pagina.append(...[...ficha.querySelectorAll('.resumo-ficha-cautela,.assinaturas-cautela')]
        .map(bloco => bloco.cloneNode(true)));
    }
    paginas.append(pagina);
  }
  ficha.append(paginas);
});

window.addEventListener('afterprint', () => el('paginas-ficha-cautela')?.remove());

async function abrirDocumentoCautela(id, iniciarDevolucao = false) {
  const botao = el('consultar-cautela');
  const escopo = equipagem.value;
  seletorCautela.value = id;
  fecharDevolucao();
  botao.disabled = true;
  try {
    const documento = await CEP.rpc('documento_cautela', { p_equipagem: escopo, p_id: id });
    if (equipagem.value !== escopo || seletorCautela.value !== id) return;
    const conteudo = el('conteudo-cautela');
    montarFicha(conteudo, documento);
    el('documento-cautela').hidden = false;
    const itens = documento.pendencias ?? [];
    if (podeDevolver && itens.length) {
      const acoes = document.createElement('div');
      acoes.className = 'acoes-retorno-cautela';
      acoes.append(texto('h3', 'Devolver item pendente'));
      for (const item of itens) {
        const acao = texto('button', 'Devolver ' + item.codigo + ' · ' + item.nome);
        acao.type = 'button';
        acao.addEventListener('click', () => abrirDevolucao(documento, item.id));
        acoes.append(acao);
      }
      conteudo.append(acoes);
    }
    if (iniciarDevolucao && podeDevolver && itens.length) abrirDevolucao(documento);
    else el('documento-cautela').scrollIntoView({ block: 'start' });
    if (consultaAdministrativa.has(escopo)) {
      const perdas = await CEP.rpc('consultar_perdas_cautela', { p_equipagem: escopo, p_cautela: id });
      if (equipagem.value === escopo && seletorCautela.value === id) mostrarPerdas(conteudo, perdas, escopo);
    }
  } catch (error) {
    resultado.textContent = error.message;
  } finally {
    botao.disabled = false;
  }
}
el('consultar-cautela').addEventListener('click', () => abrirDocumentoCautela(seletorCautela.value));
seletorCautela.addEventListener('change', () => {
  fecharDevolucao();
  el('documento-cautela').hidden = true;
});

function configurarItem() {
  const item = pendenciasVisiveis.find(p => p.id === receberItem.value);
  devolver.elements.p_quantidade.max = Math.min(item?.pendente ?? 1, 2147483647);
}

function selecionarPendencias(itens, selecionado) {
  pendenciasVisiveis = itens;
  receberItem.replaceChildren(...itens.map(p => new Option(
    [p.codigo, p.nome, p.pendente + ' pendente(s)'].join(' · '), p.id)));
  if (selecionado) receberItem.value = selecionado;
  configurarItem();
}

function fecharDevolucao() {
  cautelaEmDevolucao = undefined;
  ancoraRetorno.after(retorno);
  el('fechar-retorno-cautela').hidden = true;
  el('status-retorno').textContent = podeDevolver && pendencias.length ? '' :
    podeDevolver ? 'Nenhum item pendente de devolução.' : 'Vincule o perfil a um militar ativo para registrar devoluções.';
  devolver.hidden = !podeDevolver || !pendencias.length;
  selecionarPendencias(pendencias);
}

function abrirDevolucao(documento, selecionado) {
  cautelaEmDevolucao = documento.id;
  devolver.reset();
  selecionarPendencias(documento.pendencias, selecionado);
  el('status-retorno').textContent = 'Cautela ' + (documento.documento || documento.id);
  el('fechar-retorno-cautela').hidden = false;
  el('imprimir-cautela').before(retorno);
  retorno.hidden = devolver.hidden = false;
  devolver.elements.p_quantidade.focus();
}
el('fechar-retorno-cautela').addEventListener('click', fecharDevolucao);

function filtrarCautelas() {
  const busca = el('buscar-cautela').value.trim().toLocaleLowerCase('pt-BR');
  const estado = el('filtrar-cautela').value;
  const cards = [...el('cautelas-classificadas').querySelectorAll('[data-cautela]')];
  let visiveis = 0;
  for (const card of cards) {
    card.hidden = !card.dataset.busca.includes(busca) ||
      Boolean(estado) && estado !== card.dataset.situacao && estado !== card.dataset.prazo;
    if (!card.hidden) visiveis++;
  }
  el('resultado-filtro-cautela').textContent = cards.length && !visiveis ? 'Nenhuma cautela corresponde aos filtros.' : '';
  if (estado === 'encerrada' || busca) {
    const historico = el('cautelas-classificadas').querySelector('details');
    if (historico) historico.open = true;
  }
}
el('buscar-cautela').addEventListener('input', filtrarCautelas);
el('filtrar-cautela').addEventListener('change', filtrarCautelas);

for (const papel of ['recebedor']) {
  emitir.elements[papel + '_numero'].addEventListener('input', event => {
    const numero = event.currentTarget.value.trim().toLowerCase();
    const sugestoes = historicoParticipantes.filter(p => p.numero.trim().toLowerCase() === numero);
    if (sugestoes.length !== 1) return;
    emitir.elements[papel + '_graduacao'].value = sugestoes[0].graduacao;
    emitir.elements[papel + '_nome_guerra'].value = sugestoes[0].nome_guerra;
  });
}

async function carregar() {
  if (painelDemanda.open) carregarDemanda();
  if (painelInspecoes.open) carregarInspecoes();
  const reabrir = cautelaEmDevolucao;
  fecharDevolucao();
  equipagem.disabled = true;
  el('emissao').hidden = true;
  emitir.hidden = true;
  el('retorno').hidden = true;
  el('perdas').hidden = true;
  el('lista-cautelas').hidden = true;
  el('documento-cautela').hidden = true;
  statusCautelas.textContent = 'Consultando cautelas e materiais…';
  try {
    const dados = await CEP.rpc('preparar_cautelas', { p_equipagem: equipagem.value });
    pendencias = dados.pendencias;
    podeDevolver = Boolean(dados.vinculado);
    const cautelas = dados.cautelas || [];
    seletorCautela.replaceChildren(...cautelas.map(opcaoCautela));
    const destaque = el('cautelas-classificadas');
    destaque.replaceChildren();
    for (const [rotulo, pendente] of [['Abertas e parciais',true],['Histórico',false]]) {
      const grupo = document.createElement(pendente ? 'div' : 'details');
      const titulo = document.createElement(pendente ? 'h3' : 'summary');
      titulo.textContent = rotulo;
      grupo.append(titulo);
      const registros = cautelas.filter(c => ['aberta','parcial'].includes(c.situacao) === pendente)
        .sort((a,b)=>String(b.data).localeCompare(String(a.data)));
      if (!registros.length) {
        const vazio = document.createElement('p');
        vazio.className = 'empty';
        vazio.textContent = 'Nenhuma cautela nesta seção.';
        grupo.append(vazio);
      }
      for (const c of registros) {
        const card = document.createElement('article');
        const vencida = c.pendente > 0 && c.previsao && c.previsao < hojeCautela();
        card.className = 'cartao-cautela';
        card.dataset.cautela = c.id;
        card.dataset.situacao = pendente ? c.situacao : 'encerrada';
        card.dataset.prazo = vencida ? 'vencida' : '';
        card.dataset.busca = [c.referencia,c.finalidade,c.recebedor].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR');
        const b = texto('button', 'Ver ficha');
        b.type = 'button';
        b.className = 'btn alt';
        b.addEventListener('click', () => abrirDocumentoCautela(c.id));
        card.append(texto('strong', [c.referencia,c.finalidade].filter(Boolean).join(' · ')),
          texto('p', [vencida ? 'Vencida' : c.situacao === 'parcial' ? 'Devolução parcial' : pendente ? 'Aberta' : 'Encerrada',
            c.recebedor,c.pendente > 0 ? c.pendente + ' un. pendentes' : '',
            c.previsao ? 'Até ' + dataCivil(c.previsao) : ''].filter(Boolean).join(' · ')),b);
        if (pendente && c.pendente > 0 && podeDevolver) {
          const acao = texto('button', 'Devolver itens');
          acao.type = 'button';
          acao.addEventListener('click', () => abrirDocumentoCautela(c.id, true));
          card.append(acao);
        }
        grupo.append(card);
      }
      destaque.append(grupo);
    }
    const indicada = new URL(location.href).searchParams.get('cautela');
    if (cautelas.some(c=>c.id===indicada)) seletorCautela.value = indicada;
    el('sem-cautelas').hidden = cautelas.length > 0;
    el('consultar-cautela').hidden = !cautelas.length;
    el('selecao-documento').hidden = !cautelas.length;
    el('lista-cautelas').hidden = false;
    filtrarCautelas();
    perda.elements.p_item.replaceChildren(...pendencias.map(p => new Option(
      [p.codigo, p.nome, p.finalidade, p.pendente + ' pendente(s)'].join(' · '), p.id)));
    el('perdas').hidden = !administradas.has(equipagem.value) || !pendencias.length;
    historicoParticipantes = dados.participantes_historico ?? [];
    el('historico-participantes-cautela').replaceChildren(...historicoParticipantes.map(p =>
      new Option(p.graduacao + ' · ' + p.nome_guerra, p.numero)));
    el('entregador-cautela').textContent = dados.entregador
      ? 'Conferi e entreguei · ' + identidade(dados.entregador, true) : '';
    el('autorizador-cautela').textContent = dados.autorizador
      ? 'Autorização presencial · ' + identidade(dados.autorizador, true)
      : 'O administrador designado deve ter cadastro militar completo para constar na autorização presencial.';
    emitir.elements.p_previsao_devolucao.min = hojeCautela();
    el('materiais').replaceChildren(...dados.materiais.map(m => {
      const rotulo = document.createElement('label');
      rotulo.dataset.busca = (m.codigo + ' ' + m.nome).toLocaleLowerCase('pt-BR');
      rotulo.textContent = [m.codigo, m.nome, m.apto + ' apto(s)'].join(' · ') + ' ';
      const quantidade = document.createElement('input');
      quantidade.type = 'number';
      quantidade.min = '0';
      quantidade.max = Math.min(m.apto, 2147483647);
      quantidade.step = '1';
      quantidade.dataset.material = m.id;
      rotulo.append(quantidade);
      return rotulo;
    }));
    const motivoEmissao = !dados.vinculado ? 'Vincule sua conta a um militar ativo com graduação, número e nome antes de emitir a cautela.'
      : !dados.pode_emitir ? 'A conta atual não pode emitir cautelas nesta equipagem.'
      : !dados.materiais.length ? 'Nenhum material apto e livre está disponível para cautela.' : '';
    el('situacao-emissao').textContent = motivoEmissao;
    el('orientacao-emissao').hidden = dados.vinculado;
    emitir.hidden = !!motivoEmissao;
    el('buscar-material-cautela').value = '';
    filtrarItensCautela();
    el('emissao').hidden = false;
    fecharDevolucao();
    el('retorno').hidden = false;
    const abrir = reabrir || indicada;
    if (abrir && cautelas.some(c => c.id === abrir)) await abrirDocumentoCautela(abrir, Boolean(reabrir));
    statusCautelas.textContent = '';
  } catch (error) {
    statusCautelas.textContent = error.message;
  } finally {
    equipagem.disabled = false;
  }
}

function filtrarItensCautela() {
  const busca = el('buscar-material-cautela').value.trim().toLocaleLowerCase('pt-BR');
  let selecionados = 0;
  let visiveis = 0;
  for (const rotulo of el('materiais').querySelectorAll('label')) {
    const selecionado = Number(rotulo.querySelector('input').value) > 0;
    if (selecionado) selecionados++;
    rotulo.hidden = !selecionado && (!rotulo.dataset.busca.includes(busca) || !busca && visiveis >= 6);
    if (!rotulo.hidden) visiveis++;
  }
  el('selecao-itens-cautela').textContent = visiveis
    ? selecionados + ' item(ns) selecionado(s).' + (busca ? '' : ' Use a busca para localizar outros materiais.')
    : 'Nenhum material corresponde à busca.';
}
el('buscar-material-cautela').addEventListener('input', filtrarItensCautela);
el('materiais').addEventListener('input', filtrarItensCautela);

function atualizarSaldoDemanda() {
  const { p_material, p_periodicidade, p_acao, p_quantidade } = formDemanda.elements;
  const material = materiaisDemanda.find(item => item.id === p_material.value);
  const separados = material?.[p_periodicidade.value] ?? 0;
  const livres = material?.livre ?? 0;
  el('saldo-demanda-apta').textContent = livres + ' livres · ' + separados + ' separados nesta periodicidade';
  p_quantidade.max = p_acao.value === 'liberar' ? separados : livres;
}

async function carregarDemanda() {
  const requisicao = ++consultaDemanda;
  const escopo = equipagem.value;
  const status = el('status-demanda-apta');
  const seletor = formDemanda.elements.p_material;
  formDemanda.hidden = true;
  status.textContent = 'Consultando a demanda física…';
  try {
    const materiais = await CEP.rpc('consultar_demanda_apta_plano', { p_equipagem: escopo });
    if (requisicao !== consultaDemanda || escopo !== equipagem.value) return;
    const anterior = seletor.value;
    materiaisDemanda = materiais.filter(m => m.livre > 0 || m.T > 0 || m.S > 0 || m.A > 0);
    seletor.replaceChildren(...materiaisDemanda.map(m => new Option(m.codigo + ' · ' + m.nome, m.id)));
    if (materiaisDemanda.some(m => m.id === anterior)) seletor.value = anterior;
    atualizarSaldoDemanda();
    formDemanda.hidden = !materiaisDemanda.length;
    status.textContent = materiaisDemanda.length ? '' : 'Nenhum componente apto disponível ou separado.';
  } catch (erro) {
    if (requisicao === consultaDemanda && escopo === equipagem.value) status.textContent = erro.message;
  }
}

painelDemanda.addEventListener('toggle', () => { if (painelDemanda.open) carregarDemanda(); });
formDemanda.addEventListener('change', atualizarSaldoDemanda);

async function carregarInspecoes() {
  const consulta = ++consultaInspecoes;
  const escopo = equipagem.value;
  const status = el('status-inspecoes-retorno');
  formInspecao.hidden = true;
  status.textContent = 'Consultando lotes devolvidos…';
  try {
    const lotes = await CEP.rpc('consultar_retornos_para_inspecao', { p_equipagem: escopo });
    if (consulta !== consultaInspecoes || escopo !== equipagem.value) return;
    lotesParaInspecao = lotes;
    formInspecao.elements.p_item.replaceChildren(...lotes.map(lote =>
      new Option([lote.referencia, lote.codigo, lote.nome, lote.quantidade + ' peças'].filter(Boolean).join(' · '), lote.id)));
    formInspecao.hidden = !lotes.length;
    status.textContent = lotes.length ? '' : 'Nenhum lote aguardando inspeção.';
  } catch (erro) {
    if (consulta === consultaInspecoes && escopo === equipagem.value) status.textContent = erro.message;
  }
}

painelInspecoes.addEventListener('toggle', () => { if (painelInspecoes.open) carregarInspecoes(); });

function vincular(form, rpc, preparar, mensagem) {
  let id;
  form.addEventListener('input', () => { id = undefined; });
  form.addEventListener('reset', () => { id = undefined; });
  equipagem.addEventListener('change', () => { id = undefined; form.reset(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const valores = Object.fromEntries(new FormData(form));
    const campos = [equipagem, ...form.elements];
    campos.forEach(campo => { campo.disabled = true; });
    try {
      const dados = await preparar(valores);
      if (!dados) return;
      id ??= crypto.randomUUID();
      await CEP.rpc(rpc, { p_id: id, p_equipagem: equipagem.value, ...dados });
      id = undefined;
      form.reset();
      resultado.textContent = mensagem;
      await carregar();
    } catch (error) {
      resultado.textContent = error.message;
    } finally {
      campos.forEach(campo => { campo.disabled = false; });
    }
  });
}

vincular(formDemanda, 'movimentar_demanda_apta_plano', dados => (
  { ...dados, p_quantidade: Number(dados.p_quantidade) }
), 'Movimento registrado e saldo da cautela atualizado.');

vincular(emitir, 'emitir_cautela_com_participantes', dados => {
  const itens = [...el('materiais').querySelectorAll('input')].filter(campo => Number(campo.value) > 0)
    .map(campo => ({ material_id: campo.dataset.material, quantidade: Number(campo.value) }));
  if (!itens.length) {
    resultado.textContent = 'Informe a quantidade de pelo menos um material.';
    return null;
  }
  for (const papel of ['recebedor']) {
    const pessoa = {};
    for (const chave of ['numero','graduacao','nome_guerra']) {
      pessoa[chave] = dados[papel + '_' + chave];
      delete dados[papel + '_' + chave];
    }
    dados['p_' + papel] = pessoa;
  }
  return { ...dados, p_documento: 'Emissão pelo sistema', p_entregador: null, p_itens: itens };
}, 'Cautela emitida.');

vincular(devolver, 'registrar_devolucao_item', dados => (
  { ...dados, p_quantidade: Number(dados.p_quantidade) }
), 'Devolução registrada. O lote aguarda inspeção.');

vincular(formInspecao, 'inspecionar_retorno_plano', async ({ foto, ...dados }) => {
  const campos = ['p_livre', 'p_trimestral', 'p_semestral', 'p_anual', 'p_impeditivo'];
  for (const campo of [...campos, 'p_adicional']) dados[campo] = Number(dados[campo]);
  const lote = lotesParaInspecao.find(item => item.id === dados.p_item);
  if (!lote || campos.reduce((total, campo) => total + dados[campo], 0) !== lote.quantidade ||
      dados.p_adicional > lote.quantidade) {
    throw new Error('Destine todas as peças do lote. A cobertura adicional não pode exceder a devolução.');
  }
  if (dados.p_impeditivo && (!dados.p_observacao.trim() || !foto.size)) {
    throw new Error('Informe justificativa e foto para a condição impeditiva.');
  }
  if (foto.size && (!['image/jpeg', 'image/png'].includes(foto.type) || foto.size > 2097152)) {
    throw new Error('Selecione uma imagem JPEG ou PNG de até 2 MiB.');
  }
  return { ...dados, p_foto_tipo: foto.size ? foto.type : null,
    p_foto_base64: foto.size ? await CEP.arquivoBase64(foto) : null };
}, 'Inspeção concluída e saldos atualizados.');

vincular(perda, 'registrar_perda_documentada', async dados => {
  const arquivo = el('pdf-perda').files[0];
  if (!arquivo || arquivo.size > 2097152) throw new Error('Selecione um PDF de até 2 MiB.');
  return { ...dados, p_quantidade: Number(dados.p_quantidade), p_pdf: await CEP.arquivoBase64(arquivo) };
}, 'Perda registrada.');

receberItem.addEventListener('change', configurarItem);
equipagem.addEventListener('change', () => { resultado.textContent = ''; fecharDevolucao(); carregar(); });
CEP.rpc('contexto_equipagens').then(({ geral, equipagens }) => {
  CEPVisual.contexto({ geral, equipagens });
  consultaAdministrativa = new Set(equipagens.filter(e => e.papel === 'administrador').map(e => e.id));
  administradas = new Set(equipagens.filter(e => e.papel === 'administrador').map(e => e.id));
  const permitidas = equipagens.filter(e => ['administrador', 'operador'].includes(e.papel));
  if (!permitidas.length) {
    statusCautelas.textContent = 'Esta conta ainda não tem acesso a cautelas.';
    return;
  }
  equipagem.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  CEPNavegacao.equipagem(equipagem);
  CEPNavegacao.mostrar(equipagem);
  el('escopo').hidden = false;
  painelDemanda.hidden = false;
  painelInspecoes.hidden = false;
  return carregar();
}).catch(error => { statusCautelas.textContent = error.message; });

function mostrarPerdas(conteudo, perdas, escopo) {
  if (!perdas.length) return;
  const titulo = document.createElement('h3');
  titulo.textContent = 'Perdas documentadas';
  const lista = document.createElement('ul');
  for (const perda of perdas) {
    const linha = document.createElement('li');
    linha.textContent = perda.referencia + ' · Quantidade: ' + perda.quantidade;
    if (perda.tem_anexo) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.textContent = 'Baixar DIEx';
      botao.setAttribute('aria-label', 'Baixar DIEx ' + perda.referencia);
      botao.addEventListener('click', async () => {
        botao.disabled = true;
        try {
          const arquivo = await CEP.rpc('baixar_diex', { p_equipagem: escopo, p_perda: perda.id });
          CEP.baixarArquivo(arquivo, 'application/pdf', 'DIEx-' + perda.id + '.pdf');
        } catch (error) {
          resultado.textContent = error.message;
        } finally {
          botao.disabled = false;
        }
      });
      linha.append(botao);
    }
    lista.append(linha);
  }
  conteudo.append(titulo, lista);
}
