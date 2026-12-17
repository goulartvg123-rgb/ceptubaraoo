import { apurarExercicio } from './exercicio.mjs';

export function apurarCalendario(dados, equipagem, periodicidade, exercicio) {
  const porComponente = new Map();
  for (const registro of dados.lancamentos) {
    const grupo = porComponente.get(registro.componente) ?? [];
    grupo.push(registro);
    porComponente.set(registro.componente, grupo);
  }
  return dados.componentes.map(componente => {
    const chave = { equipagem, componente: componente.id, periodicidade, exercicio };
    const registros = porComponente.get(componente.id) ?? [];
    const mesInicio = componente.meta === null ? undefined : componente.mesInicio;
    if (dados.mesesEncerrados === 12 && !componente.cotasArquivadas) {
      // Indicadores históricos podem ser apurados mesmo se não houve arquivamento.
      const historico = apurarExercicio(chave, componente.meta, registros, 12, Array(12).fill(null), mesInicio, componente.ajustes);
      return { ...componente, ...historico, semArquivo: true };
    }
    return { ...componente, ...apurarExercicio(
      chave, componente.meta, registros, dados.mesesEncerrados, componente.cotasArquivadas, mesInicio, componente.ajustes,
    ) };
  });
}
