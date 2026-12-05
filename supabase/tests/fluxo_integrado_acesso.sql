-- Os registros HML são transacionais. Uma falha aborta a transação inteira.
begin;

do $$
declare
  administrador uuid := gen_random_uuid();
  solicitante uuid := gen_random_uuid();
  outro_administrador uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  pedido_a bigint;
  pedido_b bigint;
  contexto jsonb;
  geral uuid;
  material_a uuid := gen_random_uuid();
  material_a2 uuid := gen_random_uuid();
  material_b uuid := gen_random_uuid();
  conferencia uuid := gen_random_uuid();
  contagem jsonb;
begin
  select usuario_id into strict geral from gestao.administrador_geral;

  insert into auth.users (id, email, aud, role, is_anonymous)
  select id, 'cep-hml-' || id || '@example.invalid', 'authenticated', 'authenticated', false
  from unnest(array[administrador, solicitante, outro_administrador]) id;

  insert into gestao.equipagens (id, codigo, nome)
  values (a, 'hml_' || replace(a::text, '-', ''), 'HML equipagem A'),
         (b, 'hml_' || replace(b::text, '-', ''), 'HML equipagem B');

  insert into gestao.perfis (usuario_id) values (administrador), (outro_administrador);

  insert into gestao.materiais(id, equipagem_id, codigo, nome)
  values (material_a, a, 'HML-A1', 'HML material A1'),
         (material_a2, a, 'HML-A2', 'HML material A2'),
         (material_b, b, 'HML-B1', 'HML material B1');
  insert into gestao.material_carga(material_id, quantidade_anterior, quantidade_nova, tipo, documento, justificativa)
  select id, 0, 10, 'inicial', 'HML', 'HML fixture'
  from unnest(array[material_a, material_a2, material_b]) id;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', geral, 'role', 'authenticated')::text, true);
  assert (public.contexto_equipagens()->>'geral')::boolean, 'Administrador Geral ausente';
  perform public.alterar_permissao_equipagem(a, administrador, 'administrador');
  perform public.alterar_permissao_equipagem(b, outro_administrador, 'administrador');

  perform set_config('request.jwt.claims', jsonb_build_object('sub', solicitante, 'role', 'authenticated')::text, true);
  assert not (public.contexto_equipagens()->>'geral')::boolean, 'Solicitante recebeu privilégios gerais';
  pedido_a := public.solicitar_operador(a, 'HML: aprovação');
  assert pedido_a = public.solicitar_operador(a, 'HML: tentativa repetida'), 'Solicitação duplicada';
  pedido_b := public.solicitar_operador(b, 'HML: recusa');
  assert (select count(*) from public.minhas_solicitacoes() where id in (pedido_a, pedido_b)) = 2, 'Histórico incompleto';
  begin
    perform public.decidir_solicitacao_acesso(pedido_a, true);
    raise exception 'Solicitante decidiu o próprio pedido';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', administrador, 'role', 'authenticated')::text, true);
  assert exists (select 1 from public.listar_solicitacoes_administracao() where id = pedido_a), 'Pedido da própria equipagem invisível';
  assert not exists (select 1 from public.listar_solicitacoes_administracao() where id = pedido_b), 'Pedido de outra equipagem exposto';
  begin
    perform public.decidir_solicitacao_acesso(pedido_b, true);
    raise exception 'Administrador decidiu fora da sua equipagem';
  exception when insufficient_privilege then null;
  end;
  perform public.decidir_solicitacao_acesso(pedido_a, true);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', outro_administrador, 'role', 'authenticated')::text, true);
  perform public.decidir_solicitacao_acesso(pedido_b, false);

  perform set_config('request.jwt.claims', jsonb_build_object('sub', solicitante, 'role', 'authenticated')::text, true);
  contexto := public.contexto_equipagens();
  assert exists (select 1 from jsonb_array_elements(contexto->'equipagens') e where e->>'id' = a::text and e->>'papel' = 'operador'), 'Aprovação sem papel de operador';
  assert exists (select 1 from public.minhas_solicitacoes() where id = pedido_b and status = 'recusada'), 'Recusa não registrada';
  contexto := public.consultar_material_carga(a);
  assert jsonb_array_length(contexto->'materiais') = 2, 'Consulta autorizada falhou';
  assert (contexto->'materiais'->0->>'carga')::integer = 10, 'Carga oficial incorreta';

  contagem := jsonb_build_array(jsonb_build_object('material_id', material_a, 'contada', 8));
  begin
    perform public.registrar_conferencia_fisica(a, conferencia, 'total', contagem);
    raise exception 'Conferência total incompleta registrada';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.registrar_conferencia_fisica(a, conferencia, 'parcial',
      jsonb_build_array(jsonb_build_object('material_id', material_b, 'contada', 8)));
    raise exception 'Conferência incluiu material de outra equipagem';
  exception when invalid_parameter_value then null;
  end;
  assert public.registrar_conferencia_fisica(a, conferencia, 'parcial', contagem) = conferencia, 'Conferência não registrada';
  assert public.registrar_conferencia_fisica(a, conferencia, 'parcial', contagem) = conferencia, 'Reenvio não idempotente';
  assert exists (select 1 from public.detalhar_conferencia(a, conferencia)
    where contada = 8 and esperada = 10 and divergencia = -2), 'Divergência não registrada';
  assert (public.consultar_material_carga(a)->'materiais'->0->>'carga')::integer = 10, 'Conferência alterou carga oficial';
  begin
    perform public.detalhar_conferencia(b, conferencia);
    raise exception 'Detalhe de conferência acessível fora da equipagem';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.consultar_material_carga(b);
    raise exception 'Operador consultou uma equipagem sem autorização';
  exception when insufficient_privilege then null;
  end;

  reset role;
  assert (select count(*) from gestao.auditoria
    where tabela = 'solicitacoes_acesso' and acao = 'UPDATE' and (depois->>'id')::bigint in (pedido_a, pedido_b)) = 2,
    'Decisões sem auditoria';
  assert (select count(*) from gestao.auditoria where tabela = 'conferencias'
    and acao = 'INSERT' and depois->>'id' = conferencia::text) = 1, 'Conferência sem auditoria ou duplicada';
end;
$$;

rollback;
