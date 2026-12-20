-- Todo registro fictício usa HML. O lote é revertido inclusive em caso de falha.
begin;
do $$
declare
  geral uuid;
  admin uuid := gen_random_uuid();
  operador uuid := gen_random_uuid();
  id_militar uuid := gen_random_uuid();
  eq uuid := gen_random_uuid();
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
  ciclo uuid := gen_random_uuid();
  conf_ciclo uuid := gen_random_uuid();
  cautela_ciclo uuid := gen_random_uuid();
  item_ciclo uuid;
  ocorrencia_ciclo uuid;
  devolucao_ciclo uuid := gen_random_uuid();
  saldo_ciclo jsonb;
  saldos jsonb;
begin
  assert not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and prosecdef);
  select usuario_id into strict geral from gestao.administrador_geral;
  insert into gestao.equipagens(id,codigo,nome,estado)
  values(eq,'hml-'||eq,'Equipagem fictícia HML','preparacao');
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
  begin
    perform public.consultar_auditoria_geral();
    raise exception 'Operador abriu a auditoria geral';
  exception when insufficient_privilege then null;
  end;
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
  assert public.salvar_militar(id_militar,'HML','HML Cadastro Original','HML','HML-02',null,true)=id_militar;
  perform public.vincular_militar(id_militar,admin);

  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  begin
    perform public.cadastrar_material(outra,material,'HML-M2','HML material',null,10,8,'HML-1','HML cadastro');
    raise exception 'Administrador gravou fora do escopo';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.registrar_comprovante_material(eq,'HML-1',encode(convert_to('%PDF-1.4 HML-1','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-2',encode(convert_to('%PDF-1.4 HML-2','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-3',encode(convert_to('%PDF-1.4 HML-3','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-4',encode(convert_to('%PDF-1.4 HML-4','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-5',encode(convert_to('%PDF-1.4 HML-5','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-6',encode(convert_to('%PDF-1.4 HML-6','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-7',encode(convert_to('%PDF-1.4 HML-7','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-9',encode(convert_to('%PDF-1.4 HML-9','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-INICIAL',encode(convert_to('%PDF-1.4 HML-INICIAL','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-AJUSTE',encode(convert_to('%PDF-1.4 HML-AJUSTE','UTF8'),'base64'));
  perform public.registrar_comprovante_material(eq,'HML-DESCARGA',encode(convert_to('%PDF-1.4 HML-DESCARGA','UTF8'),'base64'));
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
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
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

  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.cadastrar_material(eq,material2,'HML-OUTRO','HML outro',null,5,4,'HML-9','HML teste');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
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
  perform public.acervo_anexar(eq,acervo,'application/pdf','JVBERi0xLjQK');
  perform public.acervo_anexar(eq,acervo,'application/pdf','JVBERi0xLjQK');
  assert public.acervo_anexo(eq,acervo,false)->>'base64' is null;
  assert public.acervo_anexo(eq,acervo,true)->>'base64'='JVBERi0xLjQK';
  begin
    perform public.acervo_anexo(outra,acervo,true);
    raise exception 'Anexo acessível fora da equipagem';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.cadastrar_material(eq,ciclo,'HML-CICLO','HML ciclo',null,20,18,'HML-INICIAL','HML ensaio');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  assert public.saldos_por_condicao(eq)->(ciclo::text)->>'apto_livre'='18';
  perform public.registrar_conferencia_fisica(eq,conf_ciclo,'parcial',
    jsonb_build_array(jsonb_build_object('material_id',ciclo,'contada',17)));
  assert exists(select 1 from public.detalhar_conferencia(eq,conf_ciclo) where divergencia=-3);
  assert public.saldos_por_condicao(eq)->(ciclo::text)->>'apto_livre'='18';

  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.lancar_material(eq,ciclo,gen_random_uuid(),'ajuste_saida',1,'HML-AJUSTE','HML divergência conferida');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  assert public.saldos_por_condicao(eq)->(ciclo::text)->>'apto_livre'='17';
  perform public.emitir_cautela(eq,cautela_ciclo,id_militar,id_militar,'HML ciclo','HML-CAUTELA',
    jsonb_build_array(jsonb_build_object('material_id',ciclo,'quantidade',8)));
  saldo_ciclo:=public.saldos_por_condicao(eq)->(ciclo::text);
  assert saldo_ciclo->>'apto_livre'='9' and saldo_ciclo->>'cautelado'='8';
  select (p->>'id')::uuid into strict item_ciclo
  from jsonb_array_elements(public.preparar_cautelas(eq)->'pendencias') p where p->>'cautela'=cautela_ciclo::text;
  perform public.registrar_devolucao_item(eq,devolucao_ciclo,item_ciclo,2,'pendente_inspecao','HML retorno');
  perform public.registrar_devolucao_item(eq,devolucao_ciclo,item_ciclo,2,'pendente_inspecao','HML retorno');
  perform public.inspecionar_retorno_plano(eq,gen_random_uuid(),
    (public.consultar_retornos_para_inspecao(eq)->0->>'id')::uuid,2,0,0,0,0,0,null,null,null);
  saldo_ciclo:=public.saldos_por_condicao(eq)->(ciclo::text);
  assert saldo_ciclo->>'apto_livre'='11' and saldo_ciclo->>'cautelado'='6';
  perform public.registrar_devolucao_item(eq,gen_random_uuid(),item_ciclo,4,'pendente_inspecao','HML avaria');
  perform public.inspecionar_retorno_plano(eq,gen_random_uuid(),
    (public.consultar_retornos_para_inspecao(eq)->0->>'id')::uuid,0,0,0,0,4,0,'HML avaria','image/png','iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1kAAAAASUVORK5CYII=');
  saldo_ciclo:=public.saldos_por_condicao(eq)->(ciclo::text);
  assert saldo_ciclo->>'avaliacao'='4' and saldo_ciclo->>'cautelado'='2';

  select (p->>'id')::uuid into strict ocorrencia_ciclo
  from jsonb_array_elements(public.consultar_operacao_equipagem(eq)->'manutencao') p where p->>'codigo'='HML-CICLO';
  perform public.registrar_resultado_manutencao(eq,ocorrencia_ciclo,gen_random_uuid(),2,'recuperado','HML recuperados');
  saldo_ciclo:=public.saldos_por_condicao(eq)->(ciclo::text);
  assert saldo_ciclo->>'apto_livre'='13' and saldo_ciclo->>'avaliacao'='2';
  perform public.registrar_resultado_manutencao(eq,ocorrencia_ciclo,gen_random_uuid(),2,'inservivel','HML inservíveis');
  perform public.registrar_perda_documentada(eq,gen_random_uuid(),item_ciclo,2,'HML-DIEX-CICLO','JVBERi0xLjQK','HML perda');
  saldo_ciclo:=public.saldos_por_condicao(eq)->(ciclo::text);
  assert saldo_ciclo->>'cautelado'='0' and saldo_ciclo->>'inservivel'='2' and saldo_ciclo->>'perdido'='2';
  assert public.documento_cautela(eq,cautela_ciclo)->>'situacao'='finalizada';
  assert exists(select 1 from jsonb_array_elements(public.consultar_material_carga(eq)->'materiais') m
    where m->>'id'=ciclo::text and m->>'carga'='20' and m->>'fisico'='15' and m->>'apto'='13');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',geral,'role','authenticated')::text,true);
  perform public.lancar_material(eq,ciclo,gen_random_uuid(),'descarga',2,'HML-DESCARGA','HML regularização da perda');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  assert exists(select 1 from jsonb_array_elements(public.consultar_material_carga(eq)->'materiais') m
    where m->>'id'=ciclo::text and m->>'carga'='18' and m->>'fisico'='15' and m->>'apto'='13');
  assert exists(select 1 from public.consultar_auditoria_equipagem(eq) where tabela='material_carga' and acao='INSERT');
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
  assert public.acervo_anexo(eq,acervo,true)->>'base64'='JVBERi0xLjQK';
  begin
    perform public.acervo_anexar(eq,acervo,'application/pdf','JVBERi0xLjQK');
    raise exception 'Operador alterou anexo administrativo';
  exception when insufficient_privilege then null;
  end;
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
  assert exists(select 1 from public.consultar_auditoria_geral('anexos_acervo') where tabela='anexos_acervo');
  assert not exists(select 1 from gestao.auditoria where tabela='anexos_acervo'
    and depois->>'registro_id'=acervo::text and depois ? 'conteudo');
  assert not exists(select 1 from pg_proc where pronamespace='public'::regnamespace and proname='transferir_administrador_geral');
  begin
    perform gestao.transferir_administrador_geral(geral);
    raise exception 'Autotransferência aceita';
  exception when insufficient_privilege then null;
  end;
  perform gestao.transferir_administrador_geral(admin);
  assert not public.meu_acesso_administrativo();
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  assert public.meu_acesso_administrativo();
  perform gestao.transferir_administrador_geral(geral);
  assert (select usuario_id from gestao.administrador_geral)=geral;
end;
$$;
rollback;
