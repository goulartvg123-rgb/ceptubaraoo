const icones = {
  inicio:'M3 11 12 3l9 8v10h-6v-6H9v6H3z', ponte:'M2 19h20M3 19V8h18v11M3 9l6 9 6-9 6 9', lista:'M4 5h16M4 12h16M4 19h16M7 5v14',
  caixa:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 5 9-5M12 12v9', ferramenta:'m14 6 4-3a6 6 0 0 1-7 8l-7 9-2-2 9-8a6 6 0 0 1 8-7',
  grafico:'M3 3v18h18M7 17v-5h3v5m3 0V8h3v9m3 0V5h2v12', arquivo:'M5 3h10l4 4v14H5zM9 11h6m-6 4h6',
  calendario:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4', alerta:'M12 3l10 18H2zM12 9v5m0 2v1', pino:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  livro:'M2 4c4-1 7 0 10 3 3-3 6-4 10-3v15c-4-1-7 0-10 2-3-2-6-3-10-2zM12 7v14', conta:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21v-2a8 6 0 0 1 16 0v2',
  qr:'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h3v3h3v3m-6 0v-3m6-3v2', sino:'M6 9a6 6 0 1 1 12 0v5l2 3H4l2-3zM10 21h4',
  menu:'M3 6h18M3 12h18M3 18h18', seta:'m9 5 7 7-7 7',
};
const icon = nome => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icones[nome] || icones.lista}"/></svg>`;
const equipamentos = [
  { id:'bailey', nome:'Ponte Bailey', estado:'Em validação', modelos:'M1 e M2' },
  { id:'portada_leve', nome:'Ponte Portada Leve', estado:'Em preparação' },
  { id:'passadeira_aluminio', nome:'Passadeira de Alumínio', estado:'Em preparação' },
  { id:'secao_cordas', nome:'Seção de Cordas', estado:'Em preparação' },
  { id:'bote', nome:'Bote', estado:'Em preparação' },
  { id:'motor_popa', nome:'Motor de Popa', estado:'Em preparação' },
];
const secoes = {
  inicio:['Painel Geral','inicio'], equipagem:['Visão geral','ponte'], material:['Material-carga','caixa'],
  conferencias:['Conferências','lista'], manutencao:['Manutenção','ferramenta'], capacidade:['Capacidade operacional','grafico'],
  cautelas:['Cautelas','arquivo'], emprego:['Empregos e missões','pino'], galpoes:['Galpões','caixa'],
  acervo:['Acervo técnico','livro'], historico:['Histórico','calendario'], relatorios:['Relatórios','arquivo'], admin:['Administração','conta'],
};
const amostra = [
  ['DEM-01','Componente de demonstração A','M1','Grupo A',12,12,9,2,1,0,0,0,'Presumida','Pendente'],
  ['DEM-02','Componente de demonstração B','M2','Grupo B',8,8,6,0,0,2,0,0,'Conferida','05/11 (demo)'],
  ['DEM-03','Conjunto de demonstração C','M2','Grupo B',4,4,4,0,0,0,0,0,'Presumida','Pendente'],
];
const acesso = {
  visitante: new Set(['inicio','equipagem']),
  operador: new Set(Object.keys(secoes).filter(s => s !== 'admin')),
  administrador: new Set(Object.keys(secoes)),
};
const $ = id => document.getElementById(id);
let perfil = sessionStorage.getItem('cep-prototipo-perfil') || 'administrador';
if (!acesso[perfil]) perfil = 'administrador';
let pagina, equipamento;
const dlg = $('dialogo');
const href = (view, eq = equipamento.id, registro) => '#' + new URLSearchParams({ view, eq, ...(registro ? { registro } : {}) });
const pill = (texto, tipo = '') => `<span class="pill ${tipo}">${texto}</span>`;
const link = (view, texto = secoes[view][0], estilo = 'btn alt', eq = equipamento.id, registro) => acesso[perfil].has(view)
  ? `<a class="${estilo}" href="${href(view,eq,registro)}"${pagina === view && equipamento.id === eq ? ' aria-current="page"' : ''}>${icon(secoes[view][1])}${texto}</a>` : '';
const card = (titulo, i, conteudo, extra = '') => `<section class="card"><header class="card-head"><h2>${icon(i)}${titulo}</h2>${extra}</header><div class="card-body">${conteudo}</div></section>`;
const metricas = itens => `<div class="metrics">${itens.map(([titulo,numero,i,cor])=>`<article class="metric" style="--tone:var(--${cor})"><span class="metric-key">${icon(i)}${titulo}</span><strong>${numero}</strong></article>`).join('')}</div>`;
const tabela = (titulos, linhas, label) => `<div class="scroll" tabindex="0" role="region" aria-label="${label}"><table class="data"><thead><tr>${titulos.map(t=>`<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${linhas.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const lista = itens => `<ul class="rows">${itens.join('')}</ul>`;
const linha = (titulo, detalhe, i, cauda, destino = '') => {
  const corpo = `${icon(i)}<span><strong>${titulo}</strong>${detalhe ? `<small>${detalhe}</small>` : ''}</span>${cauda ? `<span class="tail">${cauda}</span>` : ''}`;
  return `<li>${destino ? `<a class="row" href="${destino}">${corpo}${icon('seta')}</a>` : `<div class="row">${corpo}</div>`}</li>`;
};
const vazio = texto => `<p class="empty">${texto}</p>`;
const rotuloPerfil = { visitante:'Visitante', operador:'Operador', administrador:'Administrador de equipagem' };
const descricao = {
  inicio:'Situação consolidada das equipagens, materiais e pendências.',
  material:'Saldos, condição técnica e rastreabilidade da carga.',
  manutencao:'Programação, metas por componente e ocorrências corretivas.',
  capacidade:'Comparativo de estoque e simulação independente · Bailey v12.',
  cautelas:'Emissões, devoluções e histórico.',
  acervo:'Documentação, conhecimento prático e registros de emprego.',
  admin:'Usuários, responsabilidades e trilha de auditoria.',
};
function cabecalho(titulo, texto = descricao[pagina]) {
  return `<div class="page-heading"><div><p class="eyebrow">${pagina === 'inicio' || pagina === 'admin' ? 'CEP Tubarão' : equipamento.nome}</p><h1>${titulo}</h1>${texto ? `<p class="sub">${texto}</p>` : ''}</div><label>Equipagem<select id="equipagem">${equipamentos.map(eq=>`<option value="${eq.id}"${eq.id === equipamento.id ? ' selected' : ''}>${eq.nome}</option>`).join('')}</select></label></div>`;
}
const alerts = [
  ['Cautela com devolução parcial','Cautela DEM-01','cautelas','warn'],
  ['Ocorrência técnica aberta','Ocorrência DEM-03','manutencao','bad'],
  ['Meta de manutenção pendente','Componente de demonstração B','manutencao','warn'],
  ['Divergência de conferência','Conferência DEM-02','conferencias','info'],
];
function alertas() {
  const permitidos = alerts.filter(([, ,view]) => acesso[perfil].has(view));
  return permitidos.length ? lista(permitidos.map(([t,d,v,tipo])=>linha(t,d,'alerta',pill('Pendente',tipo),href(v,'bailey',d)))) : vazio('Nenhuma pendência disponível para este perfil de demonstração.');
}
function painel() {
  const ver = perfil !== 'visitante';
  return cabecalho('Painel Geral da CEP') + `<div class="hero" id="banner"><div><p class="eyebrow">Companhia de Engenharia de Pontes</p><h2>Gestão integrada das equipagens</h2><p class="sub">Material, manutenção e emprego em um só painel.</p></div>${pill('Ambiente de avaliação','info')}</div>` +
    metricas([['Equipagens cadastradas','6','ponte','blue'],['Materiais cadastrados',ver?'3':'Restrito','caixa','green'],['Cautelas abertas',ver?'1':'Restrito','arquivo','amber'],['Materiais em manutenção',ver?'2':'Restrito','ferramenta','red']]) +
    `<div class="grid">${card('Situação das equipagens','ponte',lista(equipamentos.map(eq=>linha(eq.nome,eq.modelos || '', 'ponte',pill(eq.estado,eq.id==='bailey'?'warn':'info'),href('equipagem',eq.id)))))}<div class="stack">${card('Capacidade operacional','grafico',lista([linha('Ponte Bailey','Referência e imediata · aguardando validação','ponte','',ver?href('capacidade','bailey'):''),linha('Demais equipagens','Motor validado não disponível','grafico','')]))}${card('Alertas e pendências','alerta',alertas())}</div></div>`;
}
function visaoEquipagem() {
  const tem = equipamento.id === 'bailey' && perfil !== 'visitante';
  return cabecalho(equipamento.nome,'Visão geral da equipagem') +
    `<div class="hero" id="banner"><div><p class="eyebrow">Visão geral</p><h2>${equipamento.nome}</h2><small>${equipamento.modelos ? 'Modelos ' + equipamento.modelos : 'Modelos não informados na demonstração'} · Última conferência pendente</small></div>${pill(equipamento.estado,'warn')}</div>` +
    `<nav class="tabs" aria-label="Módulos da equipagem">${['equipagem','material','conferencias','manutencao','capacidade','cautelas','emprego','galpoes','acervo'].map(v=>link(v)).join('')}</nav>` +
    metricas([['Material-carga',tem?'24':'—','caixa','blue'],['Aptas livres',tem?'19':'—','lista','green'],['Em avaliação / manutenção',tem?'3':'—','ferramenta','amber'],['Cautelas abertas',tem?'1':'—','arquivo','red']]) +
    `<div class="grid">${card('Situação e modelos','ponte',lista([linha('Situação cadastrada','Estado demonstrativo','ponte',pill(equipamento.estado,'warn')),linha('Modelos',equipamento.modelos || 'Sem dados de demonstração','caixa',''),linha('Última conferência','Pendente na demonstração','calendario','')]))}<div class="stack">${card('Capacidade operacional','grafico',vazio('Comparativo disponível após validação do inventário e do motor.') + link('capacidade','Abrir capacidade'))}${card('Pendências da equipagem','alerta',tem ? alertas() : vazio('Sem registros demonstrativos.'))}</div></div>`;
}
function material() {
  return cabecalho('Material-carga') + card('Pesquisar materiais','caixa',`<div class="filters"><label>Pesquisa<input id="buscar" type="search" placeholder="Código ou nomenclatura"></label><label>Modelo<select id="modelo"><option value="">Todos</option><option>M1</option><option>M2</option></select></label><label>Condição<select id="condicao"><option value="">Todas</option><option value="apto">Apto e livre</option><option value="avaliacao">Em avaliação</option><option value="manutencao">Em manutenção</option></select></label></div>`) +
    card('Saldos e condições','lista','<div id="estoque" aria-live="polite"></div>' + '<div class="actions">' + link('conferencias','Abrir conferências') + '</div>');
}
function estoque() {
  const busca = $('buscar').value.toLocaleLowerCase('pt-BR').trim();
  const modelo = $('modelo').value, condicao = $('condicao').value;
  const coluna = { apto:6, avaliacao:8, manutencao:9 }[condicao];
  const registros = (equipamento.id === 'bailey' ? amostra : []).filter(r => r.slice(0,2).join(' ').toLowerCase().includes(busca) && (!modelo || modelo === r[2]) && (coluna === undefined || r[coluna] > 0));
  $('estoque').innerHTML = registros.length ? tabela(['Código','Nomenclatura','Modelo','Grupo','Carga oficial','Físico','Apto livre','Cautelado','Avaliação','Manutenção','Inservível','Perdido','Origem','Última conferência'],
    registros.map(r=>r.map((v,i)=>i === 0 ? `<button type="button" class="btn alt" data-material="${v}">${v}</button>` : i===12 ? pill(v,v==='Presumida'?'warn':'good') : v)), 'Tabela de materiais com rolagem horizontal') : vazio('Nenhum material corresponde aos filtros.');
}
function manutencao() {
  return cabecalho('Manutenção') + `<div class="grid">${card('Calendário de manutenção','calendario',`<div class="filters"><label>Ano<select id="ano"><option>2026</option><option>2027</option></select></label><label>Mês<select id="mes">${Array.from({length:12},(_,i)=>`<option value="${i}"${i===10?' selected':''}>${new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(2026,i,1))}</option>`).join('')}</select></label></div><div id="calendario" class="calendar" aria-label="Dias no calendário"></div><div class="legend">${pill('Realizada','good')}${pill('Em execução','info')}${pill('Prevista','warn')}${pill('Pendente','bad')}</div><p id="dia" class="sub" aria-live="polite">Selecione um dia para consultar a programação de demonstração.</p>`)}<div class="stack">${card('Metas por componente','grafico',equipamento.id==='bailey'?tabela(['Componente','Meta','Executado','Progresso'],[['Demonstração A',4,4,'<progress aria-label="Demonstração A" value="4" max="4"></progress>'],['Demonstração B',6,2,'<progress aria-label="Demonstração B" value="2" max="6"></progress>']],'Metas individuais'):vazio('Sem metas de demonstração.'))}${card('Ocorrências corretivas','ferramenta',equipamento.id==='bailey'?lista([linha('Ocorrência DEM-03','Componente de demonstração B','ferramenta',pill('Em avaliação','warn'),'#'+new URLSearchParams({view:'manutencao',eq:'bailey',registro:'Ocorrência DEM-03'}))]):vazio('Sem ocorrências de demonstração.'))}${card('Procedimentos técnicos','livro',vazio('Os procedimentos autorizados serão exibidos na integração.'))}</div></div>`;
}
function calendario() {
  const ano = Number($('ano').value), mes = Number($('mes').value);
  const inicio = new Date(ano,mes,1).getDay(), ultimo = new Date(ano,mes+1,0).getDate();
  const comEventos = equipamento.id==='bailey' && ano===2026 && mes===10;
  $('calendario').innerHTML = ['D','S','T','Q','Q','S','S'].map(d=>`<span aria-hidden="true">${d}</span>`).join('') +
    '<span aria-hidden="true"></span>'.repeat(inicio) +
    Array.from({length:ultimo},(_,i)=>`<button type="button" data-dia="${i+1}" aria-label="Dia ${i+1}" aria-pressed="false" class="${comEventos && [8,14,21].includes(i+1) ? 'event' : ''}">${i+1}</button>`).join('');
}
function capacidade() {
  if (equipamento.id !== 'bailey') return cabecalho('Capacidade operacional') + card('Motor de cálculo','grafico',vazio('Motor validado não disponível para esta equipagem.'));
  return cabecalho('Capacidade operacional') + `<div class="split">${card('Capacidade de Referência','grafico',pill('Aguardando validação','info')+'<p class="sub">Considera a carga documental oficial.</p>')}${card('Capacidade Operacional Imediata','grafico',pill('Estimativa quando houver saldo presumido','warn')+'<p class="sub">Considera somente materiais aptos e livres.</p>')}</div><br>` +
    card('Simulação independente','lista',`<div class="filters"><label>Modelo<select><option>M1</option><option>M2</option></select></label><label>Vão (m)<input type="number" min="1" placeholder="Informe o vão"></label><label>Classe desejada<input type="number" min="1" placeholder="Informe a classe"></label><label>Piso<select><option>Madeira</option><option>Plástico</option></select></label><label>Configuração<select><option>Simples</option><option>Dupla</option></select></label></div><div class="actions"><button class="btn" type="button" data-dialog="simulacao">Conferir cenário</button></div>`) +
    card('Limitações calculadas','alerta',vazio('Os resultados e componentes limitantes serão exibidos pelo motor Bailey v12 na integração.'));
}
function cautelas() {
  const demo = equipamento.id === 'bailey';
  return cabecalho('Cautelas') + card('Abertas e devolvidas parcialmente','arquivo',demo ? tabela(['Registro','Situação','Emissão','Pendente','Detalhes'],[['DEM-01',pill('Devolução parcial','warn'),'08/11 (demo)',2,'<button class="btn alt" data-dialog="cautela">Consultar</button>']],'Cautelas pendentes') : vazio('Nenhuma cautela demonstrativa.')) +
    card('Histórico de cautelas','calendario',demo ? tabela(['Registro','Situação','Encerramento'],[['DEM-00',pill('Finalizada','good'),'04/11 (demo)']],'Cautelas finalizadas') : vazio('Nenhum registro demonstrativo.'));
}
const categorias = ['Manuais oficiais','Procedimentos','Conhecimento prático','Fotografias','Empregos e missões','Documentos','Material didático'];
function acervo() {
  return cabecalho('Acervo técnico') + `<div class="grid">${card('Categorias','livro',lista(categorias.map((c,i)=>linha(c,i<2?'Documentação oficial autorizada':i===2?'Experiência da unidade':'Acervo da equipagem','livro','',href('acervo',equipamento.id,c)))))}${card('Consulta ao acervo','arquivo',vazio('Selecione uma categoria. O protótipo não contém documentos ou imagens institucionais protegidos.'))}</div>`;
}
function admin() {
  return cabecalho('Administração') + `<div class="grid">${card('Pessoas e acessos','conta',lista(['Usuários','Militares','Solicitações de acesso','Permissões'].map(x=>linha(x,'Painel demonstrativo','conta','',href('admin',equipamento.id,x)))))}${card('Configuração e auditoria','lista',lista(['Administradores de equipagem','Configuração das equipagens','Auditoria'].map(x=>linha(x,'Painel demonstrativo','lista','',href('admin',equipamento.id,x)))))}</div>`;
}
const complementares = {
  conferencias:['Conferências físicas','Conferência DEM-02','Divergência em revisão'],
  emprego:['Empregos e missões','Registro de emprego','Sem missões demonstrativas'],
  galpoes:['Galpões','Localização do material','Localização aguardando validação'],
  historico:['Histórico operacional','Alterações de material','Sem registros demonstrativos'],
  relatorios:['Relatórios','Conferência, cautelas e manutenção','Nenhum relatório demonstrativo'],
};
function complementar() {
  const [titulo,grupo,texto] = complementares[pagina];
  return cabecalho(titulo) + card(grupo,secoes[pagina][1],vazio(texto));
}
const telas = {inicio:painel,equipagem:visaoEquipagem,material,manutencao,capacidade,cautelas,acervo,admin};
function dialogo(titulo, corpo) {
  $('dialogo-conteudo').replaceChildren();
  const h = document.createElement('h2');
  h.textContent = titulo;
  $('dialogo-conteudo').append(h);
  $('dialogo-conteudo').insertAdjacentHTML('beforeend',corpo);
  if (!dlg.open) dlg.showModal();
}
function render() {
  const params = new URLSearchParams(location.hash.slice(1));
  pagina = Object.hasOwn(secoes,params.get('view')) ? params.get('view') : 'inicio';
  equipamento = equipamentos.find(e=>e.id===params.get('eq')) || equipamentos[0];
  $('menu').innerHTML = `<div class="nav-heading">Principal</div>${link('inicio','Painel Geral','nav-link')}<div class="nav-heading">Equipagens</div>${equipamentos.map(e=>link('equipagem',e.nome,'nav-link',e.id)).join('')}<div class="nav-heading">Gestão</div>${Object.keys(secoes).slice(2).map(v=>link(v,secoes[v][0],'nav-link')).join('')}`;
  $('mobile').innerHTML = [['inicio','Início'],['material','Material'],['emprego','Emprego'],['manutencao','Manutenção']].map(([v,t])=>link(v,t,'')).join('') + `<button type="button" data-dialog="mais">${icon('menu')}Mais</button>`;
  $('ferramentas').innerHTML = `<span class="profile"><strong>Conta demonstrativa</strong><small>${rotuloPerfil[perfil]}</small></span>` + [['notificacoes','sino','Notificações'],['qr','qr','Leitor de QR Code'],['conta','conta','Configurações da conta']].map(([d,i,t])=>`<button type="button" class="icon-button" data-dialog="${d}" aria-label="${t}" title="${t}">${icon(i)}</button>`).join('');
  $('pagina').innerHTML = acesso[perfil].has(pagina) ? (telas[pagina] || complementar)() : cabecalho('Acesso restrito') + card('Permissão necessária','conta',vazio('O perfil de demonstração selecionado não tem acesso a este módulo.') + link('inicio','Voltar ao painel'));
  document.title = secoes[pagina][0] + ' · CEP Tubarão';
  $('equipagem').addEventListener('change', e=>{location.hash = href(pagina === 'inicio' ? 'equipagem' : pagina,e.target.value);});
  if ($('estoque')) {
    estoque();
    for (const id of ['buscar','modelo','condicao']) $(id).addEventListener('input',estoque);
  }
  if ($('calendario')) {
    calendario();
    for (const id of ['ano','mes']) $(id).addEventListener('change',calendario);
  }
  if ($('banner') && document.documentElement.dataset.foto === 'sim' && equipamento.id==='bailey') $('banner').classList.add('has-image');
  const registro = params.get('registro');
  const registros = [...alerts.map(a=>a[1]),...categorias,'Usuários','Militares','Solicitações de acesso','Permissões','Administradores de equipagem','Configuração das equipagens','Auditoria'];
  if (registro && acesso[perfil].has(pagina) && registros.includes(registro)) dialogo(registro,vazio('Registro demonstrativo para validação visual.'));
}
$('recolher').innerHTML = icon('menu');
$('recolher').addEventListener('click', () => {
  const recolhido = !$('lateral').hidden;
  $('lateral').hidden = recolhido;
  $('recolher').setAttribute('aria-expanded',String(!recolhido));
  $('recolher').setAttribute('aria-label',recolhido?'Expandir menu':'Recolher menu');
});
document.addEventListener('click', e=>{
  const botao = e.target.closest('button');
  if (!botao) return;
  const {dialog,material,dia} = botao.dataset;
  if (material) dialogo(material, vazio('Registro fictício. Os saldos são apresentados por condição e os derivados são somente leitura.'));
  if (dia) {
    $('calendario').querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
    botao.setAttribute('aria-pressed','true');
    $('dia').textContent = botao.classList.contains('event') ? `Dia ${dia} · atividade de manutenção demonstrativa.` : `Dia ${dia} · nenhuma atividade demonstrativa.`;
  }
  if (dialog==='mais') dialogo('Mais',`<nav aria-label="Mais módulos">${Object.keys(secoes).map(v=>link(v,secoes[v][0],'nav-link')).join('')}</nav>`);
  if (dialog==='notificacoes') dialogo('Notificações',alertas());
  if (dialog==='qr') dialogo('Leitor de QR Code',vazio('O leitor será vinculado ao fluxo autorizado de identificação do sistema na integração.'));
  if (dialog==='conta') dialogo('Configurações da conta',`<label>Perfil de demonstração <select id="perfil">${Object.entries(rotuloPerfil).map(([id,nome])=>`<option value="${id}"${id===perfil?' selected':''}>${nome}</option>`).join('')}</select></label>`);
  if (dialog==='simulacao') dialogo('Simulação independente',vazio('O formulário é demonstrativo. O motor Bailey v12 original será acionado na integração, sem alteração de estoque.'));
  if (dialog==='cautela') dialogo('Cautela DEM-01',vazio('Devolução parcial · duas unidades pendentes. Participantes e documento são demonstrativos.'));
});
document.addEventListener('change', e=>{
  if (e.target.id==='perfil' && acesso[e.target.value]) {
    perfil = e.target.value;
    sessionStorage.setItem('cep-prototipo-perfil',perfil);
    dlg.close();
    render();
  }
});
dlg.addEventListener('click', e=>{if(e.target.closest('a[href^="#"]')) dlg.close();});
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);$('conteudo').focus({preventScroll:true});});
render();
