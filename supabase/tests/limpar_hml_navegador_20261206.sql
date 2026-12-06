-- Lote autenticado da Missão 02. Troque rollback por commit após conferir a prévia.
begin;
do $$
declare
  conta constant uuid := '513db028-9a9c-4e3a-85c2-b7ac3e39e116';
begin
  if not exists(select 1 from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid')
    or not exists(select 1 from gestao.perfis where usuario_id=conta and militar_id is null)
    or not exists(select 1 from gestao.permissoes p join gestao.equipagens e on e.id=p.equipagem_id
      where p.usuario_id=conta and p.papel='operador' and e.codigo='bailey') then
    raise exception 'Lote de homologação não corresponde ao inventário esperado';
  end if;
  delete from gestao.permissoes p using gestao.equipagens e
  where e.id=p.equipagem_id and p.usuario_id=conta and p.papel='operador' and e.codigo='bailey';
  delete from gestao.perfis where usuario_id=conta;
  delete from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid';
end;
$$;
select count(*) as contas_restantes from auth.users where id='513db028-9a9c-4e3a-85c2-b7ac3e39e116';
rollback;
