create function gestao.listar_militares() returns setof gestao.militares
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Administração Geral requerida' using errcode='42501';
  end if;
  return query select m.* from gestao.militares m order by m.nome_completo,m.id;
end;
$$;

create function gestao.salvar_militar(p_id uuid,p_graduacao text,p_nome_completo text,
  p_nome_guerra text,p_numero text,p_funcao text,p_ativo boolean) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Administração Geral requerida' using errcode='42501';
  end if;
  if p_id is null or p_ativo is null or char_length(btrim(coalesce(p_graduacao,''))) not between 1 and 50
    or char_length(btrim(coalesce(p_nome_completo,''))) not between 1 and 200
    or char_length(btrim(coalesce(p_nome_guerra,''))) not between 1 and 100
    or char_length(btrim(coalesce(p_numero,'')))>50
    or char_length(btrim(coalesce(p_funcao,'')))>120 then
    raise exception 'Informe os dados cadastrais válidos' using errcode='22023';
  end if;
  insert into gestao.militares(id,graduacao,nome_completo,nome_guerra,numero,funcao,ativo)
  values(p_id,btrim(p_graduacao),btrim(p_nome_completo),btrim(p_nome_guerra),
    nullif(btrim(p_numero),''),nullif(btrim(p_funcao),''),p_ativo)
  on conflict(id) do update set graduacao=excluded.graduacao,nome_completo=excluded.nome_completo,
    nome_guerra=excluded.nome_guerra,numero=excluded.numero,funcao=excluded.funcao,ativo=excluded.ativo
  where (militares.graduacao,militares.nome_completo,militares.nome_guerra,militares.numero,militares.funcao,militares.ativo)
    is distinct from (excluded.graduacao,excluded.nome_completo,excluded.nome_guerra,excluded.numero,excluded.funcao,excluded.ativo);
  return p_id;
end;
$$;

create function gestao.vincular_militar(p_militar uuid,p_usuario uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Administração Geral requerida' using errcode='42501';
  end if;
  perform 1 from gestao.militares where id=p_militar and ativo for no key update;
  if not found or not exists(select 1 from auth.users where id=p_usuario and not is_anonymous) then
    raise exception 'Conta ou militar ativo não encontrado' using errcode='22023';
  end if;
  insert into gestao.perfis(usuario_id,militar_id) values(p_usuario,p_militar)
  on conflict(usuario_id) do update set militar_id=excluded.militar_id
  where perfis.ativo and perfis.militar_id is null;
  if not exists(select 1 from gestao.perfis where usuario_id=p_usuario and militar_id=p_militar and ativo) then
    raise exception 'Conta inativa ou já vinculada a outro militar' using errcode='22023';
  end if;
end;
$$;

create function gestao.identidade_documental(p_militar uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('id',id,'graduacao',graduacao,'nome_completo',nome_completo,'nome_guerra',nome_guerra,'funcao',funcao)
  from gestao.militares where id=p_militar
$$;

alter table gestao.devolucoes add column recebedor_snapshot jsonb;

create function gestao.snapshot_identidades_cautela() returns trigger
language plpgsql set search_path='' as $$
begin
  new.dados_documento := new.dados_documento || jsonb_build_object('participantes',jsonb_build_object(
    'recebedor',gestao.identidade_documental(new.recebedor_id),
    'entregador',gestao.identidade_documental(new.entregador_id),
    'autorizador',gestao.identidade_documental(new.autorizador_id)));
  return new;
end;
$$;
create trigger snapshot_identidades before insert on gestao.cautelas
for each row execute function gestao.snapshot_identidades_cautela();

create function gestao.snapshot_identidade_devolucao() returns trigger
language plpgsql set search_path='' as $$
begin
  new.recebedor_snapshot := gestao.identidade_documental(new.recebedor_id);
  return new;
end;
$$;
create trigger snapshot_identidades before insert on gestao.devolucoes
for each row execute function gestao.snapshot_identidade_devolucao();

do $$
begin
  if not exists (select 1 from pg_trigger where tgrelid='gestao.militares'::regclass and tgname='registrar_auditoria') then
    create trigger registrar_auditoria after insert or update or delete on gestao.militares
    for each row execute function gestao.registrar_auditoria();
  end if;
end;
$$;

create function public.listar_militares() returns setof gestao.militares
language sql stable set search_path='' as $$ select * from gestao.listar_militares() $$;
create function public.salvar_militar(p_id uuid,p_graduacao text,p_nome_completo text,
  p_nome_guerra text,p_numero text,p_funcao text,p_ativo boolean) returns uuid
language sql set search_path='' as $$
  select gestao.salvar_militar(p_id,p_graduacao,p_nome_completo,p_nome_guerra,p_numero,p_funcao,p_ativo)
$$;
create function public.vincular_militar(p_militar uuid,p_usuario uuid) returns void
language sql set search_path='' as $$ select gestao.vincular_militar(p_militar,p_usuario) $$;

revoke execute on function gestao.listar_militares(),public.listar_militares(),
  gestao.salvar_militar(uuid,text,text,text,text,text,boolean),public.salvar_militar(uuid,text,text,text,text,text,boolean),
  gestao.vincular_militar(uuid,uuid),public.vincular_militar(uuid,uuid) from public,anon;
grant execute on function gestao.listar_militares(),public.listar_militares(),
  gestao.salvar_militar(uuid,text,text,text,text,text,boolean),public.salvar_militar(uuid,text,text,text,text,text,boolean),
  gestao.vincular_militar(uuid,uuid),public.vincular_militar(uuid,uuid) to authenticated;
revoke execute on function gestao.identidade_documental(uuid),gestao.snapshot_identidades_cautela(),
  gestao.snapshot_identidade_devolucao() from public,anon,authenticated;
