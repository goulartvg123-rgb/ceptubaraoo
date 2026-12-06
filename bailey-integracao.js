// Carregado no documento privado do motor após as rotinas originais.
window.calcularCapacidadeSupabase = (materiais, mapa) => {
  const linhasMotor = new Set(Array.from({ length: 59 }, (_, i) => Number(V12.Carga_NOV26['A' + (i + 7)])));
  if (!Array.isArray(mapa) || !mapa.length) throw new Error('Mapa documental Bailey indisponível.');
  const porCodigo = new Map(materiais.map(material => [material.codigo, material]));
  const referencia = { groups: {}, pieces: {}, dataset: 'supabase-bailey-referencia' };
  const imediata = { groups: {}, pieces: {}, dataset: 'supabase-bailey-imediata' };
  const codigos = new Set();

  for (const { codigo, linha, modelo } of mapa) {
    const material = porCodigo.get(codigo);
    const chave = 'bailey-' + linha + '|' + modelo;
    if (!linhasMotor.has(linha) || !['M1', 'M2'].includes(modelo) || !material || material.modelo !== modelo
      || codigos.has(codigo) || Object.hasOwn(referencia.groups, chave)
      || ![material.carga, material.apto].every(q => Number.isSafeInteger(q) && q >= 0)) {
      throw new Error('O mapa contém vínculo duplicado, inválido ou sem saldo oficial.');
    }
    codigos.add(codigo);
    referencia.groups[chave] = { confirmed: true, physical: material.carga, pool: { available: material.carga } };
    imediata.groups[chave] = { confirmed: true, physical: material.apto, pool: { available: material.apto } };
  }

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
  if (!mapa.some(item => item.modelo === selecao.model)) throw new Error('O modelo selecionado não tem mapa documentado.');

  return {
    selecao,
    usaSaldoPresumido: mapa.some(({ codigo, modelo }) =>
      modelo === selecao.model && porCodigo.get(codigo).saldo_inicial_presumido && porCodigo.get(codigo).apto > 0),
    referencia: BaileyCalculate(V12, referencia, selecao).result,
    imediata: BaileyCalculate(V12, imediata, selecao).result,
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
