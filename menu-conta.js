const menu = document.getElementById('menu-conta');
document.getElementById('menu-sair').addEventListener('click', async () => {
  try {
    await CEP.logout();
  } finally {
    location.replace('./entrada.html');
  }
});

async function carregarConta() {
  try {
    const usuario = await CEP.user();
    document.documentElement.classList.add('sessao-confirmada');
    const { geral, equipagens } = await CEP.rpc('contexto_equipagens');
    const equipagemBailey = equipagens.find(e => e.codigo === 'bailey' && CEPVisual.operavel(e));
    if (equipagemBailey) CEPCapacidade.configurar(equipagemBailey);
    document.getElementById('menu-capacidade').hidden = !equipagens.length;
    document.getElementById('menu-solicitacoes').hidden = !equipagens.length;
    document.getElementById('menu-administracao').hidden =
      !geral && !equipagens.some(equipagem => equipagem.papel === 'administrador');
    document.getElementById('menu-qr').hidden = !equipagens.some(e => e.papel === 'administrador');
    const qrPendente = sessionStorage.getItem('cep_identificacao_pendente');
    if (qrPendente) {
      const parametros = new URLSearchParams(qrPendente);
      const autorizada = equipagens.some(e => e.id === parametros.get('equipagem') &&
        ['administrador', 'operador'].includes(e.papel));
      if (autorizada) {
        const link = document.getElementById('retomar-identificacao');
        const destino = new URL('./identificacao.html', location.href);
        destino.search = parametros.toString();
        if (parametros.get('abrir') === '1') {
          sessionStorage.removeItem('cep_identificacao_pendente');
          location.replace(destino.href);
          return;
        }
        link.href = destino.href;
        link.hidden = false;
        link.addEventListener('click', () => sessionStorage.removeItem('cep_identificacao_pendente'), { once: true });
      }
    }
    const operacaoAutorizada = equipagens.some(e => ['administrador', 'operador'].includes(e.papel));
    document.getElementById('menu-materiais').hidden = !operacaoAutorizada;
    document.getElementById('menu-cautelas').hidden = !operacaoAutorizada;
    document.getElementById('menu-operacao').hidden = !operacaoAutorizada;
    document.getElementById('menu-preventiva').hidden = !operacaoAutorizada;
    document.getElementById('menu-acervo').hidden = !operacaoAutorizada;
    const selecionada = new URL(location.href).searchParams.get('equipagem');
    const escopoOperacional = equipagens.find(e => e.id === selecionada && CEPVisual.operavel(e));
    for (const a of menu.querySelectorAll('a[href]')) {
      const url = new URL(a.href);
      if (['menu-materiais','menu-cautelas','menu-operacao','menu-preventiva','menu-acervo'].includes(a.id) && escopoOperacional) {
        url.searchParams.set('equipagem',escopoOperacional.id);
        a.href = url.href;
      }
      if (a.id==='menu-capacidade' && equipagens.some(e=>e.id===selecionada)) {
        url.searchParams.set('equipagem',selecionada);
        a.href = url.href;
      }
    }
    CEPVisual.atualizar({ usuario, geral, equipagens, selecionada });
    PainelCEP.carregar({ equipagens, geral, usuario }).catch(() => {
      const painel = document.getElementById('painel-operacional');
      const aviso = document.createElement('p');
      aviso.setAttribute('role','status');
      aviso.textContent = 'Parte dos dados do painel não pôde ser consultada.';
      painel.append(aviso);
    });
    try {
      const retorno = JSON.parse(sessionStorage.getItem('cep_acervo_pendente'));
      const podeAcessar = retorno && equipagens.some(e => e.id === retorno.equipagem &&
        ['administrador', 'operador'].includes(e.papel));
      if (podeAcessar && /^[0-9a-f-]{36}$/i.test(retorno.registro)) {
        const url = new URL('./acervo.html', location.href);
        url.searchParams.set('equipagem', retorno.equipagem);
        url.searchParams.set('registro', retorno.registro);
        const retomar = document.getElementById('retomar-acervo');
        retomar.href = url.href;
        retomar.hidden = false;
        retomar.addEventListener('click', () => sessionStorage.removeItem('cep_acervo_pendente'), { once: true });
      }
    } catch {
      sessionStorage.removeItem('cep_acervo_pendente');
    }
  } catch (error) {
    if (!document.documentElement.classList.contains('sessao-confirmada') || error.status === 401) {
      location.replace('./entrada.html');
      return;
    }
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Não foi possível consultar suas permissões.';
    menu.append(status);
  }
}

window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
carregarConta();
