create function gestao.contexto_equipagens() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ator uuid := auth.uid();
  geral boolean;
begin
  if ator is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
    or exists (select 1 from gestao.perfis where usuario_id = ator and not ativo) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;

  select exists (
    select 1 from gestao.administrador_geral a
    join gestao.perfis p on p.usuario_id = a.usuario_id and p.ativo
    where a.usuario_id = ator
  ) into geral;

  return jsonb_build_object('geral', geral, 'equipagens', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'nome', e.nome, 'codigo', e.codigo, 'estado', e.estado,
      'papel', coalesce(p.papel, 'visitante')
    ) order by e.nome, e.id), '[]'::jsonb)
    from gestao.equipagens e
    left join gestao.permissoes p on p.equipagem_id = e.id and p.usuario_id = ator
      and exists (select 1 from gestao.perfis f where f.usuario_id = ator and f.ativo)
  ));
end;
$$;

create function gestao.solicitar_operador(p_equipagem uuid, p_justificativa text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  ator uuid := auth.uid();
  pedido bigint;
  motivo text := btrim(p_justificativa);
begin
  if ator is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if motivo is null or char_length(motivo) not between 1 and 500 then
    raise exception 'Informe uma justificativa de até 500 caracteres' using errcode = '22023';
  end if;

  perform 1 from gestao.equipagens where id = p_equipagem for update;
  if not found then
    raise exception 'Equipagem inexistente' using errcode = '22023';
  end if;

  insert into gestao.perfis (usuario_id) values (ator) on conflict do nothing;
  if not exists (select 1 from gestao.perfis where usuario_id = ator and ativo) then
    raise exception 'Perfil inativo' using errcode = '42501';
  end if;
  if exists (select 1 from gestao.permissoes where usuario_id = ator and equipagem_id = p_equipagem) then
    raise exception 'A conta já possui acesso à equipagem' using errcode = '22023';
  end if;

  select id into pedido from gestao.solicitacoes_acesso
  where usuario_id = ator and equipagem_id = p_equipagem and status = 'pendente'
  order by id desc limit 1;

  if pedido is null then
    insert into gestao.solicitacoes_acesso (usuario_id, equipagem_id, justificativa)
    values (ator, p_equipagem, motivo) returning id into pedido;
  end if;
  return pedido;
end;
$$;

create function gestao.minhas_solicitacoes() returns table (
  id bigint, equipagem_id uuid, status text, justificativa text, solicitado_em timestamptz
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.equipagem_id, s.status, s.justificativa, s.solicitado_em
  from gestao.solicitacoes_acesso s
  join gestao.perfis p on p.usuario_id = s.usuario_id and p.ativo
  where s.usuario_id = auth.uid() and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
  order by s.solicitado_em desc, s.id desc limit 200
$$;

create function public.contexto_equipagens() returns jsonb
language sql stable set search_path = '' as $$
  select gestao.contexto_equipagens()
$$;

create function public.solicitar_operador(p_equipagem uuid, p_justificativa text) returns bigint
language sql set search_path = '' as $$
  select gestao.solicitar_operador(p_equipagem, p_justificativa)
$$;

create function public.minhas_solicitacoes() returns table (
  id bigint, equipagem_id uuid, status text, justificativa text, solicitado_em timestamptz
)
language sql stable set search_path = '' as $$
  select * from gestao.minhas_solicitacoes()
$$;

create function public.decidir_solicitacao_acesso(p_id bigint, p_aprovar boolean) returns void
language sql set search_path = '' as $$
  select gestao.decidir_solicitacao_acesso(p_id, p_aprovar)
$$;

revoke execute on function gestao.contexto_equipagens(), gestao.solicitar_operador(uuid, text),
  gestao.minhas_solicitacoes(), gestao.decidir_solicitacao_acesso(bigint, boolean),
  public.contexto_equipagens(), public.solicitar_operador(uuid, text),
  public.minhas_solicitacoes(), public.decidir_solicitacao_acesso(bigint, boolean) from public, anon;
grant usage on schema gestao to authenticated;
grant execute on function gestao.contexto_equipagens(), gestao.solicitar_operador(uuid, text),
  gestao.minhas_solicitacoes(), gestao.decidir_solicitacao_acesso(bigint, boolean),
  public.contexto_equipagens(), public.solicitar_operador(uuid, text),
  public.minhas_solicitacoes(), public.decidir_solicitacao_acesso(bigint, boolean) to authenticated;

create function gestao.consultar_material_carga(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ator uuid := auth.uid();
begin
  if ator is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
    or not exists (select 1 from gestao.perfis where usuario_id = ator and ativo)
    or not (
      exists (select 1 from gestao.administrador_geral where usuario_id = ator)
      or exists (select 1 from gestao.permissoes
        where usuario_id = ator and equipagem_id = p_equipagem and papel in ('administrador', 'operador'))
    ) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;

  return jsonb_build_object('materiais', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'codigo', m.codigo, 'nome', m.nome, 'modelo', m.modelo, 'carga', s.carga_oficial,
      'fisico', s.inventario_fisico, 'apto', s.apto_livre
    ) order by m.codigo, m.modelo, m.id), '[]'::jsonb)
    from gestao.materiais m
    left join gestao.saldos_material s on s.material_id = m.id
    where m.equipagem_id = p_equipagem and m.ativo
  ), 'conferencias', (
    select coalesce(jsonb_agg(to_jsonb(c) order by c.criado_em desc, c.id desc), '[]'::jsonb)
    from (
      select f.id, f.tipo, f.estado, f.criado_em, f.finalizado_em
      from gestao.conferencias f where f.equipagem_id = p_equipagem
      order by f.criado_em desc, f.id desc limit 100
    ) c
  ));
end;
$$;

create function public.consultar_material_carga(p_equipagem uuid) returns jsonb
language sql stable set search_path = '' as $$
  select gestao.consultar_material_carga(p_equipagem)
$$;

revoke execute on function gestao.consultar_material_carga(uuid), public.consultar_material_carga(uuid)
  from public, anon;
grant execute on function gestao.consultar_material_carga(uuid), public.consultar_material_carga(uuid)
  to authenticated;
