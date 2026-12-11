const statusConta = document.getElementById('status');
const form = document.getElementById('solicitar');
const seletor = document.getElementById('equipagem');
const motivo = document.getElementById('justificativa');
const historico = document.getElementById('historico');
const enviar = form.querySelector('button');

let contextoVisualConfigurado = false;
async function atualizar() {
  const [{ geral, equipagens }, pedidos] = await Promise.all([
    CEP.rpc('contexto_equipagens'), CEP.rpc('minhas_solicitacoes')
  ]);
  if (!contextoVisualConfigurado) {
    CEPVisual.contexto({ geral, equipagens });
    contextoVisualConfigurado = true;
  }
  const pendentes = new Set(pedidos.filter(pedido => pedido.status === 'pendente').map(pedido => pedido.equipagem_id));
  const elegiveis = equipagens.filter(e => e.papel === 'visitante' && !pendentes.has(e.id));
  seletor.replaceChildren(...elegiveis.map(e => new Option(e.nome, e.id)));
  enviar.disabled = !elegiveis.length;

  const itens = pedidos.map(pedido => {
    const item = document.createElement('li');
    const equipagem = equipagens.find(e => e.id === pedido.equipagem_id);
    item.textContent = [equipagem?.nome || 'Equipagem', pedido.status, pedido.justificativa].filter(Boolean).join(' · ');
    return item;
  });
  if (!itens.length) {
    const vazio = document.createElement('li');
    vazio.textContent = 'Nenhuma solicitação registrada.';
    itens.push(vazio);
  }
  historico.replaceChildren(...itens);
  document.getElementById('conteudo').hidden = false;
  return elegiveis.length ? '' : 'Nenhuma equipagem disponível para nova solicitação.';
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  enviar.disabled = true;
  try {
    await CEP.rpc('solicitar_operador', { p_equipagem: seletor.value, p_justificativa: motivo.value });
  } catch (error) {
    statusConta.textContent = error.message;
    enviar.disabled = false;
    return;
  }
  motivo.value = '';
  statusConta.textContent = 'Solicitação registrada.';
  try {
    await atualizar();
  } catch {
    statusConta.textContent = 'Solicitação registrada. Recarregue para consultar o histórico.';
  }
});

atualizar().then(message => { statusConta.textContent = message; })
  .catch(error => { statusConta.textContent = error.message; });
