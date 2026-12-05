create function gestao.pode_operar_equipagem(p_equipagem uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
    and exists (select 1 from gestao.perfis where usuario_id = auth.uid() and ativo)
    and (
      exists (select 1 from gestao.administrador_geral where usuario_id = auth.uid())
      or exists (select 1 from gestao.permissoes
        where usuario_id = auth.uid() and equipagem_id = p_equipagem and papel in ('administrador', 'operador'))
    )
$$;

create or replace function gestao.consultar_material_carga(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;

  return jsonb_build_object('materiais', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'codigo', m.codigo, 'nome', m.nome, 'modelo', m.modelo, 'carga', s.carga_oficial,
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

create function gestao.registrar_conferencia_fisica(p_equipagem uuid, p_id uuid, p_tipo text, p_itens jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  existente gestao.conferencias%rowtype;
  recebidos integer;
  validos integer;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_id is null or p_tipo is null or p_tipo not in ('parcial', 'total')
    or jsonb_typeof(p_itens) is distinct from 'array' then
    raise exception 'Informe uma conferência válida' using errcode = '22023';
  end if;
  recebidos := jsonb_array_length(p_itens);
  if recebidos not between 1 and 10000 then
    raise exception 'Informe as contagens dos materiais' using errcode = '22023';
  end if;

  perform 1 from gestao.equipagens where id = p_equipagem for update;
  if not found then
    raise exception 'Equipagem inexistente' using errcode = '22023';
  end if;
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;

  select * into existente from gestao.conferencias where id = p_id;
  if found then
    if existente.equipagem_id = p_equipagem and existente.ator = auth.uid()
      and existente.tipo = p_tipo and existente.estado = 'finalizada'
      and (select count(*) from gestao.itens_conferencia where conferencia_id = p_id) = recebidos
      and (select count(distinct material_id) from jsonb_to_recordset(p_itens) as x(material_id uuid)) = recebidos
      and not exists (
        select 1 from jsonb_to_recordset(p_itens) as x(material_id uuid, contada integer)
        where not exists (
          select 1 from gestao.itens_conferencia i
          where i.conferencia_id = p_id and i.material_id = x.material_id and i.quantidade_contada = x.contada
        )
      ) then
      return p_id;
    end if;
    raise exception 'Identificador de conferência já utilizado' using errcode = '23505';
  end if;

  insert into gestao.conferencias(id, equipagem_id, tipo, estado, finalizado_em, ator)
  values (p_id, p_equipagem, p_tipo, 'finalizada', now(), auth.uid());

  insert into gestao.itens_conferencia (
    conferencia_id, equipagem_id, material_id, quantidade_esperada, quantidade_contada
  )
  select p_id, p_equipagem, m.id, s.carga_oficial, x.contada
  from jsonb_to_recordset(p_itens) as x(material_id uuid, contada integer)
  join gestao.materiais m on m.id = x.material_id and m.equipagem_id = p_equipagem and m.ativo
  join gestao.saldos_material s on s.material_id = m.id
  where s.carga_oficial is not null and x.contada >= 0;
  get diagnostics validos = row_count;

  if validos <> recebidos then
    raise exception 'Confira a equipagem, o material, a carga oficial e a contagem informada' using errcode = '22023';
  end if;
  if p_tipo = 'total' and validos <> (
    select count(*) from gestao.materiais where equipagem_id = p_equipagem and ativo
  ) then
    raise exception 'A conferência total requer contagem de todos os materiais ativos' using errcode = '22023';
  end if;
  return p_id;
end;
$$;

create function gestao.detalhar_conferencia(p_equipagem uuid, p_id uuid) returns table (
  codigo text, nome text, modelo text, esperada integer, contada integer, divergencia integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  return query
    select m.codigo, m.nome, m.modelo, i.quantidade_esperada, i.quantidade_contada, i.divergencia
    from gestao.itens_conferencia i join gestao.materiais m on m.id = i.material_id
    where i.equipagem_id = p_equipagem and i.conferencia_id = p_id
    order by m.codigo, m.modelo, m.id;
end;
$$;

create function public.registrar_conferencia_fisica(p_equipagem uuid, p_id uuid, p_tipo text, p_itens jsonb)
returns uuid language sql set search_path = '' as $$
  select gestao.registrar_conferencia_fisica(p_equipagem, p_id, p_tipo, p_itens)
$$;

create function public.detalhar_conferencia(p_equipagem uuid, p_id uuid) returns table (
  codigo text, nome text, modelo text, esperada integer, contada integer, divergencia integer
)
language sql stable set search_path = '' as $$
  select * from gestao.detalhar_conferencia(p_equipagem, p_id)
$$;

revoke execute on function gestao.pode_operar_equipagem(uuid),
  gestao.registrar_conferencia_fisica(uuid, uuid, text, jsonb), gestao.detalhar_conferencia(uuid, uuid),
  public.registrar_conferencia_fisica(uuid, uuid, text, jsonb), public.detalhar_conferencia(uuid, uuid)
  from public, anon;
grant execute on function gestao.registrar_conferencia_fisica(uuid, uuid, text, jsonb),
  gestao.detalhar_conferencia(uuid, uuid), public.registrar_conferencia_fisica(uuid, uuid, text, jsonb),
  public.detalhar_conferencia(uuid, uuid) to authenticated;
