-- Lote de concorrência e revogação da Missão 03.
begin;
do $$
declare conta constant uuid := '51bba820-0fa6-4d8d-a875-ed43ab6eedd3';
begin
  if not exists(select 1 from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid')
    or (select count(*) from gestao.solicitacoes_acesso where usuario_id=conta)<>1
    or not exists(select 1 from gestao.solicitacoes_acesso s join gestao.equipagens e on e.id=s.equipagem_id
      where s.usuario_id=conta and e.codigo='bote' and s.status='pendente' and s.justificativa='HML concorrência missão 03') then
    raise exception 'Lote diferente do previsto';
  end if;
  delete from gestao.solicitacoes_acesso where usuario_id=conta and justificativa='HML concorrência missão 03';
  delete from gestao.permissoes p using gestao.equipagens e
    where p.usuario_id=conta and p.equipagem_id=e.id and e.codigo='bailey' and p.papel='operador';
  delete from gestao.perfis where usuario_id=conta;
  delete from auth.users where id=conta and email='cep-hml-'||conta||'@example.invalid';
end;
$$;
select count(*) contas_restantes from auth.users where id='51bba820-0fa6-4d8d-a875-ed43ab6eedd3';
rollback;
