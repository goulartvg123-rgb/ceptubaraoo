const el = id => document.getElementById(id);
const equipagem = el('equipagem');
const emitir = el('emitir');
const devolver = el('devolver');
const receberItem = devolver.elements.p_item;
const statusCautelas = el('status');
const resultado = el('resultado');
let pendencias = [];

function configurarItem() {
  const item = pendencias.find(p => p.id === receberItem.value);
  devolver.elements.p_quantidade.max = Math.min(item?.pendente ?? 1, 2147483647);
}

function atualizarCondicao() {
  devolver.elements.p_observacao.required = devolver.elements.p_condicao.value === 'alterado';
}

async function carregar() {
  equipagem.disabled = true;
  el('emissao').hidden = true;
  el('retorno').hidden = true;
  statusCautelas.textContent = 'Consultando cautelas e materiais…';
  try {
    const dados = await CEP.rpc('preparar_cautelas', { p_equipagem: equipagem.value });
    pendencias = dados.pendencias;
    for (const campo of [emitir.elements.p_recebedor, emitir.elements.p_entregador]) {
      campo.replaceChildren(new Option('Selecione', ''), ...dados.militares.map(m => new Option(m.nome, m.id)));
    }
    el('materiais').replaceChildren(...dados.materiais.map(m => {
      const rotulo = document.createElement('label');
      rotulo.textContent = [m.codigo, m.nome, m.apto + ' apto(s)'].join(' · ') + ' ';
      const quantidade = document.createElement('input');
      quantidade.type = 'number';
      quantidade.min = '0';
      quantidade.max = Math.min(m.apto, 2147483647);
      quantidade.step = '1';
      quantidade.dataset.material = m.id;
      rotulo.append(quantidade);
      return rotulo;
    }));
    el('emissao').hidden = !dados.pode_emitir || !dados.materiais.length;
    receberItem.replaceChildren(...pendencias.map(p => new Option(
      [p.codigo, p.nome, p.finalidade, p.pendente + ' pendente(s)'].join(' · '), p.id
    )));
    configurarItem();
    atualizarCondicao();
    devolver.hidden = !dados.vinculado || !pendencias.length;
    el('retorno').hidden = false;
    el('status-retorno').textContent = !dados.vinculado ? 'Vincule o perfil a um militar ativo para registrar devoluções.'
      : pendencias.length ? '' : 'Nenhum item pendente de devolução.';
    statusCautelas.textContent = dados.pode_emitir && !dados.materiais.length
      ? 'Nenhum material apto disponível para emissão.' : '';
  } catch (error) {
    statusCautelas.textContent = error.message;
  } finally {
    equipagem.disabled = false;
  }
}

function vincular(form, rpc, preparar, mensagem) {
  let id;
  form.addEventListener('input', () => { id = undefined; });
  equipagem.addEventListener('change', () => { id = undefined; form.reset(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const dados = preparar(Object.fromEntries(new FormData(form)));
    if (!dados) return;
    const campos = [equipagem, ...form.elements];
    campos.forEach(campo => { campo.disabled = true; });
    try {
      id ??= crypto.randomUUID();
      await CEP.rpc(rpc, { p_id: id, p_equipagem: equipagem.value, ...dados });
      id = undefined;
      form.reset();
      resultado.textContent = mensagem;
      await carregar();
    } catch (error) {
      resultado.textContent = error.message;
    } finally {
      campos.forEach(campo => { campo.disabled = false; });
    }
  });
}

vincular(emitir, 'emitir_cautela', dados => {
  const itens = [...el('materiais').querySelectorAll('input')].filter(campo => Number(campo.value) > 0)
    .map(campo => ({ material_id: campo.dataset.material, quantidade: Number(campo.value) }));
  if (!itens.length) {
    resultado.textContent = 'Informe a quantidade de pelo menos um material.';
    return null;
  }
  return { ...dados, p_itens: itens };
}, 'Cautela emitida.');

vincular(devolver, 'registrar_devolucao_item', dados => (
  { ...dados, p_quantidade: Number(dados.p_quantidade) }
), 'Devolução registrada.');

receberItem.addEventListener('change', configurarItem);
devolver.elements.p_condicao.addEventListener('change', atualizarCondicao);
equipagem.addEventListener('change', () => { resultado.textContent = ''; carregar(); });
CEP.rpc('contexto_equipagens').then(({ geral, equipagens }) => {
  const permitidas = equipagens.filter(e => geral || ['administrador', 'operador'].includes(e.papel));
  if (!permitidas.length) {
    statusCautelas.textContent = 'Esta conta ainda não tem acesso a cautelas.';
    return;
  }
  equipagem.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  el('escopo').hidden = false;
  return carregar();
}).catch(error => { statusCautelas.textContent = error.message; });
