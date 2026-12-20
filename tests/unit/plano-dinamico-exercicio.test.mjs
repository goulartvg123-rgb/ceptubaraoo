import test from 'node:test';
import assert from 'node:assert/strict';
import { apurarExercicio, validarQuantidadeIntervencao } from '../../manutencao/exercicio.mjs';

const chave = { equipagem: 'bailey', componente: 'painel', periodicidade: 'M', exercicio: 2026 };
const registro = (id, dataExecucao, quantidade, atributos = {}) => ({ ...chave, id, dataExecucao, quantidade, ...atributos });

test('T01/T02/T22/T37: planejamento e apuração isolam chaves', () => {
  const inicial = apurarExercicio(chave, 300, [], 0);
  assert.deepEqual(inicial.meses.map(m => m.cota), Array(12).fill(25));
  const registros = [
    registro('principal', '2026-10-01', 300),
    registro('outra-equipagem', '2026-10-01', 8, { equipagem: 'portada_leve' }),
    registro('outro-componente', '2026-10-01', 9, { componente: 'travessa' }),
    registro('outra-periodicidade', '2026-10-01', 10, { periodicidade: 'T' }),
  ];
  const resultado = apurarExercicio(chave, 300, registros, 10);
  assert.equal(resultado.executado, 300);
  assert.deepEqual(resultado.meses.slice(10).map(m => m.cota), [0, 0]);
  assert.equal(apurarExercicio({ ...chave, equipagem: 'portada_leve' }, 80, registros, 10).executado, 8);
});

test('T19/T20/T21: data de execução, mês sem lançamento e reenvio', () => {
  const retroativo = registro('r1', '2026-01-12', 20, { registradoEm: '2026-02-01' });
  const resultado = apurarExercicio(chave, 300, [retroativo, { ...retroativo }], 2);
  assert.equal(resultado.executado, 20);
  assert.equal(resultado.meses[0].executado, 20);
  assert.equal(resultado.meses[1].executado, 0);
  assert.deepEqual(resultado.meses.slice(2).map(m => m.cota), Array(10).fill(28));
  assert.throws(() => apurarExercicio(chave, 300, [retroativo, { ...retroativo, quantidade: 21 }], 2));
});

test('T31: retroativo corrige indicadores históricos e conserva as cotas arquivadas', () => {
  const cotas = [23, ...Array(11).fill(25)];
  const entradas = [registro('base', '2026-10-01', 270),
    registro('retroativo', '2026-12-01', 20, { registradoEm: '2027-01-03' })];
  const encerrado = apurarExercicio(chave, 300, entradas, 12, cotas);
  assert.equal(encerrado.executado, 290);
  assert.deepEqual(encerrado.meses.map(m => m.cota), cotas);
  const novo = apurarExercicio({ ...chave, exercicio: 2027 }, 300, entradas, 0);
  assert.equal(novo.executado, 0);
  assert.equal(novo.saldo, 300);
});

test('T33–T35: execução repetida pode ultrapassar o universo anual, cada lançamento tem limite', () => {
  validarQuantidadeIntervencao(300, 300);
  validarQuantidadeIntervencao(120, 300);
  const resultado = apurarExercicio(chave, 420, [
    registro('primeiro', '2026-01-12', 300),
    registro('repeticao', '2026-02-12', 120),
  ], 2);
  assert.equal(resultado.executado, 420);
  assert.equal(resultado.percentual, 100);
  assert.throws(() => validarQuantidadeIntervencao(301, 300));
  assert.throws(() => validarQuantidadeIntervencao(31, 300, 30));
  validarQuantidadeIntervencao(31, 300, 31);
});

test('meta inicial de componente incorporado em outubro ocupa apenas os meses de outubro a dezembro', () => {
  const resultado = apurarExercicio(chave, 80, [], 9, undefined, 10);
  assert.deepEqual(resultado.meses.map(m => m.cota), [...Array(9).fill(0), 27, 27, 26]);
});

test('T03: incorporação reativa meta cumprida e inclui outubro aberto', () => {
  const resultado = apurarExercicio(chave, 340, [registro('feito', '2026-09-30', 300)],
    9, undefined, 1, [{ data: '2026-10-31', variacao: 40 }]);
  assert.equal(resultado.executado, 300);
  assert.equal(resultado.saldo, 40);
  assert.deepEqual(resultado.cotasOriginais, Array(12).fill(25));
  assert.deepEqual(resultado.meses.slice(9).map(m => m.cota), [14, 13, 13]);
});

test('T30: descarga preserva a execução e ajusta somente a cota do mês aberto e as seguintes', () => {
  const registros = [registro('exec', '2026-09-29', 180)];
  const anterior = apurarExercicio(chave, 300, registros, 9);
  const resultado = apurarExercicio(chave, 285, registros, 9, undefined, 1,
    [{ data: '2026-10-20', variacao: -15 }]);
  assert.equal(resultado.executado, 180);
  assert.equal(resultado.saldo, 105);
  assert.deepEqual(resultado.meses.slice(0, 9), anterior.meses.slice(0, 9));
  assert.deepEqual(resultado.meses.slice(9).map(m => m.cota), [35, 35, 35]);
});

test('T02: outubro aberto zera só as cotas futuras da chave concluída', () => {
  const registros = [
    registro('painel-out', '2026-10-01', 300),
    registro('travessa-out', '2026-10-01', 9, { componente: 'travessa' }),
  ];
  const inicial = apurarExercicio(chave, 300, [], 9);
  const outubro = apurarExercicio(chave, 300, registros, 9);
  assert.equal(outubro.saldo, 0);
  assert.deepEqual(outubro.meses.slice(0, 9), inicial.meses.slice(0, 9));
  assert.deepEqual(outubro.cotasOriginais, inicial.cotasOriginais);
  assert.equal(outubro.meses[9].executado, 300);
  assert.deepEqual(outubro.meses.slice(10).map(m => m.cota), [0, 0]);
  const travessa = apurarExercicio({ ...chave, componente: 'travessa' }, 300, registros, 9);
  assert.ok(travessa.meses.slice(10).every(m => m.cota > 0));
});

test('T04/T05: retorno reativa apenas a cobertura adicional em outubro aberto', () => {
  for (const [executado, adicional, esperadas] of [
    [150, 30, [60, 60, 60]],
    [300, 80, [27, 27, 26]],
  ]) {
    const resultado = apurarExercicio(chave, 300 + adicional, [registro('cobertura', '2026-09-30', executado)],
      9, undefined, 1, [{ data: '2026-10-05', variacao: adicional }]);
    assert.equal(resultado.executado, executado);
    assert.equal(resultado.saldo, 300 + adicional - executado);
    assert.deepEqual(resultado.meses.slice(9).map(m => m.cota), esperadas);
  }
});
