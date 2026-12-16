begin;
do $$
declare
  administrador uuid;
  geral uuid;
  eq uuid := gen_random_uuid();
  item uuid;
  conf uuid := gen_random_uuid();
  codigo text := 'HML-'||upper(gen_random_uuid()::text);
  lote jsonb;
  saldo jsonb;
begin
  administrador := gen_random_uuid();
  select usuario_id into strict geral from gestao.administrador_geral;
  insert into gestao.equipagens(id,codigo,nome,estado)
  values(eq,'hml-'||eq,'Equipagem fictícia HML','preparacao');
  insert into auth.users(id,email,aud,role,is_anonymous)
    values(administrador,'cep-hml-'||administrador||'@example.invalid','authenticated','authenticated',false);
  insert into gestao.perfis(usuario_id) values(administrador);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel) values(eq,administrador,'administrador');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',administrador,'role','authenticated')::text,true);
  lote:=jsonb_build_array(jsonb_build_object('codigo',codigo,'nome','HML origem documental','carga',10,'modelo','M2'));
  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.registrar_comprovante_material(eq,'HML carga 2026',encode(convert_to('%PDF-1.4 HML carga 2026','UTF8'),'base64'));
  assert public.lancar_carga_presumida(eq,'HML carga 2026',lote)=1;
  assert public.lancar_carga_presumida(eq,'HML carga 2026',lote)=1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',administrador,'role','authenticated')::text,true);
  select m into strict saldo from jsonb_array_elements(public.consultar_material_carga(eq)->'materiais') m
    where m->>'codigo'=codigo;
  assert saldo->>'saldo_inicial_presumido'='true' and saldo->>'apto'='10' and saldo->>'carga'='10';
  assert saldo->'ultima_conferencia'='null'::jsonb;
  item:=(saldo->>'id')::uuid;

  perform public.registrar_preventiva(eq,gen_random_uuid(),'ocorrencia',item,null,null,null,3,'HML material alterado');
  assert public.saldos_por_condicao(eq)->(item::text)->>'apto_livre'='7';
  assert public.saldos_por_condicao(eq)->(item::text)->>'avaliacao'='3';
  perform public.registrar_conferencia_fisica(eq,conf,'parcial',
    jsonb_build_array(jsonb_build_object('material_id',item,'contada',9)));
  select m into strict saldo from jsonb_array_elements(public.consultar_material_carga(eq)->'materiais') m
    where m->>'codigo'=codigo;
  assert saldo->>'saldo_inicial_presumido'='true' and saldo->>'ultima_conferencia' is not null;
  assert saldo->>'carga'='10' and saldo->>'apto'='7';

  reset role;
  assert (select count(*) from gestao.movimentos_material where material_id=item and presumido)=1;
end;
$$;
rollback;
