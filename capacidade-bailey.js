const CEPCapacidade = (() => {
  let equipagemBailey;
  const motor = document.getElementById('motor-bailey');
  const statusBailey = document.getElementById('status-bailey');
  const chaveCenario = 'cep-bailey-cenario-inventario';
  function documentoMotor(documento) {
    return documento
      .replace('<html lang="pt-BR">', '<html lang="pt-BR" class="sessao-confirmada legado-bailey">')
      .replace('<script src="menu-conta.js" defer></script>', '<style>#menu-conta{display:none!important}</style>')
      + '<script src="bailey-integracao.js"></script>';
  }
  async function consultarMapa() {
    try {
      const mapa = await (await CEP.arquivo('./privado/mapa-bailey')).json();
      if (mapa?.parcial === true && Array.isArray(mapa.vinculos)) {
        const quantidade = mapa.vinculos.length;
        throw new Error('Mapa Bailey parcial com ' + quantidade +
          ' vínculos. Confirme o modelo e confira os saldos dos componentes pendentes antes do cálculo operacional.');
      }
      return mapa;
    } catch (erro) {
      if (erro.status === 503) throw new Error('A comparação com a carga oficial aguarda o mapa Bailey validado.');
      throw erro;
    }
  }
  function resumir(resultado) {
    return ['Classe na condição ' + resultado.H21, resultado.H24, resultado.H25].filter(Boolean).join(' · ');
  }

  function resumirClasses(pisos, resultado) {
    if (!pisos) return resumir(resultado);
    return pisos.map(({piso, apta}) => {
      const nome = piso === 'MADEIRA' ? 'Madeira' : 'Plástico (instrução)';
      return apta ? nome + ' · Classe ' + apta.classe + ' · ' + apta.config + ' ' + apta.span + ' pés'
        : nome + ' · Sem classe apta comprovada';
    }).join(' | ');
  }

  function preencherCartoes(resultado) {
    const referencia = document.getElementById('classe-referencia');
    const imediata = document.getElementById('classe-imediata');
    if (!referencia || !imediata) return;
    referencia.textContent = resultado.referencia;
    imediata.textContent = resultado.imediata;
    const c = resultado.selecao;
    document.getElementById('estado-capacidade').textContent = [
      c.model, c.vehicle === 'LAGARTAS' ? 'Lagartas' : 'Rodas',
      { N:'Condição normal', C:'Condição com cautela', R:'Condição com risco' }[c.condition],
      resultado.usaSaldoPresumido ? 'Estimativa com saldo presumido' : 'Material-carga consultado',
    ].filter(Boolean).join(' · ');
  }

  function relacaoMaterial(pagina, material) {
    const secao = pagina.createElement('section');
    secao.className = 'bailey-relacao';
    const titulo = pagina.createElement('h3');
    titulo.textContent = 'Material para o cenário selecionado';
    secao.append(titulo);
    const quantidade = valor => Number.isSafeInteger(valor) && valor >= 0 ? valor : null;
    const formato = valor => valor === null ? '—' : String(valor);
    const itens = material.map(peca => ({
      nome: peca.A, montagem: quantidade(peca.B), aptos: quantidade(peca.C),
      reserva: quantidade(peca.K), total: quantidade(peca.L),
      faltaMontagem: quantidade(peca.O), faltaReserva: quantidade(peca.P),
      obrigatorio: peca.I === 'OBRIGATÓRIO',
    })).filter(item => item.montagem > 0 || item.total > 0);
    if (!itens.length) {
      const mensagem = pagina.createElement('p');
      mensagem.textContent = 'O motor não forneceu quantidades de montagem para esta combinação. Confira os critérios no resultado do cenário.';
      secao.append(mensagem);
      return secao;
    }

    const diagnostico = pagina.createElement('ul');
    const area = pagina.createElement('div');
    area.className = 'table-scroll';
    const tabela = pagina.createElement('table');
    tabela.setAttribute('aria-label', 'Quantidades e faltas por peça');
    const linhaCabecalho = tabela.createTHead().insertRow();
    for (const nome of ['Peça', 'Montagem', 'Reserva adicional', 'Total necessário', 'Apto e livre', 'Falta']) {
      const coluna = pagina.createElement('th');
      coluna.scope = 'col';
      coluna.textContent = nome;
      linhaCabecalho.append(coluna);
    }
    const corpo = tabela.createTBody();
    for (const item of itens) {
      const falta = item.total !== null && item.aptos !== null
        ? Math.max(0, item.total - item.aptos) : item.faltaMontagem > 0 ? item.faltaMontagem : null;
      const situacao = item.aptos === null ? 'Saldo não informado' : falta !== null ? formato(falta) : 'Reserva não avaliada';
      const linha = corpo.insertRow();
      if (falta > 0) {
        linha.className = 'bailey-material-em-falta';
        const motivo = [];
        if (item.faltaMontagem > 0) motivo.push(item.faltaMontagem + ' para montagem');
        if (item.faltaReserva > 0) motivo.push(item.faltaReserva + ' para reserva');
        const ponto = pagina.createElement('li');
        ponto.textContent = item.nome + ' · faltam ' + falta +
          (motivo.length ? ' (' + motivo.join(' e ') + ')' : '') +
          (item.obrigatorio ? ' · peça obrigatória' : '');
        diagnostico.append(ponto);
      }
      const nome = pagina.createElement('th');
      nome.scope = 'row';
      nome.textContent = item.nome;
      linha.append(nome);
      for (const valor of [item.montagem, item.reserva, item.total, item.aptos].map(formato).concat(situacao)) {
        linha.insertCell().textContent = valor;
      }
    }
    if (diagnostico.childElementCount) {
      const faltas = pagina.createElement('h4');
      faltas.textContent = 'Faltas identificadas';
      secao.append(faltas, diagnostico);
    }
    area.append(tabela);
    secao.append(area);
    return secao;
  }

  async function calcularNoPainel(eq, usuario) {
    const mapa = await consultarMapa();
    let salvo;
    try { salvo = JSON.parse(sessionStorage.getItem(chaveCenario)); } catch {}
    const cenarioSalvo = salvo && salvo.usuario === usuario?.id && salvo.equipagem === eq.id ? salvo.cenario : null;
    if (!cenarioSalvo && mapa?.regraQnt !== true) {
      throw new Error('Selecione um cenário na calculadora e compare com o saldo Supabase.');
    }
    const [{ materiais }, resposta] = await Promise.all([
      CEP.rpc('consultar_material_carga', { p_equipagem: eq.id }), CEP.arquivo('./privado/bailey'),
    ]);
    const quadro = document.createElement('iframe');
    quadro.hidden = true;
    quadro.title = 'Motor Bailey para atualização do painel';
    quadro.srcdoc = documentoMotor(await resposta.text());
    try {
      await new Promise((resolve, reject) => {
        const limite = setTimeout(() => reject(new Error('O motor Bailey não respondeu.')), 10000);
        quadro.addEventListener('load', () => { clearTimeout(limite); resolve(); }, { once: true });
        document.body.append(quadro);
      });
      const janela = quadro.contentWindow;
      for (const [campo, valor] of Object.entries({
        config: cenarioSalvo?.config, span: cenarioSalvo?.span, vehicle: cenarioSalvo?.vehicle,
        floor: cenarioSalvo?.floor, model: cenarioSalvo?.model ?? 'M2', condition: cenarioSalvo?.condition,
        desired: cenarioSalvo?.desired,
      })) {
        const controle = janela.document.getElementById('m-' + campo);
        if (!controle) throw new Error('O motor Bailey não disponibilizou o cenário.');
        if (valor !== undefined) controle.value = valor;
      }
      janela.document.querySelectorAll('[data-rate]').forEach(campo => {
        const taxa = cenarioSalvo?.rates[campo.dataset.rate];
        if (typeof taxa === 'number') campo.value = taxa * 100;
      });
      const { referencia, imediata, classesReferencia, classesImediata, selecao, usaSaldoPresumido } =
        janela.calcularCapacidadeSupabase(materiais, mapa, { classes: true });
      return { referencia: resumirClasses(classesReferencia, referencia), imediata: resumirClasses(classesImediata, imediata),
        temClassesAptas: classesReferencia !== null, selecao, usaSaldoPresumido, padrao: !cenarioSalvo, regraQnt: mapa.regraQnt === true };
    } finally {
      quadro.remove();
    }
  }

  async function abrirMotor(event, operacional) {
    const botao = event.currentTarget;
    const escopo = equipagemBailey;
    if (!escopo) return;
    botao.disabled = true;
    try {
      const documento = await (await CEP.arquivo('./privado/bailey')).text();
      if (equipagemBailey !== escopo) return;
      const independente = documento.includes('data-motor="v12-simulacao"');
      if (operacional && independente) {
        motor.addEventListener('load', () => {
          if (equipagemBailey !== escopo || motor.hidden) return;
          const pagina = motor.contentDocument;
          const formulario = pagina.getElementById('simulacao');
          if (!formulario) return;
          const titulo = pagina.querySelector('h1');
          if (titulo) titulo.textContent = 'Calculadora operacional · Bailey v12';
          const aviso = pagina.querySelector('.aviso');
          if (aviso) aviso.textContent = 'O cálculo consulta a quantidade apta e livre do material-carga.';
          for (const el of [pagina.getElementById('saldos'), pagina.getElementById('exportar'), pagina.getElementById('imprimir'), pagina.getElementById('capacidade-adicional')].filter(Boolean)) {
            (el.closest('details') || el).hidden = true;
          }
          const enviar = formulario.querySelector('button[type="submit"]');
          if (enviar) enviar.textContent = 'Calcular com material disponível';
          formulario.addEventListener('submit', evento => {
            evento.preventDefault();
            evento.stopImmediatePropagation();
            document.getElementById('comparar-bailey').click();
          }, { capture: true });
        }, { once: true });
      }
      motor.srcdoc = documentoMotor(documento);
      motor.hidden = false;
      document.getElementById('aviso-legado').hidden = false;
      document.getElementById('baixar-bailey').hidden = independente;
      document.getElementById('comparar-bailey').hidden = !operacional;
      statusBailey.textContent = '';
      motor.scrollIntoView({ block: 'start' });
    } catch (error) {
      statusBailey.textContent = error.message;
    } finally {
      botao.disabled = false;
    }
  }
  document.getElementById('abrir-bailey').addEventListener('click', evento => abrirMotor(evento, true));
  document.getElementById('simular-bailey')?.addEventListener('click', evento => abrirMotor(evento, false));

  document.getElementById('baixar-bailey').addEventListener('click', async () => {
    try {
      const arquivo = await (await CEP.arquivo('./privado/planilha-bailey')).blob();
      const url = URL.createObjectURL(arquivo);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Motor_Bailey_Editavel_v12.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      statusBailey.textContent = error.message;
    }
  });

  document.getElementById('comparar-bailey').addEventListener('click', async event => {
    const botao = event.currentTarget;
    const escopo = equipagemBailey;
    if (!escopo) return;
    const comparacao = document.getElementById('comparacao-bailey');
    comparacao.hidden = true;
    botao.disabled = true;
    try {
      const janela = motor.contentWindow;
      if (!janela.document.getElementById('m-config')) throw new Error('Selecione Capacidade Operacional dentro do motor Bailey.');
      const [{ materiais }, mapa, usuario] = await Promise.all([
        CEP.rpc('consultar_material_carga', { p_equipagem: escopo.id }),
        consultarMapa(),
        CEP.user(),
      ]);
      if (equipagemBailey !== escopo) return;
      const { referencia, imediata, materialImediato, classesReferencia, classesImediata, selecao, usaSaldoPresumido } =
        janela.calcularCapacidadeSupabase(materiais, mapa, { classes: true });
      preencherCartoes({ referencia: resumirClasses(classesReferencia, referencia), imediata: resumirClasses(classesImediata, imediata),
        selecao, usaSaldoPresumido });
      const resultadoMotor = janela.document.getElementById('v12-result');
      if (resultadoMotor && janela.document.getElementById('simulacao')) {
        const apta = janela.document.createElement('p');
        apta.textContent = 'Capacidade operacional imediata · ' + resumirClasses(classesImediata, imediata);
        const selecionado = janela.document.createElement('p');
        selecionado.textContent = 'Cenário avaliado · ' + resumir(imediata);
        resultadoMotor.replaceChildren(apta, selecionado, relacaoMaterial(janela.document, materialImediato));
        const imprimirLista = janela.document.createElement('button');
        imprimirLista.type = 'button';
        imprimirLista.textContent = 'Imprimir relatório do cálculo';
        imprimirLista.addEventListener('click', () => comparacao.querySelector('.nao-imprimir')?.click());
        resultadoMotor.append(imprimirLista);
        if (!janela.document.getElementById('estilo-material-bailey')) {
          const estilo = janela.document.createElement('link');
          estilo.id = 'estilo-material-bailey';
          estilo.rel = 'stylesheet';
          estilo.href = './visual-operacional.css';
          janela.document.head.append(estilo);
        }
      }
      if (usuario?.id) {
        try {
          sessionStorage.setItem(chaveCenario, JSON.stringify({ usuario: usuario.id, equipagem: escopo.id, cenario: selecao }));
        } catch {}
      }
      const titulo = document.createElement('h2');
      titulo.textContent = 'Capacidade de referência e imediata';
      const contexto = document.createElement('p');
      const metros = (selecao.span * .3048).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
      contexto.textContent = ['Ponte Bailey v12', selecao.model, 'Configuração ' + selecao.config,
        selecao.span + ' pés (' + metros + ' m)', 'Classe solicitada ' + selecao.desired,
        selecao.floor, selecao.vehicle, { N: 'Condição normal', C: 'Condição com cautela', R: 'Condição com risco' }[selecao.condition],
      ].filter(Boolean).join(' · ');
      const imprimir = document.createElement('button');
      imprimir.type = 'button';
      imprimir.className = 'nao-imprimir';
      imprimir.textContent = 'Imprimir relatório de capacidade';
      imprimir.addEventListener('click', () => {
        document.body.classList.add('cep-imprimir-capacidade');
        try { window.print(); } finally { document.body.classList.remove('cep-imprimir-capacidade'); }
      });
      comparacao.replaceChildren(titulo, contexto, imprimir);
      if (mapa?.regraQnt === true) {
        const origem = document.createElement('p');
        origem.textContent = 'Itens sem modelo usam a Qnt no M2. O cenário imediato usa o saldo apto e livre.';
        comparacao.append(origem);
      }
      if (usaSaldoPresumido) {
        const aviso = document.createElement('p');
        aviso.textContent = 'Estimativa provisória: o saldo operacional inclui material de origem presumida.';
        comparacao.append(aviso);
      }
      const resultados = document.createElement('div');
      resultados.className = 'split';
      comparacao.append(resultados);
      for (const [nome, resultado, classes] of [
        ['Capacidade de Referência', referencia, classesReferencia],
        ['Capacidade Operacional Imediata' + (usaSaldoPresumido ? ' · estimativa' : ''), imediata, classesImediata],
      ]) {
        const rotulo = document.createElement('h3');
        rotulo.textContent = nome;
        const resumo = document.createElement('p');
        resumo.textContent = resumir(resultado);
        const card = document.createElement('article');
        card.className = 'card';
        card.append(rotulo);
        if (classes) {
          const apta = document.createElement('p');
          apta.className = 'classe-operacional';
          apta.textContent = resumirClasses(classes, resultado);
          card.append(apta);
        }
        card.append(resumo);
        resultados.append(card);
      }
      comparacao.append(relacaoMaterial(document, materialImediato));
      comparacao.hidden = false;
      statusBailey.textContent = '';
    } catch (error) {
      statusBailey.textContent = error.message;
      const resultadoMotor = motor.contentDocument?.getElementById('v12-result');
      if (resultadoMotor) resultadoMotor.textContent = error.message;
    } finally {
      botao.disabled = false;
    }
  });

  function lerBaseLocalBailey() {
    if (!window.indexedDB) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const abrir = indexedDB.open('bailey-central-v6');
      abrir.onupgradeneeded = () => {
        abrir.transaction.abort();
        resolve(null);
      };
      abrir.onerror = () => reject(abrir.error);
      abrir.onsuccess = () => {
        const banco = abrir.result;
        try {
          if (!banco.objectStoreNames.contains('state')) {
            resolve(null);
            return;
          }
          const leitura = banco.transaction('state').objectStore('state').get('master');
          leitura.onsuccess = () => resolve(leitura.result ?? null);
          leitura.onerror = () => reject(leitura.error);
        } finally {
          banco.close();
        }
      };
    });
  }

  document.getElementById('exportar-legado').addEventListener('click', async event => {
    const botao = event.currentTarget;
    botao.disabled = true;
    try {
      const { equipagens } = await CEP.rpc('contexto_equipagens');
      if (!equipagens.some(e => e.codigo === 'bailey' && e.papel === 'administrador')) {
        throw new Error('A exportação requer acesso administrativo à Bailey.');
      }
      const legado = motor.contentWindow?.BaileyStore;
      if (legado) await legado.ready;
      const chaves = ['pontes-v3', 'bailey-manutencao-metas-v1', 'bailey-stock-v12-v1', 'bailey.saved-capacity.v1'];
      const dados = {
        versao: 1,
        origem: 'Arquivo local legado — para revisão, sem valor de registro oficial',
        exportado_em: new Date().toISOString(),
        armazenamento_local: Object.fromEntries(chaves.map(chave => [chave, localStorage.getItem(chave)])),
        estado_bailey: legado ? legado.get() : await lerBaseLocalBailey(),
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bailey-registros-locais.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      statusBailey.textContent = 'Arquivo local exportado para revisão.';
    } catch (erro) {
      statusBailey.textContent = erro.message;
    } finally {
      botao.disabled = false;
    }
  });
  window.addEventListener('message', async evento => {
    const escopo = equipagemBailey;
    const dados = evento.data;
    if (!escopo || motor.hidden || evento.origin !== location.origin || evento.source !== motor.contentWindow
      || dados?.tipo !== 'cep-bailey-simulacao' || !['M1', 'M2'].includes(dados.modelo)
      || typeof dados.config !== 'string' || dados.config.length > 24
      || !Number.isInteger(dados.vao) || dados.vao < 30 || dados.vao > 210 || dados.vao % 10
      || !Number.isSafeInteger(dados.classe) || dados.classe < 1
      || typeof dados.conclusao !== 'string' || !dados.conclusao || dados.conclusao.length > 240) return;
    try {
      const usuario = await CEP.user();
      if (!usuario?.id || equipagemBailey !== escopo) return;
      const { modelo, config, vao, classe, conclusao } = dados;
      sessionStorage.setItem('cep-bailey-ultima-simulacao', JSON.stringify({
        usuario: usuario.id, equipagem: escopo.id, modelo, config, vao, classe, conclusao,
      }));
    } catch {
      // A simulação continua disponível na calculadora se a sessão ou o armazenamento falhar.
    }
  });

  function configurar(equipagem) {
    equipagemBailey = equipagem;
    const abrir = document.getElementById('abrir-bailey');
    abrir.hidden = !equipagem;
    const simular = document.getElementById('simular-bailey');
    if (simular) simular.hidden = !equipagem;
    for (const id of ['motor-bailey','aviso-legado','baixar-bailey','comparar-bailey','comparacao-bailey']) {
      document.getElementById(id).hidden = true;
    }
    document.getElementById('exportar-legado').hidden = equipagem?.papel !== 'administrador';
    motor.removeAttribute('srcdoc');
    statusBailey.textContent = '';
    if (document.getElementById('classe-referencia')) {
      for (const id of ['classe-referencia','classe-imediata']) document.getElementById(id).textContent = 'Em aberto';
      if (equipagem) CEP.user().then(usuario => calcularNoPainel(equipagem, usuario)).then(resultado => {
        if (equipagemBailey === equipagem && !motor.hidden) return;
        if (equipagemBailey === equipagem) preencherCartoes(resultado);
      }).catch(erro => {
        if (equipagemBailey === equipagem && motor.hidden) document.getElementById('estado-capacidade').textContent = erro.message;
      });
    }
  }

  return { configurar, calcularNoPainel };
})();
