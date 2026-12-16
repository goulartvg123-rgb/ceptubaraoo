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
