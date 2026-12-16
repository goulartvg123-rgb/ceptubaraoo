import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apurarMeta, calcularDescarga, distribuirCotas, redistribuirAposFechamento } from '../../manutencao/calculos.mjs';

test('RAR distribui exatamente o saldo com o resto nos primeiros meses', () => {
  assert.deepEqual(distribuirCotas(300, 12).cotas, Array(12).fill(25));
  assert.deepEqual(distribuirCotas(17, 4).cotas, [5, 4, 4, 4]);
});

test('REX abate até 20% somente da próxima cota e redistribui acima do limiar', () => {
  assert.deepEqual(redistribuirAposFechamento(25, 30, [25, 25, 25]).cotas, [20, 25, 25]);
  assert.deepEqual(redistribuirAposFechamento(25, 31, [25, 25, 25]).cotas, [23, 23, 23]);
});

test('REX redistribui déficit e zera cotas quando o saldo é satisfeito', () => {
  assert.deepEqual(redistribuirAposFechamento(25, 5, [25, 25, 25, 25]).cotas, [30, 30, 30, 30]);
  assert.deepEqual(redistribuirAposFechamento(25, 100, [25, 25, 25]).cotas, [0, 0, 0]);
  assert.deepEqual(redistribuirAposFechamento(25, 5, []), { cotas: [], saldoSemCota: 20 });
});

test('RME permite distribuir o saldo incluindo o mês corrente aberto', () => {
  assert.deepEqual(distribuirCotas(40, 3).cotas, [14, 13, 13]);
  assert.deepEqual(distribuirCotas(40, 1).cotas, [40]);
});

test('RDC reduz a meta somente pela parcela descarregada ainda não atendida', () => {
  assert.deepEqual(calcularDescarga(300, 380, 50, 20), { carga: 250, meta: 350 });
  assert.deepEqual(calcularDescarga(300, null, 50, 20), { carga: 250, meta: null });
  assert.throws(() => calcularDescarga(300, 300, 50, 51), RangeError);
});

test('meta nula e zero não têm percentual e a execução pode exceder a meta', () => {
  assert.deepEqual(apurarMeta(null, 0), { estado: 'nao_configurada', saldo: null, percentual: null });
  assert.deepEqual(apurarMeta(0, 0), { estado: 'sem_demanda', saldo: 0, percentual: null });
  assert.deepEqual(apurarMeta(380, 400), { estado: 'concluida', saldo: 0, percentual: 100 });
  assert.deepEqual(apurarMeta(380, 190), { estado: 'em_execucao', saldo: 190, percentual: 50 });
});

test('T25–T30 exercitam as distribuições e os exemplos oficiais de descarga', () => {
  assert.deepEqual(distribuirCotas(177, 12).cotas, [...Array(9).fill(15), 14, 14, 14]);
  assert.deepEqual(redistribuirAposFechamento(25, 30, Array(11).fill(25)).cotas, [20, ...Array(10).fill(25)]);
  assert.deepEqual(redistribuirAposFechamento(25, 31, Array(11).fill(25)).cotas, [...Array(5).fill(25), ...Array(6).fill(24)]);
  assert.deepEqual(redistribuirAposFechamento(25, 20, Array(11).fill(25)).cotas, [...Array(5).fill(26), ...Array(6).fill(25)]);
  assert.deepEqual(distribuirCotas(80, 3).cotas, [27, 27, 26]);
  for (const [jaAtendida, meta, saldo] of [[0, 270, 90], [15, 285, 105], [30, 300, 120]]) {
    assert.deepEqual(calcularDescarga(300, 300, 30, jaAtendida), { carga: 270, meta });
    assert.equal(apurarMeta(meta, 180).saldo, saldo);
  }
});

test('próxima cota zero não absorve excedente e o saldo é redistribuído', () => {
  assert.deepEqual(redistribuirAposFechamento(25, 30, [0, 25, 25]).cotas, [15, 15, 15]);
});
