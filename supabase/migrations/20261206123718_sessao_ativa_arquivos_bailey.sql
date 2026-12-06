create function gestao.autorizar_arquivo_bailey() returns boolean
language plpgsql stable security definer set search_path='' as $$
declare
  sessao text := auth.jwt()->>'session_id';
begin
  if sessao is null or sessao !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    or auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    return false;
  end if;
  if not exists(select 1 from auth.sessions s where s.id=sessao::uuid and s.user_id=auth.uid()
    and (s.not_after is null or s.not_after>statement_timestamp())) then
    return false;
  end if;
  return exists(select 1 from gestao.equipagens e where e.codigo='bailey' and gestao.pode_operar_equipagem(e.id));
end;
$$;
create function public.autorizar_arquivo_bailey() returns boolean
language sql stable set search_path='' as $$ select gestao.autorizar_arquivo_bailey() $$;
revoke execute on function gestao.autorizar_arquivo_bailey(),public.autorizar_arquivo_bailey() from public,anon;
grant execute on function gestao.autorizar_arquivo_bailey(),public.autorizar_arquivo_bailey() to authenticated;
