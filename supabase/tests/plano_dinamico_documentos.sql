begin;
do $$
declare
  eq uuid;
  outra uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  componente uuid := gen_random_uuid();
  alheio uuid := gen_random_uuid();
  pdf1 uuid := gen_random_uuid();
  pdf2 uuid := gen_random_uuid();
  v1 uuid := gen_random_uuid();
  v2 uuid := gen_random_uuid();
  itens jsonb;
  procedimento_1 uuid;
  procedimento_2 uuid;
  lancamento uuid := gen_random_uuid();
  intervencao uuid := gen_random_uuid();
  correcao uuid := gen_random_uuid();
  dia date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select id into strict eq from gestao.equipagens where codigo='bailey';
  insert into gestao.equipagens(id,codigo,nome) values(outra,'hml-'||outra,'Outra equipagem fictícia');
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[admin,operador]) id;
  insert into gestao.perfis(usuario_id) values(admin),(operador);
  update gestao.permissoes set papel='operador' where equipagem_id=eq and papel='administrador';
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(eq,admin,'administrador'),(eq,operador,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome)
    values(componente,eq,'HML-'||componente,'Componente fictício'),(alheio,outra,'HML','Outro componente fictício');
  insert into gestao.acervo_operacional(id,equipagem_id,tipo,natureza,titulo,referencia,descricao,autor)
    values(pdf1,eq,'manual','oficial','HML PDF 1','HML','',admin),
      (pdf2,eq,'manual','oficial','HML PDF 2','HML','',admin);
  insert into gestao.anexos_acervo(registro_id,tipo,conteudo,autor)
    values(pdf1,'application/pdf',convert_to('%PDF-1.4 HML 1','UTF8'),admin),
      (pdf2,'application/pdf',convert_to('%PDF-1.4 HML 2','UTF8'),admin);
  itens := jsonb_build_array(jsonb_build_object('material_id',componente,'periodicidade','M',
    'referencia','p. 1','procedimento','Texto fictício para teste'));

  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator,registrado_em)
    values(componente,0,300,'inicial','HML carga inicial','HML',admin,
      dia::timestamp at time zone 'America/Sao_Paulo');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
  assert public.validar_importacao_procedimentos_plano(eq,itens)='[]'::jsonb;
  assert jsonb_array_length(public.validar_importacao_procedimentos_plano(eq,itens||itens))=2;
  assert jsonb_array_length(public.validar_importacao_procedimentos_plano(eq,
    jsonb_set(itens,'{0,material_id}',to_jsonb(alheio))))=1;
  assert jsonb_array_length(public.validar_importacao_procedimentos_plano(eq,itens #- '{0,referencia}'))=1;
  begin
    perform public.registrar_versao_procedimentos_plano(outra,v1,'HML','01',pdf1,itens);
    raise exception 'Administrador gravou fora da equipagem';
  exception when insufficient_privilege then null; end;
  assert public.registrar_versao_procedimentos_plano(eq,v1,'HML','01',pdf1,itens)=v1;
  assert public.consultar_procedimentos_plano(eq,componente,'M')='[]'::jsonb;
  assert public.listar_versoes_procedimentos_plano(eq) @> jsonb_build_array(
    jsonb_build_object('id',v1,'estado','em_revisao'));
  assert public.ativar_versao_procedimentos_plano(eq,v1)=v1;
  assert public.ativar_versao_procedimentos_plano(eq,v1)=v1;
  procedimento_1 := (public.procedimentos_plano_na_data(eq,componente,'M',dia)->0->>'id')::uuid;
  assert procedimento_1 is not null;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  begin
    perform public.registrar_rotina_plano_dinamico(eq,lancamento,componente,'M','inspecao',dia,1);
    raise exception 'A rotina omitiu o procedimento aplicável';
  exception when invalid_parameter_value then null; end;
  assert public.registrar_rotina_com_procedimento(eq,lancamento,componente,'M','inspecao',dia,1,
    procedimento_1,null,null,null)=lancamento;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
  assert public.registrar_versao_procedimentos_plano(eq,v2,'HML','02',pdf2,itens)=v2;
  assert public.consultar_procedimentos_plano(eq,componente,'M')->0->>'revisao'='01';
  assert public.ativar_versao_procedimentos_plano(eq,v2)=v2;
  assert public.listar_versoes_procedimentos_plano(eq) @> jsonb_build_array(
    jsonb_build_object('id',v1,'estado','substituida'));

  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  assert public.consultar_procedimentos_plano(eq,componente,'M')->0->>'revisao'='02';
  procedimento_2 := (public.procedimentos_plano_na_data(eq,componente,'M',dia)->0->>'id')::uuid;
  assert procedimento_2 is distinct from procedimento_1;
  assert public.registrar_rotina_com_procedimento(eq,lancamento,componente,'M','inspecao',dia,1,
    procedimento_1,null,null,null)=lancamento;
  begin
    perform public.registrar_rotina_com_procedimento(eq,lancamento,componente,'M','inspecao',dia,1,
      procedimento_2,null,null,null);
    raise exception 'O reenvio alterou a versão histórica';
  exception when unique_violation then null; end;
  begin
    perform public.registrar_rotina_com_procedimento(eq,gen_random_uuid(),componente,'M','inspecao',dia,1,
      procedimento_1,null,null,null);
    raise exception 'Nova rotina vinculou revisão substituída';
  exception when invalid_parameter_value then null; end;
  assert public.consultar_procedimentos_plano(eq,componente,'T')='[]'::jsonb;
  begin
    perform public.ativar_versao_procedimentos_plano(eq,v1);
    raise exception 'Operador ativou versão';
  exception when insufficient_privilege then null; end;
  begin
    perform public.consultar_procedimentos_plano(outra,alheio,'M');
    raise exception 'Operador consultou outra equipagem';
  exception when insufficient_privilege then null; end;

  begin
    perform public.registrar_intervencao_plano_dinamico(eq,intervencao,componente,'M',dia,10,procedimento_2,
      null,null,null,7,4,0,false,null,null,null);
    raise exception 'Resultados superiores à quantidade submetida foram aceitos';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.registrar_intervencao_plano_dinamico(eq,intervencao,componente,'M',dia,10,procedimento_2,
      null,null,null,5,4,1,false,null,null,null);
    raise exception 'Indicação sem evidência foi aceita';
  exception when invalid_parameter_value then null; end;
  assert public.registrar_intervencao_plano_dinamico(eq,intervencao,componente,'M',dia,10,procedimento_2,
    null,null,null,5,5,0,false,null,null,null)=intervencao;
  assert public.listar_rotinas_corrigiveis_plano(eq,extract(year from dia)::int)
    @> jsonb_build_array(jsonb_build_object('id',intervencao,'revisao','02','recuperadas',5));
  begin
    perform public.registrar_rotina_com_procedimento(eq,correcao,componente,'M','intervencao',dia,8,
      procedimento_2,null,intervencao,'Correção fictícia');
    set constraints gestao.validar_resultado_correcao_plano immediate;
    raise exception 'Correção descartou resultados';
  exception when invalid_parameter_value then null; end;
  assert public.registrar_intervencao_plano_dinamico(eq,correcao,componente,'M',dia,8,procedimento_2,
    null,intervencao,'Correção fictícia',4,4,0,false,null,null,null)=correcao;
  set constraints gestao.validar_resultado_correcao_plano immediate;

  reset role;
  assert (select recuperadas=5 from gestao.resultados_rotina_plano_dinamico where lancamento_id=intervencao);
  assert (select recuperadas=4 from gestao.resultados_rotina_plano_dinamico where lancamento_id=correcao);
  assert (select procedimento_id=procedimento_2 from gestao.procedimentos_usados_plano_dinamico where lancamento_id=correcao);
  assert (select procedimento_id=procedimento_1 from gestao.procedimentos_usados_plano_dinamico where lancamento_id=lancamento);
  assert (select count(*) from gestao.anexos_acervo where registro_id in (pdf1,pdf2))=2;
  assert (select count(*) from gestao.ativacoes_documentais_plano_dinamico where versao_id in (v1,v2))=2;
end;
$$;
rollback;
