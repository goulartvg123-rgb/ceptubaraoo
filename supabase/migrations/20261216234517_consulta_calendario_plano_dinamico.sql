-- Metas anuais explicitamente configuradas. Ausência de linha mantém meta nula.
create table gestao.metas_anuais_plano_dinamico (
  material_id uuid not null references gestao.materiais(id),
  periodicidade text not null check (periodicidade in ('M','T','S','A')),
  exercicio integer not null check (exercicio between 1900 and 2200),
  meta integer not null check (meta >= 0),
  cotas_arquivadas integer[] check (
    cotas_arquivadas is null or
    (array_ndims(cotas_arquivadas)=1 and cardinality(cotas_arquivadas)=12
      and array_position(cotas_arquivadas,null) is null and 0 <= all(cotas_arquivadas))
  ),
  primary key (material_id,periodicidade,exercicio)
);
alter table gestao.metas_anuais_plano_dinamico enable row level security;
revoke all on gestao.metas_anuais_plano_dinamico from public,anon,authenticated;

create function gestao.consultar_calendario_plano_dinamico(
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
    'mesesEncerrados',case when hoje < inicio then 0 when hoje >= fim then 12 else extract(month from hoje)::int-1 end,
    'componentes',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',m.id,'codigo',m.codigo,'nome',m.nome,'meta',a.meta,'cotasArquivadas',a.cotas_arquivadas)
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

create function public.consultar_calendario_plano_dinamico(p_equipagem uuid,p_ano integer,p_periodicidade text)
returns jsonb language sql stable set search_path='' as $$
  select gestao.consultar_calendario_plano_dinamico(p_equipagem,p_ano,p_periodicidade)
$$;
revoke execute on function gestao.consultar_calendario_plano_dinamico(uuid,integer,text),
  public.consultar_calendario_plano_dinamico(uuid,integer,text) from public,anon;
grant execute on function gestao.consultar_calendario_plano_dinamico(uuid,integer,text),
  public.consultar_calendario_plano_dinamico(uuid,integer,text) to authenticated;
