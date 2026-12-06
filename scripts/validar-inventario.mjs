import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const equipagens = new Set(['bailey', 'portada_leve', 'passadeira', 'cordas', 'bote', 'motor_popa']);
const condicoes = ['apto', 'cautelado', 'avaliacao', 'manutencao', 'inservivel', 'perdido'];
const inteiro = valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 2147483647;
const texto = (valor, limite) => typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= limite;
const codigoNormalizado = valor => valor.normalize('NFC').trim().toUpperCase();

export function simularInventario(dados, existentes = []) {
  if (!Array.isArray(dados) || !dados.length) throw new Error('O inventário deve ser uma lista de materiais.');
  if (!Array.isArray(existentes) || existentes.some(r => !r || !equipagens.has(r.equipagem) || !texto(r.codigo, 80))) {
    throw new Error('A relação existente deve listar equipagens e códigos válidos.');
  }
  const chave = (equipagem, codigo) => JSON.stringify([equipagem, codigoNormalizado(codigo)]);
  const jaCadastrados = new Set(existentes.map(r => chave(r.equipagem, r.codigo)));
  const chaves = new Set();
  const erros = [];
  const plano = [];
  for (const [i, linha] of dados.entries()) {
    const r = linha ?? {};
    const errosAntes = erros.length;
    const erro = mensagem => erros.push('Registro ' + (i + 1) + ' · ' + mensagem);
    if (!equipagens.has(r.equipagem) || !texto(r.codigo, 80) || !texto(r.nome, 200)
      || !texto(r.documento, 200) || !texto(r.justificativa, 1000)
      || (r.modelo != null && !texto(r.modelo, 100))) {
      erro('equipagem, identificação ou referência documental incompleta');
    }
    if (![r.carga, r.fisico, ...condicoes.map(c => r[c])].every(inteiro)) {
      erro('quantitativos ausentes, negativos ou fora do limite');
    } else if (condicoes.filter(c => c !== 'perdido').reduce((soma, c) => soma + r[c], 0) !== r.fisico) {
      erro('condições físicas não totalizam o inventário físico');
    }
    if (texto(r.codigo, 80)) {
      const id = chave(r.equipagem, r.codigo);
      if (chaves.has(id)) erro('código duplicado na equipagem após padronização');
      if (jaCadastrados.has(id)) erro('código já registrado na equipagem');
      chaves.add(id);
    }
    if (erros.length === errosAntes) {
      plano.push({
        equipagem: r.equipagem, codigo: codigoNormalizado(r.codigo), nome: r.nome.trim(),
        modelo: r.modelo?.trim() ?? null, documento: r.documento.trim(), justificativa: r.justificativa.trim(),
        carga: r.carga, fisico: r.fisico, ...Object.fromEntries(condicoes.map(c => [c, r[c]])),
      });
    }
  }
  if (erros.length) return { inconsistencias: erros, gravacao: false };
  plano.sort((a, b) => chave(a.equipagem, a.codigo).localeCompare(chave(b.equipagem, b.codigo), 'en'));
  const porEquipagem = {};
  let dependemDeDocumentos = 0;
  for (const r of plano) {
    porEquipagem[r.equipagem] = (porEquipagem[r.equipagem] ?? 0) + 1;
    if (condicoes.some(c => c !== 'apto' && r[c] > 0)) dependemDeDocumentos++;
  }
  return {
    lote: createHash('sha256').update(JSON.stringify(plano)).digest('hex'),
    registros: plano.length, porEquipagem, dependemDeDocumentos,
    catalogoExistenteComparado: existentes.length, inconsistencias: [], gravacao: false,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [arquivo, catalogo] = process.argv.slice(2);
    if (!arquivo) throw new Error('Indique o inventário JSON privado e, opcionalmente, o catálogo existente.');
    const dados = JSON.parse(await readFile(arquivo, 'utf8'));
    const existentes = catalogo ? JSON.parse(await readFile(catalogo, 'utf8')) : [];
    const resultado = simularInventario(dados, existentes);
    console.log(JSON.stringify(resultado, null, 2));
    if (resultado.inconsistencias.length) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'O arquivo não contém JSON válido.' : error.message);
    process.exitCode = 1;
  }
}
