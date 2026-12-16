begin;
do $$
declare
  eq uuid;
  componente uuid := gen_random_uuid();
  ator uuid;
  descarga uuid := gen_random_uuid();
  ano integer := extract(year from now() at time zone 'America/Sao_Paulo');
begin
  select id into strict eq from gestao.equipagens where codigo='bailey';
  select usuario_id into strict ator from gestao.administrador_geral;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',ator)::text,true);
  insert into gestao.materiais(id,equipagem_id,codigo,nome) values(componente,eq,'HML-'||componente,'Plano fictício');
  insert into gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio,meta)
    values(componente,'M',ano,300),(componente,'T',ano,30);
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
    values(componente,300,340,'incorporacao','HML 1','HML',ator);
  assert (select meta from gestao.metas_anuais_plano_dinamico where material_id=componente and periodicidade='M')=340;
  assert (select meta from gestao.metas_anuais_plano_dinamico where material_id=componente and periodicidade='T')=30;
  begin
    insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
      values(componente,340,310,'descarga','HML 2','HML',ator);
    raise exception 'Descarga sem parcelas registrada';
  exception when invalid_parameter_value then null; end;
  insert into gestao.declaracoes_descarga_plano_dinamico values
    (descarga,'{"M":{"atendidas":15},"T":{"vinculadas":10,"atendidas":5}}',ator);
  insert into gestao.material_carga(id,material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
    values(descarga,componente,340,310,'descarga','HML 3','HML',ator);
  assert (select meta from gestao.metas_anuais_plano_dinamico where material_id=componente and periodicidade='M')=325;
  assert (select meta from gestao.metas_anuais_plano_dinamico where material_id=componente and periodicidade='T')=25;
  assert (select count(*) from gestao.ajustes_meta_plano_dinamico where material_id=componente)=3;
  assert not exists(select 1 from gestao.metas_anuais_plano_dinamico where material_id=componente and periodicidade in ('S','A'));
end;
$$;
rollback;
