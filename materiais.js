const el = id => document.getElementById(id);
const seletor = el('equipagem');
const statusMateriais = el('status');
const data = valor => valor ? new Date(valor).toLocaleString('pt-BR') : '—';
const formatar = new Intl.NumberFormat('pt-BR');
const formConferencia = el('form-conferencia');
const resultadoConferencia = el('resultado-conferencia');
const seletorConferencia = el('conferencia');
let idConferencia;
let administrativas = new Set();
let linhasFiltraveis = [];
const buscaMaterial = el('buscar-material');
const filtroModelo = el('filtrar-modelo');
const filtroCondicao = el('filtrar-condicao');

function filtrarMateriais() {
  const busca = buscaMaterial.value.toLocaleLowerCase('pt-BR').trim();
  let visiveis = 0;
  for (const { linha, material, condicoes } of linhasFiltraveis) {
    const texto = (material.codigo+' '+material.nome).toLocaleLowerCase('pt-BR');
    const saldo = filtroCondicao.value==='apto' ? material.apto : condicoes[filtroCondicao.value];
    linha.hidden = !texto.includes(busca) || !!filtroModelo.value && material.modelo!==filtroModelo.value
      || !!filtroCondicao.value && !(saldo>0);
    if (!linha.hidden) visiveis++;
  }
  el('status-filtro-material').textContent = linhasFiltraveis.length && !visiveis ? 'Nenhum material corresponde aos filtros.' : '';
}
for (const campo of [buscaMaterial,filtroModelo,filtroCondicao]) campo.addEventListener('input',filtrarMateriais);
const selecaoMaterial = el('lancamento-material').elements.p_material;
const estadosSaldo = ['cautelado', 'avaliacao', 'manutencao', 'inservivel', 'perdido'];

function vincularCarga(form, rpc, numeros, mensagem) {
  let id;
  form.addEventListener('input', () => { id = undefined; });
  seletor.addEventListener('change', () => {
    id = undefined;
    form.reset();
    el('resultado-carga').textContent = '';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const dados = Object.fromEntries(new FormData(form));
    for (const nome of numeros) dados[nome] = Number(dados[nome]);
    const campos = [...form.elements, seletor];
    campos.forEach(campo => { campo.disabled = true; });
    try {
      id ??= crypto.randomUUID();
      await CEP.rpc(rpc, { p_equipagem: seletor.value, p_id: id, ...dados });
      id = undefined;
      form.reset();
      el('resultado-carga').textContent = mensagem;
      await consultar();
    } catch (error) {
      el('resultado-carga').textContent = error.message;
    } finally {
      campos.forEach(campo => { campo.disabled = false; });
    }
  });
}
vincularCarga(el('cadastro-material'), 'cadastrar_material', ['p_carga','p_aptos'], 'Material cadastrado.');
vincularCarga(el('lancamento-material'), 'lancar_material', ['p_quantidade'], 'Alteração registrada.');

function carregarContagens(materiais) {
  const contaveis = materiais.filter(m => m.id && m.carga != null);
  el('contagens').replaceChildren(...contaveis.map(m => {
    const rotulo = document.createElement('label');
    rotulo.append([m.codigo, m.nome, m.modelo].filter(Boolean).join(' · ') + ' ');
    const campo = document.createElement('input');
    campo.type = 'number';
    campo.min = '0';
    campo.max = '2147483647';
    campo.step = '1';
    campo.name = m.id;
    rotulo.append(campo);
    return rotulo;
  }));
  el('tipo-conferencia').options[1].disabled = contaveis.length !== materiais.length;
  el('tipo-conferencia').value = 'parcial';
  formConferencia.hidden = !contaveis.length;
}


function preencher(id, linhas, colunas, mensagem) {
  const corpo = el(id);
  if (!linhas.length) {
    const celula = document.createElement('td');
    celula.colSpan = colunas;
    celula.textContent = mensagem;
    const linha = document.createElement('tr');
    linha.append(celula);
    corpo.replaceChildren(linha);
    return;
  }
  corpo.replaceChildren(...linhas.map(valores => {
    const linha = document.createElement('tr');
    for (const valor of valores) {
      const celula = document.createElement('td');
      celula.textContent = typeof valor === 'number' ? formatar.format(valor) : valor ?? '—';
      linha.append(celula);
    }
    return linha;
  }));
}

async function consultar() {
  seletor.disabled = true;
  el('saldos').hidden = true;
  el('detalhe-conferencia').hidden = true;
  statusMateriais.textContent = 'Consultando saldos e conferências…';
  try {
    const { materiais, conferencias, condicoes = {} } = await CEP.rpc('consultar_material_carga', { p_equipagem: seletor.value });
    el('aviso-presumido').hidden = !materiais.some(m => m.saldo_inicial_presumido);
    preencher('materiais', materiais.map(m => [m.codigo, m.saldo_inicial_presumido
      ? m.nome + (m.ultima_conferencia ? ' · Origem presumida · conferência registrada' : ' · Apto presumido · conferência pendente')
      : m.nome, m.modelo, m.carga, m.fisico, m.apto,
      ...estadosSaldo.map(estado => condicoes[m.id]?.[estado] ?? 0)]), 11, 'Nenhum material ativo.');
    const modeloAnterior = filtroModelo.value;
    const modelos = [...new Set(materiais.map(m=>m.modelo).filter(Boolean))].sort();
    filtroModelo.replaceChildren(new Option('Todos',''),...modelos.map(m=>new Option(m,m)));
    if (modelos.includes(modeloAnterior)) filtroModelo.value = modeloAnterior;
    linhasFiltraveis = materiais.map((material,i)=>({ material, linha:el('materiais').rows[i], condicoes:condicoes[material.id] || {} }));
    filtrarMateriais();
    preencher('conferencias', conferencias.map(c => [c.tipo, c.estado, data(c.criado_em), data(c.finalizado_em)]), 4, 'Nenhuma conferência registrada.');
    const materialSolicitado = new URL(location.href).searchParams.get('material');
    if (materialSolicitado) {
      const indice = materiais.findIndex(m => m.id === materialSolicitado);
      const linha = el('materiais').rows[indice];
      if (linha) {
        linha.classList.add('material-identificado');
        linha.tabIndex = -1;
        linha.focus();
      }
    }
    carregarContagens(materiais);
    selecaoMaterial.replaceChildren(...materiais.map(m => new Option(m.codigo + ' · ' + m.nome, m.id)));
    el('gestao-carga').hidden = !administrativas.has(seletor.value);
    el('sessao-lancamento').hidden = !materiais.length;
    seletorConferencia.replaceChildren(new Option('Selecione uma conferência', ''), ...conferencias.map(c =>
      new Option([data(c.criado_em), c.tipo, c.estado].join(' · '), c.id)
    ));
    el('escolher-conferencia').hidden = !conferencias.length;
    const atalho = new URL(location.href).searchParams.get('conferencia');
    if (conferencias.some(c=>c.id===atalho)) {
      seletorConferencia.value = atalho;
      seletorConferencia.dispatchEvent(new Event('change'));
    }
    el('saldos').hidden = false;
    statusMateriais.textContent = '';
  } catch (error) {
    statusMateriais.textContent = error.message;
  } finally {
    seletor.disabled = false;
  }
}

seletor.addEventListener('change', () => {
  idConferencia = undefined;
  resultadoConferencia.textContent = '';
  consultar();
});

formConferencia.addEventListener('input', () => { idConferencia = undefined; });
formConferencia.addEventListener('submit', async event => {
  event.preventDefault();
  const itens = [...new FormData(formConferencia)]
    .filter(([, valor]) => valor !== '')
    .map(([material_id, valor]) => ({ material_id, contada: Number(valor) }));
  if (!itens.length) {
    resultadoConferencia.textContent = 'Informe pelo menos uma contagem.';
    return;
  }
  const campos = [...formConferencia.elements];
  seletor.disabled = true;
  campos.forEach(campo => { campo.disabled = true; });
  resultadoConferencia.textContent = 'Registrando conferência…';
  try {
    idConferencia ??= crypto.randomUUID();
    await CEP.rpc('registrar_conferencia_fisica', {
      p_equipagem: seletor.value, p_id: idConferencia,
      p_tipo: el('tipo-conferencia').value, p_itens: itens,
    });
    idConferencia = undefined;
    resultadoConferencia.textContent = 'Conferência registrada.';
    await consultar();
  } catch (error) {
    resultadoConferencia.textContent = error.message;
  } finally {
    campos.forEach(campo => { campo.disabled = false; });
    seletor.disabled = false;
  }
});

seletorConferencia.addEventListener('change', async () => {
  const id = seletorConferencia.value;
  const equipagem = seletor.value;
  const status = el('status-detalhe');
  el('detalhe-conferencia').hidden = !id;
  if (!id) return;
  el('itens-conferencia').replaceChildren();
  status.textContent = 'Consultando materiais conferidos…';
  try {
    const itens = await CEP.rpc('detalhar_conferencia', { p_equipagem: equipagem, p_id: id });
    if (seletor.value !== equipagem || seletorConferencia.value !== id) return;
    preencher('itens-conferencia', itens.map(i => [i.codigo, i.nome, i.modelo, i.esperada, i.contada, i.divergencia]),
      6, 'Nenhum item registrado para esta conferência.');
    status.textContent = '';
  } catch (error) {
    if (seletor.value === equipagem && seletorConferencia.value === id) status.textContent = error.message;
  }
});
CEP.rpc('contexto_equipagens').then(({ geral, equipagens }) => {
  CEPVisual.contexto({ geral, equipagens });
  administrativas = new Set(equipagens.filter(e => e.papel === 'administrador').map(e => e.id));
  const permitidas = equipagens.filter(e => ['administrador', 'operador'].includes(e.papel));
  if (!permitidas.length) {
    statusMateriais.textContent = 'Esta conta ainda não tem acesso a materiais.';
    return;
  }
  seletor.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  CEPNavegacao.equipagem(seletor);
  CEPNavegacao.mostrar(seletor);
  el('selecao').hidden = false;
  return consultar();
}).catch(error => { statusMateriais.textContent = error.message; });

const formPresumido = el('carga-presumida');
const arquivoPresumido = formPresumido.elements.arquivo;
const botaoPresumido = formPresumido.querySelector('button');
const previaPresumida = el('previa-presumida');
let lotePresumido;
let leituraPresumida = 0;
function limparPreviaPresumida() {
  leituraPresumida++;
  lotePresumido = null;
  previaPresumida.textContent = '';
  botaoPresumido.disabled = true;
}
seletor.addEventListener('change', () => {
  formPresumido.reset();
  limparPreviaPresumida();
});
arquivoPresumido.addEventListener('change', async () => {
  limparPreviaPresumida();
  const leitura = leituraPresumida;
  const arquivo = arquivoPresumido.files[0];
  if (!arquivo) return;
  try {
    if (arquivo.size > 1000000) throw new Error('Use um arquivo JSON de até 1 MB.');
    const dados = JSON.parse(await arquivo.text());
    if (!Array.isArray(dados) || !dados.length || dados.length > 1000 || dados.some(r =>
      typeof r?.codigo !== 'string' || !r.codigo.trim() || typeof r.nome !== 'string' || !r.nome.trim()
      || !Number.isSafeInteger(r.carga) || r.carga < 0 || r.carga > 2147483647
      || (r.modelo != null && typeof r.modelo !== 'string'))) {
      throw new Error('Confira os códigos, nomes, modelos e quantidades da lista.');
    }
    if (leitura !== leituraPresumida) return;
    lotePresumido = dados.map(({ codigo, nome, modelo, carga }) => ({ codigo, nome, modelo, carga }));
    previaPresumida.textContent = lotePresumido.length + (lotePresumido.length === 1 ? ' item' : ' itens') + ' na prévia. Revise a equipagem e o documento.';
    botaoPresumido.disabled = false;
  } catch (erro) {
    if (leitura === leituraPresumida) previaPresumida.textContent = erro.message;
  }
});
formPresumido.addEventListener('submit', async event => {
  event.preventDefault();
  if (!lotePresumido) return;
  botaoPresumido.disabled = seletor.disabled = arquivoPresumido.disabled = true;
  try {
    const quantidade = await CEP.rpc('lancar_carga_presumida', {
      p_equipagem: seletor.value, p_documento: formPresumido.elements.documento.value, p_itens: lotePresumido,
    });
    formPresumido.reset();
    limparPreviaPresumida();
    el('resultado-carga').textContent = quantidade + ' materiais lançados com saldo presumido.';
    await consultar();
  } catch (erro) {
    previaPresumida.textContent = erro.message;
  } finally {
    botaoPresumido.disabled = !lotePresumido;
    seletor.disabled = arquivoPresumido.disabled = false;
  }
});
