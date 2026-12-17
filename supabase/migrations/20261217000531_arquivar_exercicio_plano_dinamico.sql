alter table gestao.metas_anuais_plano_dinamico
  add column arquivado_em timestamptz,
  add column executado_no_fechamento bigint check (executado_no_fechamento >= 0),
  add column deficit_no_fechamento bigint check (deficit_no_fechamento >= 0),
  add column excedente_no_fechamento bigint check (excedente_no_fechamento >= 0);

-- A mesma divisão inteira usada no calendário. A posição inicial é inclusiva.
create function gestao.preencher_cotas_fechamento(p_cotas integer[],p_inicio integer,p_saldo bigint)
returns integer[] language plpgsql immutable set search_path='' as $$
declare
  meses integer := 13-p_inicio;
begin
  for posicao in p_inicio..12 loop
    p_cotas[posicao] := (p_saldo/meses + ((posicao-p_inicio)<(p_saldo%meses))::integer)::integer;
  end loop;
  return p_cotas;
end;
$$;

create function gestao.apurar_cotas_fechamento(
  p_meta_inicial bigint,p_mes_inicio integer,p_realizado bigint[],p_mudancas jsonb
) returns integer[] language plpgsql immutable set search_path='' as $$
declare
  cotas integer[] := gestao.preencher_cotas_fechamento(array_fill(0,array[12]),p_mes_inicio,p_meta_inicial);
  meta_vigente bigint := p_meta_inicial;
  anteriores bigint := 0;
  mudanca jsonb;
  realizado_ate_mudanca bigint;
  excedente bigint;
  futuro bigint;
begin
  select coalesce(sum(v),0) into anteriores
    from unnest(p_realizado[1:p_mes_inicio-1]) v;
  for mes in p_mes_inicio..12 loop
    mudanca := p_mudancas->mes::text;
    if mudanca is not null then
      meta_vigente := meta_vigente+(mudanca->>'variacao')::bigint;
      realizado_ate_mudanca := (mudanca->>'realizado')::bigint;
      cotas := gestao.preencher_cotas_fechamento(cotas,mes,greatest(0,meta_vigente-anteriores-realizado_ate_mudanca));
      cotas[mes] := cotas[mes]+realizado_ate_mudanca;
    end if;
    if mes < 12 then
      excedente := p_realizado[mes]-cotas[mes];
      if excedente>0 and excedente<=cotas[mes+1]/5 then
        cotas[mes+1] := cotas[mes+1]-excedente;
      elsif excedente<>0 then
        select coalesce(sum(v),0) into futuro from unnest(cotas[mes+1:12]) v;
        cotas := gestao.preencher_cotas_fechamento(cotas,mes+1,greatest(0,futuro-excedente));
      end if;
    end if;
    anteriores := anteriores+p_realizado[mes];
  end loop;
  return cotas;
end;
$$;

create function gestao.virar_exercicio_plano_dinamico(
  p_hoje date default (now() at time zone 'America/Sao_Paulo')::date,p_equipagem uuid default null
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ano integer := extract(year from p_hoje);
  abertura timestamptz := make_date(ano,1,1)::timestamp at time zone 'America/Sao_Paulo';
  eq uuid;
  atual gestao.metas_anuais_plano_dinamico%rowtype;
  corte timestamptz;
  realizado bigint[];
  total bigint;
  variacao bigint;
  mudancas jsonb;
  cotas integer[];
  fechadas integer := 0;
  iniciadas integer := 0;
  inseridas integer;
begin
  if p_hoje is null or p_hoje > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Informe uma data de processamento válida' using errcode='22023';
  end if;
  for eq in select distinct m.equipagem_id from gestao.metas_anuais_plano_dinamico a
    join gestao.materiais m on m.id=a.material_id where a.exercicio<ano and (p_equipagem is null or m.equipagem_id=p_equipagem) order by m.equipagem_id loop
    -- Serializa com alterações de carga, decisões e lançamentos da equipagem.
    perform 1 from gestao.equipagens where id=eq for update;
    for atual in select a.* from gestao.metas_anuais_plano_dinamico a
      join gestao.materiais m on m.id=a.material_id
      where m.equipagem_id=eq and a.exercicio<ano and a.arquivado_em is null
      order by a.exercicio,a.material_id,a.periodicidade loop
      corte := make_date(atual.exercicio+1,1,1)::timestamp at time zone 'America/Sao_Paulo';

      -- Reproduz a revisão vigente na virada, ainda que o agendamento rode depois.
      with execucoes as (
        select l.data_execucao as dia,l.quantidade from gestao.lancamentos_plano_dinamico l
        where l.material_id=atual.material_id and l.equipagem_id=eq and l.periodicidade=atual.periodicidade
          and l.tipo=case when atual.periodicidade='M' then 'inspecao' else 'intervencao' end
          and l.data_execucao>=make_date(atual.exercicio,1,1)
          and l.data_execucao<make_date(atual.exercicio+1,1,1)
          and l.registrado_em<corte
          and not exists(select 1 from gestao.lancamentos_plano_dinamico r
            where r.anterior_id=l.id and r.registrado_em<corte)
          and not exists(select 1 from gestao.solicitacoes_exclusao_plano_dinamico s
            join gestao.decisoes_exclusao_plano_dinamico d on d.solicitacao_id=s.id
            where s.lancamento_id=l.id and d.deferida and d.registrado_em<corte)
      ), ajustes_mes as (
        select extract(month from a.data)::int as mes,sum(a.meta_nova::bigint-a.meta_anterior) as delta,max(a.data) as dia
        from gestao.ajustes_meta_plano_dinamico a
        join gestao.material_carga c on c.id=a.movimento_id
        where a.material_id=atual.material_id and a.periodicidade=atual.periodicidade
          and a.exercicio=atual.exercicio and c.registrado_em<corte
        group by 1
      )
      select
        array(select coalesce((select sum(e.quantidade) from execucoes e where extract(month from e.dia)=mes),0)
          from generate_series(1,12) mes order by mes),
        (select coalesce(sum(quantidade),0) from execucoes),
        (select coalesce(sum(delta),0) from ajustes_mes),
        (select coalesce(jsonb_object_agg(a.mes,jsonb_build_object('variacao',a.delta,'realizado',
          coalesce((select sum(e.quantidade) from execucoes e where extract(month from e.dia)=a.mes and e.dia<=a.dia),0))), '{}'::jsonb)
          from ajustes_mes a)
      into realizado,total,variacao,mudancas;

      cotas := coalesce(atual.cotas_arquivadas,
        gestao.apurar_cotas_fechamento(atual.meta::bigint-variacao,atual.mes_inicio,realizado,mudancas));
      update gestao.metas_anuais_plano_dinamico set cotas_arquivadas=cotas,
        arquivado_em=now(),executado_no_fechamento=total,
        deficit_no_fechamento=greatest(0,atual.meta-total),excedente_no_fechamento=greatest(0,total-atual.meta)
      where material_id=atual.material_id and periodicidade=atual.periodicidade and exercicio=atual.exercicio;
      fechadas := fechadas+1;
    end loop;

    -- Só equipes que já iniciaram cobertura entram na abertura automática.
    -- O saldo provém da carga oficial na virada; períodos específicos aguardam demanda.
    if exists(select 1 from gestao.metas_anuais_plano_dinamico a
      join gestao.materiais m on m.id=a.material_id
      where m.equipagem_id=eq and a.exercicio<ano and a.periodicidade='M') then
      insert into gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio,meta,carga_origem_id)
      select m.id,'M',ano,c.quantidade_nova,c.id from gestao.materiais m
      cross join lateral (
        select id,quantidade_nova from gestao.material_carga
        where material_id=m.id and registrado_em<abertura order by ordem desc limit 1
      ) c
      where m.equipagem_id=eq and m.ativo
      on conflict(material_id,periodicidade,exercicio) do nothing;
      get diagnostics inseridas=row_count;
      iniciadas := iniciadas+inseridas;
    end if;
  end loop;
  return jsonb_build_object('metasArquivadas',fechadas,'metasIniciadas',iniciadas);
end;
$$;

revoke execute on function gestao.preencher_cotas_fechamento(integer[],integer,bigint),
  gestao.apurar_cotas_fechamento(bigint,integer,bigint[],jsonb),
  gestao.virar_exercicio_plano_dinamico(date,uuid) from public,anon,authenticated;

do $$
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('cep-plano-dinamico-virada-anual','15 3 * * *',
      'select gestao.virar_exercicio_plano_dinamico();');
  else
    raise notice 'Ative pg_cron e agende cep-plano-dinamico-virada-anual para automatizar a virada.';
  end if;
end;
$$;

create or replace function gestao.consultar_calendario_plano_dinamico(
  p_equipagem uuid,p_ano integer,p_periodicidade text
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio date;
  fim date;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if not coalesce(p_ano between 1900 and 2200,false)
    or not coalesce(p_periodicidade in ('M','T','S','A'),false) then
    raise exception 'Informe ano e periodicidade válidos' using errcode='22023';
  end if;
  inicio := make_date(p_ano,1,1);
  fim := make_date(p_ano+1,1,1);
  return jsonb_build_object(
    'podeInicializar', p_periodicidade='M' and p_ano=extract(year from hoje)::int and gestao.eh_administrador_equipagem(p_equipagem),
    'mesesEncerrados',case when hoje < inicio then 0 when hoje >= fim then 12 else extract(month from hoje)::int-1 end,
    'componentes',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',m.id,'codigo',m.codigo,'nome',m.nome,'meta',a.meta,'cotasArquivadas',a.cotas_arquivadas,'mesInicio',a.mes_inicio,
        'fechamento',case when a.arquivado_em is not null then jsonb_build_object(
          'executado',a.executado_no_fechamento,'deficit',a.deficit_no_fechamento,
          'excedente',a.excedente_no_fechamento) end,
        'ajustes', (select coalesce(jsonb_agg(jsonb_build_object('data',j.data,
            'variacao',j.meta_nova-j.meta_anterior) order by c.ordem),'[]'::jsonb)
          from gestao.ajustes_meta_plano_dinamico j join gestao.material_carga c on c.id=j.movimento_id
          where j.material_id=a.material_id and j.periodicidade=a.periodicidade and j.exercicio=a.exercicio))
        order by m.codigo,m.id),'[]'::jsonb)
      from gestao.materiais m
      left join gestao.metas_anuais_plano_dinamico a
        on a.material_id=m.id and a.exercicio=p_ano and a.periodicidade=p_periodicidade
      where m.equipagem_id=p_equipagem and (
        m.ativo or a.material_id is not null or exists(
          select 1 from gestao.lancamentos_vigentes_plano_dinamico l
          where l.equipagem_id=p_equipagem and l.material_id=m.id and l.periodicidade=p_periodicidade
            and l.data_execucao>=inicio and l.data_execucao<fim)
      )),
    'lancamentos',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',l.id,'equipagem',l.equipagem_id,'componente',l.material_id,'periodicidade',l.periodicidade,
        'dataExecucao',l.data_execucao,'quantidade',l.quantidade) order by l.data_execucao,l.id),'[]'::jsonb)
      from gestao.lancamentos_vigentes_plano_dinamico l
      where l.equipagem_id=p_equipagem and l.periodicidade=p_periodicidade
        and l.data_execucao>=inicio and l.data_execucao<fim
        and l.tipo=case when p_periodicidade='M' then 'inspecao' else 'intervencao' end)
  );
end;
$$;
