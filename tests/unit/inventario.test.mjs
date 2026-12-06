import test from 'node:test';
import assert from 'node:assert/strict';
import { simularInventario } from '../../scripts/validar-inventario.mjs';

const item = {
  equipagem: 'bailey', codigo: 'hml-1', nome: 'HML', documento: 'HML-02', justificativa: 'Teste',
  carga: 10, fisico: 9, apto: 8, cautelado: 1, avaliacao: 0, manutencao: 0, inservivel: 0, perdido: 2,
};

test('gera lote determinístico e registra dependências sem gravação', () => {
  const outro = { ...item, equipagem: 'bote' };
  const resultado = simularInventario([item, outro]);
  assert.equal(resultado.lote, simularInventario([outro, { ...item, codigo: ' HML-1 ' }]).lote);
  assert.deepEqual(resultado.porEquipagem, { bailey: 1, bote: 1 });
  assert.equal(resultado.dependemDeDocumentos, 2);
  assert.equal(resultado.gravacao, false);
});

test('recusa duplicatas normalizadas, colisões com catálogo e saldos incoerentes', () => {
  const resultado = simularInventario(
    [item, { ...item, codigo: 'HML-1 ', fisico: 0 }],
    [{ equipagem: 'bailey', codigo: 'Hml-1' }],
  );
  assert.equal(resultado.inconsistencias.length, 4);
  assert.equal(resultado.lote, undefined);
});
