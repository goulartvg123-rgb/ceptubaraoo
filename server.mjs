import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzip } from 'node:zlib';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('.', import.meta.url));
const supabase = process.env.CEP_SUPABASE_URL || 'https://motfcjpncjqrkdwvxihw.supabase.co';
const apikey = process.env.CEP_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_mgfOXdvaWZVx8eEEXGlHVg_tr0PG3dl';
if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(apikey)) throw new Error('Configure apenas a chave publicável do Supabase.');
const urlSupabase = new URL(supabase);
if (urlSupabase.protocol !== 'https:' || urlSupabase.username || urlSupabase.password ||
    urlSupabase.pathname !== '/' || urlSupabase.search || urlSupabase.hash) {
  throw new Error('Configure a origem HTTPS do Supabase.');
}
const publicFiles = new Set([
  'index.html', 'entrada.html', 'visitante.html', 'acesso.html', 'administracao.html',
  'capacidade.html', 'capacidade.js', 'capacidade-bailey.js', 'materiais.html', 'cautelas.html', 'operacao.html', 'solicitacoes.html',
  'visual-operacional.css', 'visual-operacional.js', 'painel-operacional.js',
  'conta.css', 'sessao.js', 'menu-conta.js', 'administracao.js', 'materiais.js',
  'navegacao-piloto.js', 'identificacao.html', 'identificacao.js', 'cautelas.js', 'operacao.js', 'solicitacoes.js', 'bailey-integracao.js', 'preventiva.html', 'preventiva.js', 'manutencao/calendario.mjs', 'manutencao/exercicio.mjs', 'manutencao/calculos.mjs', 'acervo.html', 'acervo.js', 'arquivos-missao.js', 'zip-missao.js', 'fflate.js', 'qrcode.js', 'leitor-qr.js', 'jsqr.js',
]);
const planilha = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const privateFiles = {
  '/privado/conferencia-bailey': ['validacao-missao05/bailey-conferencia-privado.xlsx', planilha, true],
  '/privado/validacao-mapa-bailey': ['validacao-missao05/bailey-mapa-privado.xlsx', planilha, true],
  '/privado/mapa-bailey': ['mapa-bailey.json', 'application/json'],
  '/privado/manual-fichas-bailey': ['manual-m2-fichas.json', 'application/json'],
  '/privado/bailey': ['bailey.html', 'text/html; charset=utf-8'],
  '/privado/planilha-bailey': ['bailey.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
};

async function autorizarRPC(authorization, rpc) {
  const response = await fetch(urlSupabase.origin + '/rest/v1/rpc/' + rpc, {
    method: 'POST',
    headers: { apikey, Authorization: authorization, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(7000),
  });
  if ([401, 403].includes(response.status)) return response.status;
  if (!response.ok) throw new Error('Falha ao consultar autorização');
  return (await response.json()) === true ? 200 : 403;
}

const expandir = promisify(gunzip);

async function lerArquivoBailey(authorization, filename) {
  async function lerParte(parte) {
    const resposta = await fetch(urlSupabase.origin + '/rest/v1/rpc/ler_arquivo_bailey', {
      method: 'POST',
      headers: { apikey, Authorization: authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_arquivo: filename, p_parte: parte }),
      signal: AbortSignal.timeout(12000),
    });
    if (!resposta.ok) throw new Error('Parte do arquivo indisponível');
    const dados = await resposta.json();
    if (!dados || !Number.isInteger(dados.total) || dados.total < 1 || dados.total > 16 ||
        typeof dados.base64 !== 'string' || !dados.base64.length) throw new Error('Arquivo incompleto');
    return { total: dados.total, bytes: Buffer.from(dados.base64, 'base64') };
  }
  const primeira = await lerParte(0);
  const partes = [primeira.bytes];
  for (let inicio = 1; inicio < primeira.total; inicio += 4) {
    const lote = await Promise.all(Array.from({ length: Math.min(4, primeira.total - inicio) },
      (_, indice) => lerParte(inicio + indice)));
    if (lote.some(parte => parte.total !== primeira.total)) throw new Error('Arquivo inconsistente');
    partes.push(...lote.map(parte => parte.bytes));
  }
  return expandir(Buffer.concat(partes), { maxOutputLength: 16 * 1024 * 1024 });
}

export function servidor({ privateDir = process.env.CEP_PRIVATE_DIR, autorizar = token => autorizarRPC(token, 'autorizar_arquivo_bailey'),
  autorizarInstrumentos = token => autorizarRPC(token, 'autorizar_instrumentos_piloto'),
  lerRemoto = lerArquivoBailey } = {}) {
  return createServer(async (request, response) => {
    if (process.env.CEP_LOG_REQUESTS === '1') {
      response.once('finish', () => {
        if (response.statusCode >= 500) console.error(JSON.stringify({ evento: 'resposta_servidor', status: response.statusCode }));
      });
    }
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Frame-Options', 'SAMEORIGIN');
    const responder = (status, body = '') => {
      response.statusCode = status;
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    if (!['GET', 'HEAD'].includes(request.method)) return responder(405);
    const path = request.url.split('?')[0];
    if (path === '/saude') {
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      return responder(200, '{"status":"ok"}');
    }
    if (Object.hasOwn(privateFiles, path)) {
      const authorization = request.headers.authorization;
      if (!authorization || !/^Bearer [\w.-]+$/.test(authorization)) return responder(401);
      try {
        const [filename, contentType, instrumento] = privateFiles[path];
        const status = await (instrumento ? autorizarInstrumentos : autorizar)(authorization);
        if (status !== 200) return responder(status);
        const local = privateDir ? await readFile(join(privateDir, filename)).catch(erro => {
          if (erro.code !== 'ENOENT') throw erro;
          return null;
        }) : null;
        const remoto = {
          'bailey.html': 'simulacao-v12.html',
          'mapa-bailey.json': 'mapa-bailey.json',
          'manual-m2-fichas.json': 'manual-m2-fichas.json',
        }[filename];
        if (!local && !remoto) return responder(503);
        const content = local || await lerRemoto(authorization, remoto);
        response.setHeader('Vary', 'Authorization');
        response.setHeader('Content-Type', contentType);
        response.setHeader('Content-Disposition', 'attachment; filename="' + basename(filename) + '"');
        return responder(200, content);
      } catch {
        return responder(503);
      }
    }
    const prototipo = {
      '/prototipo-visual/': ['index.html', 'text/html; charset=utf-8'],
      '/prototipo-visual/visual.css': ['visual.css', 'text/css; charset=utf-8'],
      '/prototipo-visual/visual.js': ['visual.js', 'text/javascript; charset=utf-8'],
      '/prototipo-visual/brasao-cep.png': ['brasao-cep.png', 'image/png'],
      '/prototipo-visual/brasao-cep-transparente.png': ['brasao-cep-transparente.png', 'image/png'],
      '/prototipo-visual/brasao-batalhao-cautela.png': ['brasao-batalhao-cautela.png', 'image/png'],
      '/prototipo-visual/ponte.webp': ['ponte.webp', 'image/webp'],
    };
    if (path === '/prototipo-visual') {
      response.setHeader('Location', '/prototipo-visual/');
      return responder(308);
    }
    if (Object.hasOwn(prototipo, path)) {
      try {
        const [arquivo, tipo] = prototipo[path];
        const conteudo = await readFile(join(root, 'docs', 'prototipo-visual', arquivo));
        response.setHeader('Content-Type', tipo);
        return responder(200, conteudo);
      } catch {
        return responder(404);
      }
    }
    if (/^\/assets\/acervo-cep\/(?:miniaturas|complementares)\/\d{2}_[a-z_]+\.webp$/.test(path)) {
      try {
        const conteudo = await readFile(join(root,path.slice(1)));
        response.setHeader('Content-Type','image/webp');
        return responder(200,conteudo);
      } catch {
        return responder(404);
      }
    }
    const filename = path === '/' ? 'index.html' : path.slice(1);
    if (!publicFiles.has(filename)) return responder(404);
    const contentType = /\.m?js$/.test(filename) ? 'text/javascript' : filename.endsWith('.css') ? 'text/css' : 'text/html';
    response.setHeader('Content-Type', contentType + '; charset=utf-8');
    try {
      const conteudo = await readFile(join(root, ({ 'qrcode.js': 'node_modules/qrcode-generator/dist/qrcode.js', 'jsqr.js': 'node_modules/jsqr/dist/jsQR.js' })[filename] ?? filename));
      if (filename === 'sessao.js') {
        const config = JSON.stringify({ url: urlSupabase.origin, chavePublicavel: apikey });
        return responder(200, 'globalThis.CEP_CONFIG = ' + config + ';\n' + conteudo.toString('utf8'));
      }
      return responder(200, conteudo);
    } catch {
      return responder(404);
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const noRender = process.env.RENDER === 'true';
  const porta = Number(process.env.PORT || (noRender ? 10000 : 4173));
  const endereco = process.env.HOST || (noRender ? '0.0.0.0' : '127.0.0.1');
  const app = servidor();
  app.once('error', erro => {
    console.error('Falha ao abrir a porta HTTP:', erro.code || erro.name);
    process.exitCode = 1;
  });
  app.listen(porta, endereco, () => {
    const { address, port } = app.address();
    console.log('CEP Tubarão pronto em %s:%d (verificação em /saude)', address, port);
  });
}
