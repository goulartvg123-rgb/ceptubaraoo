begin;
do $$
declare
  equipagem uuid;
  outra uuid;
  componente uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  colega uuid := gen_random_uuid();
  original uuid := gen_random_uuid();
  correcao uuid := gen_random_uuid();
  dia date := date '2026-12-05';
  calendario jsonb;
begin
  select id into strict equipagem from gestao.equipagens where codigo='bailey';
  select id into strict outra from gestao.equipagens where codigo='portada_leve';
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[operador,colega]) id;
  insert into gestao.perfis(usuario_id) values(operador),(colega);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(equipagem,operador,'operador'),(equipagem,colega,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome)
    values(componente,equipagem,'HML-REL-'||componente,'Componente fictício');
  insert into gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio,meta)
    values(componente,'T',2026,30);

  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator,registrado_em)
    values(componente,0,300,'inicial','HML carga inicial','HML',operador,
      dia::timestamp at time zone 'America/Sao_Paulo');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  assert public.registrar_intervencao_plano_dinamico(equipagem,original,componente,'T',dia,30,
    null,null,null,null,18,12,0,false,null,null,null)=original;
  assert public.registrar_intervencao_plano_dinamico(equipagem,correcao,componente,'T',dia,30,
    null,null,original,'Correção de teste',20,10,0,false,null,null,null)=correcao;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',colega)::text,true);
  calendario := public.consultar_calendario_plano_dinamico(equipagem,2026,'T');
  assert jsonb_array_length(calendario->'resultados')=1;
  assert calendario->'resultados'->0=jsonb_build_object(
    'componente',componente,'dataExecucao',dia,'submetidas',30,'recuperadas',20);
  assert calendario->'lancamentos' @> jsonb_build_array(jsonb_build_object('id',correcao,'quantidade',30));
  assert not (calendario->'lancamentos' @> jsonb_build_array(jsonb_build_object('id',original)));
  assert calendario->'componentes' @> jsonb_build_array(jsonb_build_object('id',componente,'meta',30));
  assert public.consultar_calendario_plano_dinamico(equipagem,2026,'M')->'resultados'='[]'::jsonb;
  assert public.consultar_calendario_plano_dinamico(equipagem,2027,'T')->'resultados'='[]'::jsonb;
  begin
    perform public.consultar_calendario_plano_dinamico(outra,2026,'T');
    raise exception 'Operador consultou resultados de outra equipagem';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
