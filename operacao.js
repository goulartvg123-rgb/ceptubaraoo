const seletor = document.getElementById('equipagem');
const historico = document.getElementById('historico');
const gestaoManutencao = document.getElementById('gestao-manutencao');
const seletorOcorrencia = document.getElementById('ocorrencia');
const avancar = document.getElementById('avancar');
const formulario = document.getElementById('resultado-manutencao');
const campoQuantidade = document.getElementById('quantidade-resultado');
const campoObservacao = document.getElementById('observacao-resultado');
const mensagemManutencao = document.getElementById('mensagem-manutencao');
const progresso = {
  avaliacao: ['aguardando_manutencao', 'Encaminhar para manutenção'],
  aguardando_manutencao: ['em_manutencao', 'Iniciar manutenção'],
  em_manutencao: ['aguardando_pecas', 'Aguardar peças'],
  aguardando_pecas: ['em_manutencao', 'Retomar manutenção'],
};
let ocorrencias = [];
let atualizarHistorico;
let idResultado;

function mostrarOcorrencia() {
  const ocorrencia = ocorrencias.find(o => o.id === seletorOcorrencia.value);
  const transicao = progresso[ocorrencia?.estado];
  avancar.hidden = !transicao;
  if (transicao) avancar.textContent = transicao[1];
  formulario.hidden = !['avaliacao', 'em_manutencao'].includes(ocorrencia?.estado);
  if (!formulario.hidden) campoQuantidade.max = ocorrencia.pendente;
  idResultado = undefined;
  formulario.reset();
}

async function executarManutencao(nome, dados, mensagem) {
  const campos = [seletor, seletorOcorrencia, avancar, ...formulario.elements];
  campos.forEach(campo => { campo.disabled = true; });
  try {
    await CEP.rpc(nome, { p_equipagem: seletor.value, p_ocorrencia: seletorOcorrencia.value, ...dados });
    mensagemManutencao.textContent = mensagem;
    await atualizarHistorico();
  } catch (error) {
    mensagemManutencao.textContent = error.message;
  } finally {
    campos.forEach(campo => { campo.disabled = false; });
  }
}

seletorOcorrencia.addEventListener('change', () => {
  mensagemManutencao.textContent = '';
  mostrarOcorrencia();
});
avancar.addEventListener('click', () => {
  const ocorrencia = ocorrencias.find(o => o.id === seletorOcorrencia.value);
  return executarManutencao('avancar_ocorrencia_manutencao', {
    p_estado_anterior: ocorrencia.estado, p_estado: progresso[ocorrencia.estado][0],
  }, 'Estado da manutenção atualizado.');
});
formulario.addEventListener('input', () => { idResultado = undefined; });
formulario.addEventListener('submit', event => {
  event.preventDefault();
  idResultado ??= crypto.randomUUID();
  executarManutencao('registrar_resultado_manutencao', {
    p_id: idResultado, p_quantidade: Number(campoQuantidade.value),
    p_resultado: document.getElementById('tipo-resultado').value, p_observacao: campoObservacao.value,
  }, 'Resultado de manutenção registrado.');
});
const statusOperacao = document.getElementById('status');
const imprimir = document.getElementById('imprimir');
imprimir.addEventListener('click', () => window.print());
const dataHora = valor => valor ? new Date(valor).toLocaleString('pt-BR') : '—';
const data = valor => valor?.split('-').reverse().join('/') || '—';

const secoes = [
  ['Cautelas', 'cautelas', ['Cautela', 'Finalidade', 'Abertura', 'Situação', 'Pendente', 'Perdido'],
    c => [c.numero || c.id, c.finalidade, dataHora(c.criado_em), c.situacao, c.pendente, c.perdido]],
  ['Devoluções', 'devolucoes', ['Cautela', 'Registro', 'Aptos', 'Alterados', 'Aguardando inspeção'],
    d => [d.numero || d.cautela_id, dataHora(d.registrado_em), d.aptos, d.alterados, d.aguardando_inspecao ?? 0]],
  ['Ocorrências de manutenção', 'manutencao', ['Material', 'Abertura', 'Descrição', 'Estado', 'Pendente', 'Recuperado', 'Inservível'],
    o => [o.codigo + ' · ' + o.nome, dataHora(o.criado_em), o.descricao, o.estado, o.pendente, o.recuperado, o.inservivel]],
  ['Bloqueios de manutenção', 'bloqueios', ['Início', 'Fim', 'Motivo'],
    b => [data(b.inicio), data(b.fim), b.motivo]],
  ['Auditoria operacional', 'auditoria', ['Horário', 'Autor', 'Tabela', 'Operação'],
    a => [dataHora(a.ocorrido_em), a.ator, a.tabela, a.acao]],
];

function tabela(titulo, colunas, dados) {
  const secao = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = titulo;
  secao.append(heading);
  if (!dados.length) {
    const vazio = document.createElement('p');
    vazio.textContent = 'Nenhum registro encontrado.';
    secao.append(vazio);
    return secao;
  }
  const scroll = document.createElement('div');
  scroll.className = 'table-scroll';
  const table = document.createElement('table');
  const cabecalho = table.createTHead().insertRow();
  for (const coluna of colunas) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = coluna;
    cabecalho.append(th);
  }
  const corpo = table.createTBody();
  for (const valores of dados) {
    const linha = corpo.insertRow();
    for (const valor of valores) linha.insertCell().textContent = valor ?? '—';
  }
  scroll.append(table);
  secao.append(scroll);
  return secao;
}

async function carregar(geral, equipagens) {
  const equipagem = equipagens.find(e => e.id === seletor.value);
  const filtro = { p_equipagem: equipagem.id };
  seletor.disabled = true;
  historico.hidden = true;
  gestaoManutencao.hidden = true;
  imprimir.hidden = true;
  statusOperacao.textContent = 'Consultando histórico…';
  try {
    const registros = await CEP.rpc('consultar_operacao_equipagem', filtro);
    let mensagem = '';
    if (geral || equipagem.papel === 'administrador') {
      try {
        registros.auditoria = await CEP.rpc('consultar_auditoria_equipagem', filtro);
      } catch {
        mensagem = 'Não foi possível consultar a auditoria.';
      }
    }
    historico.replaceChildren(...secoes.filter(([, chave]) => registros[chave])
      .map(([titulo, chave, colunas, linha]) => tabela(titulo, colunas, registros[chave].map(linha))));
    const anterior = seletorOcorrencia.value || new URL(location.href).searchParams.get('ocorrencia');
    ocorrencias = registros.manutencao.filter(o => o.pendente > 0 && progresso[o.estado]);
    seletorOcorrencia.replaceChildren(...ocorrencias.map(o => new Option(
      [o.codigo, o.nome, o.descricao, o.pendente + ' pendente(s)'].join(' · '), o.id
    )));
    if (ocorrencias.some(o => o.id === anterior)) seletorOcorrencia.value = anterior;
    mostrarOcorrencia();
    gestaoManutencao.hidden = !ocorrencias.length && !mensagemManutencao.textContent;
    seletorOcorrencia.closest('label').hidden = !ocorrencias.length;
    historico.hidden = false;
    imprimir.hidden = false;
    statusOperacao.textContent = mensagem;
  } catch (error) {
    statusOperacao.textContent = error.message;
  } finally {
    seletor.disabled = false;
  }
}

CEP.rpc('contexto_equipagens').then(({ geral, equipagens }) => {
  CEPVisual.contexto({ geral, equipagens });
  const permitidas = equipagens.filter(e => ['administrador', 'operador'].includes(e.papel));
  if (!permitidas.length) {
    statusOperacao.textContent = 'Esta conta ainda não tem acesso ao histórico operacional.';
    return;
  }

  seletor.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  CEPNavegacao.equipagem(seletor);
  CEPNavegacao.mostrar(seletor);
  document.getElementById('selecao').hidden = false;
  atualizarHistorico = () => carregar(geral, permitidas);
  seletor.addEventListener('change', () => {
    mensagemManutencao.textContent = '';
    atualizarHistorico();
  });
  return atualizarHistorico();
}).catch(error => { statusOperacao.textContent = error.message; });
