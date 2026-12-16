begin;
do $$
declare
  geral uuid;
  sessao uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  visitante uuid := gen_random_uuid();
  eq uuid := gen_random_uuid();
  outra uuid;
  material uuid := gen_random_uuid();
  grupo uuid := gen_random_uuid();
  identificador text := 'hml_'||replace(gen_random_uuid()::text,'-','');
begin
  select usuario_id into strict geral from gestao.administrador_geral;
  select id into strict outra from gestao.equipagens where codigo='bote';
  insert into auth.users(id,email,aud,role,is_anonymous)
  select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[admin,operador,visitante]) id;
  insert into gestao.perfis(usuario_id) values(admin),(operador),(visitante);
  insert into auth.sessions(id,user_id,created_at,updated_at)
    values(sessao,geral,now(),now());

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  assert public.salvar_equipagem(eq,identificador,'HML equipagem','preparacao')=eq;
  assert public.salvar_equipagem(eq,identificador,'HML equipagem revisada','operacional')=eq;
  perform public.consultar_auditoria_geral();
  assert not public.autorizar_instrumentos_piloto();
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',geral,'role','authenticated','session_id',sessao)::text,true);
  assert public.autorizar_instrumentos_piloto();
  begin
    perform public.consultar_material_carga(eq);
    raise exception 'Administração geral obteve acesso operacional automático';
  exception when insufficient_privilege then null;
  end;
  perform public.designar_administrador_equipagem(admin,eq);
  reset role;
  insert into gestao.permissoes(equipagem_id,usuario_id,papel) values(eq,operador,'operador');

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.registrar_comprovante_material(eq,'HML-01',encode(convert_to('%PDF-1.4 HML-01','UTF8'),'base64'));
  perform public.cadastrar_material(eq,material,'HML-M5','HML conferência',null,10,10,'HML-01','HML cadastro');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  assert public.salvar_grupo_material(eq,grupo,'HML Grupo',array[material])=grupo;
  assert public.salvar_grupo_material(eq,grupo,'HML Grupo atualizado',array[material,material])=grupo;
  begin
    perform public.salvar_equipagem(eq,identificador,'HML Escalonamento','operacional');
    raise exception 'Administração de equipagem obteve acesso global';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador,'role','authenticated')::text,true);
  assert public.listar_grupos_material(eq,grupo)->0->>'nome'='HML Grupo atualizado';
  assert jsonb_array_length(public.listar_grupos_material(eq,grupo)->0->'materiais')=1;
  begin
    perform public.listar_grupos_material(outra,grupo);
    raise exception 'Operador acessou outra equipagem';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.salvar_grupo_material(eq,grupo,'HML Não autorizado',array[material]);
    raise exception 'Operador alterou grupo';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',visitante,'role','authenticated')::text,true);
  begin
    perform public.listar_grupos_material(eq,grupo);
    raise exception 'Visitante autenticado consultou grupo protegido';
  exception when insufficient_privilege then null;
  end;

  reset role;
  delete from gestao.permissoes where usuario_id=operador and equipagem_id=eq;
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador,'role','authenticated')::text,true);
  begin
    perform public.listar_grupos_material(eq,grupo);
    raise exception 'Operador com acesso revogado continuou a consultar grupo';
  exception when insufficient_privilege then null;
  end;
  reset role;
  update auth.sessions set not_after=now()-interval '1 minute' where id=sessao;
  set local role authenticated;
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub',geral,'role','authenticated','session_id',sessao)::text,true);
  assert not public.autorizar_instrumentos_piloto();
  reset role;
  assert not has_function_privilege('anon','public.listar_grupos_material(uuid,uuid)','EXECUTE');
end;
$$;
rollback;
