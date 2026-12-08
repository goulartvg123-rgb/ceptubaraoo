create function gestao.autorizar_instrumentos_piloto() returns boolean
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
  return gestao.eh_administrador_geral();
end;
$$;
create function public.autorizar_instrumentos_piloto() returns boolean
language sql stable set search_path='' as $$ select gestao.autorizar_instrumentos_piloto() $$;
revoke execute on function gestao.autorizar_instrumentos_piloto(),public.autorizar_instrumentos_piloto() from public,anon;
grant execute on function gestao.autorizar_instrumentos_piloto(),public.autorizar_instrumentos_piloto() to authenticated;
