begin;
do $$
declare
  ano integer := extract(year from now() at time zone 'America/Sao_Paulo');
  eq uuid := gen_random_uuid();
  outra uuid := gen_random_uuid();
  componente uuid := gen_random_uuid();
  alheio uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  resposta jsonb;
begin
  insert into gestao.equipagens(id,codigo,nome)
    values(eq,'hml-'||eq,'Equipagem fictícia'),(outra,'hml-'||outra,'Outra equipagem fictícia');
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,'hml-'||id||'@example.invalid','authenticated','authenticated',false from unnest(array[admin,operador]) id;
  insert into gestao.perfis(usuario_id) values(admin),(operador);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(eq,admin,'administrador'),(eq,operador,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome)
    values(componente,eq,'HML','Componente fictício'),(alheio,outra,'HML','Outro componente fictício');
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,
      documento,justificativa,ator,registrado_em)
    values(componente,0,300,'inicial','HML','HML',admin,make_date(ano-1,12,1));
  insert into gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio,meta,mes_inicio)
    values(componente,'M',ano-1,300,12),(alheio,'M',ano-1,100,12);

  assert not has_function_privilege('anon','public.arquivar_exercicio_plano_dinamico(uuid,integer)','execute');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  begin
    perform public.arquivar_exercicio_plano_dinamico(eq,ano-1);
    raise exception 'Operador pôde arquivar';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
  begin
    perform public.arquivar_exercicio_plano_dinamico(outra,ano-1);
    raise exception 'Administrador pôde arquivar outra equipagem';
  exception when insufficient_privilege then null; end;
  begin
    perform public.arquivar_exercicio_plano_dinamico(eq,ano);
    raise exception 'Exercício em curso pôde ser arquivado';
  exception when invalid_parameter_value then null; end;
  resposta := public.arquivar_exercicio_plano_dinamico(eq,ano-1);
  assert resposta='{"metasArquivadas":1,"metasIniciadas":1}'::jsonb;
  assert public.arquivar_exercicio_plano_dinamico(eq,ano-1)='{"metasArquivadas":0,"metasIniciadas":0}'::jsonb;
  reset role;

  assert (select arquivado_em is not null and executado_no_fechamento=0 and deficit_no_fechamento=300
    from gestao.metas_anuais_plano_dinamico where material_id=componente and exercicio=ano-1);
  assert (select meta=300 and mes_inicio=1 and arquivado_em is null
    from gestao.metas_anuais_plano_dinamico where material_id=componente and exercicio=ano);
  assert (select arquivado_em is null
    from gestao.metas_anuais_plano_dinamico where material_id=alheio and exercicio=ano-1);
  assert not exists (select 1 from gestao.lancamentos_plano_dinamico where material_id=componente);
  assert exists (select 1 from gestao.auditoria
    where ator=admin and tabela='metas_anuais_plano_dinamico' and depois->>'exercicio_arquivado'=(ano-1)::text);
end;
$$;
rollback;
