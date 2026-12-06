-- Lote fictício da corrida entre gravação e revogação. Prévia termina em rollback.
begin;
do $$
declare
  eq constant uuid := '5f7d64c0-9049-4ee3-b852-40747ce597a2';
  admin constant uuid := '61ccb248-8a08-4f14-9b6a-1efe40f1e761';
  oper constant uuid := '4a97c610-09f7-48ee-930e-9722493f3512';
begin
  if not exists(select 1 from gestao.equipagens where id=eq and codigo='hml_'||replace(eq::text,'-','') and nome='HML fila missão 04')
    or (select count(*) from auth.users where id in (admin,oper) and email='cep-hml-'||id||'@example.invalid')<>2
    or (select count(*) from gestao.permissoes where equipagem_id=eq)<>1
    or not exists(select 1 from gestao.permissoes where equipagem_id=eq and usuario_id=admin and papel='administrador')
    or exists(select 1 from gestao.materiais where equipagem_id=eq) then
    raise exception 'Lote da fila difere do previsto';
  end if;
  delete from gestao.permissoes where equipagem_id=eq and usuario_id=admin;
  delete from gestao.equipagens where id=eq;
  delete from gestao.perfis where usuario_id in (admin,oper);
  delete from auth.users where id in (admin,oper) and email='cep-hml-'||id||'@example.invalid';
end $$;
select count(*) contas_restantes from auth.users where id in ('61ccb248-8a08-4f14-9b6a-1efe40f1e761','4a97c610-09f7-48ee-930e-9722493f3512');
rollback;
