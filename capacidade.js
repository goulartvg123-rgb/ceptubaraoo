(async () => {
  const filtro = document.getElementById('equipagem');
  const status = document.getElementById('status-capacidade');
  try {
    const { geral, equipagens } = await CEP.rpc('contexto_equipagens');
    if (!equipagens.length) {
      status.textContent = 'Nenhuma equipagem disponível para esta conta.';
      return;
    }
    filtro.replaceChildren(...equipagens.map(eq=>new Option(eq.nome,eq.id)));
    const url = new URL(location.href);
    const id = url.searchParams.get('equipagem');
    if (equipagens.some(eq=>eq.id===id)) filtro.value = id;
    else if (!id) filtro.value = equipagens.find(eq=>eq.codigo==='bailey' && CEPVisual.operavel(eq))?.id || equipagens[0].id;
    if (id && !equipagens.some(eq=>eq.id===id)) {
      filtro.prepend(new Option('Selecione uma equipagem',''));
      filtro.value = '';
    }
    const avaliar = () => {
      const e = equipagens.find(eq=>eq.id===filtro.value);
      const permitido = e?.codigo==='bailey' && CEPVisual.operavel(e);
      CEPCapacidade.configurar(permitido ? e : undefined);
      const avaliacao = document.getElementById('avaliacao-capacidade');
      avaliacao.hidden = !e;
      if (!e) {
        status.textContent = 'A equipagem solicitada não está disponível para sua conta.';
        return;
      }
      status.textContent = '';
      document.getElementById('equipagem-capacidade').textContent = e.nome;
      document.getElementById('estado-capacidade').textContent = permitido
        ? 'Capacidades em aberto até obter um cálculo com o motor e o mapa autorizados da Bailey.'
        : e.codigo==='bailey' ? 'Sua conta não tem acesso ao motor desta equipagem.'
        : 'Capacidades em aberto. Esta equipagem ainda não possui motor validado.';
    };
    filtro.addEventListener('change',() => {
      if (filtro.value) url.searchParams.set('equipagem',filtro.value);
      else url.searchParams.delete('equipagem');
      history.replaceState(null,'',url);
      avaliar();
    });
    CEPVisual.contexto({ geral, equipagens });
    document.getElementById('escopo-capacidade').hidden = false;
    avaliar();
  } catch (erro) {
    status.textContent = erro.message;
  }
})();
