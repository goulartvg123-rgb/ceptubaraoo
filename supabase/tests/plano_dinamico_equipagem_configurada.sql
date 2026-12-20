begin;
do $$
declare
  equipagem uuid := gen_random_uuid();
  componente uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  visitante uuid := gen_random_uuid();
  lancamento uuid := gen_random_uuid();
  dia date := date '2026-12-05';
begin
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[operador,visitante]) id;
  insert into gestao.perfis(usuario_id) values(operador),(visitante);
  insert into gestao.equipagens(id,codigo,nome,estado)
    values(equipagem,'hml-terceira-equipagem','Terceira equipagem de ensaio','preparacao');
  insert into gestao.materiais(id,equipagem_id,codigo,nome)
    values(componente,equipagem,'HML-PDM','Componente de ensaio');
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(equipagem,operador,'operador');
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator,registrado_em)
    values(componente,0,300,'inicial','HML carga inicial','HML',operador,
      dia::timestamp at time zone 'America/Sao_Paulo');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  assert public.registrar_rotina_plano_dinamico(equipagem,lancamento,componente,'M','inspecao',dia,1)=lancamento;
  assert public.registrar_rotina_plano_dinamico(equipagem,lancamento,componente,'M','inspecao',dia,1)=lancamento;
  assert jsonb_array_length(
    public.consultar_calendario_plano_dinamico(equipagem,2026,'M')->'lancamentos')=1;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',visitante)::text,true);
  begin
    perform public.registrar_rotina_plano_dinamico(equipagem,gen_random_uuid(),componente,'M','inspecao',dia,1);
    raise exception 'Usuário sem escopo conseguiu registrar rotina';
  exception when insufficient_privilege then null; end;
  begin
    perform public.consultar_calendario_plano_dinamico(equipagem,2026,'M');
    raise exception 'Usuário sem escopo conseguiu consultar calendário';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
