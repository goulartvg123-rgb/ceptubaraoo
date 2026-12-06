import { readFile } from 'node:fs/promises';

const equipagens = new Set(['bailey', 'portada_leve', 'passadeira', 'cordas', 'bote', 'motor_popa']);
const condicoes = ['apto', 'cautelado', 'avaliacao', 'manutencao', 'inservivel', 'perdido'];
const inteiro = valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 2147483647;
const texto = (valor, limite) => typeof valor === 'string' && valor.trim().length > 0 && valor.trim().length <= limite;

try {
  const arquivo = process.argv[2];
  if (!arquivo) throw new Error('Indique o caminho do inventário JSON privado.');
  const dados = JSON.parse(await readFile(arquivo, 'utf8'));
  if (!Array.isArray(dados) || !dados.length) throw new Error('O inventário deve ser uma lista de materiais.');
  const chaves = new Set();
  const erros = [];
  let comDependencias = 0;
  for (const [i, linha] of dados.entries()) {
    const r = linha ?? {};
    const erro = mensagem => erros.push('Registro ' + (i + 1) + ' · ' + mensagem);
    if (!equipagens.has(r.equipagem) || !texto(r.codigo, 80) || !texto(r.nome, 200)
      || !texto(r.documento, 200) || !texto(r.justificativa, 1000)) {
      erro('equipagem, identificação ou referência documental incompleta');
    }
    if (![r.carga, r.fisico, ...condicoes.map(c => r[c])].every(inteiro)) {
      erro('quantitativos ausentes, negativos ou fora do limite');
    } else {
      if (condicoes.filter(c => c !== 'perdido').reduce((soma, c) => soma + r[c], 0) !== r.fisico) {
        erro('condições físicas não totalizam o inventário físico');
      }
      if (condicoes.some(c => c !== 'apto' && r[c] > 0)) comDependencias++;
    }
    if (typeof r.codigo === 'string') {
      const chave = JSON.stringify([r.equipagem, r.codigo.trim()]);
      if (chaves.has(chave)) erro('código duplicado na equipagem');
      chaves.add(chave);
    }
  }
  if (erros.length) throw new Error(erros.join('\n'));
  console.log(dados.length + ' registro(s) validados estruturalmente. ' + comDependencias +
    ' requerem documentos de cautelas, manutenção ou perdas. Nenhuma gravação realizada.');
} catch (error) {
  console.error(error instanceof SyntaxError ? 'O arquivo não contém JSON válido.' : error.message);
  process.exitCode = 1;
}
