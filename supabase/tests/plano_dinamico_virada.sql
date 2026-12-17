begin;
do $$
declare
  ano integer := extract(year from now() at time zone 'America/Sao_Paulo');
  inicio timestamptz := make_date(ano,1,1)::timestamp at time zone 'America/Sao_Paulo';
  eq uuid := gen_random_uuid();
  componente uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  origem uuid := gen_random_uuid();
  execucao uuid := gen_random_uuid();
  resposta jsonb;
begin
  insert into gestao.equipagens(id,codigo,nome) values(eq,'hml-'||eq,'Equipagem fictícia');
  insert into auth.users(id,email,aud,role,is_anonymous)
    values(operador,'hml-'||operador||'@example.invalid','authenticated','authenticated',false);
  insert into gestao.perfis(usuario_id) values(operador);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel) values(eq,operador,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome) values(componente,eq,'HML','Componente');
  insert into gestao.material_carga(id,material_id,quantidade_anterior,quantidade_nova,tipo,
      documento,justificativa,ator,registrado_em)
    values(origem,componente,0,300,'inicial','HML','HML',operador,inicio-interval '1 year');
  insert into gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio,meta)
    values(componente,'M',ano-1,300),(componente,'T',ano-1,30);
  insert into gestao.lancamentos_plano_dinamico(id,equipagem_id,material_id,periodicidade,tipo,
      data_execucao,quantidade,autor,registrado_em)
  values(execucao,eq,componente,'M','inspecao',make_date(ano-1,12,29),280,operador,inicio-interval '2 days'),
    (gen_random_uuid(),eq,componente,'M','inspecao',make_date(ano-1,12,30),10,operador,inicio+interval '1 hour');

  assert not has_function_privilege('authenticated','gestao.virar_exercicio_plano_dinamico(date,uuid)','execute');
  assert gestao.apurar_cotas_fechamento(300,1,array[31,0,0,0,0,0,0,0,0,0,0,0]::bigint[],'{}') =
    array[25,25,27,30,34,39,45,54,68,90,135,269];
  perform gestao.virar_exercicio_plano_dinamico(p_equipagem=>eq);
  assert (select meta=300 and executado_no_fechamento=280 and deficit_no_fechamento=20
      and excedente_no_fechamento=0 and cardinality(cotas_arquivadas)=12
    from gestao.metas_anuais_plano_dinamico where material_id=componente and periodicidade='M' and exercicio=ano-1);
  assert (select meta=300 and arquivado_em is null and carga_origem_id=origem
    from gestao.metas_anuais_plano_dinamico where material_id=componente and periodicidade='M' and exercicio=ano);
  assert not exists(select 1 from gestao.metas_anuais_plano_dinamico
    where material_id=componente and exercicio=ano and periodicidade='T');
  assert exists(select 1 from gestao.material_carga where id=origem and quantidade_nova=300);
  perform gestao.virar_exercicio_plano_dinamico(p_equipagem=>eq);
  assert (select count(*) from gestao.metas_anuais_plano_dinamico
    where material_id=componente and exercicio=ano)=1;

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  resposta := public.consultar_calendario_plano_dinamico(eq,ano-1,'M');
  assert resposta->'componentes' @> jsonb_build_array(jsonb_build_object('id',componente,
    'fechamento',jsonb_build_object('executado',280,'deficit',20,'excedente',0)));
  assert (select sum((v->>'quantidade')::integer) from jsonb_array_elements(resposta->'lancamentos') v)=290;
  resposta := public.consultar_calendario_plano_dinamico(eq,ano,'M');
  assert jsonb_array_length(resposta->'lancamentos')=0;
end;
$$;
rollback;
