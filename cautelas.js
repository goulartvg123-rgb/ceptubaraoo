const el = id => document.getElementById(id);
const equipagem = el('equipagem');
const emitir = el('emitir');
const devolver = el('devolver');
const receberItem = devolver.elements.p_item;
const statusCautelas = el('status');
const resultado = el('resultado');
let pendencias = [];
let administradas = new Set();
let administradorGeral = false;
let consultaAdministrativa = new Set();
const perda = el('registrar-perda');
const seletorCautela = el('cautela-documento');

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

el('consultar-cautela').addEventListener('click', async event => {
  const botao = event.currentTarget;
  const escopo = equipagem.value;
  const id = seletorCautela.value;
  botao.disabled = true;
  try {
    const documento = await CEP.rpc('documento_cautela', { p_equipagem: escopo, p_id: id });
    if (equipagem.value !== escopo || seletorCautela.value !== id) return;
    const conteudo = el('conteudo-cautela');
    const identidade = chave => {
      const pessoa = documento.participantes?.[chave];
      return pessoa ? [pessoa.graduacao, pessoa.nome_completo, pessoa.funcao].filter(Boolean).join(' · ')
        : 'Identificação histórica indisponível';
    };
    const linhas = [
      'Equipagem · ' + equipagem.selectedOptions[0].textContent,
      'Referência · ' + (documento.documento || documento.id),
      'Data · ' + new Date(documento.data).toLocaleString('pt-BR'),
      'Finalidade · ' + documento.finalidade,
      'Situação · ' + documento.situacao,
      'Recebedor · ' + identidade('recebedor'),
      'Entregador · ' + identidade('entregador'),
      'Autorizador · ' + identidade('autorizador'),
    ];
    conteudo.replaceChildren(...linhas.map(texto => {
      const linha = document.createElement('p');
      linha.textContent = texto;
      return linha;
    }));
    const itens = document.createElement('ul');
    for (const item of documento.itens) {
      const linha = document.createElement('li');
      linha.textContent = item.codigo + ' · ' + item.nome + ' · ' + item.quantidade + ' cautelado(s), ' +
        item.devolvido + ' devolvido(s), ' + item.pendente + ' pendente(s), ' + item.perdido + ' perdido(s)';
      itens.append(linha);
    }
    conteudo.append(itens);
    el('documento-cautela').hidden = false;
    if (consultaAdministrativa.has(escopo)) {
      const perdas = await CEP.rpc('consultar_perdas_cautela', { p_equipagem: escopo, p_cautela: id });
      if (equipagem.value === escopo && seletorCautela.value === id) mostrarPerdas(conteudo, perdas, escopo);
    }
  } catch (error) {
    resultado.textContent = error.message;
  } finally {
    botao.disabled = false;
  }
});
seletorCautela.addEventListener('change', () => { el('documento-cautela').hidden = true; });

function configurarItem() {
  const item = pendencias.find(p => p.id === receberItem.value);
  devolver.elements.p_quantidade.max = Math.min(item?.pendente ?? 1, 2147483647);
}

function atualizarCondicao() {
  devolver.elements.p_observacao.required = devolver.elements.p_condicao.value === 'alterado';
}

async function carregar() {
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
    const cautelas = dados.cautelas || [];
    seletorCautela.replaceChildren(...cautelas.map(opcaoCautela));
    const destaque = el('cautelas-classificadas');
    destaque.replaceChildren();
    for (const [rotulo, pendente] of [['Abertas e parciais',true],['Histórico',false]]) {
      const grupo = document.createElement('div');
      const titulo = document.createElement('h3');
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
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn alt';
        b.textContent = [c.finalidade, c.situacao === 'parcial' ? 'Devolução parcial' : c.situacao,
          c.pendente > 0 ? c.pendente+' pendente(s)' : ''].filter(Boolean).join(' · ');
        b.addEventListener('click',() => {
          seletorCautela.value = c.id;
          el('consultar-cautela').click();
        });
        grupo.append(b);
      }
      destaque.append(grupo);
    }
    const indicada = new URL(location.href).searchParams.get('cautela');
    if (cautelas.some(c=>c.id===indicada)) seletorCautela.value = indicada;
    el('sem-cautelas').hidden = cautelas.length > 0;
    el('consultar-cautela').hidden = !cautelas.length;
    el('selecao-documento').hidden = !cautelas.length;
    el('lista-cautelas').hidden = false;
    perda.elements.p_item.replaceChildren(...pendencias.map(p => new Option(
      [p.codigo, p.nome, p.finalidade, p.pendente + ' pendente(s)'].join(' · '), p.id)));
    el('perdas').hidden = !administradas.has(equipagem.value) || !pendencias.length;
    for (const campo of [emitir.elements.p_recebedor, emitir.elements.p_entregador]) {
      campo.replaceChildren(new Option('Selecione', ''), ...dados.militares.map(m => new Option(m.nome, m.id)));
    }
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
    const motivoEmissao = !administradas.has(equipagem.value) ? 'A emissão é feita pelo administrador da equipagem.'
      : !dados.vinculado ? 'Vincule a conta de quem emite a um militar ativo antes de registrar uma cautela.'
      : !dados.pode_emitir ? 'A conta atual não pode emitir cautelas nesta equipagem.'
      : !dados.militares.length ? 'Cadastre os militares que podem receber e entregar material nesta equipagem.'
      : !dados.materiais.length ? 'Nenhum material apto e livre está disponível para cautela.' : '';
    el('situacao-emissao').textContent = motivoEmissao;
    el('orientacao-emissao').hidden = !administradorGeral || !administradas.has(equipagem.value)
      || (dados.vinculado && dados.militares.length > 0);
    emitir.hidden = !!motivoEmissao;
    el('buscar-material-cautela').value = '';
    filtrarItensCautela();
    el('emissao').hidden = false;
    receberItem.replaceChildren(...pendencias.map(p => new Option(
      [p.codigo, p.nome, p.finalidade, p.pendente + ' pendente(s)'].join(' · '), p.id
    )));
    configurarItem();
    atualizarCondicao();
    devolver.hidden = !dados.vinculado || !pendencias.length;
    el('retorno').hidden = false;
    el('status-retorno').textContent = !dados.vinculado ? 'Vincule o perfil a um militar ativo para registrar devoluções.'
      : pendencias.length ? '' : 'Nenhum item pendente de devolução.';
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
    rotulo.hidden = !selecionado && !rotulo.dataset.busca.includes(busca);
    if (!rotulo.hidden) visiveis++;
  }
  el('selecao-itens-cautela').textContent = visiveis
    ? selecionados + ' item(ns) selecionado(s).'
    : 'Nenhum material corresponde à busca.';
}
el('buscar-material-cautela').addEventListener('input', filtrarItensCautela);
el('materiais').addEventListener('input', filtrarItensCautela);

function vincular(form, rpc, preparar, mensagem) {
  let id;
  form.addEventListener('input', () => { id = undefined; });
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

vincular(emitir, 'emitir_cautela', dados => {
  const itens = [...el('materiais').querySelectorAll('input')].filter(campo => Number(campo.value) > 0)
    .map(campo => ({ material_id: campo.dataset.material, quantidade: Number(campo.value) }));
  if (!itens.length) {
    resultado.textContent = 'Informe a quantidade de pelo menos um material.';
    return null;
  }
  return { ...dados, p_itens: itens };
}, 'Cautela emitida.');

vincular(devolver, 'registrar_devolucao_item', dados => (
  { ...dados, p_quantidade: Number(dados.p_quantidade) }
), 'Devolução registrada.');

vincular(perda, 'registrar_perda_documentada', async dados => {
  const arquivo = el('pdf-perda').files[0];
  if (!arquivo || arquivo.size > 2097152) throw new Error('Selecione um PDF de até 2 MiB.');
  return { ...dados, p_quantidade: Number(dados.p_quantidade), p_pdf: await CEP.arquivoBase64(arquivo) };
}, 'Perda registrada.');

receberItem.addEventListener('change', configurarItem);
devolver.elements.p_condicao.addEventListener('change', atualizarCondicao);
equipagem.addEventListener('change', () => { resultado.textContent = ''; carregar(); });
CEP.rpc('contexto_equipagens').then(({ geral, equipagens }) => {
  CEPVisual.contexto({ geral, equipagens });
  administradorGeral = geral === true;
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
