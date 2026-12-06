const menu = document.getElementById('menu-conta');
document.getElementById('menu-sair').addEventListener('click', async () => {
  try {
    await CEP.logout();
  } finally {
    location.replace('./entrada.html');
  }
});

let equipagemBailey;
async function carregarConta() {
  try {
    await CEP.user();
    document.documentElement.classList.add('sessao-confirmada');
    const { geral, equipagens } = await CEP.rpc('contexto_equipagens');
    equipagemBailey = equipagens.find(e => e.codigo === 'bailey' && (geral || ['administrador', 'operador'].includes(e.papel)));
    if (equipagemBailey) {
      document.getElementById('abrir-bailey').hidden = false;
    }
    document.getElementById('menu-solicitacoes').hidden = !equipagens.length;
    document.getElementById('menu-administracao').hidden =
      !geral && !equipagens.some(equipagem => equipagem.papel === 'administrador');
    const operacaoAutorizada = geral || equipagens.some(e => ['administrador', 'operador'].includes(e.papel));
    document.getElementById('menu-materiais').hidden = !operacaoAutorizada;
    document.getElementById('menu-cautelas').hidden = !operacaoAutorizada;
    document.getElementById('menu-operacao').hidden = !operacaoAutorizada;
    document.getElementById('menu-preventiva').hidden = !operacaoAutorizada;
    document.getElementById('menu-acervo').hidden = !operacaoAutorizada;
    try {
      const retorno = JSON.parse(sessionStorage.getItem('cep_acervo_pendente'));
      const podeAcessar = retorno && equipagens.some(e => e.id === retorno.equipagem &&
        (geral || ['administrador', 'operador'].includes(e.papel)));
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
    document.getElementById('comparar-bailey').hidden = false;
    statusBailey.textContent = '';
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
    const { referencia, imediata, selecao } = janela.calcularCapacidadeSupabase(materiais, await respostaMapa.json());
    const titulo = document.createElement('h2');
    titulo.textContent = 'Capacidade de referência e imediata';
    const contexto = document.createElement('p');
    contexto.textContent = [selecao.model, selecao.config, selecao.span + ' pés', 'Classe desejada ' + selecao.desired].join(' · ');
    comparacao.replaceChildren(titulo, contexto);
    const usaSaldoPresumido = materiais.some(m => m.saldo_inicial_presumido);
    if (usaSaldoPresumido) {
      const aviso = document.createElement('p');
      aviso.textContent = 'Estimativa provisória: o saldo operacional inclui material de origem presumida.';
      comparacao.append(aviso);
    }
    for (const [nome, resultado] of [['Capacidade de Referência', referencia], ['Capacidade Operacional Imediata' + (usaSaldoPresumido ? ' · estimativa' : ''), imediata]]) {
      const rotulo = document.createElement('h3');
      rotulo.textContent = nome;
      const resumo = document.createElement('p');
      resumo.textContent = ['Classe na condição ' + resultado.H21, resultado.H24, resultado.H25].filter(Boolean).join(' · ');
      comparacao.append(rotulo, resumo);
    }
    comparacao.hidden = false;
    statusBailey.textContent = '';
  } catch (error) {
    statusBailey.textContent = error.message;
  } finally {
    botao.disabled = false;
  }
});
