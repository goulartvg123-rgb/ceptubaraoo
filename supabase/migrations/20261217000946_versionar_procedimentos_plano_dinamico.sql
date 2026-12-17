create table gestao.versoes_documentais_plano_dinamico (
  id uuid primary key,
  equipagem_id uuid not null references gestao.equipagens,
  documento text not null check (length(documento) between 1 and 100),
  revisao text not null check (length(revisao) between 1 and 80),
  acervo_id uuid not null unique references gestao.anexos_acervo(registro_id),
  autor uuid not null references gestao.perfis(usuario_id),
  registrado_em timestamptz not null default now(),
  unique(equipagem_id,documento,revisao)
);
create table gestao.procedimentos_plano_dinamico (
  id uuid primary key default gen_random_uuid(),
  versao_id uuid not null references gestao.versoes_documentais_plano_dinamico,
  material_id uuid not null references gestao.materiais,
  periodicidade text not null check (periodicidade in ('M','T','S','A')),
  referencia text not null check (length(referencia) between 1 and 300),
  procedimento text not null check (length(procedimento) between 1 and 10000),
  criterios text check (length(criterios)<=10000),
  unique(versao_id,material_id,periodicidade)
);
create table gestao.ativacoes_documentais_plano_dinamico (
  ordem bigint generated always as identity unique,
  versao_id uuid primary key references gestao.versoes_documentais_plano_dinamico,
  autor uuid not null references gestao.perfis(usuario_id),
  ativado_em timestamptz not null default now()
);
alter table gestao.versoes_documentais_plano_dinamico enable row level security;
alter table gestao.procedimentos_plano_dinamico enable row level security;
alter table gestao.ativacoes_documentais_plano_dinamico enable row level security;
revoke all on gestao.versoes_documentais_plano_dinamico,gestao.procedimentos_plano_dinamico,
  gestao.ativacoes_documentais_plano_dinamico from public,anon,authenticated;

create function gestao.validar_importacao_procedimentos_plano(p_equipagem uuid,p_itens jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' then
    raise exception 'Informe uma lista de procedimentos' using errcode='22023';
  end if;
  if jsonb_array_length(p_itens) not between 1 and 200 then
    raise exception 'Informe de 1 a 200 procedimentos' using errcode='22023';
  end if;
  return (
    with linhas as (
      select item,linha,count(*) over(partition by item->>'material_id',item->>'periodicidade') repeticoes
      from jsonb_array_elements(p_itens) with ordinality as x(item,linha)
    ), validacao as (
      select linha,array_remove(array[
        case when not exists(select 1 from gestao.materiais m where m.id::text=item->>'material_id'
          and m.equipagem_id=p_equipagem and m.ativo) then 'Componente indisponível nesta equipagem' end,
        case when not coalesce(item->>'periodicidade' in ('M','T','S','A'),false) then 'Periodicidade inválida' end,
        case when jsonb_typeof(item->'referencia') is distinct from 'string'
          or length(btrim(item->>'referencia')) not between 1 and 300 then 'Informe a referência documental' end,
        case when jsonb_typeof(item->'procedimento') is distinct from 'string'
          or length(btrim(item->>'procedimento')) not between 1 and 10000 then 'Informe o procedimento' end,
        case when coalesce(jsonb_typeof(item->'criterios'),'null') not in ('string','null')
          or length(btrim(item->>'criterios'))>10000 then 'Critérios inválidos' end,
        case when repeticoes>1 then 'Componente e periodicidade duplicados no lote' end
      ],null) as erros
      from linhas
    )
    select coalesce(jsonb_agg(to_jsonb(validacao) order by linha) filter(where cardinality(erros)>0),'[]'::jsonb)
    from validacao
  );
end;
$$;

create function gestao.registrar_versao_procedimentos_plano(
  p_equipagem uuid,p_id uuid,p_documento text,p_revisao text,p_acervo uuid,p_itens jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  erros jsonb;
  codigo text := lower(btrim(p_documento));
  rotulo text := btrim(p_revisao);
begin
  perform gestao.travar_equipagem_operacional(p_equipagem);
  erros := gestao.validar_importacao_procedimentos_plano(p_equipagem,p_itens);
  if erros <> '[]'::jsonb then
    raise exception 'Revise as linhas com erro antes de registrar a versão' using errcode='22023', detail=erros::text;
  end if;
  if p_id is null or coalesce(length(codigo),0) not between 1 and 100
    or coalesce(length(rotulo),0) not between 1 and 80 then
    raise exception 'Informe o código do documento e sua revisão' using errcode='22023';
  end if;
  if not exists(select 1 from gestao.acervo_operacional a join gestao.anexos_acervo x on x.registro_id=a.id
    where a.equipagem_id=p_equipagem and a.id=p_acervo and a.tipo in ('manual','documento','procedimento')
      and x.tipo='application/pdf' and x.excluido_em is null) then
    raise exception 'Selecione um PDF oficial do acervo da equipagem' using errcode='22023';
  end if;

  insert into gestao.versoes_documentais_plano_dinamico(id,equipagem_id,documento,revisao,acervo_id,autor)
    values(p_id,p_equipagem,codigo,rotulo,p_acervo,auth.uid());
  insert into gestao.procedimentos_plano_dinamico(versao_id,material_id,periodicidade,referencia,procedimento,criterios)
    select p_id,(item->>'material_id')::uuid,item->>'periodicidade',btrim(item->>'referencia'),
      btrim(item->>'procedimento'),nullif(btrim(item->>'criterios'),'')
    from jsonb_array_elements(p_itens) item;
  insert into gestao.auditoria(ator,tabela,acao,depois)
    values(auth.uid(),'versoes_documentais_plano_dinamico','INSERT',jsonb_build_object(
      'id',p_id,'equipagem_id',p_equipagem,'acervo_id',p_acervo,'revisao',rotulo));
  return p_id;
end;
$$;

create function gestao.ativar_versao_procedimentos_plano(p_equipagem uuid,p_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if not exists(select 1 from gestao.versoes_documentais_plano_dinamico where id=p_id and equipagem_id=p_equipagem) then
    raise exception 'Versão indisponível na equipagem' using errcode='42501';
  end if;
  if not exists(select 1 from gestao.ativacoes_documentais_plano_dinamico where versao_id=p_id)
    and exists(select 1 from gestao.procedimentos_plano_dinamico p join gestao.materiais m on m.id=p.material_id
      where p.versao_id=p_id and (not m.ativo or m.equipagem_id<>p_equipagem)) then
    raise exception 'Revise a versão. Há componentes inativos ou fora da equipagem.' using errcode='22023';
  end if;
  insert into gestao.ativacoes_documentais_plano_dinamico(versao_id,autor) values(p_id,auth.uid())
    on conflict(versao_id) do nothing;
  if found then
    insert into gestao.auditoria(ator,tabela,acao,depois)
      values(auth.uid(),'ativacoes_documentais_plano_dinamico','INSERT',
        jsonb_build_object('versao_id',p_id,'equipagem_id',p_equipagem));
  end if;
  return p_id;
end;
$$;

create function gestao.consultar_procedimentos_plano(
  p_equipagem uuid,p_material uuid,p_periodicidade text
) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (
    with vigentes as (
      select distinct on (v.documento) v.id,v.documento,v.revisao,v.acervo_id
      from gestao.versoes_documentais_plano_dinamico v
      join gestao.ativacoes_documentais_plano_dinamico a on a.versao_id=v.id
      where v.equipagem_id=p_equipagem order by v.documento,a.ordem desc
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'versao_id',v.id,'documento',v.documento,'revisao',v.revisao,'acervo_id',v.acervo_id,
      'referencia',p.referencia,'procedimento',p.procedimento,'criterios',p.criterios)
      order by v.documento),'[]'::jsonb)
    from vigentes v join gestao.procedimentos_plano_dinamico p on p.versao_id=v.id
    join gestao.materiais m on m.id=p.material_id
    where p.material_id=p_material and p.periodicidade=p_periodicidade and m.equipagem_id=p_equipagem
  );
end;
$$;

create function public.validar_importacao_procedimentos_plano(p_equipagem uuid,p_itens jsonb)
returns jsonb language sql stable set search_path='' as $$
  select gestao.validar_importacao_procedimentos_plano(p_equipagem,p_itens)
$$;
revoke execute on function gestao.validar_importacao_procedimentos_plano(uuid,jsonb),public.validar_importacao_procedimentos_plano(uuid,jsonb)
  from public,anon;
grant execute on function gestao.validar_importacao_procedimentos_plano(uuid,jsonb),public.validar_importacao_procedimentos_plano(uuid,jsonb)
  to authenticated;

create function public.registrar_versao_procedimentos_plano(p_equipagem uuid,p_id uuid,p_documento text,p_revisao text,p_acervo uuid,p_itens jsonb)
returns uuid language sql set search_path='' as $$
  select gestao.registrar_versao_procedimentos_plano(p_equipagem,p_id,p_documento,p_revisao,p_acervo,p_itens)
$$;
revoke execute on function gestao.registrar_versao_procedimentos_plano(uuid,uuid,text,text,uuid,jsonb),public.registrar_versao_procedimentos_plano(uuid,uuid,text,text,uuid,jsonb)
  from public,anon;
grant execute on function gestao.registrar_versao_procedimentos_plano(uuid,uuid,text,text,uuid,jsonb),public.registrar_versao_procedimentos_plano(uuid,uuid,text,text,uuid,jsonb)
  to authenticated;

create function public.ativar_versao_procedimentos_plano(p_equipagem uuid,p_id uuid)
returns uuid language sql set search_path='' as $$
  select gestao.ativar_versao_procedimentos_plano(p_equipagem,p_id)
$$;
revoke execute on function gestao.ativar_versao_procedimentos_plano(uuid,uuid),public.ativar_versao_procedimentos_plano(uuid,uuid)
  from public,anon;
grant execute on function gestao.ativar_versao_procedimentos_plano(uuid,uuid),public.ativar_versao_procedimentos_plano(uuid,uuid)
  to authenticated;

create function public.consultar_procedimentos_plano(p_equipagem uuid,p_material uuid,p_periodicidade text)
returns jsonb language sql stable set search_path='' as $$
  select gestao.consultar_procedimentos_plano(p_equipagem,p_material,p_periodicidade)
$$;
revoke execute on function gestao.consultar_procedimentos_plano(uuid,uuid,text),public.consultar_procedimentos_plano(uuid,uuid,text)
  from public,anon;
grant execute on function gestao.consultar_procedimentos_plano(uuid,uuid,text),public.consultar_procedimentos_plano(uuid,uuid,text)
  to authenticated;

create function gestao.listar_versoes_procedimentos_plano(p_equipagem uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.registrado_em desc,r.id),'[]'::jsonb)
    from (
      select v.id,v.documento,v.revisao,v.acervo_id,v.registrado_em,a.ativado_em,
        case when a.ordem is null then 'em_revisao'
          when exists(select 1 from gestao.versoes_documentais_plano_dinamico outra
            join gestao.ativacoes_documentais_plano_dinamico ativacao on ativacao.versao_id=outra.id
            where outra.equipagem_id=v.equipagem_id and outra.documento=v.documento
              and ativacao.ordem>a.ordem) then 'substituida'
          else 'vigente' end as estado,
        (select count(*) from gestao.procedimentos_plano_dinamico p where p.versao_id=v.id) as procedimentos
      from gestao.versoes_documentais_plano_dinamico v
      left join gestao.ativacoes_documentais_plano_dinamico a on a.versao_id=v.id
      where v.equipagem_id=p_equipagem order by v.registrado_em desc,v.id limit 100
    ) r
  );
end;
$$;

create function public.listar_versoes_procedimentos_plano(p_equipagem uuid)
returns jsonb language sql stable set search_path='' as $$
  select gestao.listar_versoes_procedimentos_plano(p_equipagem)
$$;
revoke execute on function gestao.listar_versoes_procedimentos_plano(uuid),
  public.listar_versoes_procedimentos_plano(uuid) from public,anon;
grant execute on function gestao.listar_versoes_procedimentos_plano(uuid),
  public.listar_versoes_procedimentos_plano(uuid) to authenticated;
