const el = id => document.getElementById(id);
const estado = el('estado-identificacao');
const form = el('form-qr');
const modulo = form.elements.modulo;
const material = form.elements.material;
const equipagem = form.elements.equipagem;
const botoes = {
  equipagem: ['./materiais.html', 'Equipagem'],
  materiais: ['./materiais.html', 'Material-carga'],
  cautelas: ['./cautelas.html', 'Cautelas e devoluções'],
  manutencao: ['./preventiva.html', 'Manutenção'],
  acervo: ['./acervo.html', 'Acervo'],
  historico: ['./operacao.html', 'Histórico operacional'],
};
const ref = new URL(location.href).searchParams;
const eqAtual = ref.get('equipagem');
const moduloAtual = ref.get('modulo') || 'equipagem';
const matAtual = ref.get('material');
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const destinoValido = uuid.test(eqAtual || '') && Object.hasOwn(botoes, moduloAtual)
  && (!matAtual || moduloAtual === 'materiais' && uuid.test(matAtual));
let consultaMaterial = 0;

async function carregarMateriais() {
  const consulta = ++consultaMaterial;
  el('escolha-material').hidden = modulo.value !== 'materiais';
  if (modulo.value !== 'materiais') {
    form.querySelector('button').disabled = false;
    return;
  }
  const id = equipagem.value;
  form.querySelector('button').disabled = true;
  try {
    const dados = await CEP.rpc('consultar_material_carga', { p_equipagem: id });
    if (consulta !== consultaMaterial) return;
    material.replaceChildren(new Option('Módulo inteiro', ''), ...dados.materiais.map(m => new Option(m.nome, m.id)));
  } catch (erro) {
    if (consulta === consultaMaterial) {
      material.replaceChildren(new Option('Módulo inteiro', ''));
      estado.textContent = erro.message;
    }
  } finally {
    if (consulta === consultaMaterial) form.querySelector('button').disabled = false;
  }
}

function montarUrl(eq, secao, mat) {
  const url = new URL('./identificacao.html', location.href);
  url.searchParams.set('equipagem', eq);
  url.searchParams.set('modulo', secao);
  if (mat) url.searchParams.set('material', mat);
  return url;
}

form.addEventListener('change', () => { el('saida-qr').replaceChildren(); });
equipagem.addEventListener('change', carregarMateriais);
modulo.addEventListener('change', carregarMateriais);
form.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const url = montarUrl(equipagem.value, modulo.value, modulo.value === 'materiais' ? material.value : '');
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
  const autorizadas = equipagens.filter(e => geral || ['operador', 'administrador'].includes(e.papel));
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
    el('nome-equipagem').textContent = atual.nome;
    const link = new URL(botoes[moduloAtual][0], location.href);
    link.searchParams.set('equipagem', eqAtual);
    if (matAtual) link.searchParams.set('material', matAtual);
    el('abrir-modulo-identificacao').href = link.href;
    el('destino-identificacao').hidden = false;
    estado.textContent = '';
    return;
  }
  const administradas = autorizadas.filter(e => geral || e.papel === 'administrador');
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
      sessionStorage.setItem('cep_identificacao_pendente', montarUrl(eqAtual, moduloAtual, matAtual).search);
    });
  }
});
