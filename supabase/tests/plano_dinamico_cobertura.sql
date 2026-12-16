begin;
do $$
declare
  eq uuid;
  outra uuid;
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  com_carga uuid := gen_random_uuid();
  nova uuid := gen_random_uuid();
  sem_carga uuid := gen_random_uuid();
  zero uuid := gen_random_uuid();
  origem uuid := gen_random_uuid();
  ano integer := extract(year from now() at time zone 'America/Sao_Paulo');
  inicio timestamptz := make_date(ano,1,1)::timestamp at time zone 'America/Sao_Paulo';
  resposta jsonb;
begin
  select id into strict eq from gestao.equipagens where codigo='bailey';
  select id into strict outra from gestao.equipagens where codigo='portada_leve';
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[admin,operador]) id;
  insert into gestao.perfis(usuario_id) values(admin),(operador);
  update gestao.permissoes set papel='operador' where equipagem_id=eq and papel='administrador';
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(eq,admin,'administrador'),(eq,operador,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome)
    select id,eq,'HML-PDM-'||id,'Componente fictício'
    from unnest(array[com_carga,nova,sem_carga,zero]) id;
  insert into gestao.material_carga(id,material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator,registrado_em)
    values(origem,com_carga,0,300,'inicial','HML','HML',admin,inicio-interval '1 day'),
      (gen_random_uuid(),com_carga,300,340,'incorporacao','HML','HML',admin,now()),
      (gen_random_uuid(),nova,0,80,'inicial','HML','HML',admin,now()),
      (gen_random_uuid(),zero,0,0,'inicial','HML','HML',admin,now());

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  begin
    perform public.inicializar_cobertura_plano_dinamico(eq,ano);
    raise exception 'Operador conseguiu inicializar';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
  begin
    perform public.inicializar_cobertura_plano_dinamico(outra,ano);
    raise exception 'Administrador gravou fora da equipagem';
  exception when insufficient_privilege then null; end;
  begin
    perform public.inicializar_cobertura_plano_dinamico(eq,ano-1);
    raise exception 'Exercício encerrado foi inicializado';
  exception when invalid_parameter_value then null; end;

  perform public.inicializar_cobertura_plano_dinamico(eq,ano);
  assert public.inicializar_cobertura_plano_dinamico(eq,ano)=0;
  resposta := public.consultar_calendario_plano_dinamico(eq,ano,'M');
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',com_carga,'meta',300,'mesInicio',1));
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',nova,'meta',80,
    'mesInicio',extract(month from now() at time zone 'America/Sao_Paulo')::integer));
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',sem_carga,'meta',null));
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',zero,'meta',0));
  resposta := public.consultar_calendario_plano_dinamico(eq,ano,'T');
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',com_carga,'meta',null));
  reset role;
  assert exists(select 1 from gestao.metas_anuais_plano_dinamico where material_id=com_carga and carga_origem_id=origem);
  assert (select count(*) from gestao.auditoria where depois->>'material_id'=com_carga::text
    and tabela='metas_anuais_plano_dinamico')=1;
end;
$$;
rollback;
