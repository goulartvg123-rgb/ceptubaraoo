function quantidade(valor, nome) {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new RangeError(nome + ' deve ser um inteiro não negativo.');
  }
  return valor;
}

// As entradas representam uma única combinação de equipagem, componente,
// periodicidade e exercício. O chamador informa os meses abertos em ordem.
export function distribuirCotas(saldo, mesesAbertos) {
  quantidade(saldo, 'Saldo');
  quantidade(mesesAbertos, 'Número de meses abertos');
  if (mesesAbertos > 12) throw new RangeError('Um exercício tem até 12 meses.');
  if (!mesesAbertos) return { cotas: [], saldoSemCota: saldo };
  const base = Math.floor(saldo / mesesAbertos);
  const resto = saldo % mesesAbertos;
  const cotas = Array.from({ length: mesesAbertos }, (_, mes) => base + Number(mes < resto));
  return { cotas, saldoSemCota: 0 };
}

export function apurarMeta(meta, executado) {
  quantidade(executado, 'Execução');
  if (meta === null) {
    return { estado: 'nao_configurada', saldo: null, percentual: null };
  }
  quantidade(meta, 'Meta');
  if (meta === 0) return { estado: 'sem_demanda', saldo: 0, percentual: null };
  const saldo = Math.max(0, meta - executado);
  return {
    estado: saldo ? 'em_execucao' : 'concluida',
    saldo,
    percentual: Math.min(1, executado / meta) * 100,
  };
}

export function redistribuirAposFechamento(cotaEncerrada, executado, cotasFuturas) {
  quantidade(cotaEncerrada, 'Cota encerrada');
  quantidade(executado, 'Execução');
  if (!Array.isArray(cotasFuturas) || cotasFuturas.length > 11) {
    throw new RangeError('Informe as cotas futuras do exercício em ordem.');
  }
  const planejamentoFuturo = quantidade(
    cotasFuturas.reduce((total, cota) => total + quantidade(cota, 'Cota futura'), 0),
    'Total futuro',
  );
  const excedente = executado - cotaEncerrada;
  const saldo = quantidade(Math.max(0, planejamentoFuturo - excedente), 'Saldo');
  if (excedente === 0) return { cotas: [...cotasFuturas], saldoSemCota: 0 };
  const [proximaCota, ...demaisCotas] = cotasFuturas;
  if (excedente > 0 && excedente <= Math.floor(proximaCota / 5)) {
    return { cotas: [proximaCota - excedente, ...demaisCotas], saldoSemCota: 0 };
  }
  return distribuirCotas(saldo, cotasFuturas.length);
}

export function calcularDescarga(carga, meta, descarregada, jaAtendida) {
  quantidade(carga, 'Carga');
  quantidade(descarregada, 'Descarga');
  quantidade(jaAtendida, 'Parcela já atendida');
  if (meta !== null) quantidade(meta, 'Meta');
  if (descarregada > carga || jaAtendida > descarregada) {
    throw new RangeError('A descarga excede a carga ou a parcela atendida excede a descarga.');
  }
  const naoAtendida = descarregada - jaAtendida;
  return { carga: carga - descarregada, meta: meta === null ? null : Math.max(0, meta - naoAtendida) };
}
