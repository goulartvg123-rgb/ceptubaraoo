function lerCenarioBailey() {
  const selecao = {
    config: document.getElementById('m-config').value,
    span: Number(document.getElementById('m-span').value),
    vehicle: document.getElementById('m-vehicle').value,
    floor: document.getElementById('m-floor').value,
    model: document.getElementById('m-model').value,
    condition: document.getElementById('m-condition').value,
    desired: Number(document.getElementById('m-desired').value),
    rates: {},
  };
  if (!Number.isInteger(selecao.span) || selecao.span % 10 || selecao.span < 30 || selecao.span > 210
    || !Number.isInteger(selecao.desired) || selecao.desired < 1) {
    throw new Error('Confira o vão e a classe desejada no motor Bailey.');
  }
  document.querySelectorAll('[data-rate]').forEach(campo => {
    const taxa = Number(campo.value);
    if (campo.value === '' || !Number.isFinite(taxa) || taxa < 0 || taxa > 100) throw new Error('Confira as taxas do cenário.');
    selecao.rates[campo.dataset.rate] = taxa / 100;
  });
  return selecao;
}

function procurarClassesAptas(planilha, estoque, criterio) {
  if (!planilha.Base_Classes || !planilha.Base_Nariz) return null;
  if (criterio.model === 'M1') return [{ piso: 'MADEIRA', apta: null }];
  const classes = new Map();
  const coluna = criterio.vehicle === 'LAGARTAS' ? 'AG' : 'AF';
  for (let linha = 36; linha <= 434; linha++) {
    const classe = planilha.Base_Classes[coluna + linha];
    if (planilha.Base_Classes['AK' + linha] === 'TRANSCRITO E CONFERIDO'
      && typeof classe === 'number' && classe > 0) {
      classes.set(planilha.Base_Classes['AA' + linha], classe);
    }
  }
  const candidatos = [];
  for (let linha = 2; linha <= 46; linha++) {
    const config = planilha.Base_Nariz['A' + linha];
    const span = planilha.Base_Nariz['B' + linha];
    if (!['SS', 'DS', 'TS', 'DD', 'TD'].includes(config) || !Number.isFinite(span)) continue;
    const chave = config + '_' + span;
    const classe = classes.get(chave + '_' + criterio.condition);
    if (!classe) continue;
    candidatos.push({ config, span, classe });
    const normal = classes.get(chave + '_N');
    if (classe > 70 && normal > 0 && normal <= 70) candidatos.push({ config, span, classe: 70 });
  }
  candidatos.sort((a,b) => b.classe - a.classe || b.span - a.span);
  const pisos = ['MADEIRA', 'PLÁSTICO'];
  return pisos.map(piso => {
    const apta = candidatos.find(({ config, span, classe }) => {
      const { result } = BaileyCalculate(planilha, estoque, {
        ...criterio, config, span, floor: piso, desired: classe,
      });
      return result.H24 === 'VIÁVEL COM RESERVA' && result.H22 === 'ATENDE';
    });
    return { piso, apta: apta ?? null };
  });
}

// Carregado no documento privado do motor após as rotinas originais.
window.calcularCapacidadeSupabase = (materiais, documentoMapa, { classes = false } = {}) => {
  const regraQnt = documentoMapa?.regraQnt === true;
  const mapa = regraQnt ? documentoMapa.vinculos : documentoMapa;
  const linhasMotor = new Set(Array.from({ length: 59 }, (_, i) => Number(V12.Carga_NOV26['A' + (i + 7)])));
  if (!Array.isArray(mapa) || !mapa.length) throw new Error('Mapa documental Bailey indisponível.');
  const porCodigo = new Map(materiais.map(material => [material.codigo, material]));
  const referencia = { groups: {}, pieces: {}, dataset: 'supabase-bailey-referencia' };
  const imediata = { groups: {}, pieces: {}, dataset: 'supabase-bailey-imediata' };
  const codigos = new Set();

  const linhasVinculadas = new Set();
  for (const { codigo, linha, modelo, modeloCadastro } of mapa) {
    const material = porCodigo.get(codigo);
    const chave = 'bailey-' + linha + '|' + modelo;
    const modeloEsperado = regraQnt ? modeloCadastro : modelo;
    if (!linhasMotor.has(linha) || !['M1', 'M2'].includes(modelo) || !material
      || (material.modelo ?? null) !== modeloEsperado
      || (regraQnt && (modelo !== (modeloCadastro ?? 'M2') || linhasVinculadas.has(linha)))
      || codigos.has(codigo) || Object.hasOwn(referencia.groups, chave)
      || ![material.carga, material.apto].every(q => Number.isSafeInteger(q) && q >= 0)) {
      throw new Error('O mapa contém vínculo duplicado, inválido ou sem saldo oficial.');
    }
    codigos.add(codigo);
    linhasVinculadas.add(linha);
    referencia.groups[chave] = { confirmed: true, physical: material.carga, pool: { available: material.carga } };
    imediata.groups[chave] = { confirmed: true, physical: material.apto, pool: { available: material.apto } };
    if (regraQnt) {
      const outroModelo = modelo === 'M1' ? 'M2' : 'M1';
      const semSaldo = 'bailey-' + linha + '|' + outroModelo;
      referencia.groups[semSaldo] = { confirmed: true, physical: 0, pool: { available: 0 } };
      imediata.groups[semSaldo] = { confirmed: true, physical: 0, pool: { available: 0 } };
    }
  }

  if (regraQnt && linhasVinculadas.size !== linhasMotor.size) {
    throw new Error('A relação do material-carga está incompleta. Confira o mapa antes de calcular.');
  }
  const selecao = lerCenarioBailey();
  if (!regraQnt && !mapa.some(item => item.modelo === selecao.model)) throw new Error('O modelo selecionado não tem mapa documentado.');

  const calculoReferencia = BaileyCalculate(V12, referencia, selecao);
  const calculoImediato = BaileyCalculate(V12, imediata, selecao);
  return {
    selecao,
    classesReferencia: classes && regraQnt ? procurarClassesAptas(V12, referencia, selecao) : null,
    classesImediata: classes && regraQnt ? procurarClassesAptas(V12, imediata, selecao) : null,
    usaSaldoPresumido: mapa.some(({ codigo, modelo }) =>
      modelo === selecao.model && porCodigo.get(codigo).saldo_inicial_presumido && porCodigo.get(codigo).apto > 0),
    referencia: calculoReferencia.result,
    imediata: calculoImediato.result,
    materialImediato: calculoImediato.material ?? [],
  };
};

// No piloto, a edição operacional fica nos módulos integrados. A simulação
// continua a usar o formulário e o motor originais da página de capacidade.
if (typeof render === 'function' && typeof navigate === 'function' && typeof V12 !== 'undefined') {
  const renderMotor = render;
  const navegarMotor = navigate;
  render = function () {
    page = 4;
    renderMotor();
    const nav = document.getElementById('nav');
    if (nav) {
      const linksOperacionais = [...nav.querySelectorAll('button')];
      nav.replaceChildren(...linksOperacionais.filter(botao => botao.getAttribute('onclick') === 'navigate(4)'));
    }
    document.querySelector('[onclick="saveCapacityForDisplay()"]')?.remove();
  };
  navigate = () => navegarMotor(4);
  navigate();
}


if (document.documentElement.dataset.motor === 'v12-simulacao' && document.getElementById('simulacao')) {
  const formulario = document.getElementById('simulacao');
  const modelo = document.getElementById('m-model');
  const detalhes = document.createElement('details');
  detalhes.id = 'capacidade-adicional';
  const titulo = document.createElement('summary');
  titulo.textContent = 'Capacidade adicional';
  const instrucao = document.createElement('p');
  instrucao.textContent = 'Compare o cenário informado com o mesmo cenário acrescido de peças aptas. Informe primeiro o saldo de cada peça que deseja suplementar, usando zero quando não houver saldo.';
  const entradas = document.createElement('div');
  entradas.className = 'campos';
  const saida = document.createElement('section');
  saida.setAttribute('aria-live', 'polite');
  saida.hidden = true;
  detalhes.append(titulo, instrucao, entradas, saida);
  document.getElementById('saldos').after(detalhes);

  function montarAdicionais() {
    entradas.replaceChildren(...Array.from(document.querySelectorAll('#quantidades input'), base => {
      const rotulo = document.createElement('label');
      rotulo.textContent = base.parentElement.textContent;
      const quantidade = document.createElement('input');
      quantidade.type = 'number';
      quantidade.min = '0';
      quantidade.step = '1';
      quantidade.dataset.base = base.id;
      rotulo.append(quantidade);
      return rotulo;
    }));
    saida.hidden = true;
  }

  modelo.addEventListener('change', montarAdicionais);
  formulario.addEventListener('input', () => { saida.hidden = true; });
  formulario.addEventListener('submit', () => {
    const adicionais = [...entradas.querySelectorAll('input')].filter(campo => Number(campo.value) > 0);
    saida.hidden = !adicionais.length;
    if (!adicionais.length) return;
    try {
      const cenario = lerCenarioBailey();
      const valoresExtras = new Map(adicionais.map(campo => [campo.dataset.base, Number(campo.value)]));
      const saldo = { dataset: 'simulacao-manual', pieces: {}, groups: {} };
      const acrescido = { dataset: 'simulacao-adicional', pieces: {}, groups: {} };
      for (const campo of document.querySelectorAll('#quantidades input')) {
        const extra = valoresExtras.get(campo.id) ?? 0;
        if (campo.value === '') {
          if (extra) throw new Error('Informe o saldo inicial de ' + campo.parentElement.textContent + '.');
          continue;
        }
        const inicial = Number(campo.value);
        if (![inicial, extra, inicial + extra].every(n => Number.isSafeInteger(n) && n >= 0)) {
          throw new Error('Informe quantidades inteiras e não negativas.');
        }
        const chave = 'bailey-' + campo.id.slice('peca-'.length) + '|' + cenario.model;
        saldo.groups[chave] = { confirmed: true, physical: inicial, pool: { available: inicial } };
        acrescido.groups[chave] = { confirmed: true, physical: inicial + extra, pool: { available: inicial + extra } };
      }
      const resumo = document.createElement('dl');
      for (const [nome, estoque] of [['Cenário base', saldo], ['Cenário com reforço', acrescido]]) {
        const { result } = BaileyCalculate(V12, estoque, cenario);
        const termo = document.createElement('dt');
        termo.textContent = nome;
        const valor = document.createElement('dd');
        valor.textContent = ['Classe na condição ' + result.H21, result.H24, result.H25].filter(Boolean).join(' · ');
        resumo.append(termo, valor);
      }
      saida.replaceChildren(resumo);
    } catch (erro) {
      saida.textContent = erro.message;
    }
  });
  montarAdicionais();
}
