alter table gestao.arquivos_bailey_partes
  drop constraint arquivos_bailey_nome_v2;
alter table gestao.arquivos_bailey_partes
  add constraint arquivos_bailey_nome_v3
  check (arquivo in ('bailey.html','bailey.xlsx','simulacao-v12.html','mapa-bailey.json'));
alter policy ler_com_sessao_bailey on gestao.arquivos_bailey_partes using (
  arquivo in ('simulacao-v12.html','mapa-bailey.json') and (select gestao.autorizar_arquivo_bailey())
);
