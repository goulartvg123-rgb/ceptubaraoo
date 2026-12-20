const el = id => document.getElementById(id);
const eq = el('equipagem');
const ano = el('ano');
const mes = el('mes');
const periodicidadePlano = el('periodicidade-plano');
const inicializarCobertura = el('inicializar-cobertura');
const arquivarExercicio = el('arquivar-exercicio');
const resultadoCobertura = el('resultado-cobertura');
const areaPlano = el('plano-dinamico');
let planoDinamico;
let emProjecao = false;
let registrosPlano = [];
let resultadosPlano;
let mensagemPlano;
const form = el('form-preventiva');
const painelRegistro = el('registro');
const ancoraRegistro = document.createComment('posição do formulário de manutenção');
painelRegistro.before(ancoraRegistro);
let registroNaMeta;
const procedimentos = el('procedimentos-preventiva');
const revisarRotina = el('revisar-rotina');
const seletorRevisao = el('rotina-anterior');
const resultadosIntervencao = el('resultados-intervencao-plano');
let rotinasCorrigiveis = [];
let revisaoAtiva;
let consultaProcedimentos = 0;
const statusPreventiva = el('status');
let dadosAno;
let idRegistro;
const meses = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });
for (let i = 0; i < 12; i++) mes.add(new Option(meses.format(new Date(Date.UTC(2000, i, 1))), String(i + 1).padStart(2, '0')));
const anoDoLink = new URL(location.href).searchParams.get('ano');
ano.value = /^\d{4}$/.test(anoDoLink) && Number(anoDoLink) >= 1900 && Number(anoDoLink) <= 2200
  ? anoDoLink : new Intl.DateTimeFormat('pt-BR', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date());
const periodicidades = { M: 'Mensal', T: 'Trimestral', S: 'Semestral', A: 'Anual' };
const rotulos = { meta: 'Meta de componente', agenda: 'Programação', bloqueio: 'Bloqueio de datas',
  execucao: 'Execução preventiva', ocorrencia: 'Abertura de ocorrência', rotina: 'Rotina do Plano Dinâmico' };

function tipoDaRotina() {
  const periodicidade = form.elements.p_periodicidade.value;
  if (revisaoAtiva?.periodicidade === periodicidade) return revisaoAtiva.tipo;
  return periodicidade === 'M' ? 'inspecao' : 'intervencao';
}

function campos() {
  const tipo = form.elements.p_tipo.value;
  revisarRotina.hidden = tipo !== 'rotina' || Boolean(registroNaMeta);
  resultadosIntervencao.hidden = resultadosIntervencao.disabled =
    tipo !== 'rotina' || tipoDaRotina() !== 'intervencao';
  form.elements.justificativa_correcao.required = Boolean(revisaoAtiva && tipo === 'rotina');
  form.elements.justificativa_correcao.disabled = !form.elements.justificativa_correcao.required;
  const mapa = {
    material: tipo !== 'bloqueio', data: tipo !== 'ocorrencia', fim: tipo === 'bloqueio',
    periodicidade: ['agenda', 'execucao', 'rotina'].includes(tipo), quantidade: ['meta', 'execucao', 'ocorrencia', 'rotina'].includes(tipo),
    texto: tipo !== 'meta',
  };
  for (const [nome, visivel] of Object.entries(mapa)) {
    el('campo-' + nome).hidden = !visivel;
    form.elements['p_' + nome].disabled = !visivel;
    form.elements['p_' + nome].required = visivel && !(tipo === 'rotina' && nome === 'texto');
  }
  form.elements.p_tipo.disabled = Boolean(registroNaMeta);
  if (registroNaMeta) {
    form.elements.p_material.disabled = true;
    form.elements.p_periodicidade.disabled = true;
  }
  el('campo-texto').querySelector('span').textContent = registroNaMeta
    ? 'Observações, incluindo peças alteradas'
    : 'Procedimento documentado, observação ou motivo';
  el('campo-data').querySelector('span').textContent = tipo === 'meta' ? 'Primeiro dia do mês da meta' : 'Data';
  form.elements.p_quantidade.min = tipo === 'meta' ? '0' : '1';
  form.querySelector('button').disabled = mapa.material && !form.elements.p_material.options.length;
  procedimentos.hidden = !mapa.periodicidade || !form.elements.p_material.value;
  el('campo-procedimento-utilizado').hidden = tipo !== 'rotina';
  form.elements.p_procedimento.disabled = tipo !== 'rotina';
  consultarProcedimentos();
}

async function consultarProcedimentos() {
  const consulta = ++consultaProcedimentos;
  const corpo = el('procedimentos-contexto');
  corpo.replaceChildren();
  const rotina = form.elements.p_tipo.value === 'rotina';
  const escolha = form.elements.p_procedimento;
  const selecionado = escolha.value;
  escolha.replaceChildren(new Option('Selecione o procedimento', ''));
  escolha.required = rotina;
  if (procedimentos.hidden || (!rotina && !procedimentos.open)) return;
  const parametros = { p_equipagem: eq.value, p_material: form.elements.p_material.value,
    p_periodicidade: form.elements.p_periodicidade.value };
  if (rotina) {
    parametros.p_data = form.elements.p_data.value;
    if (!parametros.p_data) {
      escolha.options[0].textContent = 'Informe a data de execução';
      return;
    }
  }
  corpo.textContent = 'Consultando procedimentos…';
  try {
    const itens = await CEP.rpc(rotina ? 'procedimentos_plano_na_data' : 'consultar_procedimentos_plano', parametros);
    if (consulta !== consultaProcedimentos) return;
    corpo.replaceChildren();
    if (rotina) {
      if (revisaoAtiva?.procedimento_id && parametros.p_material === revisaoAtiva.material_id &&
          parametros.p_periodicidade === revisaoAtiva.periodicidade && parametros.p_data === revisaoAtiva.data_execucao &&
          !itens.some(i => i.id === revisaoAtiva.procedimento_id)) {
        itens.unshift({ id: revisaoAtiva.procedimento_id, documento: revisaoAtiva.documento,
          revisao: revisaoAtiva.revisao, referencia: 'Versão registrada originalmente' });
      }
      escolha.required = itens.length > 0;
      escolha.replaceChildren(new Option(itens.length ? 'Selecione o procedimento' : 'Sem procedimento aplicável', ''),
        ...itens.map(i => new Option(i.documento + ' · Revisão ' + i.revisao + ' · ' + i.referencia, i.id)));
      if (itens.some(i => i.id === selecionado)) escolha.value = selecionado;
      else if (itens.some(i => i.id === revisaoAtiva?.procedimento_id)) escolha.value = revisaoAtiva.procedimento_id;
    }
    if (!itens.length) corpo.textContent = 'Nenhum procedimento ativo para este componente e periodicidade.';
    for (const item of itens) {
      const bloco = document.createElement('article');
      const titulo = document.createElement('h3');
      titulo.textContent = item.documento + ' · Revisão ' + item.revisao;
      const texto = document.createElement('p');
      texto.textContent = item.procedimento;
      if (!item.acervo_id) {
        bloco.append(titulo);
        corpo.append(bloco);
        continue;
      }
      const link = document.createElement('a');
      const url = new URL('./acervo.html', location.href);
      url.searchParams.set('equipagem', eq.value);
      url.searchParams.set('registro', item.acervo_id);
      link.href = url.href;
      link.textContent = 'Documento de origem — ' + item.referencia;
      bloco.append(titulo, texto);
      if (item.criterios) {
        const criterios = document.createElement('p');
        criterios.textContent = item.criterios;
        bloco.append(criterios);
      }
      bloco.append(link);
      corpo.append(bloco);
    }
  } catch (erro) {
    if (consulta === consultaProcedimentos) corpo.textContent = erro.status === 404
      ? 'Consulta documental indisponível neste ambiente.' : erro.message;
  }
}
procedimentos.addEventListener('toggle', consultarProcedimentos);
form.elements.p_material.addEventListener('change', consultarProcedimentos);
form.elements.p_periodicidade.addEventListener('change', campos);
form.elements.p_data.addEventListener('change', consultarProcedimentos);

async function carregarRotinasCorrigiveis() {
  const equipagem = eq.value;
  const exercicio = Number(ano.value);
  const estado = el('estado-revisao-rotina');
  estado.textContent = 'Consultando rotinas…';
  try {
    const itens = await CEP.rpc('listar_rotinas_corrigiveis_plano', { p_equipagem: equipagem, p_ano: exercicio });
    if (equipagem !== eq.value || exercicio !== Number(ano.value)) return;
    rotinasCorrigiveis = itens;
    seletorRevisao.replaceChildren(new Option('Novo lançamento', ''), ...itens.map(i =>
      new Option([i.data_execucao, i.codigo, periodicidades[i.periodicidade], i.quantidade].join(' · '), i.id)));
    estado.textContent = itens.length ? '' : 'Nenhuma rotina corrigível no exercício selecionado.';
  } catch (erro) {
    estado.textContent = erro.message;
  }
}
revisarRotina.addEventListener('toggle', () => { if (revisarRotina.open && !revisaoAtiva) carregarRotinasCorrigiveis(); });
seletorRevisao.addEventListener('change', () => {
  revisaoAtiva = rotinasCorrigiveis.find(i => i.id === seletorRevisao.value);
  idRegistro = undefined;
  form.elements.justificativa_correcao.value = '';
  if (revisaoAtiva) {
    const camposAnteriores = { p_material: 'material_id', p_periodicidade: 'periodicidade', p_data: 'data_execucao',
      p_quantidade: 'quantidade', p_texto: 'observacao', p_recuperadas: 'recuperadas', p_indicadas: 'indicadas',
      p_permanecem: 'permanecem', p_justificativa_resultado: 'justificativa_resultado' };
    for (const [destino, origem] of Object.entries(camposAnteriores)) {
      form.elements[destino].value = revisaoAtiva[origem] ?? (['recuperadas','indicadas','permanecem'].includes(origem) ? 0 : '');
    }
    form.elements.p_recuperacao_indisponivel.checked = Boolean(revisaoAtiva.recuperacao_indisponivel);
  }
  form.elements.p_foto_resultado.value = '';
  campos();
});

function tabela(titulo, colunas, linhas) {
  const secao = document.createElement('section');
  const heading = document.createElement('h2');
  heading.textContent = titulo;
  secao.append(heading);
  if (!linhas.length) {
    const vazio = document.createElement('p');
    vazio.textContent = 'Nenhum registro no período.';
    secao.append(vazio);
    return secao;
  }
  const scroll = document.createElement('div');
  scroll.className = 'table-scroll';
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const coluna of colunas) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = coluna;
    header.append(th);
  }
  const corpo = table.createTBody();
  for (const linha of linhas) {
    const tr = corpo.insertRow();
    linha.forEach(valor => {
      const celula = tr.insertCell();
      if (valor instanceof Node) celula.append(valor);
      else celula.textContent = valor ?? '—';
    });
  }
  scroll.append(table);
  secao.append(scroll);
  return secao;
}

function render() {
  if (!dadosAno) return;
  const { agenda, bloqueios, metas, execucoes } = dadosAno;
  const periodo = ano.value + '-' + mes.value;
  const selecionar = (linhas, chave) => linhas.filter(linha => !mes.value || linha[chave].startsWith(periodo));
  const data = v => v.split('-').reverse().join('/');
  const componente = r => r.codigo + ' · ' + r.nome;
  const bloqueiosVisiveis = bloqueios.filter(b => !mes.value || b.inicio.slice(0, 7) <= periodo && b.fim.slice(0, 7) >= periodo);
  gradeCalendario(agenda, execucoes, bloqueios, metas);
  renderPlanoDinamico();
  el('agenda-preventiva').replaceChildren(tabela('Atividades programadas por data', ['Data', 'Componente', 'Periodicidade', 'Procedimento'],
    selecionar(agenda, 'data').map(r => [data(r.data), componente(r), periodicidades[r.periodicidade], r.procedimento])));
  el('bloqueios').replaceChildren(tabela('Bloqueios', ['Início', 'Fim', 'Motivo'],
    bloqueiosVisiveis.map(r => [data(r.inicio), data(r.fim), r.motivo])));
  el('metas').replaceChildren(tabela('Metas da agenda preventiva', ['Mês', 'Componente', 'Meta', 'Realizado', 'Cumprido', 'Saldo'],
    selecionar(metas, 'mes').map(r => [r.mes.slice(0, 7), componente(r), r.meta, r.realizado, r.cumprido, r.saldo])));
  const nomesPlano = new Map(planoDinamico?.map(c => [c.id, componente(c)]));
  el('execucoes').replaceChildren(tabela('Execuções do Plano Dinâmico · ' + periodicidades[periodicidadePlano.value],
    ['Data', 'Componente', 'Quantidade'], selecionar(registrosPlano, 'dataExecucao').map(r =>
      [data(r.dataExecucao), nomesPlano.get(r.componente), r.quantidade])),
  tabela('Execuções da agenda preventiva', ['Data', 'Componente', 'Periodicidade', 'Quantidade', 'Observação'],
    selecionar(execucoes, 'data').map(r => [data(r.data), componente(r), periodicidades[r.periodicidade], r.quantidade, r.observacao])));
  if (resultadosPlano && planoDinamico) {
    const totais = new Map();
    for (const resultado of selecionar(resultadosPlano, 'dataExecucao')) {
      const total = totais.get(resultado.componente) ?? { submetidas: 0, recuperadas: 0 };
      total.submetidas += resultado.submetidas;
      total.recuperadas += resultado.recuperadas;
      totais.set(resultado.componente, total);
    }
    const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
    const indiceMes = mes.value ? Number(mes.value) - 1 : undefined;
    el('execucoes').prepend(tabela('Cumprimento e recuperação por componente',
      ['Componente', 'Meta ou cota', 'Executado', 'Cumprimento', 'Intervenções com resultado', 'Recuperadas', 'Recuperação'],
      planoDinamico.map(c => {
        const selecionado = indiceMes === undefined ? null : c.meses[indiceMes];
        const meta = selecionado ? selecionado.cota : c.meta;
        const executado = selecionado ? selecionado.executado : c.executado;
        const total = totais.get(c.id);
        return [componente(c), meta, executado, meta > 0 ? percent.format(Math.min(1, executado / meta)) : null,
          total?.submetidas, total?.recuperadas, total?.submetidas ? percent.format(total.recuperadas / total.submetidas) : null];
      })));
  }
  mostrarAba();
}

function mostrarAba() {
  const paineis = ['calendario', 'metas', 'bloqueios', 'execucoes', 'registro'];
  const hash = location.hash.slice(1);
  const atual = paineis.includes(hash) ? hash : 'calendario';
  if (atual !== 'metas' && atual !== 'calendario' && registroNaMeta) fecharRegistroNaMeta();
  if (atual === 'metas') el('metas').prepend(areaPlano);
  else el('calendario').insertBefore(areaPlano, el('agenda-preventiva'));
  if (registroNaMeta) areaPlano.before(painelRegistro);
  else ancoraRegistro.after(painelRegistro);
  for (const id of paineis) el(id).hidden = !dadosAno || id !== atual;
  if (registroNaMeta && dadosAno) painelRegistro.hidden = false;
  el('grade-preventiva').hidden = !dadosAno || atual !== 'calendario';
  el('abas-preventiva').hidden = !dadosAno;
  for (const link of el('abas-preventiva').querySelectorAll('a[href^="#"]')) {
    if (link.hash === '#' + atual) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  if (dadosAno) {
    const corretiva = new URL('./operacao.html#gestao-manutencao', location.href);
    corretiva.searchParams.set('equipagem', eq.value);
    el('aba-corretiva').href = corretiva.href;
  }
}
window.addEventListener('hashchange', mostrarAba);

function fecharRegistroNaMeta() {
  if (!registroNaMeta) return;
  registroNaMeta = undefined;
  idRegistro = undefined;
  form.reset();
  form.elements.p_data.removeAttribute('min');
  form.elements.p_data.removeAttribute('max');
  el('registro-na-meta').hidden = true;
  el('resultado-preventiva').textContent = '';
  campos();
}

el('fechar-registro-meta').addEventListener('click', () => {
  const botao = registroNaMeta?.botao;
  fecharRegistroNaMeta();
  mostrarAba();
  botao?.focus();
});

function atualizarContextoRegistro(componente, cota, saldo, botao) {
  registroNaMeta.botao = botao;
  el('contexto-registro-meta').textContent = componente.codigo + ' · ' + componente.nome + ' · ' +
    (cota === null ? 'Sem cota definida neste mês' : 'Cota do mês: ' + cota + ' · Saldo: ' + saldo);
}

function abrirRegistroNaMeta(componente, cota, saldo, hoje, botao) {
  if (registroNaMeta?.componente === componente.id) {
    form.elements.p_quantidade.focus();
    return;
  }
  fecharRegistroNaMeta();
  const { p_tipo, p_material, p_periodicidade, p_data, p_quantidade } = form.elements;
  idRegistro = undefined;
  revisaoAtiva = undefined;
  seletorRevisao.value = '';
  revisarRotina.open = false;
  form.reset();
  p_tipo.value = 'rotina';
  p_material.value = componente.id;
  p_periodicidade.value = periodicidadePlano.value;
  const periodo = ano.value + '-' + mes.value;
  p_data.min = periodo + '-01';
  const ultimoDia = new Date(Date.UTC(Number(ano.value), Number(mes.value), 0)).getUTCDate();
  p_data.max = hoje.startsWith(periodo + '-') ? hoje : periodo + '-' + ultimoDia;
  p_data.value = hoje.startsWith(periodo + '-') ? hoje : '';
  registroNaMeta = { componente: componente.id };
  atualizarContextoRegistro(componente, cota, saldo, botao);
  el('registro-na-meta').hidden = false;
  el('resultado-preventiva').textContent = '';
  campos();
  mostrarAba();
  (p_data.value ? p_quantidade : p_data).focus();
}

function previsaoMensal(numeroMes) {
  if (!planoDinamico) return '';
  const cotas = planoDinamico.map(c => c.meses[numeroMes - 1].cota).filter(cota => cota !== null);
  const periodicidade = periodicidades[periodicidadePlano.value];
  if (!cotas.length) return 'Plano ' + periodicidade + ': sem cotas definidas';
  const total = cotas.reduce((soma, cota) => soma + cota, 0);
  const componentes = cotas.filter(cota => cota > 0).length;
  return (emProjecao ? 'Projeção ' : 'Plano ') + periodicidade + ': ' + total.toLocaleString('pt-BR') + ' un. previstas em ' +
    componentes + (componentes === 1 ? ' componente' : ' componentes');
}

function graficoMetas() {
  const { criar } = CEPVisual;
  const mensal = Boolean(mes.value);
  const indice = Number(mes.value) - 1;
  const rotulos = Array.from(mes.options).slice(1);
  const linhas = mensal
    ? planoDinamico.map(c => ({ nome: c.codigo + ' · ' + c.nome,
      cota: c.meses[indice].cota, executado: c.meses[indice].executado,
      saldo: c.meses[indice].cota === null ? null : Math.max(0, c.meses[indice].cota - c.meses[indice].executado) }))
    : rotulos.map((opcao, i) => {
      const registros = planoDinamico.map(c => c.meses[i]);
      const definidas = registros.filter(r => r.cota !== null);
      return { nome: opcao.textContent, cota: definidas.length ? definidas.reduce((total, r) => total + r.cota, 0) : null,
        executado: registros.reduce((total, r) => total + r.executado, 0),
        saldo: definidas.reduce((total, r) => total + Math.max(0, r.cota - r.executado), 0) };
    });
  const maximo = Math.max(1, ...linhas.map(linha => Math.max(linha.cota ?? 0, linha.executado)));
  const grafico = criar(mensal ? 'details' : 'section', 'grafico-manutencao');
  grafico.append(criar(mensal ? 'summary' : 'h2', '', mensal ? 'Metas e execução por componente' : 'Metas e execução por mês'));
  const legenda = criar('p', 'sub', emProjecao ? 'Verde: cota projetada pela carga oficial atual.' :
    'Verde: cota vigente após os recálculos. Azul: execução registrada. O saldo respeita a cota de cada componente.');
  const lista = criar('ul');
  const formato = new Intl.NumberFormat('pt-BR');
  for (const { nome, cota, executado, saldo } of linhas) {
    const linha = criar('li');
    const valores = cota === null ? 'Sem cota definida · Executado ' + formato.format(executado) :
      'Cota ' + formato.format(cota) + ' · Executado ' + formato.format(executado) +
      (emProjecao ? '' : ' · Saldo ' + formato.format(saldo));
    const barras = criar('div', 'grafico-manutencao-barras');
    barras.setAttribute('aria-hidden', 'true');
    for (const [classe, valor] of [['cota', cota ?? 0], ['execucao', executado]]) {
      const barra = criar('progress', classe);
      barra.max = maximo;
      barra.value = valor;
      barras.append(barra);
    }
    linha.append(criar('strong', '', nome), barras, criar('small', '', valores));
    lista.append(linha);
  }
  grafico.append(legenda, lista);
  return grafico;
}

function gradeCalendario(agenda, execucoes, bloqueios, metas) {
  const { criar } = CEPVisual;
  const grade = el('grade-preventiva');
  const year = Number(ano.value);
  const texto = criar('h2','','Calendário de manutenção');
  grade.replaceChildren(texto);
  if (emProjecao) grade.append(criar('p','sub','Prévia pela carga oficial atual. O administrador da equipagem confirma o arquivamento do exercício anterior para abrir as cotas oficiais.'));
  else if (periodicidadePlano.value === 'M' && planoDinamico?.some(c => c.meta !== null && c.mesInicio > 1)) {
    grade.append(criar('p','sub','Para componentes cuja carga foi cadastrada durante o ano, a distribuição começa no mês do cadastro. Os meses encerrados mantêm suas cotas históricas.'));
  }
  if (!mes.value) {
    const mesesAno = criar('div','calendario-anual');
    for (const opcao of [...mes.options].slice(1)) {
      const prefixo = ano.value + '-' + opcao.value;
      const pendentes = metas.filter(m=>m.mes.startsWith(prefixo) && m.saldo>0).length;
      const programadas = agenda.filter(r=>r.data.startsWith(prefixo)).length;
      const feitas = execucoes.filter(r=>r.data.startsWith(prefixo)).length;
      const rotinas = registrosPlano.filter(r => r.dataExecucao.startsWith(prefixo)).length;
      const b = criar('button','btn alt',opcao.textContent);
      b.type = 'button';
      const previsao = previsaoMensal(Number(opcao.value));
      if (previsao) b.append(criar('small','',previsao));
      b.append(criar('small','',programadas+' com data marcada · '+feitas+' execuções registradas'+(rotinas?' · '+rotinas+' rotinas do plano':'')+(pendentes?' · '+pendentes+' metas pendentes':'')));
      b.addEventListener('click',() => { mes.value=opcao.value; render(); });
      mesesAno.append(b);
    }
    grade.append(mesesAno);
    if (planoDinamico?.length) grade.append(graficoMetas());
    return;
  }
  const month = Number(mes.value);
  const previsao = previsaoMensal(month);
  if (previsao) {
    grade.append(criar('p','',previsao), criar('p','sub','As cotas do plano são mensais. A grade diária mostra atividades com data marcada e execuções registradas.'));
  }
  const dias = criar('div','calendar');
  const primeiro = new Date(Date.UTC(year,month-1,1)).getUTCDay();
  const total = new Date(Date.UTC(year,month,0)).getUTCDate();
  for (const letra of ['D','S','T','Q','Q','S','S']) dias.append(criar('span','',letra));
  for (let i=0;i<primeiro;i++) dias.append(criar('span'));
  const descricao = criar('p','sub','Selecione um dia para consultar as atividades.');
  descricao.setAttribute('aria-live','polite');
  for (let dia=1;dia<=total;dia++) {
    const iso = ano.value+'-'+mes.value+'-'+String(dia).padStart(2,'0');
    const previstos = agenda.filter(r=>r.data===iso);
    const realizados = execucoes.filter(r=>r.data===iso);
    const rotinas = registrosPlano.filter(r => r.dataExecucao === iso).length;
    const impedimentos = bloqueios.filter(b=>b.inicio<=iso && b.fim>=iso);
    const rotulosDia = [previstos.length+' com data marcada',realizados.length+' realizadas',impedimentos.length+' bloqueios'];
    if (rotinas) rotulosDia.push(rotinas + ' rotinas do plano');
    const b = criar('button',impedimentos.length?'dia-bloqueado':realizados.length || rotinas?'dia-realizado':previstos.length?'event':'',String(dia));
    b.type='button';
    b.setAttribute('aria-label','Dia '+dia+' · '+rotulosDia.join(' · '));
    b.setAttribute('aria-pressed','false');
    b.addEventListener('click',() => {
      dias.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      b.setAttribute('aria-pressed','true');
      descricao.textContent = 'Dia '+dia+' · '+rotulosDia.join(' · ')+'. Consulte os registros nas tabelas abaixo.';
    });
    dias.append(b);
  }
  grade.append(dias,descricao);
  if (planoDinamico?.length) grade.append(graficoMetas());
}

function renderPlanoDinamico() {
  const area = areaPlano;
  if (!planoDinamico) {
    area.textContent = mensagemPlano ?? '';
    return;
  }
  const titulo = (emProjecao ? 'Prévia do Plano Dinâmico · ' : 'Plano Dinâmico · ') + periodicidades[periodicidadePlano.value];
  const nome = c => c.codigo + ' · ' + c.nome;
  const estado = { nao_configurada: 'Não configurada', sem_demanda: 'Sem demanda', em_execucao: 'Em execução', concluida: 'Concluída' };
  const indice = Number(mes.value) - 1;
  if (mes.value) {
    const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const podeRegistrar = !emProjecao && ano.value + '-' + mes.value <= hoje.slice(0, 7);
    const materiaisAtivos = new Set(Array.from(form.elements.p_material.options, opcao => opcao.value));
    const colunas = ['Componente', 'Cota', 'Executado', 'Saldo', 'Excedente', 'Situação'];
    if (podeRegistrar) colunas.push('Registro');
    area.replaceChildren(tabela(titulo, colunas,
      planoDinamico.map(c => {
        const m = c.meses[indice];
        const saldo = m.cota === null ? null : Math.max(0, m.cota - m.executado);
        const excedente = m.cota === null ? null : Math.max(0, m.executado - m.cota);
        const linha = [nome(c), m.cota, m.executado, saldo, excedente,
          emProjecao && c.meta !== null ? 'Projeção' : c.semArquivo ? 'Cotas não arquivadas' : m.encerrado ? 'Mês encerrado' : estado[c.estado]];
        if (podeRegistrar) {
          const botao = materiaisAtivos.has(c.id) ? document.createElement('button') : null;
          if (botao) {
            botao.type = 'button';
            botao.textContent = 'Registrar';
            botao.setAttribute('aria-label', 'Registrar manutenção de ' + nome(c));
            botao.addEventListener('click', () => abrirRegistroNaMeta(c, m.cota, saldo, hoje, botao));
            if (registroNaMeta?.componente === c.id) atualizarContextoRegistro(c, m.cota, saldo, botao);
          }
          linha.push(botao);
        }
        return linha;
      })));
    return;
  }
  area.replaceChildren(tabela(titulo, ['Componente', 'Meta anual', 'Executado', 'Saldo', 'Situação',
    ...Array.from(mes.options).slice(1).map(opcao => opcao.textContent)],
  planoDinamico.map(c => [nome(c), c.meta, c.executado, c.saldo, emProjecao && c.meta !== null ? 'Projeção' : estado[c.estado],
    ...c.meses.map(m => (m.cota ?? '—') + ' / ' + m.executado)])));
  const arquivados = planoDinamico.filter(c => c.fechamento);
  if (arquivados.length) {
    area.append(tabela('Histórico do fechamento anual', ['Componente', 'Meta', 'Executado no fechamento', 'Déficit', 'Excedente'],
      arquivados.map(c => [nome(c), c.meta, c.fechamento.executado, c.fechamento.deficit, c.fechamento.excedente])));
  }
  const legenda = document.createElement('p');
  legenda.textContent = 'Em cada mês, a primeira quantidade é a cota e a segunda é a execução.';
  area.prepend(legenda);
}

async function carregarPlanoDinamico() {
  planoDinamico = null;
  emProjecao = false;
  registrosPlano = [];
  resultadosPlano = undefined;
  mensagemPlano = 'Consultando o Plano Dinâmico…';
  inicializarCobertura.hidden = true;
  arquivarExercicio.hidden = true;
  renderPlanoDinamico();
  const equipagem = eq.value;
  const exercicio = Number(ano.value);
  const periodicidade = periodicidadePlano.value;
  const atual = () => eq.value === equipagem && Number(ano.value) === exercicio && periodicidadePlano.value === periodicidade;
  try {
    const [motor, dados] = await Promise.all([
      import('./manutencao/calendario.mjs'),
      CEP.rpc('consultar_calendario_plano_dinamico', { p_equipagem: equipagem, p_ano: exercicio, p_periodicidade: periodicidade }),
    ]);
    if (!atual()) return;
    const anoCorrente = Number(new Intl.DateTimeFormat('pt-BR', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date()));
    let dadosCalendario = dados;
    if (periodicidade === 'M' && exercicio === anoCorrente + 1 && dados.mesesEncerrados === 0 &&
        dados.componentes.length && dados.componentes.every(c => c.meta === null) && !dados.lancamentos.length) {
      const { materiais } = await CEP.rpc('consultar_material_carga', { p_equipagem: equipagem });
      if (!atual()) return;
      const cargas = new Map(materiais.filter(m => Number.isSafeInteger(m.carga) && m.carga > 0).map(m => [m.id, m.carga]));
      if (dados.componentes.some(c => cargas.has(c.id))) {
        dadosCalendario = {
          ...dados,
          componentes: dados.componentes.map(c => cargas.has(c.id) ? { ...c, meta: cargas.get(c.id), mesInicio: 1 } : c),
        };
      }
    }
    planoDinamico = motor.apurarCalendario(dadosCalendario, equipagem, periodicidade, exercicio);
    emProjecao = dadosCalendario !== dados;
    registrosPlano = dados.lancamentos;
    resultadosPlano = dados.resultados;
    inicializarCobertura.hidden = !dados.podeInicializar || !planoDinamico.some(c => c.meta === null);
    arquivarExercicio.hidden = !dadosAno?.administracao || dados.mesesEncerrados !== 12 ||
      !planoDinamico.some(c => c.meta !== null && !c.fechamento);
  } catch (erro) {
    if (!atual()) return;
    mensagemPlano = erro.status === 404 ? 'Plano Dinâmico indisponível neste ambiente.' : erro.message;
  }
  render();
}

inicializarCobertura.addEventListener('click', async () => {
  const equipagem = eq.value;
  const exercicio = Number(ano.value);
  if (!window.confirm('Gerar as metas iniciais de inspeção para os componentes com carga oficial?')) return;
  inicializarCobertura.disabled = true;
  resultadoCobertura.textContent = 'Gerando metas…';
  try {
    const criadas = await CEP.rpc('inicializar_cobertura_plano_dinamico', { p_equipagem: equipagem, p_ano: exercicio });
    if (eq.value !== equipagem || Number(ano.value) !== exercicio || periodicidadePlano.value !== 'M') return;
    resultadoCobertura.textContent = criadas ? 'Metas iniciais geradas: ' + criadas + '.' : 'Nenhuma nova meta gerada.';
    await carregarPlanoDinamico();
  } catch (erro) {
    if (eq.value === equipagem && Number(ano.value) === exercicio) resultadoCobertura.textContent = erro.message;
  } finally {
    inicializarCobertura.disabled = false;
  }
});

arquivarExercicio.addEventListener('click', async () => {
  const equipagem = eq.value;
  const exercicio = Number(ano.value);
  if (!window.confirm('Arquivar o exercício ' + exercicio + ' desta equipagem e abrir a cobertura de ' +
      (exercicio + 1) + ' pela carga oficial? As execuções e os saldos do ano encerrado ficam no histórico.')) return;
  arquivarExercicio.disabled = true;
  try {
    const resultado = await CEP.rpc('arquivar_exercicio_plano_dinamico', { p_equipagem: equipagem, p_exercicio: exercicio });
    if (eq.value !== equipagem || Number(ano.value) !== exercicio) return;
    resultadoCobertura.textContent = resultado.metasArquivadas
      ? 'Metas arquivadas: ' + resultado.metasArquivadas + '. Novas metas mensais: ' + resultado.metasIniciadas + '.'
      : 'Nenhuma meta pendente de arquivamento neste exercício.';
    await carregarPlanoDinamico();
  } catch (erro) {
    if (eq.value === equipagem && Number(ano.value) === exercicio) resultadoCobertura.textContent = erro.message;
  } finally {
    arquivarExercicio.disabled = false;
  }
});

async function carregar() {
  if (!ano.checkValidity() || !ano.value) return;
  eq.disabled = ano.disabled = true;
  resultadoCobertura.textContent = '';
  inicializarCobertura.hidden = true;
  arquivarExercicio.hidden = true;
  planoDinamico = null;
  registrosPlano = [];
  resultadosPlano = undefined;
  mensagemPlano = undefined;
  statusPreventiva.textContent = 'Consultando a programação…';
  try {
    dadosAno = await CEP.rpc('consultar_preventiva', { p_equipagem: eq.value, p_ano: Number(ano.value) });
    const tipos = dadosAno.administracao ? Object.keys(rotulos) : ['execucao', 'ocorrencia', 'rotina'];
    const anterior = form.elements.p_tipo.value;
    form.elements.p_tipo.replaceChildren(...tipos.map(tipo => new Option(rotulos[tipo], tipo)));
    if (tipos.includes(anterior)) form.elements.p_tipo.value = anterior;
    form.elements.p_material.replaceChildren(...dadosAno.materiais.map(m => new Option(m.codigo + ' · ' + m.nome, m.id)));
    campos();
    render();
    void carregarPlanoDinamico();
    statusPreventiva.textContent = ['agenda', 'metas', 'bloqueios', 'execucoes'].every(tipo => !dadosAno[tipo].length)
      ? 'O banco ativo não tem registros de manutenção para esta equipagem em ' + ano.value + '.' : '';
  } catch (error) {
    dadosAno = null;
    mostrarAba();
    statusPreventiva.textContent = error.message;
  } finally {
    eq.disabled = ano.disabled = false;
  }
}

form.elements.p_tipo.addEventListener('change', campos);
form.addEventListener('input', () => { idRegistro = undefined; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const dados = new FormData(form);
  const registroEnviado = registroNaMeta;
  if (registroEnviado) {
    for (const nome of ['p_tipo', 'p_material', 'p_periodicidade']) dados.set(nome, form.elements[nome].value);
  }
  const botao = event.submitter;
  botao.disabled = true;
  const resultado = el('resultado-preventiva');
  try {
    idRegistro ??= crypto.randomUUID();
    if (dados.get('p_tipo') === 'rotina') {
      const dadosRotina = {
        p_equipagem: eq.value, p_id: idRegistro, p_material: dados.get('p_material'),
        p_periodicidade: dados.get('p_periodicidade'), p_tipo: tipoDaRotina(),
        p_data: dados.get('p_data'), p_quantidade: Number(dados.get('p_quantidade')),
        p_procedimento: dados.get('p_procedimento') || null, p_observacao: dados.get('p_texto') || null,
        p_anterior: revisaoAtiva?.id ?? null, p_justificativa: dados.get('justificativa_correcao') || null,
      };
      if (dadosRotina.p_tipo === 'intervencao') {
        delete dadosRotina.p_tipo;
        const foto = dados.get('p_foto_resultado');
        if (foto?.size > 2097152) throw new Error('Selecione foto JPEG ou PNG de até 2 MiB.');
        await CEP.rpc('registrar_intervencao_plano_dinamico', {
          ...dadosRotina, p_recuperadas: Number(dados.get('p_recuperadas')),
          p_permanecem: Number(dados.get('p_permanecem')), p_indicadas: Number(dados.get('p_indicadas')),
          p_recuperacao_indisponivel: dados.has('p_recuperacao_indisponivel'),
          p_justificativa_resultado: dados.get('p_justificativa_resultado') || null,
          p_foto_tipo: foto?.size ? foto.type : null, p_foto_base64: foto?.size ? await CEP.arquivoBase64(foto) : null,
        });
      } else await CEP.rpc('registrar_rotina_com_procedimento', dadosRotina);
      revisaoAtiva = undefined;
      seletorRevisao.value = '';
      form.elements.p_foto_resultado.value = '';
      if (revisarRotina.open) void carregarRotinasCorrigiveis();
    } else await CEP.rpc('registrar_preventiva', {
      p_equipagem: eq.value, p_id: idRegistro, p_tipo: dados.get('p_tipo'),
      p_material: dados.get('p_material') || null, p_data: dados.get('p_data') || null, p_fim: dados.get('p_fim') || null,
      p_periodicidade: dados.get('p_periodicidade'), p_quantidade: dados.has('p_quantidade') ? Number(dados.get('p_quantidade')) : null,
      p_texto: dados.get('p_texto'),
    });
    idRegistro = undefined;
    resultado.textContent = 'Registro de manutenção salvo.';
    if (registroEnviado && registroNaMeta === registroEnviado) {
      form.elements.p_quantidade.value = '';
      form.elements.p_texto.value = '';
      form.elements.p_recuperadas.value = '0';
      form.elements.p_permanecem.value = '0';
      form.elements.p_indicadas.value = '0';
      form.elements.p_recuperacao_indisponivel.checked = false;
      form.elements.p_justificativa_resultado.value = '';
    }
    await carregar();
  } catch (error) {
    resultado.textContent = error.message;
  } finally {
    campos();
  }
});
eq.addEventListener('change', () => {
  fecharRegistroNaMeta();
  idRegistro = undefined;
  revisaoAtiva = undefined;
  seletorRevisao.value = '';
  revisarRotina.open = false;
  form.reset();
  el('resultado-preventiva').textContent = '';
  carregar();
});
ano.addEventListener('change', () => {
  if (!ano.value || !ano.checkValidity()) return;
  fecharRegistroNaMeta();
  revisaoAtiva = undefined;
  seletorRevisao.value = '';
  revisarRotina.open = false;
  const url = new URL(location.href);
  url.searchParams.set('ano', ano.value);
  history.replaceState(null, '', url);
  carregar();
});
mes.addEventListener('change', () => {
  fecharRegistroNaMeta();
  render();
});
periodicidadePlano.addEventListener('change', () => {
  fecharRegistroNaMeta();
  resultadoCobertura.textContent = '';
  carregarPlanoDinamico();
});

CEP.rpc('contexto_equipagens').then(({ geral, equipagens }) => {
  CEPVisual.contexto({ geral, equipagens });
  const permitidas = equipagens.filter(e => ['administrador', 'operador'].includes(e.papel));
  if (!permitidas.length) {
    statusPreventiva.textContent = 'Esta conta não tem acesso à manutenção.';
    return;
  }
  eq.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  CEPNavegacao.equipagem(eq);
  CEPNavegacao.mostrar(eq);
  el('filtros').hidden = false;
  return carregar();
}).catch(error => { statusPreventiva.textContent = error.message; });
