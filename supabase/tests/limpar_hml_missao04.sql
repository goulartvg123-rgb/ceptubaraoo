-- Lote fictício da Missão 04. A prévia termina em rollback.
begin;
lock table gestao.itens_cautela,gestao.itens_devolucao,gestao.material_carga,gestao.movimentos_material,
  gestao.ocorrencias_manutencao,gestao.perdas_material,gestao.resultados_manutencao in access exclusive mode nowait;
do $$
declare
  conta constant uuid := 'f8f834ee-955c-416f-9977-efc5f2501757';
  eq constant uuid := 'f51d475e-09b0-4501-81bc-8847de32b8c2';
  militar constant uuid := 'e17f5ee5-97c1-4d12-adba-f12b8d469a41';
  ref constant text := 'HML-M4-CONCORRENCIA';
  mat uuid;
  v_cautela uuid;
  item uuid;
begin
  if not exists(select 1 from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid')
    or not exists(select 1 from gestao.perfis where usuario_id=conta and militar_id=militar)
    or not exists(select 1 from gestao.militares where id=militar and nome_guerra='HML M4')
    or not exists(select 1 from gestao.equipagens where id=eq and codigo='hml_'||replace(eq::text,'-','') and nome='HML concorrência missão 04')
    or exists(select 1 from gestao.permissoes where equipagem_id=eq)
    or (select count(*) from gestao.materiais where equipagem_id=eq)<>1
    or (select count(*) from gestao.cautelas where equipagem_id=eq)<>1 then
    raise exception 'Lote HML difere do previsto';
  end if;
  select id into strict mat from gestao.materiais where equipagem_id=eq and codigo=ref and saldo_inicial_presumido;
  select id into strict v_cautela from gestao.cautelas where equipagem_id=eq and ator=conta and finalidade=ref;
  select id into strict item from gestao.itens_cautela where cautela_id=v_cautela and material_id=mat;
  if (select count(*) from gestao.material_carga where material_id=mat)<>1
    or not exists(select 1 from gestao.material_carga where material_id=mat and ator=conta and documento=ref)
    or exists(select 1 from gestao.movimentos_material where material_id=mat and ator is distinct from conta)
    or exists(select 1 from gestao.devolucoes where cautela_id=v_cautela and ator is distinct from conta)
    or exists(select 1 from gestao.perdas_material where item_cautela_id=item and (ator is distinct from conta or diex_referencia<>ref))
    or exists(select 1 from gestao.ocorrencias_manutencao where material_id=mat and (ator is distinct from conta or descricao<>ref))
    or exists(select 1 from gestao.resultados_manutencao r join gestao.ocorrencias_manutencao o on o.id=r.ocorrencia_id
      where o.material_id=mat and (r.ator is distinct from conta or r.observacao<>ref)) then
    raise exception 'Registros de terceiros encontrados no lote';
  end if;
  alter table gestao.movimentos_material disable trigger bloquear_edicao;
  delete from gestao.movimentos_material where material_id=mat and ator=conta;
  alter table gestao.movimentos_material enable trigger bloquear_edicao;
  delete from gestao.anexos_perda where id in(select p.id from gestao.perdas_material p where p.item_cautela_id=item);
  alter table gestao.perdas_material disable trigger bloquear_edicao;
  delete from gestao.perdas_material where item_cautela_id=item and ator=conta;
  alter table gestao.perdas_material enable trigger bloquear_edicao;
  alter table gestao.resultados_manutencao disable trigger bloquear_edicao;
  delete from gestao.resultados_manutencao r using gestao.ocorrencias_manutencao o
    where r.ocorrencia_id=o.id and o.material_id=mat and r.ator=conta;
  alter table gestao.resultados_manutencao enable trigger bloquear_edicao;
  alter table gestao.ocorrencias_manutencao disable trigger bloquear_exclusao;
  delete from gestao.ocorrencias_manutencao where material_id=mat and ator=conta;
  alter table gestao.ocorrencias_manutencao enable trigger bloquear_exclusao;
  alter table gestao.itens_devolucao disable trigger bloquear_edicao;
  delete from gestao.itens_devolucao i where i.item_cautela_id=item;
  alter table gestao.itens_devolucao enable trigger bloquear_edicao;
  delete from gestao.devolucoes where cautela_id=v_cautela and ator=conta;
  alter table gestao.itens_cautela disable trigger bloquear_edicao;
  delete from gestao.itens_cautela where id=item and material_id=mat;
  alter table gestao.itens_cautela enable trigger bloquear_edicao;
  delete from gestao.cautelas where id=v_cautela and ator=conta;
  alter table gestao.material_carga disable trigger bloquear_edicao;
  delete from gestao.material_carga where material_id=mat and ator=conta and documento=ref;
  alter table gestao.material_carga enable trigger bloquear_edicao;
  delete from gestao.materiais where id=mat and equipagem_id=eq;
  delete from gestao.equipagens where id=eq;
  delete from gestao.perfis where usuario_id=conta and militar_id=militar;
  delete from gestao.militares where id=militar and nome_guerra='HML M4';
  delete from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid';
end;
$$;
select count(*) contas_restantes from auth.users where id='f8f834ee-955c-416f-9977-efc5f2501757';
rollback;
