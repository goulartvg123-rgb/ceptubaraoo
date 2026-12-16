const LIMITE_ARQUIVO_MISSAO = 5 * 1024 * 1024;
const LIMITE_ZIP_MISSAO = 50 * 1024 * 1024;
const TIPOS_ARQUIVO_MISSAO = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm',
};

function tipoArquivoMissao(nome) {
  const extensao = nome.split('.').pop().toLowerCase();
  return Object.hasOwn(TIPOS_ARQUIVO_MISSAO, extensao) ? TIPOS_ARQUIVO_MISSAO[extensao] : '';
}

async function extrairFotosMissao(arquivo) {
  if (arquivo.size > LIMITE_ZIP_MISSAO) throw new Error('O ZIP deve ter até 50 MiB.');
  const fotos = [];
  let total = 0;
  let abertos = 0;
  let entradas = 0;
  const zip = new fflate.Unzip(entrada => {
    if (++entradas > 1000) throw new Error('O ZIP contém entradas demais.');
    const partes = entrada.name.split(/[\\/]/).filter(Boolean);
    const nome = partes.at(-1);
    if (!nome || entrada.name.endsWith('/') || partes.some(parte => parte.startsWith('.')) ||
      partes.includes('__MACOSX')) return;
    const tipo = tipoArquivoMissao(nome);
    if (!tipo.startsWith('image/')) return;
    if (fotos.length + abertos >= 100 || entrada.originalSize > LIMITE_ARQUIVO_MISSAO) {
      throw new Error('Use até 100 fotos por ZIP e até 5 MiB por foto.');
    }
    const blocos = [];
    let tamanho = 0;
    abertos++;
    entrada.ondata = (erro, bytes, final) => {
      if (erro) throw erro;
      tamanho += bytes.length;
      total += bytes.length;
      if (tamanho > LIMITE_ARQUIVO_MISSAO || total > LIMITE_ZIP_MISSAO) {
        throw new Error('O ZIP deve conter até 50 MiB de fotos e até 5 MiB por foto.');
      }
      blocos.push(bytes);
      if (final) {
        fotos.push(new File(blocos, nome, { type: tipo }));
        abertos--;
      }
    };
    entrada.start();
  });
  zip.register(fflate.UnzipInflate);
  for (let inicio = 0; inicio < arquivo.size; inicio += 65536) {
    const bloco = await arquivo.slice(inicio, inicio + 65536).arrayBuffer();
    zip.push(new Uint8Array(bloco), inicio + bloco.byteLength === arquivo.size);
  }
  if (abertos || !fotos.length) throw new Error('Selecione um ZIP válido com fotos JPEG ou PNG.');
  return fotos;
}
