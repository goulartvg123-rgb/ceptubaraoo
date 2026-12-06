create or replace function gestao.consultar_preventiva(p_equipagem uuid,p_ano integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  inicio_ano date;
  fim_ano date;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if p_ano is null or p_ano not between 1900 and 2200 then
    raise exception 'Informe um ano válido' using errcode='22023';
  end if;
  inicio_ano := make_date(p_ano,1,1);
  fim_ano := make_date(p_ano+1,1,1);
  return jsonb_build_object(
    'administracao',gestao.eh_administrador_equipagem(p_equipagem),
    'materiais',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'codigo',codigo,'nome',nome) order by codigo),'[]'::jsonb)
      from gestao.materiais where equipagem_id=p_equipagem and ativo),
    'agenda',(select coalesce(jsonb_agg(jsonb_build_object('data',a.data_prevista,'codigo',m.codigo,'nome',m.nome,
      'periodicidade',a.periodicidade,'procedimento',a.procedimento) order by a.data_prevista,m.codigo,a.id),'[]'::jsonb)
      from gestao.agenda_manutencao a join gestao.materiais m on m.id=a.material_id
      where m.equipagem_id=p_equipagem and a.data_prevista>=inicio_ano and a.data_prevista<fim_ano),
    'execucoes',(select coalesce(jsonb_agg(jsonb_build_object('data',e.data_execucao,'codigo',m.codigo,'nome',m.nome,
      'periodicidade',e.periodicidade,'quantidade',e.quantidade,'observacao',e.observacao) order by e.data_execucao desc,m.codigo,e.id),'[]'::jsonb)
      from gestao.execucoes_manutencao e join gestao.materiais m on m.id=e.material_id
      where m.equipagem_id=p_equipagem and e.data_execucao>=inicio_ano and e.data_execucao<fim_ano),
    'metas',(select coalesce(jsonb_agg(jsonb_build_object('mes',p.mes,'codigo',m.codigo,'nome',m.nome,'meta',p.meta,
      'realizado',p.realizado,'cumprido',p.cumprido,'saldo',p.saldo) order by p.mes,m.codigo),'[]'::jsonb)
      from gestao.progresso_manutencao p join gestao.materiais m on m.id=p.material_id
      where m.equipagem_id=p_equipagem and p.mes>=inicio_ano and p.mes<fim_ano),
    'bloqueios',(select coalesce(jsonb_agg(to_jsonb(b) order by b.inicio,b.id),'[]'::jsonb)
      from gestao.bloqueios_manutencao b where b.equipagem_id=p_equipagem and b.inicio<fim_ano and b.fim>=inicio_ano)
  );
end;
$$;
