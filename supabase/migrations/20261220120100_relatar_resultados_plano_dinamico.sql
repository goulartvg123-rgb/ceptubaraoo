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
    'resultados',(select coalesce(jsonb_agg(jsonb_build_object(
        'componente',l.material_id,'dataExecucao',l.data_execucao,'submetidas',l.quantidade,
        'recuperadas',r.recuperadas) order by l.data_execucao,l.id),'[]'::jsonb)
      from gestao.lancamentos_vigentes_plano_dinamico l
      join gestao.resultados_rotina_plano_dinamico r on r.lancamento_id=l.id
      where l.equipagem_id=p_equipagem and l.periodicidade=p_periodicidade
        and l.data_execucao>=inicio and l.data_execucao<fim and l.tipo='intervencao'),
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
