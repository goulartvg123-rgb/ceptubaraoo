const el = id => document.getElementById(id);
const statusAdmin = el('status');
const resultado = el('resultado');

function item(texto) {
  const li = document.createElement('li');
  li.textContent = texto;
  return li;
}

async function carregarSolicitacoes(equipagens) {
  const pedidos = await CEP.rpc('listar_solicitacoes_administracao');
  const itens = pedidos.map(pedido => {
    const equipagem = equipagens.find(e => e.id === pedido.equipagem_id);
    const linha = item([
      equipagem?.nome || 'Equipagem', pedido.status, 'Solicitante ' + pedido.usuario_id,
      pedido.justificativa
    ].filter(Boolean).join(' · '));
    if (pedido.status === 'pendente' && equipagem?.papel === 'administrador') {
      const botoes = [true, false].map(aprovar => {
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.textContent = aprovar ? 'Aprovar' : 'Recusar';
        botao.addEventListener('click', async () => {
          botoes.forEach(b => { b.disabled = true; });
          try {
            await CEP.rpc('decidir_solicitacao_acesso', { p_id: pedido.id, p_aprovar: aprovar });
          } catch (error) {
            resultado.textContent = error.message;
            botoes.forEach(b => { b.disabled = false; });
            return;
          }
          resultado.textContent = aprovar ? 'Solicitação aprovada.' : 'Solicitação recusada.';
          try {
            await carregarSolicitacoes(equipagens);
          } catch {
            resultado.textContent += ' Recarregue para atualizar a lista.';
          }
        });
        return botao;
      });
      linha.append(...botoes);
    }
    return linha;
  });
  el('solicitacoes').replaceChildren(...(itens.length ? itens : [item('Nenhuma solicitação registrada.')]));
  el('gestao-acessos').hidden = false;
}

async function carregarGeral(equipagens) {
  const usuarios = await CEP.rpc('listar_usuarios_administracao');
  const label = u => u.nome || u.email || u.usuario_id;
  el('usuarios').replaceChildren(...usuarios.map(u => item(
    [label(u), u.nome && u.email, u.administrador_geral ? 'Administrador Geral' : u.ativo ? 'Ativo' : 'Sem perfil ativo']
      .filter(Boolean).join(' · ')
  )));
  el('equipagens').replaceChildren(...equipagens.map(e => item([e.nome, e.codigo, e.estado].join(' · '))));
  const elegiveis = usuarios.filter(u => u.ativo && !u.administrador_geral);
  el('usuario-alvo').replaceChildren(...elegiveis.map(u => new Option(label(u), u.usuario_id)));
  el('equipagem-alvo').replaceChildren(...equipagens.map(e => new Option(e.nome, e.id)));
  const form = el('designar');
  const botao = form.querySelector('button');
  botao.disabled = !elegiveis.length || !equipagens.length;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    botao.disabled = true;
    try {
      await CEP.rpc('alterar_permissao_equipagem', {
        eq: el('equipagem-alvo').value, alvo: el('usuario-alvo').value, novo: 'administrador'
      });
      resultado.textContent = 'Administrador designado.';
    } catch (error) {
      resultado.textContent = error.message;
    } finally {
      botao.disabled = false;
    }
  });
  el('geral').hidden = false;
}

async function iniciar() {
  const { geral, equipagens } = await CEP.rpc('contexto_equipagens');
  if (!geral && !equipagens.some(e => e.papel === 'administrador')) {
    statusAdmin.textContent = 'Esta conta não possui acesso administrativo.';
    return;
  }
  statusAdmin.textContent = 'Acesso administrativo confirmado.';
  const paineis = [carregarSolicitacoes(equipagens)];
  if (geral) paineis.push(carregarGeral(equipagens));
  const resultados = await Promise.allSettled(paineis);
  if (resultados.some(r => r.status === 'rejected')) {
    resultado.textContent = 'Falha ao consultar parte do painel. Recarregue para tentar novamente.';
  }
}

iniciar().catch(error => { statusAdmin.textContent = error.message; });
