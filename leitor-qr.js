let decoder;

function carregarDecoder() {
  if (!decoder) decoder = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './jsqr.js';
    script.onload = () => resolve(window.jsQR);
    script.onerror = () => reject(new Error('Leitor indisponível.'));
    document.head.append(script);
  }).catch(erro => { decoder = null; throw erro; });
  return decoder;
}

export function abrirLeitor() {
  const dialogo = document.createElement('dialog');
  dialogo.className = 'leitor-qr';
  dialogo.setAttribute('aria-label', 'Leitor de QR Code');
  dialogo.innerHTML = `<h2>Leitor de QR Code</h2>
    <video playsinline muted aria-label="Prévia da câmera"></video>
    <p role="status">Aponte a câmera para um QR do CEP Tubarão.</p>
    <label>Ou selecione uma foto do QR <input type="file" accept="image/*"></label>
    <form method="dialog"><button type="submit">Fechar</button></form>`;
  const video = dialogo.querySelector('video');
  const status = dialogo.querySelector('[role="status"]');
  const tela = document.createElement('canvas');
  const desenho = tela.getContext('2d', { willReadFrequently: true });
  let stream;
  let quadro;
  function parar() {
    clearTimeout(quadro);
    stream?.getTracks().forEach(track => track.stop());
  }
  function ler(decodificar, fonte, largura, altura) {
    if (!largura || !altura) return false;
    const escala = Math.min(1, 1280 / Math.max(largura, altura));
    tela.width = Math.max(1, Math.floor(largura * escala));
    tela.height = Math.max(1, Math.floor(altura * escala));
    desenho.drawImage(fonte, 0, 0, tela.width, tela.height);
    const pixels = desenho.getImageData(0, 0, tela.width, tela.height);
    const codigo = decodificar(pixels.data, tela.width, tela.height);
    if (!codigo) return false;
    try {
      const destino = new URL(codigo.data);
      const identificacao = new URL('./identificacao.html', location.href);
      if (destino.origin !== identificacao.origin || destino.pathname !== identificacao.pathname
        || !destino.searchParams.has('equipagem')) throw new Error();
      dialogo.close();
      location.assign(destino.href);
      return true;
    } catch {
      status.textContent = 'O código lido não é um QR de identificação deste CEP.';
      return false;
    }
  }
  const controle = new AbortController();
  dialogo.addEventListener('close', () => {
    parar();
    controle.abort();
    dialogo.remove();
  }, { once: true });
  window.addEventListener('pagehide', parar, { once: true, signal: controle.signal });
  dialogo.querySelector('input').addEventListener('change', async evento => {
    const arquivo = evento.target.files[0];
    if (!arquivo) return;
    try {
      const decodificar = await carregarDecoder();
      const imagem = await createImageBitmap(arquivo);
      try {
        if (dialogo.open && !ler(decodificar, imagem, imagem.width, imagem.height)) {
          status.textContent = 'A foto não contém um QR válido deste CEP.';
        }
      } finally { imagem.close(); }
    } catch { status.textContent = 'Não foi possível ler a foto.'; }
  });
  document.body.append(dialogo);
  dialogo.showModal();
  (async () => {
    try {
      const decodificar = await carregarDecoder();
      if (!dialogo.open) return;
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
      if (!dialogo.open) return parar();
      video.srcObject = stream;
      await video.play();
      function lerQuadro() {
        if (dialogo.open && !ler(decodificar, video, video.videoWidth, video.videoHeight)) {
          quadro = setTimeout(lerQuadro, 180);
        }
      }
      lerQuadro();
    } catch {
      parar();
      status.textContent = 'Câmera indisponível. Use uma foto ou a câmera do aparelho.';
    }
  })();
}
