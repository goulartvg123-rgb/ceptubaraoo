create table gestao.grupos_material (
  id uuid primary key,
  equipagem_id uuid not null references gestao.equipagens(id),
  nome text not null check(char_length(btrim(nome)) between 1 and 150),
  unique(id,equipagem_id)
);
create table gestao.itens_grupo_material (
  grupo_id uuid not null,
  equipagem_id uuid not null,
  material_id uuid not null,
  primary key(grupo_id,material_id),
  foreign key(grupo_id,equipagem_id) references gestao.grupos_material(id,equipagem_id),
  foreign key(material_id,equipagem_id) references gestao.materiais(id,equipagem_id)
);
alter table gestao.grupos_material enable row level security;
alter table gestao.itens_grupo_material enable row level security;
revoke all on table gestao.grupos_material,gestao.itens_grupo_material from public,anon,authenticated;
create trigger registrar_auditoria after insert or update or delete on gestao.grupos_material
  for each row execute function gestao.registrar_auditoria();
create trigger registrar_auditoria after insert or update or delete on gestao.itens_grupo_material
  for each row execute function gestao.registrar_auditoria();

create function gestao.salvar_grupo_material(p_equipagem uuid,p_id uuid,p_nome text,p_materiais uuid[]) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if p_id is null or char_length(btrim(coalesce(p_nome,''))) not between 1 and 150
    or coalesce(cardinality(p_materiais),0) not between 1 and 1000 then
    raise exception 'Informe o nome e os materiais do grupo' using errcode='22023';
  end if;
  if exists(select 1 from unnest(p_materiais) u(id)
    where not exists(select 1 from gestao.materiais m where m.id=u.id and m.equipagem_id=p_equipagem and m.ativo)) then
    raise exception 'Selecione apenas materiais ativos da equipagem' using errcode='22023';
  end if;
  insert into gestao.grupos_material(id,equipagem_id,nome) values(p_id,p_equipagem,btrim(p_nome)) on conflict(id) do nothing;
  if not exists(select 1 from gestao.grupos_material where id=p_id and equipagem_id=p_equipagem) then
    raise exception 'Grupo indisponível na equipagem' using errcode='42501';
  end if;
  update gestao.grupos_material set nome=btrim(p_nome) where id=p_id and nome is distinct from btrim(p_nome);
  delete from gestao.itens_grupo_material where grupo_id=p_id and not(material_id=any(p_materiais));
  insert into gestao.itens_grupo_material(grupo_id,equipagem_id,material_id)
    select p_id,p_equipagem,u.id from unnest(p_materiais) u(id) on conflict do nothing;
  return p_id;
end;
$$;

create function gestao.listar_grupos_material(p_equipagem uuid,p_grupo uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id',g.id,'nome',g.nome,'materiais',(
      select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'codigo',m.codigo,'nome',m.nome,'ativo',m.ativo)
        order by m.codigo),'[]'::jsonb)
      from gestao.itens_grupo_material i join gestao.materiais m on m.id=i.material_id
      where i.grupo_id=g.id
    )) order by g.nome,g.id) from gestao.grupos_material g
      where g.equipagem_id=p_equipagem and (p_grupo is null or g.id=p_grupo)
  ),'[]'::jsonb);
end;
$$;

create function public.salvar_grupo_material(p_equipagem uuid,p_id uuid,p_nome text,p_materiais uuid[]) returns uuid
language sql set search_path='' as $$ select gestao.salvar_grupo_material(p_equipagem,p_id,p_nome,p_materiais) $$;
create function public.listar_grupos_material(p_equipagem uuid,p_grupo uuid default null) returns jsonb
language sql stable set search_path='' as $$ select gestao.listar_grupos_material(p_equipagem,p_grupo) $$;
revoke execute on function gestao.salvar_grupo_material(uuid,uuid,text,uuid[]),public.salvar_grupo_material(uuid,uuid,text,uuid[]),
  gestao.listar_grupos_material(uuid,uuid),public.listar_grupos_material(uuid,uuid) from public,anon;
grant execute on function gestao.salvar_grupo_material(uuid,uuid,text,uuid[]),public.salvar_grupo_material(uuid,uuid,text,uuid[]),
  gestao.listar_grupos_material(uuid,uuid),public.listar_grupos_material(uuid,uuid) to authenticated;
