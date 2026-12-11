create table gestao.arquivos_bailey_partes (
  arquivo text not null check (arquivo in ('bailey.html','bailey.xlsx')),
  parte integer not null check (parte between 0 and 15),
  total integer not null check (total between 1 and 16 and parte < total),
  conteudo bytea not null check (octet_length(conteudo) between 1 and 610000),
  primary key (arquivo, parte)
);
alter table gestao.arquivos_bailey_partes enable row level security;
revoke all on table gestao.arquivos_bailey_partes from public, anon, authenticated;
grant select on table gestao.arquivos_bailey_partes to authenticated;
create policy ler_com_sessao_bailey on gestao.arquivos_bailey_partes
  for select to authenticated using ((select gestao.autorizar_arquivo_bailey()));

create function public.ler_arquivo_bailey(p_arquivo text, p_parte integer)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('total', a.total, 'base64', encode(a.conteudo,'base64'))
  from gestao.arquivos_bailey_partes a
  where a.arquivo=p_arquivo and a.parte=p_parte
    and (select count(*) from gestao.arquivos_bailey_partes p
      where p.arquivo=a.arquivo and p.total=a.total)=a.total;
$$;
revoke execute on function public.ler_arquivo_bailey(text,integer) from public, anon;
grant execute on function public.ler_arquivo_bailey(text,integer) to authenticated;
