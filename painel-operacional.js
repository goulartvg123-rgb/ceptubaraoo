const PainelCEP = (() => {
  const destino = document.getElementById('painel-operacional');
  if (!destino) return null;
  const { criar, link, operavel, decorarAcesso } = CEPVisual;
  const fmt = new Intl.NumberFormat('pt-BR');
  const data = new Intl.DateTimeFormat('pt-BR',{ timeZone:'America/Sao_Paulo' });
  const ano = Number(new Intl.DateTimeFormat('pt-BR',{year:'numeric',timeZone:'America/Sao_Paulo'}).format(new Date()));
  const estados = { preparacao:'Em preparação', validacao:'Em validação', operacional:'Operacional' };
  const consulta = (nome, eq, extras = {}) => CEP.rpc(nome,{p_equipagem:eq.id,...extras});
  function cartao(titulo, id) {
    const sec = criar('section','card');
    if (id) sec.id = id;
    const topo = criar('header','card-head');
    const corpo = criar('div','card-body');
    topo.append(criar('h2','',titulo));
    sec.append(topo,corpo);
    return { sec, corpo };
  }
  function linha(titulo, texto, categoria, tipo = 'info', acao) {
    const row = criar('div','row');
    const conteudo = criar('div');
    conteudo.append(criar('strong','',titulo));
    if (texto) conteudo.append(criar('small','',texto));
    row.append(conteudo);
    if (categoria) row.append(criar('span','pill tail '+tipo,categoria));
    if (acao) {
      if (!categoria) acao.classList.add('tail');
      row.append(acao);
    }
    return row;
  }
  function metricas(definicoes) {
    const area = criar('div','metrics');
    const slots = definicoes.map(([label,value,tom,href]) => {
      const card = criar(href ? 'a' : 'article','metric');
      if (href) {
        card.href = href;
        card.classList.add('metric-acessivel');
      }
      card.style.setProperty('--tone','var(--'+tom+')');
      const valor = criar('strong','',value);
      card.append(criar('span','',label),valor);
      area.append(card);
      return valor;
    });
    return { area, slots };
  }
  function resumoCapacidade(equipagens, usuario) {
    let simulacao;
    try { simulacao = JSON.parse(sessionStorage.getItem('cep-bailey-ultima-simulacao')); } catch {}

    const {sec,corpo} = cartao('Capacidade operacional por equipagem','capacidade-painel');
    corpo.classList.add('linhas-capacidade');
    for (const eq of equipagens) {
      const bailey = eq.codigo==='bailey';
      const acesso = operavel(eq);
      const estado = bailey ? acesso ? 'Aguardando cálculo validado' : 'Consulta operacional restrita' : 'Em aberto · sem motor validado';
      const item = criar('article','resumo-capacidade-equipagem');
      const cabecalho = criar('div','row');
      const status = criar('span','pill tail '+(bailey && acesso?'warn':'info'),estado);
      cabecalho.append(criar('strong','',eq.nome), status);
      const indicacoes = criar('dl','resumo-capacidade-valores');
      for (const rotulo of ['Referência','Operacional imediata']) {
        const par = criar('div');
        par.append(criar('dt','',rotulo),criar('dd','','Em aberto'));
        indicacoes.append(par);
      }
      item.append(cabecalho,indicacoes);
      if (bailey && acesso && usuario?.id) {
        const detalhe = criar('p','empty');
        detalhe.hidden = true;
        item.append(detalhe);
        CEPCapacidade.calcularNoPainel(eq, usuario).then(resultado => {
          const [referencia, imediata] = indicacoes.querySelectorAll('dd');
          referencia.textContent = resultado.referencia;
          imediata.textContent = resultado.imediata;
          status.textContent = resultado.usaSaldoPresumido ? 'Estimativa com saldo presumido' : 'Recalculado com o material-carga';
          const c = resultado.selecao;
          detalhe.textContent = [...(resultado.padrao ? ['Cenário padrão do motor'] : []), c.model, ...(resultado.temClassesAptas
            ? [c.vehicle === 'LAGARTAS' ? 'Lagartas' : 'Rodas',
              { N:'Condição normal', C:'Condição com cautela', R:'Condição com risco' }[c.condition]]
            : [c.config, c.span + ' pés', 'Classe solicitada ' + c.desired])].join(' · ');
          detalhe.hidden = false;
        }).catch(erro => {
          detalhe.textContent = erro.message;
          detalhe.hidden = false;
        });
      }
      if (bailey && acesso && usuario?.id && simulacao?.usuario === usuario.id && simulacao.equipagem === eq.id) {
        item.append(criar('p','empty','Última simulação nesta sessão · ' +
          [simulacao.modelo, simulacao.config, simulacao.vao + ' pés', 'Classe solicitada ' + simulacao.classe, simulacao.conclusao].join(' · ')));
      }
      item.append(link('Ver capacidade de '+eq.nome,'capacidade.html',eq.id,null,'btn alt'));
      corpo.append(item);
    }
    if (!equipagens.length) corpo.append(criar('p','empty','Nenhuma equipagem disponível para esta conta.'));
    return sec;
  }
  const ilustracoes = {
    bailey: 'bailey',
    portada_leve: 'portada',
    passadeira: 'passadeira',
    cordas: 'cordas',
    bote: 'bote',
    motor_popa: 'motor',
  };
  function imagemAcervo(pasta, arquivo, descricao) {
    const imagem = criar('img');
    imagem.src = './assets/acervo-cep/' + pasta + '/' + arquivo;
    imagem.alt = descricao;
    imagem.loading = 'lazy';
    imagem.decoding = 'async';
    imagem.addEventListener('error', () => { imagem.hidden = true; }, { once:true });
    return imagem;
  }
  function galeriaInstitucional() {
    const fotos = [
      ['11_panorama_equipagens.webp','Panorama das equipagens'],
      ['12_militar_cep.webp','Composição institucional da Companhia de Engenharia de Pontes'],
    ];
    const {sec,corpo} = cartao('Companhia de Engenharia de Pontes');
    corpo.classList.add('painel-galeria-equipagem');
    for (const [arquivo,descricao] of fotos) {
      const figura = criar('figure');
      figura.append(imagemAcervo('complementares',arquivo,descricao),criar('figcaption','',descricao));
      corpo.append(figura);
    }
    return sec;
  }
  function acessosRapidos() {
    const atalhos = [
      ['menu-materiais','Conferir material-carga'],
      ['menu-capacidade','Consultar capacidades'],
      ['menu-cautelas','Gerir cautelas'],
      ['menu-preventiva','Acompanhar manutenção'],
      ['menu-operacao','Consultar registros e relatórios'],
      ['menu-acervo','Consultar missões e documentos'],
      ['menu-qr','Gerar código QR'],
      ['menu-administracao','Gerir acessos e equipagens'],
    ];
    const {sec,corpo} = cartao('Acessos rápidos','painel-acessos-rapidos');
    corpo.classList.add('painel-atalhos');
    for (const [id, rotulo] of atalhos) {
      const origem = document.getElementById(id);
      if (!origem || origem.hidden) continue;
      const atalho = criar('a','btn alt',rotulo);
      atalho.href = origem.href;
      decorarAcesso(atalho,new URL(atalho.href).pathname.split('/').pop());
      corpo.append(atalho);
    }
    return sec;
  }
  const selecionada = new URL(location.href).searchParams.get('equipagem');

  async function carregar({ equipagens, geral, usuario }) {
    const autorizadas = equipagens.filter(operavel);
    const eq = equipagens.find(e=>e.id===selecionada);
    const escopo = eq ? autorizadas.filter(e=>e.id===eq.id) : autorizadas;
    const podePainel = escopo.length > 0;
    const carregando = podePainel ? '…' : 'Restrito';
    const rota = (pagina, ancora, condicao) => {
      if (!podePainel) return null;
      const destino = new URL(link('',pagina,eq?.id,ancora).href);
      if (condicao) destino.searchParams.set('condicao',condicao);
      return destino.href;
    };
    const met = metricas(eq ? [
      ['Material-carga',carregando,'blue',rota('materiais.html')],
      ['Aptas livres',carregando,'green',rota('materiais.html','filtrar-condicao','apto')],
      ['Em avaliação e manutenção',carregando,'amber',rota('operacao.html','gestao-manutencao')],
      ['Cautelas abertas',carregando,'red',rota('cautelas.html','lista-cautelas')],
    ] : [
      ['Equipagens no seu contexto',fmt.format(equipagens.length),'blue','#painel-lista-equipagens'],
      ['Materiais cadastrados',carregando,'green',rota('materiais.html')],
      ['Cautelas abertas',carregando,'amber',rota('cautelas.html','lista-cautelas')],
      ['Unidades em manutenção',carregando,'red',rota('operacao.html','gestao-manutencao')],
    ]);
    const hero = criar('div',eq && eq.codigo!=='bailey'?'hero eq-sem-foto':'hero');
    const intro = criar('div');
    intro.append(criar('p','eyebrow',eq ? 'Visão geral da equipagem' : 'CIA E Pnt · 4º BE Cmb'),
      criar('h2','',eq?.nome || 'Situação consolidada das equipagens'));
    const ultima = criar('p','sub',eq ? 'Última conferência: consultando' : 'Saldos, manutenção e cautelas das equipagens autorizadas.');
    intro.append(ultima);
    if (!eq) {
      hero.classList.add('hero-com-brasao');
      const brasao = criar('img','brasao-tubarao-capa');
      brasao.src = './prototipo-visual/brasao-cep-transparente.png';
      brasao.alt = 'Brasão da Companhia de Engenharia de Pontes — Tubarão';
      brasao.width = brasao.height = 64;
      hero.append(brasao);
    }
    hero.append(intro);
    if (eq) hero.append(criar('span','pill info',estados[eq.estado] || 'Situação não informada'));
    const dados = cartao(eq ? 'Acessos da equipagem' : 'Situação das equipagens',eq ? null : 'painel-lista-equipagens');
    dados.corpo.classList.add('rows');
    if (eq && podePainel) {
      dados.corpo.append(
        linha('Material-carga','Saldos e condições',null,null,link('Abrir material','materiais.html',eq.id,null,'btn alt')),
        linha('Conferências','Contagens físicas',null,null,link('Abrir conferências','materiais.html',eq.id,'form-conferencia','btn alt')),
        linha('Manutenção','Calendário e metas',null,null,link('Abrir manutenção','preventiva.html',eq.id,null,'btn alt')),
        linha('Cautelas','Emissões e devoluções',null,null,link('Abrir cautelas','cautelas.html',eq.id,null,'btn alt')),
        linha('Acervo e empregos','Documentos e missões',null,null,link('Abrir acervo','acervo.html',eq.id,null,'btn alt')),
        linha('Histórico e relatórios','Registros operacionais e impressão',null,null,link('Abrir histórico','operacao.html',eq.id,null,'btn alt')));
      for (const item of dados.corpo.children) {
        const a = item.querySelector('a');
        decorarAcesso(item.querySelector('strong'),new URL(a.href).pathname.split('/').pop());
      }
    } else if (eq) {
      dados.corpo.append(criar('p','empty','Sua conta não possui acesso operacional a esta equipagem.'));
    } else {
      for (const e of equipagens) {
        const acesso = link('Ver equipagem','index.html',e.id,null,'btn');
        if (Object.hasOwn(ilustracoes,e.codigo)) {
          acesso.className = 'painel-acesso-ilustrado';
          const imagem = criar('span','painel-ilustracao');
          imagem.dataset.equipagem = ilustracoes[e.codigo];
          imagem.setAttribute('aria-hidden','true');
          acesso.replaceChildren(imagem,criar('span','btn','Ver equipagem'));
        }
        const item = linha(e.nome,'',estados[e.estado] || 'Situação não informada',e.estado==='operacional'?'good':e.estado==='validacao'?'warn':'info',acesso);
        item.append(link('Consultar capacidade de '+e.nome,'capacidade.html',e.id,null,'btn alt'));
        dados.corpo.append(item);
      }
      if (!equipagens.length) dados.corpo.append(criar('p','empty','Nenhuma equipagem disponível para esta conta.'));
    }
    const alertas = cartao('Alertas e pendências','painel-alertas');
    const status = criar('p','cep-main-status',podePainel?'Consultando registros autorizados…':'Sem acesso a registros operacionais neste painel.');
    status.setAttribute('role','status');
    alertas.corpo.append(status);
    const capacidade = resumoCapacidade(eq ? [eq] : equipagens, usuario);
    if (eq) {
      const resto = criar('div','grid');
      const pilha = criar('div','stack');
      pilha.append(capacidade,alertas.sec);
      resto.append(dados.sec,pilha);
      destino.replaceChildren(hero,met.area,resto);
    } else {
      dados.corpo.classList.add('painel-cartoes-equipagens');
      capacidade.classList.add('painel-capacidades-geral');
      destino.replaceChildren(hero,met.area,alertas.sec,capacidade,dados.sec,acessosRapidos());
    }
    if (!eq) destino.append(galeriaInstitucional());
    if (eq && !podePainel) ultima.textContent = 'Última conferência: acesso restrito';

    const fontes = escopo.map(async e => {
      const [inventario,historico,preventiva] = await Promise.allSettled([
        consulta('consultar_material_carga',e),
        consulta('consultar_operacao_equipagem',e),
        consulta('consultar_preventiva',e,{p_ano:ano}),
      ]);
      return { e, inventario:inventario.value, historico:historico.value, preventiva:preventiva.value };
    });
    const registros = await Promise.all(fontes);
    const registrosAcesso = await (geral || equipagens.some(e=>e.papel==='administrador') ?
      CEP.rpc('listar_solicitacoes_administracao').catch(()=>null) : Promise.resolve(null));
    const totais = registros.reduce((t,{inventario,historico}) => {
      if (!Array.isArray(inventario?.materiais)) t.semInventario = true;
      if (!Array.isArray(historico?.cautelas)) t.semCautelas = true;
      const itens = inventario?.materiais || [];
      t.itens += itens.length;
      t.carga += itens.reduce((n,m)=>n+Number(m.carga||0),0);
      t.apto += itens.reduce((n,m)=>n+Number(m.apto||0),0);
      for (const m of itens) {
        const c = inventario.condicoes?.[m.id];
        if (!c) t.semCondicoes = true;
        t.manutencao += Number(c?.manutencao || 0);
        t.avaliacao += Number(c?.avaliacao || 0);
      }
      const cautelas = historico?.cautelas || [];
      t.cautelas += cautelas.filter(c=>['aberta','parcial'].includes(c.situacao)).length;
      t.limitado ||= cautelas.length >= 100;
      return t;
    },{itens:0,carga:0,apto:0,manutencao:0,avaliacao:0,cautelas:0,limitado:false});
    const exibir = (n, indisponivel) => indisponivel ? '—' : fmt.format(n);
    const cautelas = totais.semCautelas ? '—' : totais.limitado ? '≥ '+fmt.format(totais.cautelas) : fmt.format(totais.cautelas);
    if (podePainel) {
      const valores = eq ? [exibir(totais.carga,totais.semInventario),exibir(totais.apto,totais.semInventario),
        exibir(totais.avaliacao+totais.manutencao,totais.semInventario||totais.semCondicoes),cautelas] :
        [fmt.format(equipagens.length),exibir(totais.itens,totais.semInventario),cautelas,
          exibir(totais.manutencao,totais.semInventario||totais.semCondicoes)];
      met.slots.forEach((s,i)=>{s.textContent=valores[i];});
      const parcial = registros.some(r=>!r.inventario || !r.historico || !r.preventiva) || totais.semCondicoes;
      status.textContent = parcial ? 'Parte dos registros não pôde ser consultada.' : 'Nenhuma pendência nos registros consultados.';
      if (eq) {
        const datas = registros[0]?.inventario?.materiais?.map(m=>m.ultima_conferencia).filter(Boolean).sort();
        ultima.textContent = 'Última conferência: ' + (datas?.length ? data.format(new Date(datas.at(-1))) : datas ? 'sem registro' : 'dados indisponíveis');
      }
    }
    const linhas = [];
    for (const {e,historico,preventiva,inventario} of registros) {
      for (const c of (historico?.cautelas || []).filter(c=>['aberta','parcial'].includes(c.situacao)).slice(0,3)) {
        const a = link('Abrir cautela','cautelas.html',e.id,'lista-cautelas','btn alt');
        const d = new URL(a.href);
        d.searchParams.set('cautela',c.id);
        a.href = d.href;
        linhas.push(linha(c.situacao==='parcial'?'Devolução parcial':'Cautela aberta',e.nome+' · '+c.finalidade,null,null,a));
      }
      for (const o of (historico?.manutencao || []).filter(o=>o.pendente > 0).slice(0,2)) {
        const a = link('Abrir ocorrência','operacao.html',e.id,'gestao-manutencao','btn alt');
        const d = new URL(a.href);
        d.searchParams.set('ocorrencia',o.id);
        a.href = d.href;
        linhas.push(linha(o.estado==='avaliacao'?'Material em avaliação':'Ocorrência de manutenção',e.nome+' · '+o.nome,null,null,a));
      }
      const agora = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date()).slice(0,7);
      const metas = preventiva?.metas?.filter(m=>m.saldo>0 && m.mes.slice(0,7)<=agora).length || 0;
      if (metas) linhas.push(linha('Metas pendentes',e.nome+' · '+fmt.format(metas),null,null,link('Ver metas','preventiva.html',e.id,'calendario','btn alt')));
      for (const conferencia of (inventario?.conferencias || []).filter(c=>c.estado==='finalizada').slice(0,1)) {
        const itens = await consulta('detalhar_conferencia',e,{p_id:conferencia.id}).catch(()=>[]);
        if (itens.some(i=>Number(i.divergencia)!==0)) {
          const a = link('Ver conferência','materiais.html',e.id,'escolher-conferencia','btn alt');
          const d = new URL(a.href);
          d.searchParams.set('conferencia',conferencia.id);
          a.href = d.href;
          linhas.push(linha('Divergência na última conferência',e.nome,null,null,a));
        }
      }
    }
    const pedidos = Array.isArray(registrosAcesso) ? registrosAcesso.filter(p=>p.status==='pendente' && (!eq || p.equipagem_id===eq.id)) : [];
    if (pedidos.length) linhas.push(linha('Solicitações de acesso pendentes',fmt.format(pedidos.length)+' solicitação(ões)',null,null,link('Abrir administração','administracao.html',null,null,'btn alt')));
    if (linhas.length) {
      if (!status.textContent.startsWith('Parte')) status.textContent = '';
      alertas.corpo.append(...linhas);
    }
  }
  return { carregar };
})();
