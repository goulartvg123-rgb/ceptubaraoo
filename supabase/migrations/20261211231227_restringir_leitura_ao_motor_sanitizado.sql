alter policy ler_com_sessao_bailey on gestao.arquivos_bailey_partes using (
  arquivo = 'simulacao-v12.html' and (select gestao.autorizar_arquivo_bailey())
);
