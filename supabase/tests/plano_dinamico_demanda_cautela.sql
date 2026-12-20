begin;
do $$
declare
  eq uuid;
  material uuid := gen_random_uuid();
  material_historico uuid := gen_random_uuid();
  militar uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  visitante uuid := gen_random_uuid();
  separacao uuid := gen_random_uuid();
  liberacao uuid := gen_random_uuid();
  cautela uuid := gen_random_uuid();
  rotina uuid := gen_random_uuid();
  itens jsonb;
  data_historica date := date '2025-01-15';
begin
  select id into strict eq from gestao.equipagens where codigo='bailey';
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[admin,operador,visitante]) id;
  insert into gestao.militares(id,graduacao,nome_completo,nome_guerra,numero)
    values(militar,'Cb','Responsável fictício','HML','HMD-01');
  insert into gestao.perfis(usuario_id,militar_id) values(admin,militar),(operador,null),(visitante,null);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel) values(eq,admin,'administrador'),(eq,operador,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome) values(material,eq,'HML-'||material,'Peça fictícia'),
    (material_historico,eq,'HML-'||material_historico,'Peça fictícia para histórico');
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator,registrado_em)
    values(material,0,100,'inicial','HML inicial','HML',admin,'2025-01-01 12:00:00-03'),
          (material_historico,0,300,'inicial','HML inicial','HML',admin,'2025-01-01 12:00:00-03'),
          (material_historico,300,340,'incorporacao','HML incorporação','HML',admin,'2025-02-01 12:00:00-03');
  insert into gestao.movimentos_material(material_id,origem,destino,quantidade,justificativa,ator)
    values(material,'externo','apto_livre',100,'HML',admin);
  itens := jsonb_build_array(jsonb_build_object('material_id',material,'quantidade',80));

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',visitante)::text,true);
  begin
    perform public.movimentar_demanda_apta_plano(eq,separacao,material,'T','separar',30,'HML');
    raise exception 'Visitante movimentou o estoque';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  assert public.movimentar_demanda_apta_plano(eq,separacao,material,'T','separar',30,'HML')=separacao;
  assert public.movimentar_demanda_apta_plano(eq,separacao,material,'T','separar',30,'HML')=separacao;
  assert public.consultar_demanda_apta_plano(eq) @> jsonb_build_array(jsonb_build_object('id',material,'livre',70,'T',30));
  begin
    perform public.movimentar_demanda_apta_plano(eq,liberacao,material,'S','liberar',1,'HML');
    raise exception 'Liberação abateu outra periodicidade';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
  begin
    perform public.emitir_cautela(eq,cautela,militar,militar,'HML','HML',itens);
    raise exception 'Cautela consumiu peça separada';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  assert public.movimentar_demanda_apta_plano(eq,liberacao,material,'T','liberar',10,'HML')=liberacao;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
  assert public.emitir_cautela(eq,cautela,militar,militar,'HML','HML',itens)=cautela;
  assert public.consultar_demanda_apta_plano(eq) @> jsonb_build_array(jsonb_build_object('id',material,'livre',0,'T',20));
  reset role;
  assert (select inventario_fisico=100 and carga_oficial=100 from gestao.saldos_material where material_id=material);
  assert not exists(select 1 from gestao.lancamentos_plano_dinamico where material_id=material);

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  begin
    perform public.registrar_rotina_plano_dinamico(eq,rotina,material_historico,'M','inspecao',data_historica,301);
    raise exception 'Quantidade histórica de 301 aceita apesar da carga 300';
  exception when check_violation then null; end;
  assert public.registrar_rotina_plano_dinamico(eq,rotina,material_historico,'M','inspecao',data_historica,300)=rotina;
  assert public.registrar_rotina_plano_dinamico(eq,rotina,material_historico,'M','inspecao',data_historica,300)=rotina;
  assert public.registrar_rotina_plano_dinamico(eq,gen_random_uuid(),material_historico,'M','inspecao',data_historica,300) is not null;
end;
$$;
rollback;
