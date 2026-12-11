alter table gestao.arquivos_bailey_partes
  add constraint arquivos_bailey_nome_v2 check (arquivo in ('bailey.html','bailey.xlsx','simulacao-v12.html'));
alter table gestao.arquivos_bailey_partes
  drop constraint arquivos_bailey_partes_arquivo_check;
