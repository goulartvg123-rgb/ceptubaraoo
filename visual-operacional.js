const CEPVisual = (() => {
  const main = document.querySelector('main');
  if (!main) return null;
  const rota = location.pathname.split('/').pop();
  const painelGeral = document.body.classList.contains('pagina-painel-geral');
  const menuExistente = document.getElementById('menu-conta');
  const telaMovel = matchMedia('(max-width:760px)');
  const rotas = {
    materiais: ['materiais.html','Material-carga e conferências'],
    preventiva: ['preventiva.html','Manutenção'],
    cautelas: ['cautelas.html','Cautelas e devoluções'],
    operacao: ['operacao.html','Histórico operacional'],
    acervo: ['acervo.html','Acervo e missões'],
  };
  const operavel = e => ['operador','administrador'].includes(e.papel);
  const criar = (tag, classe, texto) => {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto !== undefined) el.textContent = texto;
    return el;
  };
  const simbolosGestao = {
    'solicitacoes.html':'＋',
    'materiais.html':'▤',
    'capacidade.html':'▦',
    'cautelas.html':'⇄',
    'operacao.html':'◷',
    'preventiva.html':'◇',
    'acervo.html':'▱',
    'administracao.html':'⚙︎',
    'identificacao.html':'⊞',
  };
  function decorarAcesso(elemento, pagina) {
    if (!Object.hasOwn(simbolosGestao,pagina) || elemento.querySelector('.cep-simbolo-gestao')) return;
    const simbolo = criar('span','cep-simbolo-gestao',simbolosGestao[pagina]);
    simbolo.setAttribute('aria-hidden','true');
    elemento.classList.add('cep-acesso-com-simbolo');
    elemento.prepend(simbolo);
  }
  function url(pagina, eq, alvo) {
    const destino = new URL('./' + pagina, location.href);
    if (eq) destino.searchParams.set('equipagem',eq);
    if (alvo) destino.hash = alvo;
    return destino.href;
  }
  function link(texto, pagina, eq, alvo, classe = 'nav-link') {
    const a = criar('a',classe,texto);
    a.href = url(pagina,eq,alvo);
    if (pagina === rota && !alvo && (pagina !== 'index.html' || !eq && !new URL(location.href).searchParams.has('equipagem'))) a.setAttribute('aria-current','page');
    return a;
  }
  const botao = (texto, classe = '') => {
    const b = criar('button',classe,texto);
    b.type = 'button';
    return b;
  };
  const mast = criar('header','mast');
  const menuBotao = botao('☰','icon-button cep-colapsar');
  menuBotao.setAttribute('aria-controls','lateral');
  menuBotao.setAttribute('aria-label','Recolher menu');
  menuBotao.hidden = true;
  const brasao = criar('img','brasao-cep');
  brasao.src = './prototipo-visual/brasao-cep-transparente.png';
  brasao.alt = 'Brasão da Companhia de Engenharia de Pontes — Tubarão';
  brasao.width = brasao.height = 64;
  const brand = criar('div','brand');
  brand.append(criar('span','','Companhia de Engenharia de Pontes'),criar('strong','','Sistema de Gestão de Equipagens de Pontes'));
  const ferramentas = criar('div','tools');
  const conta = criar('span','profile cep-conta');
  const sino = botao('♧','icon-button');
  sino.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3zM10 21h4"/></svg>';
  sino.setAttribute('aria-label','Notificações');
  sino.hidden = true;
  const qr = link('QR','identificacao.html',null,null,'icon-button');
  qr.setAttribute('aria-label','Identificação por QR Code');
  qr.hidden = true;
  const leitor = botao('Ler QR','btn alt cep-leitor-qr');
  leitor.hidden = true;
  leitor.addEventListener('click', async () => {
    leitor.disabled = true;
    try {
      const { abrirLeitor } = await import('./leitor-qr.js');
      abrirLeitor();
    } catch {
      abrir('Leitor de QR Code', criar('p', '', 'Não foi possível carregar o leitor. Use a câmera do aparelho.'));
    } finally {
      leitor.disabled = false;
    }
  });
  const contaBotao = botao('Conta','btn alt');
  contaBotao.hidden = true;
  ferramentas.append(conta,sino,qr,leitor,contaBotao);
  mast.append(menuBotao,brasao,brand,ferramentas);
  if (painelGeral) {
    const batalhao = criar('img','brasao-batalhao-painel');
    batalhao.src = './prototipo-visual/brasao-batalhao-cautela.png';
    batalhao.alt = 'Brasão do 4º Batalhão de Engenharia de Combate';
    batalhao.width = batalhao.height = 64;
    brasao.replaceWith(batalhao);
  }
  const layout = criar('div','layout');
  const lateral = criar('aside');
  lateral.id = 'lateral';
  lateral.hidden = true;
  const nav = criar('nav');
  nav.setAttribute('aria-label','Navegação lateral');
  lateral.append(nav);
  const skip = link('Pular para o conteúdo',rota || 'index.html',null,'conteudo-operacional','skip');
  skip.href = '#conteudo-operacional';
  main.id ||= 'conteudo-operacional';
  main.tabIndex = -1;
  const mobile = criar('nav','bottom');
  mobile.setAttribute('aria-label','Acessos móveis');
  mobile.hidden = true;
  const dialogo = criar('dialog');
  dialogo.id = 'cep-dialogo';
  dialogo.setAttribute('aria-labelledby','cep-dialogo-titulo');
  const fechar = botao('Fechar','btn alt');
  fechar.addEventListener('click',() => dialogo.close());
  const titulo = criar('h2');
  titulo.id = 'cep-dialogo-titulo';
  const corpo = criar('div');
  dialogo.append(fechar,titulo,corpo);
  function abrir(nome, ...itens) {
    titulo.textContent = nome;
    corpo.replaceChildren(...itens);
    dialogo.showModal();
  }
  document.body.classList.add('cep-operacional');
  main.before(skip,mast,layout);
  layout.append(lateral,main);
  layout.after(mobile,dialogo);
  menuBotao.addEventListener('click',() => {
    lateral.hidden = !lateral.hidden;
    menuBotao.setAttribute('aria-expanded',String(!lateral.hidden));
    menuBotao.setAttribute('aria-label',lateral.hidden?'Expandir menu':'Recolher menu');
  });

  let identidade = '';
  let perfil = '';
  let linksMenu = [];
  contaBotao.addEventListener('click',() => {
    const sair = botao('Sair da conta','btn');
    sair.addEventListener('click',async () => {
      try { await CEP.logout(); } finally { location.replace('./entrada.html'); }
    });
    abrir('Conta',criar('p','',identidade || 'Sessão autenticada'),criar('p','',perfil),sair);
  });
  sino.addEventListener('click',() => {
    abrir('Notificações',link('Ver alertas e pendências','index.html',null,'painel-alertas'));
  });

  function atualizar({ usuario, geral, equipagens, selecionada }) {
    const operacionais = equipagens.filter(operavel);
    const eq = selecionada || operacionais[0]?.id;
    const operacional = operacionais.find(e=>e.id===eq) || operacionais[0];
    const atual = equipagens.find(e => e.id === eq);
    const podeAdministrar = geral || equipagens.some(e => e.papel==='administrador');
    identidade = usuario?.user_metadata?.nome || usuario?.email || '';
    perfil = geral ? 'Administrador Geral' : atual?.papel === 'administrador' ? 'Administrador de equipagem' : operacionais.length ? 'Operador' : 'Consulta autenticada';
    conta.replaceChildren(criar('strong','',identidade),criar('small','',perfil));
    contaBotao.hidden = sino.hidden = leitor.hidden = false;
    qr.hidden = !equipagens.some(e => e.papel==='administrador');
    const principal = link('Painel Geral','index.html');
    const grupoEq = equipagens.map(e => {
      const a = link(e.nome,'index.html',e.id);
      if (e.id===eq && (new URL(location.href).searchParams.has('equipagem') || rota!=='index.html')) a.setAttribute('aria-current','location');
      return a;
    });
    linksMenu = [];
    if (operacionais.length) {
      linksMenu.push(...Object.values(rotas).map(([pagina,nome])=>link(nome,pagina,operacional.id)));
    }
    if (equipagens.length) {
      if (!operacionais.length) linksMenu.push(link('Acervo e missões','acervo.html',eq));
      linksMenu.push(link('Capacidade operacional','capacidade.html',eq));
      linksMenu.push(link('Solicitar acesso','solicitacoes.html'));
    }
    if (!qr.hidden) linksMenu.push(link('Gerar QR de identificação','identificacao.html'));
    if (podeAdministrar) linksMenu.push(link('Administração','administracao.html'));
    if (painelGeral) {
      for (const a of [...(menuExistente?.querySelectorAll('a') || []),...linksMenu]) {
        decorarAcesso(a,new URL(a.href).pathname.split('/').pop());
      }
    }
    nav.replaceChildren(criar('div','nav-heading','Principal'),principal);
    if (grupoEq.length) nav.append(criar('div','nav-heading','Equipagens'),...grupoEq);
    if (menuExistente) {
      nav.append(criar('div','nav-heading','Gestão'));
      if (!telaMovel.matches) nav.append(menuExistente);
    } else if (linksMenu.length) nav.append(criar('div','nav-heading','Gestão'),...linksMenu);
    lateral.hidden = false;
    menuBotao.hidden = false;
    menuBotao.setAttribute('aria-expanded','true');
    mobile.replaceChildren(link('Início','index.html',null,null,''));
    if (operacionais.length) {
      mobile.append(link('Material','materiais.html',operacional.id,null,''),link('Emprego','acervo.html',operacional.id,null,''),link('Manutenção','preventiva.html',operacional.id,null,''));
    }
    if (equipagens.length) {
      const capacidade = link('Capacidade','capacidade.html',eq,null,'cep-atalho-capacidade');
      capacidade.setAttribute('aria-label','Capacidade operacional');
      const icone = criar('span','cep-calculadora','▦');
      icone.setAttribute('aria-hidden','true');
      capacidade.prepend(icone);
      mobile.append(capacidade);
    }
    const mais = botao('Mais');
    mais.addEventListener('click', () => {
      if (!painelGeral) {
        abrir('Mais',...grupoEq.map(a=>a.cloneNode(true)),...linksMenu.map(a=>a.cloneNode(true)));
        return;
      }
      const secoes = [];
      for (const [nome, links] of [['Equipagens',grupoEq],['Gestão',linksMenu]]) {
        if (!links.length) continue;
        const grupo = criar('section','cep-grupo-dialogo');
        grupo.append(criar('h3','',nome),...links.map(a=>a.cloneNode(true)));
        secoes.push(grupo);
      }
      abrir('Mais',...secoes);
    });
    mobile.append(mais);
    mobile.hidden = false;
  }

  telaMovel.addEventListener('change',() => {
    if (!menuExistente || mobile.hidden) return;
    if (telaMovel.matches) document.getElementById('painel-operacional').after(menuExistente);
    else nav.append(menuExistente);
  });
  let contextoAtual;
  let usuarioAtual;
  function contexto(dados) {
    contextoAtual = dados;
    const filtro = document.getElementById('equipagem');
    const desenhar = () => atualizar({ ...contextoAtual, usuario:usuarioAtual, selecionada:filtro?.value || new URL(location.href).searchParams.get('equipagem') });
    if (!filtro) desenhar();
    else {
      filtro.addEventListener('change',desenhar);
      queueMicrotask(desenhar);
    }
    CEP.user().then(usuario => { usuarioAtual = usuario; desenhar(); }).catch(()=>{});
  }

  return { criar, link, atualizar, operavel, contexto, decorarAcesso };
})();
