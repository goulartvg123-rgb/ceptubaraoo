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
let administradorGeral = false;
let linhasFiltraveis = [];
const buscaMaterial = el('buscar-material');
const filtroModelo = el('filtrar-modelo');
const filtroCondicao = el('filtrar-condicao');
const condicaoInicial = new URL(location.href).searchParams.get('condicao');
if ([...filtroCondicao.options].some(opcao => opcao.value === condicaoInicial)) {
  filtroCondicao.value = condicaoInicial;
}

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
const ficha = el('ficha-material');
const selecaoMaterial = el('lancamento-material').elements.p_material;
const lancamento = selecaoMaterial.form;
const parcelasDescarga = el('parcelas-descarga');
function mostrarParcelasDescarga() {
  parcelasDescarga.hidden = parcelasDescarga.disabled = lancamento.elements.p_tipo.value !== 'descarga';
}
lancamento.elements.p_tipo.addEventListener('change', mostrarParcelasDescarga);
lancamento.addEventListener('reset', () => queueMicrotask(mostrarParcelasDescarga));
const pedido = new URL(location.href).searchParams.get('material');
let materialDaFicha;
let fotoDaFicha;
let carregarReferencias = 0;

function urlMateriais(material) {
  const url = new URL('./materiais.html', location.href);
  url.searchParams.set('equipagem', seletor.value);
  if (material) url.searchParams.set('material', material);
  return url.href;
}

function rotularQuantidade() {
  el('rotulo-quantidade-material').textContent = lancamento.elements.p_tipo.value === 'retificacao'
    ? 'Nova quantidade da carga oficial' : 'Quantidade da alteração';
}
lancamento.elements.p_tipo.addEventListener('change', rotularQuantidade);

const estadosSaldo = ['apto_separado', 'retorno_separado', 'cautelado', 'avaliacao', 'manutencao', 'inservivel', 'perdido'];

async function anexarComprovante(equipagem, documento, arquivo) {
  if (!arquivo || arquivo.size < 8 || arquivo.size > 2097152) {
    throw new Error('Selecione o documento de respaldo em PDF de até 2 MiB.');
  }
  await CEP.rpc('registrar_comprovante_material', {
    p_equipagem: equipagem, p_documento: documento, p_pdf: await CEP.arquivoBase64(arquivo),
  });
}

function vincularCarga(form, rpc, numeros, mensagem, status = el('resultado-carga')) {
  let id;
  form.addEventListener('input', () => { id = undefined; });
  seletor.addEventListener('change', () => {
    id = undefined;
    form.reset();
    status.textContent = '';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!administradorGeral) return;
    if (form === lancamento && !materialDaFicha) return;
    const { comprovante, ...dados } = Object.fromEntries(new FormData(form));
    if (form === lancamento) dados.p_material = materialDaFicha.id;
    const descarga = form === lancamento && dados.p_tipo === 'descarga';
    if (descarga) {
      dados.p_parcelas = {};
      delete dados.p_tipo;
      for (const periodo of ['M', 'T', 'S', 'A']) {
        const atendidas = dados['atendidas_' + periodo];
        const vinculadas = dados['vinculadas_' + periodo];
        if (atendidas !== '' && (periodo === 'M' || vinculadas !== '')) {
          dados.p_parcelas[periodo] = { atendidas: Number(atendidas) };
          if (periodo !== 'M') dados.p_parcelas[periodo].vinculadas = Number(vinculadas);
        }
        delete dados['atendidas_' + periodo];
        delete dados['vinculadas_' + periodo];
      }
    }
    for (const nome of numeros) dados[nome] = Number(dados[nome]);
    const campos = [...form.elements, seletor];
    campos.forEach(campo => { campo.disabled = true; });
    try {
      id ??= crypto.randomUUID();
      const equipagem = seletor.value;
      if (form === lancamento && dados.p_tipo === 'ajuste_entrada' &&
        (materialDaFicha.carga == null || materialDaFicha.fisico + dados.p_quantidade > materialDaFicha.carga)) {
        throw new Error('A entrada excede a carga oficial. Registre primeiro a incorporação documentada.');
      }
      if (form === lancamento && dados.p_tipo === 'ajuste_saida' && dados.p_quantidade > materialDaFicha.apto) {
        throw new Error('A saída excede o saldo apto e livre.');
      }
      if (rpc === 'cadastrar_material' && dados.p_aptos > dados.p_carga) {
        throw new Error('A quantidade apta inicial não pode ultrapassar a carga oficial.');
      }
      await anexarComprovante(equipagem, dados.p_documento, comprovante);
      const salvo = await CEP.rpc(descarga ? 'lancar_descarga_com_plano' : rpc, { p_equipagem: equipagem, p_id: id, ...dados });
      if (rpc === 'cadastrar_material' && typeof salvo === 'string' && salvo) {
        location.assign(urlMateriais(salvo));
        return;
      }
      id = undefined;
      form.reset();
      status.textContent = mensagem;
      await consultar();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      campos.forEach(campo => { campo.disabled = false; });
      if (form === lancamento) mostrarParcelasDescarga();
    }
  });
}
vincularCarga(el('cadastro-material'), 'cadastrar_material', ['p_carga','p_aptos'], 'Material cadastrado.');
vincularCarga(lancamento, 'lancar_material', ['p_quantidade'], 'Alteração registrada.', el('resultado-ficha-material'));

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

function mostrarFicha(material, condicoes) {
  materialDaFicha = material;
  el('voltar-materiais').href = urlMateriais();
  el('nome-ficha-material').textContent = material.nome;
  el('identidade-ficha-material').textContent = [material.codigo, material.modelo].filter(Boolean).join(' · ');
  el('conferencia-ficha-material').textContent = 'Última conferência física · ' +
    (material.ultima_conferencia ? data(material.ultima_conferencia) : 'Sem registro') +
    (material.saldo_inicial_presumido ? ' · Saldo inicial de origem presumida' : '');
  const valores = [
    ['Carga oficial', material.carga], ['Físico no sistema', material.fisico], ['Apto e livre', material.apto],
    ...['Apto separado', 'Retorno aguardando inspeção', 'Cautelado', 'Em avaliação', 'Em manutenção', 'Inservível', 'Perdido']
      .map((nome, i) => [nome, condicoes[estadosSaldo[i]] ?? 0]),
  ];
  el('saldos-ficha-material').replaceChildren(...valores.map(([nome, valor]) => {
    const item = document.createElement('div');
    const rotulo = document.createElement('dt');
    rotulo.textContent = nome;
    const saldo = document.createElement('dd');
    saldo.textContent = valor == null ? '—' : formatar.format(valor);
    item.append(rotulo, saldo);
    return item;
  }));
  const admins = administrativas.has(seletor.value);
  selecaoMaterial.value = material.id;
  rotularQuantidade();
  el('sessao-lancamento').hidden = !administradorGeral;
  el('conferir-ficha-material').hidden = !admins || material.carga == null;
  el('gerir-referencia-material').hidden = !admins;
  ficha.hidden = false;
  carregarReferenciaDaFicha();
}

const conferirFicha = el('form-conferencia-ficha');
let idConferenciaFicha;
conferirFicha.addEventListener('input', () => { idConferenciaFicha = undefined; });
conferirFicha.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (!materialDaFicha || !administrativas.has(seletor.value)) return;
  const botao = conferirFicha.querySelector('button');
  botao.disabled = seletor.disabled = true;
  const resultado = el('resultado-ficha-material');
  try {
    idConferenciaFicha ??= crypto.randomUUID();
    await CEP.rpc('registrar_conferencia_fisica', {
      p_equipagem: seletor.value, p_id: idConferenciaFicha, p_tipo: 'parcial',
      p_itens: [{ material_id: materialDaFicha.id, contada: Number(conferirFicha.elements.contada.value) }],
    });
    idConferenciaFicha = undefined;
    conferirFicha.reset();
    resultado.textContent = 'Conferência registrada para esta peça.';
    await consultar();
  } catch (erro) {
    resultado.textContent = erro.message;
  } finally {
    botao.disabled = seletor.disabled = false;
  }
});

const gestaoReferencia = el('gerir-referencia-material');
const formReferencia = el('form-referencia-material');
const escolhaReferencia = formReferencia.elements.registro;
const statusReferencia = el('referencia-ficha-material');
const fotoReferencia = el('foto-ficha-material');
const tiposImagemFicha = ['image/jpeg', 'image/png'];

function exibirFotoDaFicha(tipo, base64, titulo) {
  const bytes = Uint8Array.from(atob(base64), caractere => caractere.charCodeAt(0));
  fotoDaFicha = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  fotoReferencia.src = fotoDaFicha;
  fotoReferencia.alt = titulo;
  fotoReferencia.hidden = false;
}

async function procurarManualBailey(revisao, codigo) {
  if (!codigo.startsWith('BAILEY-')) return false;
  const pacote = await CEP.arquivo('./privado/manual-fichas-bailey').then(r => r.json()).catch(() => null);
  const paginas = pacote?.fichas?.[codigo]?.paginas;
  if (revisao !== carregarReferencias || !paginas?.length) return false;
  const modelo = materialDaFicha.modelo;
  const rotulo = 'Manual Bailey T 5-277 M2 · PDF p. ' + paginas.join(', ');
  statusReferencia.textContent = rotulo + (modelo === 'M1' ? ' · Referência da família da peça no M2' : '');
  const pagina = pacote.paginas?.[paginas[0]];
  if (pagina) exibirFotoDaFicha('image/jpeg', pagina, rotulo);
  return true;
}

async function carregarReferenciaDaFicha() {
  const revisao = ++carregarReferencias;
  const parametros = { p_equipagem: seletor.value, p_material: materialDaFicha.id };
  fotoReferencia.hidden = true;
  fotoReferencia.removeAttribute('src');
  if (fotoDaFicha) URL.revokeObjectURL(fotoDaFicha);
  fotoDaFicha = null;
  statusReferencia.textContent = 'Consultando referência do acervo…';
  try {
    const referencia = await CEP.rpc('referencia_material', parametros);
    if (revisao !== carregarReferencias) return;
    if (!referencia) {
      const exibiuManual = await procurarManualBailey(revisao, materialDaFicha.codigo);
      if (revisao === carregarReferencias && !exibiuManual) {
        statusReferencia.textContent = 'Esta peça ainda não tem foto ou manual vinculado.';
      }
      return;
    }
    const destino = new URL('./acervo.html', location.href);
    destino.searchParams.set('equipagem', parametros.p_equipagem);
    destino.searchParams.set('registro', referencia.id);
    const link = document.createElement('a');
    link.href = destino.href;
    link.textContent = referencia.titulo;
    statusReferencia.replaceChildren(link, ' · ' + referencia.referencia);
    if (!tiposImagemFicha.includes(referencia.tipo_anexo)) return;
    const imagem = await CEP.rpc('acervo_anexo', {
      p_equipagem: parametros.p_equipagem, p_registro: referencia.id, p_conteudo: true,
    });
    if (revisao !== carregarReferencias || !tiposImagemFicha.includes(imagem?.tipo) || !imagem.base64) return;
    exibirFotoDaFicha(imagem.tipo, imagem.base64, referencia.titulo);
  } catch (erro) {
    if (revisao === carregarReferencias) statusReferencia.textContent = erro.message;
  }
}

gestaoReferencia.addEventListener('toggle', async () => {
  if (!gestaoReferencia.open || !administrativas.has(seletor.value) || !materialDaFicha) return;
  escolhaReferencia.replaceChildren(new Option('Consultando acervo…', ''));
  try {
    const registros = await CEP.rpc('consultar_acervo', { p_equipagem: seletor.value });
    if (!gestaoReferencia.open) return;
    const opcoes = registros.filter(item => ['foto','manual','documento','procedimento'].includes(item.tipo));
    escolhaReferencia.replaceChildren(new Option(opcoes.length ? 'Selecione no acervo' : 'Nenhuma referência cadastrada', ''),
      ...opcoes.map(item => new Option(item.titulo, item.id)));
  } catch (erro) {
    el('resultado-ficha-material').textContent = erro.message;
  }
});

formReferencia.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (!materialDaFicha || !administrativas.has(seletor.value) || !escolhaReferencia.value) return;
  const botao = formReferencia.querySelector('button');
  botao.disabled = seletor.disabled = true;
  try {
    await CEP.rpc('vincular_referencia_material', {
      p_equipagem: seletor.value, p_material: materialDaFicha.id, p_registro: escolhaReferencia.value,
    });
    gestaoReferencia.open = false;
    el('resultado-ficha-material').textContent = 'Referência vinculada à peça.';
    await carregarReferenciaDaFicha();
  } catch (erro) {
    el('resultado-ficha-material').textContent = erro.message;
  } finally {
    botao.disabled = seletor.disabled = false;
  }
});
window.addEventListener('pagehide', () => { if (fotoDaFicha) URL.revokeObjectURL(fotoDaFicha); });

async function consultar() {
  seletor.disabled = true;
  el('saldos').hidden = ficha.hidden = true;
  el('detalhe-conferencia').hidden = true;
  statusMateriais.textContent = 'Consultando saldos e conferências…';
  try {
    const { materiais, conferencias, condicoes = {} } = await CEP.rpc('consultar_material_carga', { p_equipagem: seletor.value });
    el('aviso-presumido').hidden = !materiais.some(m => m.saldo_inicial_presumido);
    preencher('materiais', materiais.map(m => [m.codigo, m.saldo_inicial_presumido
      ? m.nome + (m.ultima_conferencia ? ' · Origem presumida · conferência registrada' : ' · Apto presumido · conferência pendente')
      : m.nome, m.modelo, m.carga, m.fisico, m.apto,
      ...estadosSaldo.map(estado => condicoes[m.id]?.[estado] ?? 0)]), 13, 'Nenhum material ativo.');
    const modeloAnterior = filtroModelo.value;
    const modelos = [...new Set(materiais.map(m=>m.modelo).filter(Boolean))].sort();
    filtroModelo.replaceChildren(new Option('Todos',''),...modelos.map(m=>new Option(m,m)));
    if (modelos.includes(modeloAnterior)) filtroModelo.value = modeloAnterior;
    linhasFiltraveis = materiais.map((material,i)=>({ material, linha:el('materiais').rows[i], condicoes:condicoes[material.id] || {} }));
    filtrarMateriais();
    preencher('conferencias', conferencias.map(c => [c.tipo, c.estado, data(c.criado_em), data(c.finalizado_em)]), 4, 'Nenhuma conferência registrada.');
    for (const { material, linha } of linhasFiltraveis) {
      if (!material.id) continue;
      const celula = linha.cells[1];
      const link = document.createElement('a');
      link.href = urlMateriais(material.id);
      link.textContent = material.nome;
      const complemento = celula.textContent.slice(material.nome.length);
      celula.replaceChildren(link);
      if (complemento) {
        const nota = document.createElement('small');
        nota.textContent = complemento;
        celula.append(nota);
      }
    }
    if (pedido) {
      const material = materiais.find(m => m.id === pedido);
      if (!material) throw new Error('Peça indisponível nesta equipagem.');
      mostrarFicha(material, condicoes[material.id] ?? {});
      statusMateriais.textContent = '';
      return;
    }
    carregarContagens(materiais);
    el('gestao-carga').hidden = !administradorGeral;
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
  if (pedido) location.assign(urlMateriais());
  else consultar();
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
  administradorGeral = geral === true;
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
  if (!lotePresumido || !administradorGeral) return;
  const comprovante = formPresumido.elements.comprovante.files[0];
  botaoPresumido.disabled = seletor.disabled = arquivoPresumido.disabled = true;
  try {
    await anexarComprovante(seletor.value, formPresumido.elements.documento.value, comprovante);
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
