create table gestao.resultados_rotina_plano_dinamico (
  lancamento_id uuid primary key references gestao.lancamentos_plano_dinamico,
  recuperadas integer not null check (recuperadas>=0),
  permanecem integer not null check (permanecem>=0),
  indicadas integer not null check (indicadas>=0),
  recuperacao_indisponivel boolean not null,
  justificativa text check (length(justificativa) between 1 and 1000),
  evidencia_id uuid references gestao.evidencias_plano_dinamico,
  check ((indicadas=0 and not recuperacao_indisponivel) or (evidencia_id is not null and justificativa is not null))
);
alter table gestao.resultados_rotina_plano_dinamico enable row level security;
revoke all on gestao.resultados_rotina_plano_dinamico from public,anon,authenticated;

create function gestao.registrar_intervencao_plano_dinamico(
  p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_data date,p_quantidade integer,
  p_procedimento uuid,p_observacao text,p_anterior uuid,p_justificativa text,
  p_recuperadas integer,p_permanecem integer,p_indicadas integer,p_recuperacao_indisponivel boolean,
  p_justificativa_resultado text,p_foto_tipo text,p_foto_base64 text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  anterior gestao.resultados_rotina_plano_dinamico%rowtype;
  motivo text := nullif(btrim(p_justificativa_resultado),'');
  total bigint := p_recuperadas::bigint+p_permanecem+p_indicadas;
  foto uuid;
  reenviado boolean;
begin
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if total is null or total<=0 or total>coalesce(p_quantidade,0)
    or least(p_recuperadas,p_permanecem,p_indicadas)<0 or p_recuperacao_indisponivel is null
    or (p_recuperacao_indisponivel and p_recuperadas=0) or coalesce(length(motivo),0)>1000
    or (p_foto_tipo is null)<>(p_foto_base64 is null) then
    raise exception 'Informe resultados válidos, limitados à quantidade submetida' using errcode='22023';
  end if;
  if (p_indicadas>0 or p_recuperacao_indisponivel) and (motivo is null or p_foto_tipo is null) then
    raise exception 'Indicação de inservibilidade ou recuperação de indisponível exige foto e justificativa' using errcode='22023';
  end if;
  reenviado := exists(select 1 from gestao.lancamentos_plano_dinamico where id=p_id);
  if reenviado then
    select * into anterior from gestao.resultados_rotina_plano_dinamico where lancamento_id=p_id;
    if not found or (anterior.recuperadas,anterior.permanecem,anterior.indicadas,
        anterior.recuperacao_indisponivel,anterior.justificativa,anterior.evidencia_id is not null)
      is distinct from (p_recuperadas,p_permanecem,p_indicadas,p_recuperacao_indisponivel,motivo,p_foto_tipo is not null) then
      raise exception 'O identificador já está vinculado a outro resultado' using errcode='23505';
    end if;
  end if;
  perform gestao.registrar_rotina_com_procedimento(p_equipagem,p_id,p_material,p_periodicidade,'intervencao',
    p_data,p_quantidade,p_procedimento,p_observacao,p_anterior,p_justificativa);
  if p_foto_tipo is not null then
    -- O identificador coincide com o lançamento, em tabela separada, para que o reenvio seja idempotente.
    foto := gestao.anexar_evidencia_plano_dinamico(p_equipagem,p_id,p_id,p_foto_tipo,p_foto_base64);
  end if;
  if not reenviado then
    insert into gestao.resultados_rotina_plano_dinamico values(p_id,p_recuperadas,p_permanecem,p_indicadas,
      p_recuperacao_indisponivel,motivo,foto);
  end if;
  return p_id;
end;
$$;

-- Impede que uma correção sem resultados descarte os resultados da revisão anterior.
create function gestao.validar_resultado_correcao_plano() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from gestao.resultados_rotina_plano_dinamico where lancamento_id=new.anterior_id)
    and not exists(select 1 from gestao.resultados_rotina_plano_dinamico where lancamento_id=new.id) then
    raise exception 'Revise também os resultados da intervenção' using errcode='22023';
  end if;
  return null;
end;
$$;
revoke execute on function gestao.validar_resultado_correcao_plano() from public,anon,authenticated;
create constraint trigger validar_resultado_correcao_plano after insert on gestao.lancamentos_plano_dinamico
  deferrable initially deferred for each row when (new.anterior_id is not null)
  execute function gestao.validar_resultado_correcao_plano();

create function gestao.listar_rotinas_corrigiveis_plano(p_equipagem uuid,p_ano integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  administrador boolean;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if not coalesce(p_ano between 1900 and 2200,false) then
    raise exception 'Ano inválido' using errcode='22023';
  end if;
  administrador := gestao.eh_administrador_equipagem(p_equipagem);
  return (
    with recursive origens as (
      select id,autor as autor_original from gestao.lancamentos_plano_dinamico
        where equipagem_id=p_equipagem and anterior_id is null
      union all
      select l.id,o.autor_original from gestao.lancamentos_plano_dinamico l join origens o on o.id=l.anterior_id
        where l.equipagem_id=p_equipagem
    )
    select coalesce(jsonb_agg(to_jsonb(pagina) order by pagina.data_execucao desc,pagina.id),'[]'::jsonb)
    from (
      select l.id,l.material_id,l.periodicidade,l.tipo,l.data_execucao,l.quantidade,l.observacao,
        m.codigo,m.nome,u.procedimento_id,v.documento,v.revisao,r.recuperadas,r.permanecem,
        r.indicadas,r.recuperacao_indisponivel,r.justificativa as justificativa_resultado
      from gestao.lancamentos_vigentes_plano_dinamico l join origens o using(id)
      join gestao.materiais m on m.id=l.material_id and m.ativo
      left join gestao.resultados_rotina_plano_dinamico r on r.lancamento_id=l.id
      left join gestao.procedimentos_usados_plano_dinamico u on u.lancamento_id=l.id
      left join gestao.procedimentos_plano_dinamico p on p.id=u.procedimento_id
      left join gestao.versoes_documentais_plano_dinamico v on v.id=p.versao_id
      where l.data_execucao>=make_date(p_ano,1,1) and l.data_execucao<make_date(p_ano+1,1,1)
        and (administrador or o.autor_original=auth.uid())
      order by l.data_execucao desc,l.id limit 100
    ) pagina
  );
end;
$$;

create function public.registrar_intervencao_plano_dinamico(p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_data date,p_quantidade integer,p_procedimento uuid,p_observacao text,p_anterior uuid,p_justificativa text,p_recuperadas integer,p_permanecem integer,p_indicadas integer,p_recuperacao_indisponivel boolean,p_justificativa_resultado text,p_foto_tipo text,p_foto_base64 text)
returns uuid language sql set search_path='' as $$
  select gestao.registrar_intervencao_plano_dinamico(p_equipagem,p_id,p_material,p_periodicidade,p_data,p_quantidade,p_procedimento,p_observacao,p_anterior,p_justificativa,p_recuperadas,p_permanecem,p_indicadas,p_recuperacao_indisponivel,p_justificativa_resultado,p_foto_tipo,p_foto_base64)
$$;
revoke execute on function gestao.registrar_intervencao_plano_dinamico(uuid,uuid,uuid,text,date,integer,uuid,text,uuid,text,integer,integer,integer,boolean,text,text,text),public.registrar_intervencao_plano_dinamico(uuid,uuid,uuid,text,date,integer,uuid,text,uuid,text,integer,integer,integer,boolean,text,text,text)
  from public,anon;
grant execute on function gestao.registrar_intervencao_plano_dinamico(uuid,uuid,uuid,text,date,integer,uuid,text,uuid,text,integer,integer,integer,boolean,text,text,text),public.registrar_intervencao_plano_dinamico(uuid,uuid,uuid,text,date,integer,uuid,text,uuid,text,integer,integer,integer,boolean,text,text,text)
  to authenticated;

create function public.listar_rotinas_corrigiveis_plano(p_equipagem uuid,p_ano integer)
returns jsonb language sql stable set search_path='' as $$
  select gestao.listar_rotinas_corrigiveis_plano(p_equipagem,p_ano)
$$;
revoke execute on function gestao.listar_rotinas_corrigiveis_plano(uuid,integer),public.listar_rotinas_corrigiveis_plano(uuid,integer)
  from public,anon;
grant execute on function gestao.listar_rotinas_corrigiveis_plano(uuid,integer),public.listar_rotinas_corrigiveis_plano(uuid,integer)
  to authenticated;
