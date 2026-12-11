const menu = document.getElementById('menu-conta');
document.getElementById('menu-sair').addEventListener('click', async () => {
  try {
    await CEP.logout();
  } finally {
    location.replace('./entrada.html');
  }
});

let equipagemBailey;
let podeExportarLegado = false;
async function carregarConta() {
  try {
    const usuario = await CEP.user();
    document.documentElement.classList.add('sessao-confirmada');
    const { geral, equipagens } = await CEP.rpc('contexto_equipagens');
    equipagemBailey = equipagens.find(e => e.codigo === 'bailey' && ['administrador', 'operador'].includes(e.papel));
    if (equipagemBailey) {
      podeExportarLegado = equipagemBailey.papel === 'administrador';
      document.getElementById('abrir-bailey').hidden = false;
    }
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
    if (equipagens.some(e => e.id === selecionada)) {
      for (const a of menu.querySelectorAll('a[href]')) {
        if (!['menu-materiais','menu-cautelas','menu-operacao','menu-preventiva','menu-acervo'].includes(a.id)) continue;
        const url = new URL(a.href);
        url.searchParams.set('equipagem',selecionada);
        a.href = url.href;
      }
    }
    CEPVisual.atualizar({ usuario, geral, equipagens, selecionada });
    PainelCEP.carregar({ equipagens, geral }).catch(() => {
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

const motor = document.getElementById('motor-bailey');
const statusBailey = document.getElementById('status-bailey');
document.getElementById('abrir-bailey').addEventListener('click', async event => {
  const botao = event.currentTarget;
  botao.disabled = true;
  try {
    const documento = await (await CEP.arquivo('./privado/bailey')).text();
    motor.srcdoc = documento
      .replace('<html lang="pt-BR">', '<html lang="pt-BR" class="sessao-confirmada legado-bailey">')
      .replace('<script src="menu-conta.js" defer></script>', '<style>#menu-conta{display:none!important}</style>') + '<script src="bailey-integracao.js"></script>';
    motor.hidden = false;
    document.getElementById('aviso-legado').hidden = false;
    document.getElementById('baixar-bailey').hidden = false;
    document.getElementById('exportar-legado').hidden = !podeExportarLegado;
    document.getElementById('comparar-bailey').hidden = false;
    statusBailey.textContent = '';
    motor.scrollIntoView({ block: 'start' });
  } catch (error) {
    statusBailey.textContent = error.message;
  } finally {
    botao.disabled = false;
  }
});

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
  const comparacao = document.getElementById('comparacao-bailey');
  comparacao.hidden = true;
  botao.disabled = true;
  try {
    const janela = motor.contentWindow;
    if (!janela.document.getElementById('m-config')) throw new Error('Selecione Capacidade Operacional dentro do motor Bailey.');
    const [{ materiais }, respostaMapa] = await Promise.all([
      CEP.rpc('consultar_material_carga', { p_equipagem: equipagemBailey.id }),
      CEP.arquivo('./privado/mapa-bailey'),
    ]);
    const { referencia, imediata, selecao, usaSaldoPresumido } = janela.calcularCapacidadeSupabase(materiais, await respostaMapa.json());
    const titulo = document.createElement('h2');
    titulo.textContent = 'Capacidade de referência e imediata';
    const contexto = document.createElement('p');
    contexto.textContent = [selecao.model, selecao.config, selecao.span + ' pés', 'Classe desejada ' + selecao.desired].join(' · ');
    comparacao.replaceChildren(titulo, contexto);
    if (usaSaldoPresumido) {
      const aviso = document.createElement('p');
      aviso.textContent = 'Estimativa provisória: o saldo operacional inclui material de origem presumida.';
      comparacao.append(aviso);
    }
    const resultados = document.createElement('div');
    resultados.className = 'split';
    comparacao.append(resultados);
    for (const [nome, resultado] of [['Capacidade de Referência', referencia], ['Capacidade Operacional Imediata' + (usaSaldoPresumido ? ' · estimativa' : ''), imediata]]) {
      const rotulo = document.createElement('h3');
      rotulo.textContent = nome;
      const resumo = document.createElement('p');
      resumo.textContent = ['Classe na condição ' + resultado.H21, resultado.H24, resultado.H25].filter(Boolean).join(' · ');
      const card = document.createElement('article');
      card.className = 'card';
      card.append(rotulo,resumo);
      resultados.append(card);
    }
    comparacao.hidden = false;
    statusBailey.textContent = '';
  } catch (error) {
    statusBailey.textContent = error.message;
  } finally {
    botao.disabled = false;
  }
});

document.getElementById('exportar-legado').addEventListener('click', async event => {
  const botao = event.currentTarget;
  botao.disabled = true;
  try {
    const { equipagens } = await CEP.rpc('contexto_equipagens');
    if (!equipagens.some(e => e.codigo === 'bailey' && e.papel === 'administrador')) {
      throw new Error('A exportação requer acesso administrativo à Bailey.');
    }
    const contexto = motor.contentWindow;
    if (!contexto.BaileyStore) throw new Error('Aguarde o carregamento do motor Bailey.');
    await contexto.BaileyStore.ready;
    const chaves = ['pontes-v3', 'bailey-manutencao-metas-v1', 'bailey-stock-v12-v1', 'bailey.saved-capacity.v1'];
    const dados = {
      versao: 1,
      origem: 'Arquivo local legado — para revisão, sem valor de registro oficial',
      exportado_em: new Date().toISOString(),
      armazenamento_local: Object.fromEntries(chaves.map(chave => [chave, contexto.localStorage.getItem(chave)])),
      estado_bailey: contexto.BaileyStore.get(),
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
