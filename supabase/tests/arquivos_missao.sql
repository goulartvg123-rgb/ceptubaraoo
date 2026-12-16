begin;
do $$
declare
  eq uuid := gen_random_uuid();
  outra uuid := gen_random_uuid();
  missao uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  foto uuid;
  foto_base64 text := 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1kAAAAASUVORK5CYII=';
begin
  insert into gestao.equipagens(id,codigo,nome,estado)
  values (eq,'hml-'||eq,'HML Missão','preparacao'),(outra,'hml-'||outra,'HML Outra equipagem','preparacao');
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[admin,operador]) id;
  insert into gestao.perfis(usuario_id) values(admin),(operador);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(eq,admin,'administrador'),(eq,operador,'operador');
  assert not has_function_privilege('anon','public.consultar_arquivos_missao(uuid,uuid,uuid)','EXECUTE');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  assert public.registrar_acervo(eq,missao,'missao','HML missão','HML','HML teste',null)=missao;
  foto := public.registrar_arquivo_missao(eq,missao,'foto','campo.png','image/png',foto_base64);
  assert public.registrar_arquivo_missao(eq,missao,'foto','campo.png','image/png',foto_base64)=foto;
  begin
    perform public.registrar_arquivo_missao(eq,missao,'documento','campo.pdf','application/pdf',foto_base64);
    raise exception 'Conteúdo incompatível aceito';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador,'role','authenticated')::text,true);
  assert jsonb_array_length(public.consultar_arquivos_missao(eq,missao))=1;
  assert public.consultar_arquivos_missao(eq,missao,foto)->>'nome'='campo.png';
  begin
    perform public.consultar_arquivos_missao(outra,missao,foto);
    raise exception 'Conteúdo disponível fora da equipagem';
  exception when insufficient_privilege then null; end;
  begin
    perform public.registrar_arquivo_missao(eq,missao,'foto','outra.png','image/png',foto_base64);
    raise exception 'Operador conseguiu gravar';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
