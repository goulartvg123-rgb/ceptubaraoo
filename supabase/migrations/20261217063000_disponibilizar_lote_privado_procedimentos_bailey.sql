create table gestao.lotes_privados_procedimentos_plano (
  equipagem_id uuid primary key references gestao.equipagens,
  itens jsonb not null check (
    case when jsonb_typeof(itens) = 'array' then jsonb_array_length(itens) between 1 and 200 else false end
  )
);
alter table gestao.lotes_privados_procedimentos_plano enable row level security;
revoke all on gestao.lotes_privados_procedimentos_plano from public, anon, authenticated;

create function gestao.carregar_lote_procedimentos_bailey(p_equipagem uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  lote jsonb;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem)
    or not exists (select 1 from gestao.equipagens where id=p_equipagem and codigo='bailey') then
    raise exception 'Administração da Ponte Bailey requerida' using errcode='42501';
  end if;
  select itens into lote from gestao.lotes_privados_procedimentos_plano where equipagem_id=p_equipagem;
  if not found then
    raise exception 'O lote da Bailey ainda não está disponível' using errcode='22023';
  end if;
  return lote;
end;
$$;

create function public.carregar_lote_procedimentos_bailey(p_equipagem uuid)
returns jsonb language sql stable set search_path='' as $$
  select gestao.carregar_lote_procedimentos_bailey(p_equipagem)
$$;
revoke execute on function gestao.carregar_lote_procedimentos_bailey(uuid),
  public.carregar_lote_procedimentos_bailey(uuid) from public, anon;
grant execute on function gestao.carregar_lote_procedimentos_bailey(uuid),
  public.carregar_lote_procedimentos_bailey(uuid) to authenticated;
