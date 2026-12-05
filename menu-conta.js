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
    await CEP.user();
    document.documentElement.classList.add('sessao-confirmada');
    const { geral, equipagens } = await CEP.rpc('contexto_equipagens');
    if (geral || equipagens.some(e => e.codigo === 'bailey' && ['administrador', 'operador'].includes(e.papel))) {
      document.documentElement.classList.add('legado-bailey');
    }
    document.getElementById('menu-solicitacoes').hidden = !equipagens.length;
    document.getElementById('menu-administracao').hidden =
      !geral && !equipagens.some(equipagem => equipagem.papel === 'administrador');
    const operacaoAutorizada = geral || equipagens.some(e => ['administrador', 'operador'].includes(e.papel));
    document.getElementById('menu-materiais').hidden = !operacaoAutorizada;
    document.getElementById('menu-cautelas').hidden = !operacaoAutorizada;
    document.getElementById('menu-operacao').hidden = !operacaoAutorizada;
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
