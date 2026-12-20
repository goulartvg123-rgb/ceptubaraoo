begin;
do $$
declare
  eq uuid := gen_random_uuid();
  outra uuid;
  militar uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  visitante uuid := gen_random_uuid();
  material uuid;
  cautela uuid;
  item uuid;
  retorno uuid;
  lote uuid;
  inspecao uuid;
  dia date := (now() at time zone 'America/Sao_Paulo')::date;
  ano integer := extract(year from dia);
  calendario jsonb;
  adicional integer;
  executado integer;
  foto text := 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1kAAAAASUVORK5CYII=';
begin
  insert into gestao.equipagens(id,codigo,nome,prefixo_cautela) values(eq,'hml-'||eq,'Equipagem fictícia','HMR');
  select id into strict outra from gestao.equipagens where codigo='portada_leve';
  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,id||'@example.invalid','authenticated','authenticated',false from unnest(array[admin,visitante]) id;
  insert into gestao.militares(id,graduacao,nome_completo,nome_guerra,numero) values(militar,'Cb','Pessoa fictícia','Teste','HMR-01');
  insert into gestao.perfis(usuario_id,militar_id) values(admin,militar),(visitante,null);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel) values(eq,admin,'administrador');

  for executado,adicional in select * from (values (150,30),(300,80)) caso loop
    material := gen_random_uuid(); cautela := gen_random_uuid(); retorno := gen_random_uuid(); inspecao := gen_random_uuid();
    insert into gestao.materiais(id,equipagem_id,codigo,nome) values(material,eq,'HML-'||material,'Peça fictícia');
    insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
      values(material,0,300,'inicial','HML carga','HML',admin);
    insert into gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio,meta)
      values(material,'M',ano,300);
    insert into gestao.movimentos_material(material_id,origem,destino,quantidade,justificativa,ator)
      values(material,'externo','apto_livre',300,'HML',admin);
    set local role authenticated;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
    perform public.registrar_rotina_plano_dinamico(eq,gen_random_uuid(),material,'M','inspecao',dia,executado);
    assert public.emitir_cautela(eq,cautela,militar,militar,'HML','HML',
      jsonb_build_array(jsonb_build_object('material_id',material,'quantidade',80)))=cautela;
    select (p->>'id')::uuid into strict item from jsonb_array_elements(public.preparar_cautelas(eq)->'pendencias') p
      where p->>'cautela'=cautela::text;
    assert public.registrar_devolucao_item(eq,retorno,item,80,'pendente_inspecao',null)=retorno;
    assert public.registrar_devolucao_item(eq,retorno,item,80,'pendente_inspecao',null)=retorno;
    select (p->>'id')::uuid into strict lote from jsonb_array_elements(public.consultar_retornos_para_inspecao(eq)) p
      where p->>'codigo'='HML-'||material;
    assert public.saldos_por_condicao(eq)->material::text->>'apto_livre'='220';
    assert public.saldos_por_condicao(eq)->material::text->>'retorno_separado'='80';
    begin
      perform public.inspecionar_retorno_plano(eq,inspecao,lote,65,10,0,0,5,81,'HML','image/png',foto);
      raise exception 'Aceitou cobertura adicional acima do lote';
    exception when invalid_parameter_value then null; end;
    begin
      perform public.inspecionar_retorno_plano(eq,inspecao,lote,65,10,0,0,5,adicional,'HML',null,null);
      raise exception 'Aceitou alteração impeditiva sem foto';
    exception when invalid_parameter_value then null; end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',visitante)::text,true);
    begin
      perform public.inspecionar_retorno_plano(eq,inspecao,lote,65,10,0,0,5,adicional,'HML','image/png',foto);
      raise exception 'Visitante inspecionou lote';
    exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',admin)::text,true);
    assert public.inspecionar_retorno_plano(eq,inspecao,lote,65,10,0,0,5,adicional,'HML','image/png',foto)=inspecao;
    assert public.inspecionar_retorno_plano(eq,inspecao,lote,65,10,0,0,5,adicional,'HML','image/png',foto)=inspecao;
    begin
      perform public.inspecionar_retorno_plano(eq,gen_random_uuid(),lote,65,10,0,0,5,adicional,'HML','image/png',foto);
      raise exception 'Dupla inspeção do lote';
    exception when unique_violation then null; end;
    assert public.saldos_por_condicao(eq)->material::text->>'apto_livre'='285';
    assert public.saldos_por_condicao(eq)->material::text->>'apto_separado'='10';
    assert public.saldos_por_condicao(eq)->material::text->>'retorno_separado'='0';
    assert public.saldos_por_condicao(eq)->material::text->>'avaliacao'='5';
    calendario := public.consultar_calendario_plano_dinamico(eq,ano,'M');
    assert calendario->'componentes' @> jsonb_build_array(jsonb_build_object('id',material,'meta',300+adicional,
      'ajustes',jsonb_build_array(jsonb_build_object('data',dia,'variacao',adicional))));
    assert (select sum((x->>'quantidade')::integer) from jsonb_array_elements(calendario->'lancamentos') x
      where x->>'componente'=material::text)=executado;
    reset role;
    assert (select carga_oficial=300 and inventario_fisico=300 from gestao.saldos_material where material_id=material);
    assert exists(select 1 from gestao.ocorrencias_manutencao where item_devolucao_id=lote and quantidade=5);
  end loop;
end;
$$;
rollback;
