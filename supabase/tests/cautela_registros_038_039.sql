begin;
do $$
declare
  b uuid;
  p uuid;
  administrador uuid:=gen_random_uuid();
  operador uuid:=gen_random_uuid();
  outro uuid:=gen_random_uuid();
  visitante uuid:=gen_random_uuid();
  ads uuid:=gen_random_uuid();
  ops uuid:=gen_random_uuid();
  ots uuid:=gen_random_uuid();
  mat uuid:=gen_random_uuid();
  primeira uuid:=gen_random_uuid();
  segunda uuid:=gen_random_uuid();
  recebedor jsonb:=jsonb_build_object('numero','39-004','graduacao','Sd','nome_guerra','Recepção');
  referencia text;
  doc jsonb;
  item uuid;
  itens jsonb;
  hoje date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
  select id into strict b from gestao.equipagens where codigo='bailey';
  select id into strict p from gestao.equipagens where codigo='portada_leve';
  assert gestao.proximo_numero_cautela(b,'2026-12-20 03:00:00+00')='BLY 201226 001';
  assert gestao.proximo_numero_cautela(b,'2026-12-20 04:00:00+00')='BLY 201226 002';
  assert gestao.proximo_numero_cautela(p,'2026-12-20 04:00:00+00')='PTL 201226 001';
  assert gestao.proximo_numero_cautela(b,'2026-12-21 04:00:00+00')='BLY 211226 003';
  assert gestao.proximo_numero_cautela(b,'2027-01-01 02:59:59+00')='BLY 311226 004';
  assert gestao.proximo_numero_cautela(b,'2027-01-01 03:00:00+00')='BLY 010127 001';
  update gestao.sequencias_cautela set ultimo=999 where equipagem_id=b and exercicio=2027;
  assert gestao.proximo_numero_cautela(b,'2027-01-05 04:00:00+00')='BLY 050127 1000';
  delete from gestao.sequencias_cautela where equipagem_id in (b,p);

  insert into auth.users(id,email,aud,role,is_anonymous)
    select id,id||'@example.invalid','authenticated','authenticated',false
    from unnest(array[administrador,operador,outro,visitante]) id;
  insert into gestao.militares(id,graduacao,nome_completo,nome_guerra,numero) values
    (ads,'Sgt','Administrador fictício','Autoriza','39-001'),
    (ops,'Cb','Operador fictício','Entrega','39-002'),
    (ots,'Sd','Operador de retorno','Retorno','39-003');
  insert into gestao.perfis(usuario_id,militar_id) values(administrador,ads),(operador,ops),(outro,ots),(visitante,null);
  update gestao.permissoes set papel='operador' where equipagem_id=b and papel='administrador';
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
    values(b,administrador,'administrador'),(b,operador,'operador'),(b,outro,'operador'),(b,visitante,'operador');
  insert into gestao.materiais(id,equipagem_id,codigo,nome) values(mat,b,'HML-'||mat,'Material fictício');
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
    values(mat,0,30,'inicial','HML','HML',administrador);
  insert into gestao.movimentos_material(material_id,origem,destino,quantidade,justificativa,ator)
    values(mat,'externo','apto_livre',30,'HML',administrador);
  itens:=jsonb_build_array(jsonb_build_object('material_id',mat,'quantidade',10));

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',visitante)::text,true);
  begin
    perform public.emitir_cautela_com_participantes(b,primeira,recebedor,null,'HML','HML',itens,'Pátio','Seção',hoje,null);
    raise exception 'Aceitou operador sem vínculo';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador)::text,true);
  assert public.emitir_cautela_com_participantes(b,primeira,recebedor,null,'HML','HML',itens,'Pátio','Seção',hoje,null)=primeira;
  assert public.emitir_cautela_com_participantes(b,primeira,recebedor,null,'HML','HML',itens,'Pátio','Seção',hoje,null)=primeira;
  assert public.emitir_cautela_com_participantes(b,segunda,recebedor,null,'HML','HML',itens,'Pátio','Seção',hoje,null)=segunda;
  doc:=public.documento_cautela(b,primeira);
  referencia:='BLY '||to_char(hoje,'DDMMYY')||' 001';
  assert doc->>'documento'=referencia;
  assert public.documento_cautela(b,segunda)->>'documento'='BLY '||to_char(hoje,'DDMMYY')||' 002';
  assert doc->'participantes'->'entregador'->>'graduacao'='Cb';
  assert doc->'participantes'->'autorizador'->>'id'=ads::text;
  assert doc->'itens'->0->>'carga'='30';
  begin
    perform public.documento_cautela(p,primeira);
    raise exception 'Aceitou consulta do QR em outra equipagem';
  exception when insufficient_privilege then null; end;
  item:=(doc->'pendencias'->0->>'id')::uuid;
  perform public.registrar_devolucao_item(b,gen_random_uuid(),item,2,'pendente_inspecao',null);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outro)::text,true);
  perform public.registrar_devolucao_item(b,gen_random_uuid(),item,3,'pendente_inspecao',null);
  reset role;
  update gestao.militares set graduacao='Sgt' where id=ops;
  set local role authenticated;
  doc:=public.documento_cautela(b,primeira);
  assert doc->>'documento'=referencia;
  assert doc->'itens'->0->>'pendente'='5';
  assert doc->'participantes'->'entregador'->>'graduacao'='Cb';
  assert jsonb_array_length(doc->'devolucoes')=2;
  assert doc->'devolucoes' @> jsonb_build_array(jsonb_build_object('conferente',jsonb_build_object('id',ops,'graduacao','Cb')));
  assert doc->'devolucoes' @> jsonb_build_array(jsonb_build_object('conferente',jsonb_build_object('id',ots,'graduacao','Sd')));
end;
$$;
rollback;
