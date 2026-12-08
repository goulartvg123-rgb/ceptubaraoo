// Modelo experimental, sem persistência e sem regra de consumo para cautelas.
export function simularInspecao({ presumida, confirmada, avaliacao, manutencao }, resultado) {
  const quantidades = [presumida, confirmada, avaliacao, manutencao,
    resultado.aptas, resultado.emAvaliacao, resultado.emManutencao];
  if (quantidades.some(valor => !Number.isSafeInteger(valor) || valor < 0)) {
    throw new RangeError('Informe quantidades inteiras não negativas.');
  }
  const inspecionada = resultado.aptas + resultado.emAvaliacao + resultado.emManutencao;
  if (inspecionada === 0 || inspecionada > presumida) {
    throw new RangeError('A inspeção deve consumir uma quantidade positiva do saldo presumido livre.');
  }
  const saldo = {
    presumida: presumida - inspecionada,
    confirmada: confirmada + resultado.aptas,
    avaliacao: avaliacao + resultado.emAvaliacao,
    manutencao: manutencao + resultado.emManutencao,
  };
  return { ...saldo, inspecionada, disponivel: saldo.presumida + saldo.confirmada };
}
