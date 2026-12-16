begin;
do $$
declare
  eq uuid;
  componente uuid := gen_random_uuid();
  outra uuid;
  oper uuid := gen_random_uuid();
  colega uuid := gen_random_uuid();
  adm uuid := gen_random_uuid();
  visitante uuid := gen_random_uuid();
  original uuid := gen_random_uuid();
  revisao uuid := gen_random_uuid();
  final uuid := gen_random_uuid();
  execucao date := date '2024-12-25';
begin
  select id into strict eq from gestao.equipagens where codigo='bailey';
  select id into strict outra from gestao.equipagens where codigo='portada_leve';
  -- Preserva a eventual designação administrativa existente usando somente o rollback.
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[oper,colega,adm,visitante]) id;
  insert into gestao.perfis(usuario_id) values(oper),(colega),(adm),(visitante);
  update gestao.permissoes set papel='operador' where equipagem_id=eq and papel='administrador';
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(eq,oper,'operador'),(eq,colega,'operador'),(eq,adm,'administrador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome)
    values(componente,eq,'HML-PDM-'||componente,'Componente fictício PDM');
  assert not has_function_privilege('anon','public.registrar_rotina_plano_dinamico(uuid,uuid,uuid,text,text,date,integer,text,uuid,text)','execute');

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',visitante)::text,true);
  begin
    perform public.registrar_rotina_plano_dinamico(eq,original,componente,'M','inspecao',execucao,50);
    raise exception 'Visitante conseguiu gravar';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',oper)::text,true);
  assert public.registrar_rotina_plano_dinamico(eq,original,componente,'M','inspecao',execucao,50)=original;
  assert public.registrar_rotina_plano_dinamico(eq,original,componente,'M','inspecao',execucao,50)=original;
  begin
    perform public.registrar_rotina_plano_dinamico(outra,gen_random_uuid(),componente,'M','inspecao',execucao,1);
    raise exception 'Operador gravou em outra equipagem';
  exception when insufficient_privilege then null; end;
  begin
    perform public.registrar_rotina_plano_dinamico(eq,original,componente,'M','inspecao',execucao,49);
    raise exception 'Reenvio divergente foi aceito';
  exception when unique_violation then null; end;
  begin
    perform public.registrar_rotina_plano_dinamico(eq,revisao,componente,'M','inspecao',execucao,15,p_anterior=>original);
    raise exception 'Correção sem justificativa foi aceita';
  exception when invalid_parameter_value then null; end;
  assert public.registrar_rotina_plano_dinamico(eq,revisao,componente,'M','inspecao',execucao,15,
    p_anterior=>original,p_justificativa=>'Correção fictícia')=revisao;
  begin
    perform public.registrar_rotina_plano_dinamico(eq,final,componente,'M','inspecao',execucao,16,
      p_anterior=>original,p_justificativa=>'Revisão concorrente');
    raise exception 'Uma segunda revisão do mesmo registro foi aceita';
  exception when unique_violation then null; end;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',colega)::text,true);
  begin
    perform public.registrar_rotina_plano_dinamico(eq,final,componente,'M','inspecao',execucao,16,
      p_anterior=>revisao,p_justificativa=>'Revisão sem autorização');
    raise exception 'Operador corrigiu lançamento de outro';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',adm)::text,true);
  assert public.registrar_rotina_plano_dinamico(eq,final,componente,'M','inspecao',execucao,16,
    p_anterior=>revisao,p_justificativa=>'Revisão administrativa')=final;

  reset role;
  assert (select count(*) from gestao.lancamentos_plano_dinamico where material_id=componente)=3;
  assert (select quantidade=50 and autor=oper from gestao.lancamentos_plano_dinamico where id=original);
  assert (select quantidade=15 and anterior_id=original from gestao.lancamentos_plano_dinamico where id=revisao);
  assert (select quantidade=16 and autor=adm from gestao.lancamentos_plano_dinamico where id=final);
end;
$$;
rollback;
