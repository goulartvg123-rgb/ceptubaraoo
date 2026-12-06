-- Todo registro fictício usa HML. O lote é revertido inclusive em caso de falha.
begin;
do $$
declare
  geral uuid;
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  id_militar uuid := gen_random_uuid();
  eq uuid;
  outra uuid;
  material uuid := gen_random_uuid();
  incorporacao uuid := gen_random_uuid();
  cautela uuid := gen_random_uuid();
  documento jsonb;
  item_cautela uuid;
  perda uuid := gen_random_uuid();
  preventiva jsonb;
  material2 uuid := gen_random_uuid();
  acervo uuid := gen_random_uuid();
  saldos jsonb;
begin
  assert not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and prosecdef);
  select usuario_id into strict geral from gestao.administrador_geral;
  select id into strict eq from gestao.equipagens where codigo='bailey';
  select id into strict outra from gestao.equipagens where codigo='bote';
  insert into auth.users(id,email,aud,role,is_anonymous)
  select id,'cep-hml-'||id||'@example.invalid','authenticated','authenticated',false
  from unnest(array[admin,operador]) id;
  insert into gestao.perfis(usuario_id) values(admin),(operador);
  insert into gestao.permissoes(equipagem_id,usuario_id,papel)
  values(eq,admin,'administrador'),(eq,operador,'operador');

  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador,'role','authenticated')::text,true);
  assert not public.meu_acesso_administrativo();
  assert not exists(select 1 from public.listar_usuarios_administracao());
  begin
    perform public.designar_administrador_equipagem(operador,outra);
    raise exception 'Operador alterou permissões';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cadastrar_material(eq,material,'HML-M2','HML material',null,10,8,'HML-1','HML cadastro');
    raise exception 'Operador alterou carga';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.listar_militares();
    raise exception 'Operador consultou cadastro central';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated','is_anonymous',true)::text,true);
  assert not public.meu_acesso_administrativo();
  assert not exists(select 1 from public.listar_usuarios_administracao());

  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  assert public.meu_acesso_administrativo();
  assert public.salvar_militar(id_militar,'HML','HML Cadastro Original','HML',null,null,true)=id_militar;
  perform public.vincular_militar(id_militar,admin);

  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  begin
    perform public.cadastrar_material(outra,material,'HML-M2','HML material',null,10,8,'HML-1','HML cadastro');
    raise exception 'Administrador gravou fora do escopo';
  exception when insufficient_privilege then null;
  end;
  assert public.cadastrar_material(eq,material,'HML-M2','HML material',null,10,8,'HML-1','HML cadastro')=material;
  assert public.cadastrar_material(eq,material,'HML-M2','HML material',null,10,8,'HML-1','HML cadastro')=material;
  perform public.lancar_material(eq,material,incorporacao,'incorporacao',3,'HML-2','HML registro');
  perform public.lancar_material(eq,material,incorporacao,'incorporacao',3,'HML-2','HML registro');
  perform public.lancar_material(eq,material,gen_random_uuid(),'descarga',1,'HML-3','HML registro');
  perform public.lancar_material(eq,material,gen_random_uuid(),'retificacao',11,'HML-4','HML registro');
  perform public.lancar_material(eq,material,gen_random_uuid(),'ajuste_entrada',2,'HML-5','HML registro');
  perform public.lancar_material(eq,material,gen_random_uuid(),'ajuste_saida',1,'HML-6','HML registro');
  begin
    perform public.lancar_material(eq,material,gen_random_uuid(),'ajuste_saida',100,'HML-7','HML saldo insuficiente');
    raise exception 'Saldo negativo aceito';
  exception when check_violation then null;
  end;
  perform public.emitir_cautela(eq,cautela,id_militar,id_militar,'HML cautela','HML-8',
    jsonb_build_array(jsonb_build_object('material_id',material,'quantidade',2)));
  saldos := public.consultar_material_carga(eq);
  assert exists(select 1 from jsonb_array_elements(saldos->'materiais') m
    where m->>'id'=material::text and m->>'carga'='11' and m->>'fisico'='9' and m->>'apto'='7');
  assert saldos->'condicoes'->(material::text)->>'cautelado'='2';
  documento := public.documento_cautela(eq,cautela);
  assert documento->'participantes'->'autorizador'->>'nome_completo'='HML Cadastro Original';
  item_cautela := (public.preparar_cautelas(eq)->'pendencias'->0->>'id')::uuid;
  perform public.registrar_perda_documentada(eq,perda,item_cautela,1,'HML-DIEX','JVBERi0xLjQK','HML teste');
  perform public.registrar_perda_documentada(eq,perda,item_cautela,1,'HML-DIEX','JVBERi0xLjQK','HML teste');
  assert public.saldos_por_condicao(eq)->(material::text)->>'perdido'='1';
  assert public.baixar_diex(eq,perda)='JVBERi0xLjQK';
  assert exists(select 1 from public.consultar_perdas_cautela(eq,cautela) where id=perda and tem_anexo);
  begin
    perform public.baixar_diex(outra,perda);
    raise exception 'DIEx acessível fora da equipagem';
  exception when insufficient_privilege then null;
  end;
  assert public.documento_cautela(eq,cautela)->'itens'->0->>'pendente'='1';

  perform public.cadastrar_material(eq,material2,'HML-OUTRO','HML outro',null,5,4,'HML-9','HML teste');
  perform public.registrar_preventiva(eq,gen_random_uuid(),'meta',material,'2026-11-01',null,null,2,null);
  perform public.registrar_preventiva(eq,gen_random_uuid(),'meta',material2,'2026-11-01',null,null,2,null);
  perform public.registrar_preventiva(eq,gen_random_uuid(),'execucao',material,'2026-11-30',null,'M',5,'HML execução');
  perform public.registrar_preventiva(eq,gen_random_uuid(),'bloqueio',null,'2026-12-07','2026-12-07',null,null,'HML bloqueio');
  begin
    perform public.registrar_preventiva(eq,gen_random_uuid(),'agenda',material,'2026-12-07',null,'T',null,'HML bloqueado');
    raise exception 'Data bloqueada aceita';
  exception when check_violation then null;
  end;
  perform public.registrar_preventiva(eq,gen_random_uuid(),'agenda',material,'2026-12-08',null,'T',null,'HML referência existente');
  perform public.registrar_preventiva(eq,gen_random_uuid(),'ocorrencia',material,null,null,null,1,'HML avaria');
  preventiva := public.consultar_preventiva(eq,2026);
  assert exists(select 1 from jsonb_array_elements(preventiva->'metas') m
    where m->>'codigo'='HML-M2' and m->>'realizado'='5' and m->>'cumprido'='2');
  assert exists(select 1 from jsonb_array_elements(preventiva->'metas') m
    where m->>'codigo'='HML-OUTRO' and m->>'saldo'='2');
  assert public.saldos_por_condicao(eq)->(material::text)->>'avaliacao'='1';
  assert public.registrar_acervo(eq,acervo,'conhecimento_pratico','HML registro','HML-ACERVO',null,null)=acervo;
  assert exists(select 1 from public.consultar_acervo(eq,acervo) where natureza='pratica');
  begin
    perform public.consultar_acervo(outra,acervo);
    raise exception 'Acervo fora da equipagem ficou acessível';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',operador,'role','authenticated')::text,true);
  begin
    perform public.registrar_perda_documentada(eq,gen_random_uuid(),item_cautela,1,'HML-DIEX','JVBERi0xLjQK','HML teste');
    raise exception 'Operador registrou perda';
  exception when insufficient_privilege then null;
  end;
  assert exists(select 1 from public.consultar_acervo(eq,acervo));
  begin
    perform public.baixar_diex(eq,perda);
    raise exception 'Operador abriu DIEx administrativo';
  exception when insufficient_privilege then null;
  end;



  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.salvar_militar(id_militar,'HML','HML Cadastro Alterado','HML',null,null,false);
  reset role;
  select dados_documento into documento from gestao.cautelas where id=cautela;
  assert documento->'participantes'->'autorizador'->>'nome_completo'='HML Cadastro Original';
  assert (select count(*) from gestao.auditoria where tabela='militares' and depois->>'id'=id_militar::text)=2;
end;
$$;
rollback;
