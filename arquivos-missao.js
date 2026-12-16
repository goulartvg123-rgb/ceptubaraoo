function painelArquivosMissao(registroId, equipagemId, papel) {
  const painel = document.createElement('div');
  painel.className = 'arquivos-missao';
  const parametrosMissao = { p_equipagem: equipagemId, p_registro: registroId };
  const categoriasArquivo = { foto: 'Galeria de fotos', video: 'Vídeos', documento: 'Documentos', relatorio: 'Relatórios' };
  const secoes = new Map();
  let consulta;
  const mensagem = document.createElement('p');
  mensagem.setAttribute('role', 'status');
  painel.append(mensagem);

  function listar() {
    consulta ??= CEP.rpc('consultar_arquivos_missao', parametrosMissao).catch(erro => {
      consulta = undefined;
      throw erro;
    });
    return consulta;
  }

  for (const [categoria, titulo] of Object.entries(categoriasArquivo)) {
    if (papel === 'visitante' && categoria !== 'foto') continue;
    const detalhes = document.createElement('details');
    const resumo = document.createElement('summary');
    resumo.textContent = titulo;
    const corpo = document.createElement('div');
    detalhes.append(resumo, corpo);
    detalhes.addEventListener('toggle', () => {
      if (detalhes.open) atualizar(categoria);
    });
    secoes.set(categoria, { detalhes, corpo });
    painel.append(detalhes);
  }

  async function obter(arquivo) {
    const resultado = await CEP.rpc('consultar_arquivos_missao', { ...parametrosMissao, p_arquivo: arquivo.id });
    if (!resultado?.base64 || resultado.tipo !== arquivo.tipo) throw new Error('Arquivo indisponível.');
    return resultado;
  }

  async function atualizar(categoria) {
    const { corpo } = secoes.get(categoria);
    corpo.textContent = 'Carregando…';
    try {
      const lista = (await listar()).filter(arquivo => arquivo.categoria === categoria);
      corpo.replaceChildren();
      if (!lista.length) {
        corpo.textContent = 'Nenhum arquivo nesta seção.';
        return;
      }
      const grade = document.createElement('div');
      grade.className = categoria === 'foto' ? 'grade-galeria-missao' : 'lista-arquivos-missao';
      const paginas = document.createElement('div');
      const anterior = document.createElement('button');
      const proxima = document.createElement('button');
      const estado = document.createElement('span');
      anterior.textContent = 'Anterior';
      proxima.textContent = 'Próxima';
      paginas.append(anterior, estado, proxima);
      paginas.hidden = lista.length <= 12;
      corpo.append(grade, paginas);
      let pagina = 0;
      function pintar() {
        grade.replaceChildren(...lista.slice(pagina * 12, (pagina + 1) * 12).map(cartaoArquivo));
        estado.textContent = ` Página ${pagina + 1} de ${Math.ceil(lista.length / 12)} `;
        anterior.disabled = pagina === 0;
        proxima.disabled = (pagina + 1) * 12 >= lista.length;
      }
      anterior.addEventListener('click', () => { pagina--; pintar(); });
      proxima.addEventListener('click', () => { pagina++; pintar(); });
      pintar();
    } catch (erro) {
      corpo.textContent = erro.message;
    }
  }

  function cartaoArquivo(arquivo) {
    const cartao = document.createElement('div');
    const titulo = document.createElement('p');
    titulo.textContent = arquivo.nome;
    const baixar = document.createElement('button');
    baixar.type = 'button';
    baixar.textContent = 'Baixar';
    baixar.setAttribute('aria-label', 'Baixar ' + arquivo.nome);
    baixar.addEventListener('click', async () => {
      baixar.disabled = true;
      try {
        const dados = await obter(arquivo);
        CEP.baixarArquivo(dados.base64, dados.tipo, dados.nome);
      } catch (erro) {
        mensagem.textContent = erro.message;
      } finally {
        baixar.disabled = false;
      }
    });
    cartao.append(titulo, baixar);
    if (arquivo.categoria === 'foto') {
      const imagem = document.createElement('img');
      imagem.alt = arquivo.nome;
      imagem.loading = 'lazy';
      imagem.decoding = 'async';
      cartao.prepend(imagem);
      obter(arquivo).then(dados => {
        if (imagem.isConnected) imagem.src = 'data:' + dados.tipo + ';base64,' + dados.base64.replace(/\s/g, '');
      }).catch(() => { imagem.alt = 'Prévia indisponível · ' + arquivo.nome; });
    }
    if (arquivo.categoria === 'video') {
      const reproduzir = document.createElement('button');
      reproduzir.type = 'button';
      reproduzir.textContent = 'Reproduzir';
      reproduzir.addEventListener('click', async () => {
        reproduzir.disabled = true;
        try {
          const dados = await obter(arquivo);
          const video = document.createElement('video');
          video.controls = true;
          video.playsInline = true;
          video.src = 'data:' + dados.tipo + ';base64,' + dados.base64.replace(/\s/g, '');
          reproduzir.replaceWith(video);
        } catch (erro) {
          mensagem.textContent = erro.message;
          reproduzir.disabled = false;
        }
      });
      cartao.append(reproduzir);
    }
    return cartao;
  }

  if (papel === 'operador' || papel === 'administrador') {
    const detalhes = document.createElement('details');
    const resumo = document.createElement('summary');
    resumo.textContent = 'Adicionar arquivos à missão';
    const formulario = document.createElement('form');
    formulario.innerHTML = `
      <label>Tipo de arquivo <select name="categoria">
        <option value="foto">Fotos</option><option value="zip">ZIP de fotos</option>
        <option value="documento">Documentos</option><option value="relatorio">Relatórios</option>
        <option value="video">Vídeos</option>
      </select></label>
      <label>Arquivos da missão <input name="arquivos" type="file" required multiple></label>
      <p data-limite></p>
      <button type="submit">Enviar para esta missão</button>`;
    const { categoria, arquivos } = formulario.elements;
    const categoriasPermitidas = papel === 'operador' ? ['foto', 'zip'] : ['documento', 'relatorio', 'video'];
    for (const opcao of [...categoria.options]) {
      if (!categoriasPermitidas.includes(opcao.value)) opcao.remove();
    }
    const formatos = { foto: '.jpg,.jpeg,.png', zip: '.zip', documento: '.pdf', relatorio: '.pdf', video: '.mp4,.webm' };
    function configurar() {
      arquivos.value = '';
      arquivos.accept = formatos[categoria.value];
      arquivos.multiple = categoria.value !== 'zip';
      formulario.querySelector('[data-limite]').textContent = categoria.value === 'zip'
        ? 'Até 100 fotos JPEG ou PNG por ZIP, 5 MiB por foto e 50 MiB no total.'
        : 'Até 5 MiB por arquivo.';
    }
    categoria.addEventListener('change', configurar);
    configurar();
    formulario.addEventListener('submit', async evento => {
      evento.preventDefault();
      const campos = [...formulario.elements];
      const modo = categoria.value;
      const destino = modo === 'zip' ? 'foto' : modo;
      const selecionados = [...arquivos.files];
      if (!selecionados.length) return;
      campos.forEach(campo => { campo.disabled = true; });
      let salvos = 0;
      try {
        mensagem.textContent = modo === 'zip' ? 'Preparando fotos do ZIP…' : 'Preparando arquivos…';
        const lote = modo === 'zip' ? await extrairFotosMissao(selecionados[0]) : selecionados;
        if (lote.length > 100 || lote.some(arquivo => arquivo.size < 8 || arquivo.size > LIMITE_ARQUIVO_MISSAO ||
          arquivo.name.length > 180 || !formatos[destino].split(',').includes('.' + arquivo.name.split('.').pop().toLowerCase()))) {
          throw new Error('Confira os formatos e limites dos arquivos selecionados.');
        }
        for (const arquivo of lote) {
          mensagem.textContent = `Enviando ${salvos + 1} de ${lote.length}…`;
          await CEP.rpc('registrar_arquivo_missao', { ...parametrosMissao, p_categoria: destino,
            p_nome: arquivo.name, p_tipo: tipoArquivoMissao(arquivo.name), p_base64: await CEP.arquivoBase64(arquivo) });
          salvos++;
        }
        arquivos.value = '';
        mensagem.textContent = `${salvos} arquivo(s) disponível(is) na missão.`;
      } catch (erro) {
        mensagem.textContent = salvos ? `${salvos} arquivo(s) já disponível(is). ${erro.message} Você pode reenviar a seleção.` : erro.message;
      } finally {
        campos.forEach(campo => { campo.disabled = false; });
        if (salvos) {
          consulta = undefined;
          const secao = secoes.get(destino);
          if (secao.detalhes.open) await atualizar(destino);
          else secao.detalhes.open = true;
        }
      }
    });
    detalhes.append(resumo, formulario);
    painel.prepend(detalhes);
  }
  return painel;
}
