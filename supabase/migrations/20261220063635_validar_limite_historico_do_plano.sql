create function gestao.validar_limite_historico_plano() returns trigger
language plpgsql set search_path='' as $$
declare
  fim_dia timestamptz := (new.data_execucao+1)::timestamp at time zone 'America/Sao_Paulo';
  carga integer;
begin
  select quantidade_nova into carga from gestao.material_carga
  where material_id=new.material_id and registrado_em<fim_dia
  order by ordem desc limit 1;
  if carga is null then
    raise exception 'Não há carga oficial registrada para o componente na data de execução' using errcode='23514';
  end if;
  if new.quantidade>carga then
    raise exception 'Quantidade superior à carga oficial na data de execução (%)',carga using errcode='23514';
  end if;
  return new;
end;
$$;
revoke execute on function gestao.validar_limite_historico_plano() from public,anon,authenticated;
create trigger validar_limite_historico_plano before insert on gestao.lancamentos_plano_dinamico
  for each row execute function gestao.validar_limite_historico_plano();
