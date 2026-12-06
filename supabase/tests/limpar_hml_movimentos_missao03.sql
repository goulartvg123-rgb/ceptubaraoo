-- Lote de concorrência de movimentos da Missão 03. Prévia termina em rollback.
begin;
lock table gestao.material_carga, gestao.movimentos_material in access exclusive mode nowait;
do $$
declare
  conta constant uuid := '8f3a8e5e-c8fa-4098-80af-a78181c24d24';
  eq constant uuid := '1bc32615-a82e-49cc-b5cc-eb558a1b8a50';
  mat constant uuid := '5105d8fc-c8a0-411c-9558-060a57959fde';
  saida1 constant uuid := '58feb994-21ba-45fa-bcae-9b170c30e438';
  saida2 constant uuid := '20bc2a0b-647a-4a33-871e-4efe3b73d102';
  entrada constant uuid := '74086ae0-3e44-4b97-9acd-039264d44ddc';
begin
  if not exists(select 1 from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid')
    or not exists(select 1 from gestao.equipagens where id=eq and codigo='hml_'||replace(eq::text,'-','') and nome='HML concorrência de material')
    or not exists(select 1 from gestao.materiais where id=mat and equipagem_id=eq and codigo='HML-CONCORRENCIA')
    or not exists(select 1 from gestao.permissoes where usuario_id=conta and equipagem_id=eq and papel='administrador')
    or (select count(*) from gestao.material_carga where material_id=mat)<>1
    or not exists(select 1 from gestao.material_carga where material_id=mat and ator=conta and tipo='inicial'
      and documento='HML-M3-CONCORRENCIA' and quantidade_nova=10)
    or (select count(*) from gestao.movimentos_material where material_id=mat)<>3
    or (select count(*) from gestao.movimentos_material where material_id=mat and ator=conta
      and documento='HML-M3-CONCORRENCIA' and id in (mat,saida1,saida2,entrada))<>3 then
    raise exception 'Lote de material difere do previsto';
  end if;
  alter table gestao.movimentos_material disable trigger bloquear_edicao;
  delete from gestao.movimentos_material where material_id=mat and id in (mat,saida1,saida2,entrada);
  alter table gestao.movimentos_material enable trigger bloquear_edicao;
  alter table gestao.material_carga disable trigger bloquear_edicao;
  delete from gestao.material_carga where material_id=mat and documento='HML-M3-CONCORRENCIA';
  alter table gestao.material_carga enable trigger bloquear_edicao;
  delete from gestao.materiais where id=mat and equipagem_id=eq;
  delete from gestao.permissoes where usuario_id=conta and equipagem_id=eq and papel='administrador';
  delete from gestao.equipagens where id=eq;
  delete from gestao.perfis where usuario_id=conta;
  delete from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid';
end;
$$;
select count(*) contas_restantes from auth.users where id='8f3a8e5e-c8fa-4098-80af-a78181c24d24';
rollback;
