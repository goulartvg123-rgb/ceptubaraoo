import assert from 'node:assert/strict';
import test from 'node:test';
import { simularInspecao } from '../../scripts/simular-inspecao.mjs';

const inicial = { presumida: 100, confirmada: 0, avaliacao: 0, manutencao: 0 };
test('classifica inspeções parciais sucessivas sem duplicar saldo', () => {
  const parcial = simularInspecao(inicial, { aptas: 25, emAvaliacao: 3, emManutencao: 2 });
  assert.deepEqual(parcial, { presumida: 70, confirmada: 25, avaliacao: 3, manutencao: 2, inspecionada: 30, disponivel: 95 });
  const total = simularInspecao(parcial, { aptas: 70, emAvaliacao: 0, emManutencao: 0 });
  assert.equal(total.disponivel, 95);
  assert.equal(total.presumida, 0);
  assert.equal(inicial.presumida, 100);
});
test('rejeita excesso, quantidade nula e quantidade fracionada', () => {
  for (const aptas of [101, 0, 0.5, -1]) {
    assert.throws(() => simularInspecao(inicial, { aptas, emAvaliacao: 0, emManutencao: 0 }), RangeError);
  }
});
