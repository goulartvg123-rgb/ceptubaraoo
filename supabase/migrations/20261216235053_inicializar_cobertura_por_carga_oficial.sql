alter table gestao.metas_anuais_plano_dinamico
  add column carga_origem_id uuid references gestao.material_carga(id),
  add column mes_inicio integer not null default 1 check (mes_inicio between 1 and 12);

create function gestao.inicializar_cobertura_plano_dinamico(p_equipagem uuid,p_ano integer)
returns integer language plpgsql security definer set search_path='' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio date;
  criadas integer;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if p_ano is distinct from extract(year from hoje)::integer then
    raise exception 'A inicialização está disponível para o exercício corrente' using errcode='22023';
  end if;
  inicio := make_date(p_ano,1,1);

  with criacao as (
    insert into gestao.metas_anuais_plano_dinamico(
      material_id,periodicidade,exercicio,meta,carga_origem_id,mes_inicio)
    select m.id,'M',p_ano,origem.quantidade_nova,origem.id,
      case when origem.data < inicio then 1 else extract(month from origem.data)::int end
    from gestao.materiais m
    cross join lateral (
      select c.id,c.quantidade_nova,(c.registrado_em at time zone 'America/Sao_Paulo')::date as data
      from gestao.material_carga c
      where c.material_id=m.id and (
        c.registrado_em < (inicio::timestamp at time zone 'America/Sao_Paulo')
        or (c.tipo='inicial' and c.registrado_em <= now())
      )
      order by c.ordem desc limit 1
    ) origem
    where m.equipagem_id=p_equipagem and m.ativo
    on conflict(material_id,periodicidade,exercicio) do nothing
    returning material_id,periodicidade,exercicio,meta,carga_origem_id,mes_inicio
  ), trilha as (
    insert into gestao.auditoria(ator,tabela,acao,depois)
    select auth.uid(),'metas_anuais_plano_dinamico','INSERT',
      to_jsonb(c) || jsonb_build_object('equipagem_id',p_equipagem)
    from criacao c
    returning 1
  )
  select count(*) into criadas from trilha;
  return criadas;
end;
$$;

create function public.inicializar_cobertura_plano_dinamico(p_equipagem uuid,p_ano integer)
returns integer language sql set search_path='' as $$
  select gestao.inicializar_cobertura_plano_dinamico(p_equipagem,p_ano)
$$;
revoke execute on function gestao.inicializar_cobertura_plano_dinamico(uuid,integer),
  public.inicializar_cobertura_plano_dinamico(uuid,integer) from public,anon;
grant execute on function gestao.inicializar_cobertura_plano_dinamico(uuid,integer),
  public.inicializar_cobertura_plano_dinamico(uuid,integer) to authenticated;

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
        'id',m.id,'codigo',m.codigo,'nome',m.nome,'meta',a.meta,'cotasArquivadas',a.cotas_arquivadas,'mesInicio',a.mes_inicio)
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
