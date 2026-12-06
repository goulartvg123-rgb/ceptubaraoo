create function gestao.consultar_auditoria_geral(p_tabela text default null)
returns table(ocorrido_em timestamptz, ator uuid, tabela text, acao text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Administração Geral requerida' using errcode='42501';
  end if;
  return query select a.ocorrido_em,a.ator,a.tabela,a.acao from gestao.auditoria a
    where p_tabela is null or a.tabela=p_tabela
    order by a.ocorrido_em desc,a.id desc limit 100;
end;
$$;
create function public.consultar_auditoria_geral(p_tabela text default null)
returns table(ocorrido_em timestamptz, ator uuid, tabela text, acao text)
language sql stable set search_path='' as $$ select * from gestao.consultar_auditoria_geral(p_tabela) $$;
revoke execute on function gestao.consultar_auditoria_geral(text),public.consultar_auditoria_geral(text) from public,anon;
grant execute on function gestao.consultar_auditoria_geral(text),public.consultar_auditoria_geral(text) to authenticated;
