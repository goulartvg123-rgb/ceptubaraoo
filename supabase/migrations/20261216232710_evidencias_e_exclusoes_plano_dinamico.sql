create table gestao.evidencias_plano_dinamico (
  id uuid primary key,
  lancamento_id uuid not null references gestao.lancamentos_plano_dinamico,
  tipo text not null check (tipo in ('image/jpeg','image/png')),
  conteudo bytea not null check (octet_length(conteudo) between 8 and 2097152),
  autor uuid not null references gestao.perfis(usuario_id),
  registrado_em timestamptz not null default now()
);

create table gestao.solicitacoes_exclusao_plano_dinamico (
  id uuid primary key,
  lancamento_id uuid not null references gestao.lancamentos_plano_dinamico,
  justificativa text not null check (length(justificativa) between 1 and 1000),
  autor uuid not null references gestao.perfis(usuario_id),
  registrado_em timestamptz not null default now()
);

create table gestao.decisoes_exclusao_plano_dinamico (
  solicitacao_id uuid primary key references gestao.solicitacoes_exclusao_plano_dinamico,
  deferida boolean not null,
  parecer text not null check (length(parecer) between 1 and 1000),
  autor uuid not null references gestao.perfis(usuario_id),
  registrado_em timestamptz not null default now()
);

create index evidencias_plano_dinamico_lancamento_idx
  on gestao.evidencias_plano_dinamico(lancamento_id);
create index solicitacoes_exclusao_plano_dinamico_lancamento_idx
  on gestao.solicitacoes_exclusao_plano_dinamico(lancamento_id);

alter table gestao.evidencias_plano_dinamico enable row level security;
alter table gestao.solicitacoes_exclusao_plano_dinamico enable row level security;
alter table gestao.decisoes_exclusao_plano_dinamico enable row level security;
revoke all on gestao.evidencias_plano_dinamico,
  gestao.solicitacoes_exclusao_plano_dinamico, gestao.decisoes_exclusao_plano_dinamico
  from public,anon,authenticated;

create view gestao.lancamentos_vigentes_plano_dinamico with (security_invoker=true) as
  select l.* from gestao.lancamentos_plano_dinamico l
  where not exists(select 1 from gestao.lancamentos_plano_dinamico r where r.anterior_id=l.id)
    and not exists(select 1 from gestao.solicitacoes_exclusao_plano_dinamico s
      join gestao.decisoes_exclusao_plano_dinamico d on d.solicitacao_id=s.id
      where s.lancamento_id=l.id and d.deferida);
revoke all on gestao.lancamentos_vigentes_plano_dinamico from public,anon,authenticated;

create function gestao.validar_revisao_plano_dinamico() returns trigger
language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from gestao.lancamentos_vigentes_plano_dinamico l where l.id=new.anterior_id) then
    raise exception 'A revisão precisa partir de um lançamento vigente' using errcode='23505';
  end if;
  return new;
end;
$$;
revoke execute on function gestao.validar_revisao_plano_dinamico() from public,anon,authenticated;
create trigger validar_revisao_plano_dinamico before insert on gestao.lancamentos_plano_dinamico
  for each row when (new.anterior_id is not null) execute function gestao.validar_revisao_plano_dinamico();

create function gestao.anexar_evidencia_plano_dinamico(
  p_equipagem uuid,p_lancamento uuid,p_id uuid,p_tipo text,p_base64 text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  assinatura bytea;
  imagem bytea;
  registro gestao.evidencias_plano_dinamico%rowtype;
begin
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not exists(select 1 from gestao.lancamentos_plano_dinamico l
      where l.id=p_lancamento and l.equipagem_id=p_equipagem
        and (l.autor=auth.uid() or gestao.eh_administrador_equipagem(p_equipagem))) then
    raise exception 'Sem permissão para anexar evidência ao lançamento' using errcode='42501';
  end if;
  assinatura := case p_tipo
    when 'image/jpeg' then decode('ffd8ff','hex')
    when 'image/png' then decode('89504e470d0a1a0a','hex') end;
  if p_id is null or assinatura is null or coalesce(length(p_base64),0) not between 12 and 2796204 then
    raise exception 'Envie JPEG ou PNG de até 2 MiB' using errcode='22023';
  end if;
  imagem := decode(p_base64,'base64');
  if octet_length(imagem) not between 8 and 2097152 or substring(imagem from 1 for octet_length(assinatura)) <> assinatura then
    raise exception 'A imagem não corresponde ao formato informado' using errcode='22023';
  end if;
  select * into registro from gestao.evidencias_plano_dinamico where id=p_id;
  if found then
    if (registro.lancamento_id,registro.tipo,registro.conteudo,registro.autor)
        is not distinct from (p_lancamento,p_tipo,imagem,auth.uid()) then return p_id; end if;
    raise exception 'Identificador de evidência já utilizado' using errcode='23505';
  end if;
  if not exists(select 1 from gestao.lancamentos_vigentes_plano_dinamico where id=p_lancamento) then
    raise exception 'Anexe a evidência ao lançamento vigente' using errcode='22023';
  end if;
  insert into gestao.evidencias_plano_dinamico(id,lancamento_id,tipo,conteudo,autor)
    values(p_id,p_lancamento,p_tipo,imagem,auth.uid());
  return p_id;
end;
$$;

create function gestao.consultar_evidencia_plano_dinamico(p_equipagem uuid,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (select jsonb_build_object('tipo',e.tipo,'base64',encode(e.conteudo,'base64'))
    from gestao.evidencias_plano_dinamico e
    join gestao.lancamentos_plano_dinamico l on l.id=e.lancamento_id
    where e.id=p_id and l.equipagem_id=p_equipagem);
end;
$$;

create function gestao.solicitar_exclusao_plano_dinamico(
  p_equipagem uuid,p_lancamento uuid,p_id uuid,p_justificativa text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  registro gestao.solicitacoes_exclusao_plano_dinamico%rowtype;
  motivo text := btrim(p_justificativa);
begin
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if p_id is null or coalesce(length(motivo),0) not between 1 and 1000 then
    raise exception 'Informe a justificativa da solicitação' using errcode='22023';
  end if;
  if not exists(select 1 from gestao.lancamentos_plano_dinamico where id=p_lancamento and equipagem_id=p_equipagem) then
    raise exception 'Lançamento indisponível nesta equipagem' using errcode='42501';
  end if;
  select * into registro from gestao.solicitacoes_exclusao_plano_dinamico where id=p_id;
  if found then
    if (registro.lancamento_id,registro.justificativa,registro.autor)
        is not distinct from (p_lancamento,motivo,auth.uid()) then return p_id; end if;
    raise exception 'Identificador de solicitação já utilizado' using errcode='23505';
  end if;
  if not exists(select 1 from gestao.lancamentos_vigentes_plano_dinamico where id=p_lancamento) then
    raise exception 'Informe um lançamento vigente' using errcode='22023';
  end if;
  if exists(select 1 from gestao.solicitacoes_exclusao_plano_dinamico s
    left join gestao.decisoes_exclusao_plano_dinamico d on d.solicitacao_id=s.id
    where s.lancamento_id=p_lancamento and d.solicitacao_id is null) then
    raise exception 'Já há uma solicitação aguardando decisão' using errcode='23505';
  end if;
  insert into gestao.solicitacoes_exclusao_plano_dinamico(id,lancamento_id,justificativa,autor)
    values(p_id,p_lancamento,motivo,auth.uid());
  return p_id;
end;
$$;

create function gestao.decidir_exclusao_plano_dinamico(
  p_equipagem uuid,p_id uuid,p_deferida boolean,p_parecer text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  registro gestao.decisoes_exclusao_plano_dinamico%rowtype;
  motivo text := btrim(p_parecer);
  alvo uuid;
begin
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if p_deferida is null or coalesce(length(motivo),0) not between 1 and 1000 then
    raise exception 'Informe a decisão e o parecer' using errcode='22023';
  end if;
  select l.id into alvo from gestao.solicitacoes_exclusao_plano_dinamico s
    join gestao.lancamentos_plano_dinamico l on l.id=s.lancamento_id
    where s.id=p_id and l.equipagem_id=p_equipagem;
  if not found then raise exception 'Solicitação indisponível nesta equipagem' using errcode='42501'; end if;

  select * into registro from gestao.decisoes_exclusao_plano_dinamico where solicitacao_id=p_id;
  if found then
    if (registro.deferida,registro.parecer,registro.autor)
        is not distinct from (p_deferida,motivo,auth.uid()) then return p_id; end if;
    raise exception 'A solicitação já foi decidida' using errcode='23505';
  end if;
  if p_deferida and not exists(select 1 from gestao.lancamentos_vigentes_plano_dinamico where id=alvo) then
    raise exception 'O lançamento foi substituído. Avalie a revisão vigente em uma nova solicitação.' using errcode='22023';
  end if;
  insert into gestao.decisoes_exclusao_plano_dinamico(solicitacao_id,deferida,parecer,autor)
    values(p_id,p_deferida,motivo,auth.uid());
  return p_id;
end;
$$;

create function public.anexar_evidencia_plano_dinamico(p_equipagem uuid,p_lancamento uuid,p_id uuid,p_tipo text,p_base64 text)
returns uuid language sql set search_path='' as $$
  select gestao.anexar_evidencia_plano_dinamico(p_equipagem,p_lancamento,p_id,p_tipo,p_base64)
$$;
revoke execute on function gestao.anexar_evidencia_plano_dinamico(uuid,uuid,uuid,text,text),public.anexar_evidencia_plano_dinamico(uuid,uuid,uuid,text,text)
  from public,anon;
grant execute on function gestao.anexar_evidencia_plano_dinamico(uuid,uuid,uuid,text,text),public.anexar_evidencia_plano_dinamico(uuid,uuid,uuid,text,text)
  to authenticated;

create function public.consultar_evidencia_plano_dinamico(p_equipagem uuid,p_id uuid)
returns jsonb language sql stable set search_path='' as $$
  select gestao.consultar_evidencia_plano_dinamico(p_equipagem,p_id)
$$;
revoke execute on function gestao.consultar_evidencia_plano_dinamico(uuid,uuid),public.consultar_evidencia_plano_dinamico(uuid,uuid)
  from public,anon;
grant execute on function gestao.consultar_evidencia_plano_dinamico(uuid,uuid),public.consultar_evidencia_plano_dinamico(uuid,uuid)
  to authenticated;

create function public.solicitar_exclusao_plano_dinamico(p_equipagem uuid,p_lancamento uuid,p_id uuid,p_justificativa text)
returns uuid language sql set search_path='' as $$
  select gestao.solicitar_exclusao_plano_dinamico(p_equipagem,p_lancamento,p_id,p_justificativa)
$$;
revoke execute on function gestao.solicitar_exclusao_plano_dinamico(uuid,uuid,uuid,text),public.solicitar_exclusao_plano_dinamico(uuid,uuid,uuid,text)
  from public,anon;
grant execute on function gestao.solicitar_exclusao_plano_dinamico(uuid,uuid,uuid,text),public.solicitar_exclusao_plano_dinamico(uuid,uuid,uuid,text)
  to authenticated;

create function public.decidir_exclusao_plano_dinamico(p_equipagem uuid,p_id uuid,p_deferida boolean,p_parecer text)
returns uuid language sql set search_path='' as $$
  select gestao.decidir_exclusao_plano_dinamico(p_equipagem,p_id,p_deferida,p_parecer)
$$;
revoke execute on function gestao.decidir_exclusao_plano_dinamico(uuid,uuid,boolean,text),public.decidir_exclusao_plano_dinamico(uuid,uuid,boolean,text)
  from public,anon;
grant execute on function gestao.decidir_exclusao_plano_dinamico(uuid,uuid,boolean,text),public.decidir_exclusao_plano_dinamico(uuid,uuid,boolean,text)
  to authenticated;

create function gestao.consultar_exclusoes_plano_dinamico(
  p_equipagem uuid,p_antes timestamptz,p_antes_id uuid
) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if (p_antes is null) <> (p_antes_id is null) then
    raise exception 'Informe data e identificador da última solicitação' using errcode='22023';
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(pagina) order by pagina.registrado_em desc,pagina.id desc),'[]'::jsonb)
    from (
      select s.id,s.lancamento_id,l.material_id,l.quantidade,l.tipo,l.periodicidade,l.data_execucao,
        s.justificativa,s.autor,s.registrado_em,d.deferida,d.parecer,d.autor as decisor,d.registrado_em as decidido_em
      from gestao.solicitacoes_exclusao_plano_dinamico s
      join gestao.lancamentos_plano_dinamico l on l.id=s.lancamento_id
      left join gestao.decisoes_exclusao_plano_dinamico d on d.solicitacao_id=s.id
      where l.equipagem_id=p_equipagem
        and (s.autor=auth.uid() or gestao.eh_administrador_equipagem(p_equipagem))
        and (p_antes is null or (s.registrado_em,s.id)<(p_antes,p_antes_id))
      order by s.registrado_em desc,s.id desc limit 100
    ) pagina);
end;
$$;

create function public.consultar_exclusoes_plano_dinamico(
  p_equipagem uuid,p_antes timestamptz default null,p_antes_id uuid default null
) returns jsonb language sql stable set search_path='' as $$
  select gestao.consultar_exclusoes_plano_dinamico(p_equipagem,p_antes,p_antes_id)
$$;
revoke execute on function gestao.consultar_exclusoes_plano_dinamico(uuid,timestamptz,uuid),
  public.consultar_exclusoes_plano_dinamico(uuid,timestamptz,uuid) from public,anon;
grant execute on function gestao.consultar_exclusoes_plano_dinamico(uuid,timestamptz,uuid),
  public.consultar_exclusoes_plano_dinamico(uuid,timestamptz,uuid) to authenticated;
