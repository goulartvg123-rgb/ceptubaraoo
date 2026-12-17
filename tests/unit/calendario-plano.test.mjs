import assert from 'node:assert/strict';
import test from 'node:test';
import { apurarCalendario } from '../../manutencao/calendario.mjs';

test('calendário preserva componentes sem meta e sem mês inicial no retorno do Supabase', () => {
  const componentes = [
    { id: 'sem-meta', meta: null, mesInicio: null, cotasArquivadas: null, ajustes: [] },
    { id: 'com-meta', meta: 10, mesInicio: 12, cotasArquivadas: null, ajustes: [] },
  ];
  const dados = { componentes, mesesEncerrados: 11, lancamentos: [] };
  const [semMeta, comMeta] = apurarCalendario(dados, 'bailey', 'M', 2026);
  assert.equal(semMeta.meta, null);
  assert.deepEqual(semMeta.meses.map(mes => mes.cota), Array(12).fill(null));
  assert.equal(comMeta.meses[11].cota, 10);

  const [historico] = apurarCalendario({ ...dados, mesesEncerrados: 12 }, 'bailey', 'M', 2026);
  assert.equal(historico.semArquivo, true);
  assert.equal(historico.meta, null);
});
