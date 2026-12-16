const el = id => document.getElementById(id);
const estado = el('estado-identificacao');
const form = el('form-qr');
const modulo = form.elements.modulo;
const material = form.elements.material;
const grupo = form.elements.grupo;
const equipagem = form.elements.equipagem;
const botoes = {
  equipagem: ['./index.html', 'Equipagem'],
  materiais: ['./materiais.html', 'Material-carga'],
  grupo: ['./materiais.html', 'Grupo de materiais'],
  cautelas: ['./cautelas.html', 'Cautelas e devoluções'],
  manutencao: ['./preventiva.html#calendario', 'Manutenção · calendário'],
  metas: ['./preventiva.html#metas', 'Manutenção · metas'],
  bloqueios: ['./preventiva.html#bloqueios', 'Manutenção · bloqueios'],
  execucoes: ['./preventiva.html#execucoes', 'Manutenção · execuções'],
  registro: ['./preventiva.html#registro', 'Manutenção · registrar'],
  corretiva: ['./operacao.html#gestao-manutencao', 'Manutenção · corretiva'],
  capacidade: ['./capacidade.html', 'Capacidade operacional'],
  acervo: ['./acervo.html', 'Acervo'],
  historico: ['./operacao.html', 'Histórico operacional'],
};
const ref = new URL(location.href).searchParams;
const eqAtual = ref.get('equipagem');
const moduloAtual = ref.get('modulo') || 'equipagem';
const matAtual = ref.get('material');
const grupoAtual = ref.get('grupo');
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const destinoValido = uuid.test(eqAtual || '') && Object.hasOwn(botoes, moduloAtual)
  && (!matAtual || moduloAtual === 'materiais' && uuid.test(matAtual))
  && (moduloAtual === 'grupo' ? uuid.test(grupoAtual || '') : grupoAtual === null);
let consultaMaterial = 0;

async function carregarIdentidades() {
  const consulta = ++consultaMaterial;
  const tipo = modulo.value;
  const botao = form.querySelector('button');
  el('escolha-material').hidden = tipo !== 'materiais';
  el('escolha-grupo').hidden = tipo !== 'grupo';
  if (!['materiais', 'grupo'].includes(tipo)) {
    botao.disabled = false;
    return;
  }
  const filtro = { p_equipagem: equipagem.value };
  botao.disabled = true;
  try {
    if (tipo === 'grupo') {
      const grupos = await CEP.rpc('listar_grupos_material', filtro);
      if (consulta !== consultaMaterial) return;
      grupo.replaceChildren(...grupos.map(g => new Option(g.nome, g.id)));
    } else {
      const dados = await CEP.rpc('consultar_material_carga', filtro);
      if (consulta !== consultaMaterial) return;
      material.replaceChildren(new Option('Módulo inteiro', ''), ...dados.materiais.map(m => new Option(m.nome, m.id)));
    }
  } catch (erro) {
    if (consulta !== consultaMaterial) return;
    (tipo === 'grupo' ? grupo : material).replaceChildren();
    estado.textContent = erro.message;
  } finally {
    if (consulta === consultaMaterial) botao.disabled = tipo === 'grupo' && !grupo.value;
  }
}

function montarUrl(eq, secao, mat, idGrupo) {
  const url = new URL('./identificacao.html', location.href);
  url.searchParams.set('equipagem', eq);
  url.searchParams.set('modulo', secao);
  if (mat) url.searchParams.set('material', mat);
  if (idGrupo) url.searchParams.set('grupo', idGrupo);
  if (!mat && !idGrupo) url.searchParams.set('abrir', '1');
  return url;
}

form.addEventListener('change', () => { el('saida-qr').replaceChildren(); });
equipagem.addEventListener('change', carregarIdentidades);
modulo.addEventListener('change', carregarIdentidades);
form.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const url = montarUrl(equipagem.value, modulo.value, modulo.value === 'materiais' ? material.value : '', modulo.value === 'grupo' ? grupo.value : '');
    const qr = qrcode(0, 'M');
    qr.addData(url.href);
    qr.make();
    const img = document.createElement('img');
    img.src = qr.createDataURL(4, 16);
    img.alt = 'QR para a identificação protegida';
    const link = document.createElement('a');
    link.href = url.href;
    link.textContent = 'Abrir identificação';
    el('saida-qr').replaceChildren(img, link);
  } catch {
    estado.textContent = 'Não foi possível gerar o QR.';
  }
});

CEP.rpc('contexto_equipagens').then(async ({ geral, equipagens }) => {
  CEPVisual.contexto({ geral, equipagens });
  const autorizadas = equipagens.filter(e => ['operador', 'administrador'].includes(e.papel));
  if (ref.has('equipagem')) {
    const atual = autorizadas.find(e => e.id === eqAtual);
    if (!destinoValido || !atual) {
      estado.textContent = 'Identificação inválida ou sem acesso à equipagem.';
      return;
    }
    if (matAtual) {
      const { materiais } = await CEP.rpc('consultar_material_carga', { p_equipagem: eqAtual });
      const item = materiais.find(m => m.id === matAtual);
      if (!item) {
        estado.textContent = 'Material indisponível na equipagem.';
        return;
      }
      el('identidade-material').textContent = item.codigo + ' · ' + item.nome;
    }
    if (grupoAtual) {
      const grupos = await CEP.rpc('listar_grupos_material', { p_equipagem: eqAtual, p_grupo: grupoAtual });
      const encontrado = grupos.find(g => g.id === grupoAtual);
      if (!encontrado) {
        estado.textContent = 'Grupo indisponível na equipagem.';
        return;
      }
      el('identidade-material').textContent = encontrado.nome;
      const lista = el('itens-identificados');
      lista.replaceChildren(...encontrado.materiais.map(m => {
        const item = document.createElement('li');
        item.textContent = m.codigo + ' · ' + m.nome + (m.ativo ? '' : ' (inativo)');
        return item;
      }));
      lista.hidden = false;
    }
    el('nome-equipagem').textContent = atual.nome;
    const link = new URL(botoes[moduloAtual][0], location.href);
    link.searchParams.set('equipagem', eqAtual);
    if (matAtual) link.searchParams.set('material', matAtual);
    if (!matAtual && !grupoAtual && ref.get('abrir') === '1') {
      location.replace(link.href);
      return;
    }
    el('abrir-modulo-identificacao').href = link.href;
    el('destino-identificacao').hidden = false;
    estado.textContent = '';
    return;
  }
  const administradas = autorizadas.filter(e => e.papel === 'administrador');
  if (!administradas.length) {
    estado.textContent = 'A geração de QR requer administração da equipagem.';
    return;
  }
  equipagem.replaceChildren(...administradas.map(e => new Option(e.nome, e.id)));
  modulo.replaceChildren(...Object.entries(botoes).map(([chave, [, nome]]) => new Option(nome, chave)));
  estado.textContent = '';
  el('qr-administrativo').hidden = false;
}).catch(erro => {
  estado.textContent = erro.message;
  if (erro.status === 401) {
    const entrar = el('entrar-identificacao');
    entrar.hidden = false;
    if (destinoValido) entrar.addEventListener('click', () => {
      sessionStorage.setItem('cep_identificacao_pendente', location.search);
    });
  }
});

const detalhesGrupos = el('administrar-grupos');
const formGrupo = el('form-grupo');
const { cadastro, nome, materiais } = formGrupo.elements;
const mensagemGrupo = el('estado-grupo');
let gruposEditaveis = [];
let novoId;
let consultaEdicao = 0;

function preencherGrupo() {
  novoId = undefined;
  const atual = gruposEditaveis.find(g => g.id === cadastro.value);
  nome.value = atual?.nome ?? '';
  const ids = new Set(atual?.materiais.map(m => m.id));
  for (const opcao of materiais.options) opcao.selected = ids.has(opcao.value);
}

async function carregarEdicaoGrupos(sel = '') {
  const consulta = ++consultaEdicao;
  const botao = formGrupo.querySelector('button');
  botao.disabled = true;
  mensagemGrupo.textContent = 'Consultando grupos e materiais…';
  const filtro = { p_equipagem: equipagem.value };
  try {
    const [grupos, dados] = await Promise.all([CEP.rpc('listar_grupos_material', filtro),
      CEP.rpc('consultar_material_carga', filtro)]);
    if (consulta !== consultaEdicao) return;
    gruposEditaveis = grupos;
    cadastro.replaceChildren(new Option('Novo grupo', ''), ...grupos.map(g => new Option(g.nome, g.id)));
    cadastro.value = sel;
    materiais.replaceChildren(...dados.materiais.map(m => new Option(m.codigo + ' · ' + m.nome, m.id)));
    preencherGrupo();
    mensagemGrupo.textContent = dados.materiais.length ? '' : 'Cadastre materiais nesta equipagem para formar um grupo.';
    botao.disabled = !dados.materiais.length;
  } catch (erro) {
    if (consulta === consultaEdicao) mensagemGrupo.textContent = erro.message;
  }
}

detalhesGrupos.addEventListener('toggle', () => { if (detalhesGrupos.open) carregarEdicaoGrupos(); });
equipagem.addEventListener('change', () => { if (detalhesGrupos.open) carregarEdicaoGrupos(); });
cadastro.addEventListener('change', preencherGrupo);
formGrupo.addEventListener('submit', async event => {
  event.preventDefault();
  const id = cadastro.value || (novoId ??= crypto.randomUUID());
  const pedidos = [...materiais.selectedOptions].map(o => o.value);
  const botao = formGrupo.querySelector('button');
  const alvo = equipagem.value;
  botao.disabled = equipagem.disabled = true;
  try {
    await CEP.rpc('salvar_grupo_material', { p_equipagem: alvo, p_id: id, p_nome: nome.value.trim(), p_materiais: pedidos });
    await carregarEdicaoGrupos(id);
    mensagemGrupo.textContent = 'Grupo salvo.';
    if (modulo.value === 'grupo') await carregarIdentidades();
  } catch (erro) {
    mensagemGrupo.textContent = erro.message;
    botao.disabled = false;
  } finally {
    equipagem.disabled = false;
  }
});
