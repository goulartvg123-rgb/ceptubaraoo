create table gestao.referencias_material (
  id uuid primary key references gestao.materiais(id),
  registro_id uuid not null references gestao.acervo_operacional(id)
);

alter table gestao.referencias_material enable row level security;
revoke all on gestao.referencias_material from public, anon, authenticated;
create trigger registrar_auditoria after insert or update on gestao.referencias_material
  for each row execute function gestao.registrar_auditoria();

create function gestao.referencia_material(p_equipagem uuid, p_material uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (
    select jsonb_build_object('id',a.id,'titulo',a.titulo,'referencia',a.referencia,'tipo_anexo',x.tipo)
    from gestao.referencias_material r
    join gestao.materiais m on m.id=r.id
    join gestao.acervo_operacional a on a.id=r.registro_id
    left join gestao.anexos_acervo x on x.registro_id=a.id
    where m.id=p_material and m.ativo and m.equipagem_id=p_equipagem and a.equipagem_id=p_equipagem
  );
end;
$$;

create function gestao.vincular_referencia_material(p_equipagem uuid, p_material uuid, p_registro uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if not exists(select 1 from gestao.materiais where id=p_material and equipagem_id=p_equipagem and ativo)
    or not exists(select 1 from gestao.acervo_operacional where id=p_registro and equipagem_id=p_equipagem
      and tipo in ('foto','manual','documento','procedimento')) then
    raise exception 'Informe uma peça ativa e uma referência da mesma equipagem' using errcode='22023';
  end if;
  insert into gestao.referencias_material(id,registro_id) values(p_material,p_registro)
  on conflict (id) do update set registro_id=excluded.registro_id
  where referencias_material.registro_id is distinct from excluded.registro_id;
end;
$$;

create function public.referencia_material(p_equipagem uuid, p_material uuid)
returns jsonb language sql stable set search_path='' as $$
  select gestao.referencia_material(p_equipagem,p_material)
$$;

create function public.vincular_referencia_material(p_equipagem uuid, p_material uuid, p_registro uuid)
returns void language sql set search_path='' as $$
  select gestao.vincular_referencia_material(p_equipagem,p_material,p_registro)
$$;

revoke execute on function gestao.referencia_material(uuid,uuid), public.referencia_material(uuid,uuid),
  gestao.vincular_referencia_material(uuid,uuid,uuid), public.vincular_referencia_material(uuid,uuid,uuid)
  from public, anon;
grant execute on function gestao.referencia_material(uuid,uuid), public.referencia_material(uuid,uuid),
  gestao.vincular_referencia_material(uuid,uuid,uuid), public.vincular_referencia_material(uuid,uuid,uuid)
  to authenticated;
