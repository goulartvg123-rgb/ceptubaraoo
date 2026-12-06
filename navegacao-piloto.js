const CEPNavegacao = (() => {
  const modulos = [
    ['materiais.html', 'Material-carga e conferências'],
    ['preventiva.html', 'Manutenção'],
    ['cautelas.html', 'Cautelas e devoluções'],
    ['operacao.html', 'Histórico operacional'],
    ['acervo.html', 'Acervo e missões'],
  ];
  const rota = location.pathname.split('/').pop();
  const chave = 'cep_piloto_equipagem';

  function equipagem(seletor) {
    const url = new URL(location.href);
    const solicitada = url.searchParams.get('equipagem') || sessionStorage.getItem(chave);
    if ([...seletor.options].some(o => o.value === solicitada)) seletor.value = solicitada;
    function guardar() { sessionStorage.setItem(chave, seletor.value); }
    guardar();
    seletor.addEventListener('change', guardar);
  }

  function mostrar(seletor) {
    const nav = document.querySelector('[data-navegacao-piloto]');
    if (!nav) return;
    const inicio = document.createElement('a');
    inicio.href = './index.html';
    inicio.textContent = 'Página principal';
    nav.replaceChildren(inicio);
    for (const [destino, rotulo] of modulos) {
      const link = document.createElement('a');
      link.textContent = rotulo;
      if (destino === rota) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.href = './' + destino;
        link.addEventListener('click', () => {
          const url = new URL(link.href);
          url.searchParams.set('equipagem', seletor.value);
          link.href = url.href;
        });
      }
      nav.append(link);
    }
    nav.hidden = false;
  }
  return { equipagem, mostrar };
})();
