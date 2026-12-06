const el = id => document.getElementById(id);
const eq = el('equipagem');
const form = el('registro');
const statusAcervo = el('status');
const parametros = new URLSearchParams(location.search);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let registro = uuid.test(parametros.get('registro') || '') ? parametros.get('registro') : null;
let idNovo;
let administrativas = new Set();
const categorias = {
  missao: 'Emprego ou missão', foto: 'Registro fotográfico', documento: 'Documento oficial',
  manual: 'Manual oficial', procedimento: 'Procedimento oficial', conhecimento_pratico: 'Conhecimento prático',
};

function cartao(item) {
  const secao = document.createElement('section');
  const titulo = document.createElement('h2');
  titulo.textContent = item.titulo;
  secao.append(titulo);
  for (const detalhe of [categorias[item.tipo], item.referencia, item.data_referencia, item.descricao].filter(Boolean)) {
    const campo = document.createElement('p');
    campo.textContent = detalhe;
    secao.append(campo);
  }
  const url = new URL('./acervo.html', location.href);
  url.searchParams.set('equipagem', eq.value);
  url.searchParams.set('registro', item.id);
  const link = document.createElement('a');
  link.href = url.href;
  link.textContent = 'Link do registro';
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.textContent = 'Mostrar QR Code';
  botao.addEventListener('click', () => {
    try {
      const codigo = qrcode(0, 'M');
      codigo.addData(url.href);
      codigo.make();
      const imagem = document.createElement('img');
      imagem.src = codigo.createDataURL(3, 12);
      imagem.alt = 'QR Code para abrir o registro após autenticação';
      botao.replaceWith(imagem);
    } catch {
      statusAcervo.textContent = 'Não foi possível gerar o QR Code.';
    }
  });
  secao.append(link, botao);
  return secao;
}

async function carregar() {
  eq.disabled = true;
  el('cadastro').hidden = !administrativas.has(eq.value) || Boolean(registro);
  el('todos').hidden = !registro;
  try {
    const itens = await CEP.rpc('consultar_acervo', { p_equipagem: eq.value, p_registro: registro });
    el('registros').replaceChildren(...itens.map(cartao));
    return itens.length ? '' : 'Nenhum registro encontrado.';
  } catch (error) {
    el('registros').replaceChildren();
    return error.message;
  } finally {
    eq.disabled = false;
  }
}

async function navegar() {
  idNovo = undefined;
  registro = null;
  statusAcervo.textContent = await carregar();
}
el('todos').addEventListener('click', navegar);
eq.addEventListener('change', navegar);
form.addEventListener('input', () => { idNovo = undefined; });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const botao = event.submitter;
  botao.disabled = eq.disabled = true;
  try {
    const dados = Object.fromEntries(new FormData(form));
    idNovo ??= crypto.randomUUID();
    await CEP.rpc('registrar_acervo', { ...dados, p_data: dados.p_data || null, p_equipagem: eq.value, p_id: idNovo });
    idNovo = undefined;
    form.reset();
    const mensagem = await carregar();
    statusAcervo.textContent = ['Registro salvo.', mensagem].filter(Boolean).join(' ');
  } catch (error) {
    statusAcervo.textContent = error.message;
  } finally {
    botao.disabled = eq.disabled = false;
  }
});

CEP.rpc('contexto_equipagens').then(async ({ geral, equipagens }) => {
  const permitidas = equipagens.filter(e => geral || ['administrador', 'operador'].includes(e.papel));
  administrativas = new Set(permitidas.filter(e => geral || e.papel === 'administrador').map(e => e.id));
  if (!permitidas.length) {
    statusAcervo.textContent = 'Acesso ao acervo indisponível para esta conta.';
    return;
  }
  eq.replaceChildren(...permitidas.map(e => new Option(e.nome, e.id)));
  const indicada = parametros.get('equipagem');
  if (permitidas.some(e => e.id === indicada)) eq.value = indicada;
  else if (registro) {
    statusAcervo.textContent = 'Acesso ao registro indisponível para esta conta.';
    el('selecao').hidden = false;
    el('todos').hidden = false;
    return;
  }
  el('selecao').hidden = false;
  statusAcervo.textContent = await carregar();
 }).catch(error => {
  statusAcervo.textContent = error.message;
  const indicada = parametros.get('equipagem');
  if (error.status === 401 && registro && uuid.test(indicada || '')) {
    const entrar = el('entrar-acervo');
    entrar.hidden = false;
    entrar.addEventListener('click', () => {
      sessionStorage.setItem('cep_acervo_pendente', JSON.stringify({ equipagem: indicada, registro }));
    });
  }
});
