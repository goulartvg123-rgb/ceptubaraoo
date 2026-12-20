begin;
do $$
declare
  eq uuid;
  outra uuid;
  componente uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  original uuid := gen_random_uuid();
  revisao uuid := gen_random_uuid();
  intervencao uuid := gen_random_uuid();
  dia date := (now() at time zone 'America/Sao_Paulo')::date;
  ano integer := extract(year from dia);
  resposta jsonb;
begin
  select id into strict eq from gestao.equipagens where codigo='bailey';
  select id into strict outra from gestao.equipagens where codigo='portada_leve';
  insert into auth.users(id,email,aud,role,is_anonymous)
    values(operador,'hml-'||operador||'@example.invalid','authenticated','authenticated',false);
  insert into gestao.perfis(usuario_id) values(operador);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel) values(eq,operador,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome) values(componente,eq,'HML-'||componente,'Calendário fictício');
  insert into gestao.metas_anuais_plano_dinamico values(componente,'M',ano,300,null);
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator,registrado_em)
    values(componente,0,300,'inicial','HML carga inicial','HML',operador,
      dia::timestamp at time zone 'America/Sao_Paulo');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  perform public.registrar_rotina_plano_dinamico(eq,original,componente,'M','inspecao',dia,50);
  perform public.registrar_rotina_plano_dinamico(eq,revisao,componente,'M','inspecao',dia,15,
    p_anterior=>original,p_justificativa=>'Correção fictícia');
  perform public.registrar_rotina_plano_dinamico(eq,intervencao,componente,'M','intervencao',dia,3);
  resposta := public.consultar_calendario_plano_dinamico(eq,ano,'M');
  assert resposta->'lancamentos' @> jsonb_build_array(jsonb_build_object('id',revisao,'quantidade',15));
  assert not resposta->'lancamentos' @> jsonb_build_array(jsonb_build_object('id',original));
  assert not resposta->'lancamentos' @> jsonb_build_array(jsonb_build_object('id',intervencao));
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',componente,'meta',300));
  resposta := public.consultar_calendario_plano_dinamico(eq,ano,'T');
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',componente,'meta',null));
  assert not resposta->'lancamentos' @> jsonb_build_array(jsonb_build_object('id',revisao));
  begin
    perform public.consultar_calendario_plano_dinamico(outra,ano,'M');
    raise exception 'Calendário de outra equipagem foi revelado';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
