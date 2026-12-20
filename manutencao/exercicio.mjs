import { apurarMeta, distribuirCotas, redistribuirAposFechamento } from './calculos.mjs';

// Recebe somente lançamentos vigentes e elegíveis para a meta (inspeção de
// cobertura ou intervenção específica), após aplicar revisões e exclusões.
export function apurarExercicio(chave, meta, lancamentos, mesesEncerrados, cotasArquivadas, mesInicio = 1, ajustes = []) {
  const { equipagem, componente, periodicidade, exercicio } = chave;
  if (!Number.isInteger(exercicio) || exercicio < 1 || exercicio > 9999 ||
      !['M', 'T', 'S', 'A'].includes(periodicidade) || !equipagem || !componente ||
      !Number.isInteger(mesInicio) || mesInicio < 1 || mesInicio > 12 ||
      !Number.isInteger(mesesEncerrados) || mesesEncerrados < 0 || mesesEncerrados > 12) {
    throw new RangeError('Informe a chave e o período de fechamento do exercício.');
  }
  const ano = String(exercicio).padStart(4, '0');
  const execucao = Array(12).fill(0);
  const conhecidos = new Map();
  for (const registro of lancamentos) {
    if (registro.equipagem !== equipagem || registro.componente !== componente ||
        registro.periodicidade !== periodicidade) continue;
    const data = registro.dataExecucao;
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) ||
        Number.isNaN(Date.parse(data)) || new Date(data).toISOString().slice(0, 10) !== data) {
      throw new RangeError('Informe a data real de execução do lançamento.');
    }
    if (data.slice(0, 4) !== ano) continue;
    const { id, quantidade } = registro;
    if (!id || !Number.isSafeInteger(quantidade) || quantidade <= 0) {
      throw new RangeError('Informe o identificador e a quantidade positiva do lançamento.');
    }
    const anterior = conhecidos.get(id);
    if (anterior) {
      if (anterior.dataExecucao !== data || anterior.quantidade !== quantidade) {
        throw new Error('Identificador de lançamento reaproveitado com dados diferentes.');
      }
      continue;
    }
    conhecidos.set(id, registro);
    execucao[Number(data.slice(5, 7)) - 1] += quantidade;
  }

  const total = execucao.reduce((soma, valor) => soma + valor, 0);
  const resumo = apurarMeta(meta, total);
  const metaInicial = meta === null ? null : meta - ajustes.reduce((soma, ajuste) => soma + ajuste.variacao, 0);
  const cotasOriginais = metaInicial === null ? Array(12).fill(null) :
    [...Array(mesInicio - 1).fill(0), ...distribuirCotas(metaInicial, 13 - mesInicio).cotas];
  let cotas = [...cotasOriginais];
  if (mesesEncerrados === 12) {
    if (!Array.isArray(cotasArquivadas) || cotasArquivadas.length !== 12 ||
        cotasArquivadas.some(cota => cota !== null && (!Number.isSafeInteger(cota) || cota < 0))) {
      throw new RangeError('Informe as cotas arquivadas do exercício encerrado.');
    }
    cotas = [...cotasArquivadas];
  } else if (metaInicial !== null) {
    let metaVigente = metaInicial;
    let anteriores = execucao.slice(0, mesInicio - 1).reduce((soma, valor) => soma + valor, 0);
    for (let mes = mesInicio - 1; mes <= mesesEncerrados; mes++) {
      const prefixo = ano + '-' + String(mes + 1).padStart(2, '0');
      const mudancas = ajustes.filter(ajuste => ajuste.data.startsWith(prefixo));
      if (mudancas.length) {
        metaVigente += mudancas.reduce((soma, ajuste) => soma + ajuste.variacao, 0);
        const ultimaData = mudancas.at(-1).data;
        const noMesAntesDaMudanca = [...conhecidos.values()].reduce((soma, registro) =>
          registro.dataExecucao.startsWith(prefixo) && registro.dataExecucao <= ultimaData
            ? soma + registro.quantidade : soma, 0);
        const saldoAjustado = Math.max(0, metaVigente - anteriores - noMesAntesDaMudanca);
        const restantes = distribuirCotas(saldoAjustado, 12 - mes).cotas;
        // O quadro mensal exibe a cota completa, incluindo o que já foi executado neste mês.
        restantes[0] += noMesAntesDaMudanca;
        cotas.splice(mes, restantes.length, ...restantes);
      }
      if (mes < mesesEncerrados) {
        const futuras = redistribuirAposFechamento(cotas[mes], execucao[mes], cotas.slice(mes + 1)).cotas;
        cotas.splice(mes + 1, futuras.length, ...futuras);
        anteriores += execucao[mes];
      }
    }
    if (meta > 0 && total >= meta) cotas.fill(0, mesesEncerrados + 1);
  }
  return {
    meta, executado: total, ...resumo, cotasOriginais,
    meses: cotas.map((cota, indice) => ({ mes: indice + 1, cota, executado: execucao[indice], encerrado: indice < mesesEncerrados })),
  };
}

export function validarQuantidadeIntervencao(quantidade, universoNaData, demandaTrimestral) {
  if (!Number.isSafeInteger(quantidade) || quantidade <= 0 ||
      !Number.isSafeInteger(universoNaData) || universoNaData < 0 ||
      quantidade > universoNaData) {
    throw new RangeError('Informe uma quantidade positiva dentro do universo físico na data.');
  }
  if (demandaTrimestral !== undefined &&
      (!Number.isSafeInteger(demandaTrimestral) || demandaTrimestral < quantidade)) {
    throw new RangeError('Atualize a demanda trimestral antes de registrar a intervenção.');
  }
}
