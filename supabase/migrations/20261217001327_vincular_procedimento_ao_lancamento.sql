create table gestao.procedimentos_usados_plano_dinamico (
  lancamento_id uuid primary key references gestao.lancamentos_plano_dinamico,
  procedimento_id uuid not null references gestao.procedimentos_plano_dinamico
);
alter table gestao.procedimentos_usados_plano_dinamico enable row level security;
revoke all on gestao.procedimentos_usados_plano_dinamico from public,anon,authenticated;

create function gestao.procedimentos_plano_na_data(p_equipagem uuid,p_material uuid,p_periodicidade text,p_data date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if p_data is null or not isfinite(p_data) or p_data>(now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Informe uma data de execução válida' using errcode='22023';
  end if;
  return (
    with vigentes as (
      select distinct on (v.documento) v.id,v.documento,v.revisao,v.acervo_id
      from gestao.versoes_documentais_plano_dinamico v
      join gestao.ativacoes_documentais_plano_dinamico a on a.versao_id=v.id
      where v.equipagem_id=p_equipagem and a.ativado_em<((p_data+1)::timestamp at time zone 'America/Sao_Paulo')
      order by v.documento,a.ordem desc
    )
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'versao_id',v.id,'documento',v.documento,
      'revisao',v.revisao,'acervo_id',v.acervo_id,'referencia',p.referencia,'procedimento',p.procedimento,
      'criterios',p.criterios) order by v.documento),'[]'::jsonb)
    from vigentes v join gestao.procedimentos_plano_dinamico p on p.versao_id=v.id
    join gestao.materiais m on m.id=p.material_id
    where p.material_id=p_material and p.periodicidade=p_periodicidade and m.equipagem_id=p_equipagem
  );
end;
$$;

create function gestao.registrar_rotina_com_procedimento(
  p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_tipo text,p_data date,p_quantidade integer,
  p_procedimento uuid,p_observacao text,p_anterior uuid,p_justificativa text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  opcoes jsonb;
  vinculo uuid;
  anterior gestao.lancamentos_plano_dinamico%rowtype;
  reenviado boolean;
begin
  perform gestao.travar_equipagem_operacional(p_equipagem);
  reenviado := exists(select 1 from gestao.lancamentos_plano_dinamico where id=p_id);
  if reenviado then
    select procedimento_id into vinculo from gestao.procedimentos_usados_plano_dinamico where lancamento_id=p_id;
    if vinculo is distinct from p_procedimento then
      raise exception 'O lançamento já foi registrado com outro vínculo documental' using errcode='23505';
    end if;
  else
    opcoes := gestao.procedimentos_plano_na_data(p_equipagem,p_material,p_periodicidade,p_data);
    if p_anterior is not null then
      select * into anterior from gestao.lancamentos_plano_dinamico
        where id=p_anterior and equipagem_id=p_equipagem;
      select procedimento_id into vinculo from gestao.procedimentos_usados_plano_dinamico where lancamento_id=p_anterior;
    end if;
    if p_procedimento is null then
      if opcoes<>'[]'::jsonb or vinculo is not null then
        raise exception 'Selecione o procedimento utilizado no lançamento' using errcode='22023';
      end if;
    elsif not opcoes @> jsonb_build_array(jsonb_build_object('id',p_procedimento))
      and not coalesce(p_procedimento=vinculo and anterior.material_id=p_material
        and anterior.periodicidade=p_periodicidade and anterior.data_execucao=p_data,false) then
      raise exception 'O procedimento não se aplica ao componente, à periodicidade ou à data' using errcode='22023';
    end if;
  end if;
  perform gestao.registrar_rotina_plano_dinamico(p_equipagem,p_id,p_material,p_periodicidade,p_tipo,
    p_data,p_quantidade,p_observacao,p_anterior,p_justificativa);
  if not reenviado and p_procedimento is not null then
    insert into gestao.procedimentos_usados_plano_dinamico values(p_id,p_procedimento);
  end if;
  return p_id;
end;
$$;

create function gestao.detalhar_versao_procedimentos_plano(p_equipagem uuid,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('componente',m.codigo||' · '||m.nome,
      'periodicidade',p.periodicidade,'referencia',p.referencia,'procedimento',p.procedimento,'criterios',p.criterios)
      order by m.codigo,p.periodicidade),'[]'::jsonb)
    from gestao.versoes_documentais_plano_dinamico v
    join gestao.procedimentos_plano_dinamico p on p.versao_id=v.id
    join gestao.materiais m on m.id=p.material_id
    where v.equipagem_id=p_equipagem and v.id=p_id
  );
end;
$$;

-- Mantém o ponto de entrada anterior, mas impede que ele omita uma versão aplicável.
create or replace function public.registrar_rotina_plano_dinamico(
  p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_tipo text,p_data date,p_quantidade integer,
  p_observacao text default null,p_anterior uuid default null,p_justificativa text default null
) returns uuid language sql set search_path='' as $$
  select gestao.registrar_rotina_com_procedimento(p_equipagem,p_id,p_material,p_periodicidade,p_tipo,
    p_data,p_quantidade,null,p_observacao,p_anterior,p_justificativa)
$$;
revoke execute on function gestao.registrar_rotina_plano_dinamico(uuid,uuid,uuid,text,text,date,integer,text,uuid,text)
  from authenticated;

create function public.procedimentos_plano_na_data(p_equipagem uuid,p_material uuid,p_periodicidade text,p_data date)
returns jsonb language sql stable set search_path='' as $$
  select gestao.procedimentos_plano_na_data(p_equipagem,p_material,p_periodicidade,p_data)
$$;
revoke execute on function gestao.procedimentos_plano_na_data(uuid,uuid,text,date),public.procedimentos_plano_na_data(uuid,uuid,text,date)
  from public,anon;
grant execute on function gestao.procedimentos_plano_na_data(uuid,uuid,text,date),public.procedimentos_plano_na_data(uuid,uuid,text,date)
  to authenticated;

create function public.registrar_rotina_com_procedimento(p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_tipo text,p_data date,p_quantidade integer,p_procedimento uuid,p_observacao text,p_anterior uuid,p_justificativa text)
returns uuid language sql set search_path='' as $$
  select gestao.registrar_rotina_com_procedimento(p_equipagem,p_id,p_material,p_periodicidade,p_tipo,p_data,p_quantidade,p_procedimento,p_observacao,p_anterior,p_justificativa)
$$;
revoke execute on function gestao.registrar_rotina_com_procedimento(uuid,uuid,uuid,text,text,date,integer,uuid,text,uuid,text),public.registrar_rotina_com_procedimento(uuid,uuid,uuid,text,text,date,integer,uuid,text,uuid,text)
  from public,anon;
grant execute on function gestao.registrar_rotina_com_procedimento(uuid,uuid,uuid,text,text,date,integer,uuid,text,uuid,text),public.registrar_rotina_com_procedimento(uuid,uuid,uuid,text,text,date,integer,uuid,text,uuid,text)
  to authenticated;

create function public.detalhar_versao_procedimentos_plano(p_equipagem uuid,p_id uuid)
returns jsonb language sql stable set search_path='' as $$
  select gestao.detalhar_versao_procedimentos_plano(p_equipagem,p_id)
$$;
revoke execute on function gestao.detalhar_versao_procedimentos_plano(uuid,uuid),public.detalhar_versao_procedimentos_plano(uuid,uuid)
  from public,anon;
grant execute on function gestao.detalhar_versao_procedimentos_plano(uuid,uuid),public.detalhar_versao_procedimentos_plano(uuid,uuid)
  to authenticated;
