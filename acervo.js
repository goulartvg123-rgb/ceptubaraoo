const el = id => document.getElementById(id);
const eq = el('equipagem');
const form = el('registro');
const statusAcervo = el('status');
const parametros = new URLSearchParams(location.search);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let registro = uuid.test(parametros.get('registro') || '') ? parametros.get('registro') : null;
let idNovo;
let papeis = new Map();
let administradorGeral = false;
const categorias = {
  missao: 'Emprego ou missão', foto: 'Registro fotográfico', documento: 'Documento oficial',
  manual: 'Manual oficial', procedimento: 'Procedimento oficial', conhecimento_pratico: 'Conhecimento prático',
};

function cartao(item) {
  const secao = document.createElement('section');
  const titulo = document.createElement('h2');
  titulo.textContent = item.titulo;
  secao.append(titulo);
  for (const detalhe of [categorias[item.tipo], item.referencia, item.data_referencia, item.descricao].filter(Boolean)) {
    const campo = document.createElement('p');
    campo.textContent = detalhe;
    secao.append(campo);
  }
  const url = new URL('./acervo.html', location.href);
  url.searchParams.set('equipagem', eq.value);
  url.searchParams.set('registro', item.id);
  const link = document.createElement('a');
  link.href = url.href;
  link.textContent = 'Link do registro';
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.textContent = 'Mostrar QR Code';
  botao.addEventListener('click', () => {
    try {
      const codigo = qrcode(0, 'M');
      codigo.addData(url.href);
      codigo.make();
      const imagem = document.createElement('img');
      imagem.src = codigo.createDataURL(3, 12);
      imagem.alt = 'QR Code para abrir o registro após autenticação';
      botao.replaceWith(imagem);
    } catch {
      statusAcervo.textContent = 'Não foi possível gerar o QR Code.';
    }
  });
  secao.append(link, botao);
  const papel = papeis.get(eq.value);
  const podeExcluir = administradorGeral || papel === 'administrador';
  if (item.tipo === 'missao') secao.append(painelArquivosMissao(item.id, eq.value, papel, podeExcluir));
  if (papel !== 'visitante' || administradorGeral && ['foto','missao'].includes(item.tipo)) {
    secao.append(painelAnexo(item.id, eq.value, item.tipo !== 'missao',
      item.tipo === 'foto' ? item : null, podeExcluir && ['foto','missao'].includes(item.tipo)));
  }
  return secao;
}

async function carregar() {
  eq.disabled = true;
  el('cadastro').hidden = papeis.get(eq.value) !== 'administrador' || Boolean(registro);
  el('todos').hidden = !registro;
  try {
    const itens = await CEP.rpc('consultar_acervo', { p_equipagem: eq.value, p_registro: registro });
    el('registros').replaceChildren(...itens.map(cartao));
    return itens.length ? '' : 'Nenhum registro encontrado.';
  } catch (error) {
    el('registros').replaceChildren();
    return error.message;
  } finally {
    eq.disabled = false;
  }
}

async function navegar() {
  idNovo = undefined;
  registro = null;
  statusAcervo.textContent = await carregar();
}
el('todos').addEventListener('click', navegar);
eq.addEventListener('change', navegar);
form.addEventListener('input', () => { idNovo = undefined; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const botao = event.submitter;
  botao.disabled = eq.disabled = true;
  try {
    const dados = Object.fromEntries(new FormData(form));
    idNovo ??= crypto.randomUUID();
    await CEP.rpc('registrar_acervo', { ...dados, p_data: dados.p_data || null, p_equipagem: eq.value, p_id: idNovo });
    if (dados.p_tipo === 'missao') {
      const url = new URL(location.href);
      url.searchParams.set('equipagem', eq.value);
      url.searchParams.set('registro', idNovo);
      location.assign(url);
      return;
    }
    idNovo = undefined;
    form.reset();
    const mensagem = await carregar();
    statusAcervo.textContent = ['Registro salvo.', mensagem].filter(Boolean).join(' ');
  } catch (error) {
    statusAcervo.textContent = error.message;
  } finally {
    botao.disabled = eq.disabled = false;
  }
});

CEP.rpc('contexto_equipagens').then(async ({ geral, equipagens }) => {
  administradorGeral = geral;
  CEPVisual.contexto({ geral, equipagens });
  const permitidas = equipagens;
  papeis = new Map(equipagens.map(e => [e.id, e.papel]));
  if (!permitidas.length) {
    statusAcervo.textContent = 'Acesso ao acervo indisponível para esta conta.';
    return;
  }
  eq.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  const indicada = parametros.get('equipagem');
  if (permitidas.some(e => e.id === indicada)) eq.value = indicada;
  else if (registro) {
    statusAcervo.textContent = 'Acesso ao registro indisponível para esta conta.';
    el('selecao').hidden = false;
    el('todos').hidden = false;
    return;
  }
  CEPNavegacao.equipagem(eq);
  CEPNavegacao.mostrar(eq);
  el('selecao').hidden = false;
  statusAcervo.textContent = await carregar();
 }).catch(error => {
  statusAcervo.textContent = error.message;
  const indicada = parametros.get('equipagem');
  if (error.status === 401) {
    const entrar = el('entrar-acervo');
    entrar.hidden = false;
    if (registro && uuid.test(indicada || '')) entrar.addEventListener('click', () => {
      sessionStorage.setItem('cep_acervo_pendente', JSON.stringify({ equipagem: indicada, registro }));
    });
  }
});

function painelAnexo(registroId, equipagemId, permiteNovo, mostrarFoto, podeExcluir) {
  const detalhes = document.createElement('details');
  const resumo = document.createElement('summary');
  resumo.textContent = mostrarFoto ? 'Foto do registro' : permiteNovo ? 'Anexo privado' : 'Anexo anterior da missão';
  const corpo = document.createElement('div');
  detalhes.append(resumo, corpo);
  async function atualizar() {
    corpo.textContent = 'Consultando anexo…';
    try {
      const parametros = { p_equipagem: equipagemId, p_registro: registroId };
      const metadados = await CEP.rpc('acervo_anexo', { ...parametros, p_conteudo: false });
      corpo.replaceChildren();
      if (metadados) {
        let conteudo;
        const obterArquivo = async () => {
          conteudo ??= CEP.rpc('acervo_anexo', { ...parametros, p_conteudo: true }).catch(erro => {
            conteudo = undefined;
            throw erro;
          });
          return conteudo;
        };
        if ((mostrarFoto || podeExcluir) && ['image/jpeg', 'image/png'].includes(metadados.tipo)) {
          corpo.append(miniaturaAcervo({
            titulo: mostrarFoto?.titulo || 'Foto anterior da missão', descricao: mostrarFoto?.descricao, obterArquivo,
            excluir: podeExcluir ? () => CEP.rpc('excluir_foto_acervo', parametros) : null,
            aoExcluir: async () => {
              const mensagem = await carregar();
              statusAcervo.textContent = ['Foto retirada do acervo.', mensagem].filter(Boolean).join(' ');
              statusAcervo.tabIndex = -1;
              statusAcervo.focus();
            },
            nomeArquivo: arquivo => 'Acervo-' + registroId + (arquivo.tipo === 'image/png' ? '.png' : '.jpg'),
          }));
          return;
        }
        const baixar = document.createElement('button');
        baixar.type = 'button';
        baixar.textContent = 'Baixar anexo';
        baixar.addEventListener('click', async () => {
          baixar.disabled = true;
          try {
            const arquivo = await obterArquivo();
            const extensao = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[arquivo?.tipo];
            if (!extensao || !arquivo.base64) throw new Error('Anexo indisponível.');
            CEP.baixarArquivo(arquivo.base64, arquivo.tipo, 'Acervo-' + registroId + '.' + extensao);
          } catch (error) {
            statusAcervo.textContent = error.message;
          } finally {
            baixar.disabled = false;
          }
        });
        corpo.append(baixar);

      } else {
        const vazio = document.createElement('p');
        vazio.textContent = 'Nenhum arquivo associado.';
        corpo.append(vazio);
        if (!permiteNovo || papeis.get(equipagemId) !== 'administrador') return;
        const formulario = document.createElement('form');
        const label = document.createElement('label');
        label.textContent = 'PDF, JPEG ou PNG até 2 MiB ';
        const arquivo = document.createElement('input');
        arquivo.type = 'file';
        arquivo.accept = 'application/pdf,image/jpeg,image/png';
        arquivo.required = true;
        label.append(arquivo);
        const enviar = document.createElement('button');
        enviar.textContent = 'Anexar arquivo';
        formulario.append(label, enviar);
        formulario.addEventListener('submit', async event => {
          event.preventDefault();
          const selecionado = arquivo.files[0];
          enviar.disabled = true;
          try {
            if (!selecionado || selecionado.size > 2097152) throw new Error('Selecione um arquivo de até 2 MiB.');
            const conteudo = await CEP.arquivoBase64(selecionado);
            await CEP.rpc('acervo_anexar', { ...parametros, p_tipo: selecionado.type, p_base64: conteudo });
            statusAcervo.textContent = 'Anexo preservado no acervo.';
            await atualizar();
          } catch (error) {
            statusAcervo.textContent = error.message;
          } finally {
            enviar.disabled = false;
          }
        });
        corpo.append(formulario);
      }
    } catch (error) {
      corpo.textContent = error.message;
    }
  }
  detalhes.addEventListener('toggle', () => { if (detalhes.open) atualizar(); });
  detalhes.open = Boolean(mostrarFoto);
  return detalhes;
}
