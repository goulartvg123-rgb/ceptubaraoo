#!/usr/bin/env bash
# Executar com o esquema migrado e a equipagem Bailey fictícia no PostgreSQL descartável.
set -eu
sql="psql -X -q -v ON_ERROR_STOP=1"
logs=$(mktemp -d)
trap 'rm -f "$logs/separacao.log" "$logs/cautela.log"; rmdir "$logs"' EXIT
$sql <<'SQL'
insert into auth.users(id,email,aud,role,is_anonymous) values
 ('00000000-0000-4000-8000-000000000101','admin@example.invalid','authenticated','authenticated',false),
 ('00000000-0000-4000-8000-000000000102','operador@example.invalid','authenticated','authenticated',false);
insert into gestao.militares(id,graduacao,nome_completo,nome_guerra)
values('00000000-0000-4000-8000-000000000103','Cb','Pessoa fictícia','HML');
insert into gestao.perfis(usuario_id,militar_id) values
 ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000103'),
 ('00000000-0000-4000-8000-000000000102',null);
insert into gestao.permissoes(equipagem_id,usuario_id,papel) values
 ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000101','administrador'),
 ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000102','operador');
insert into gestao.materiais(id,equipagem_id,codigo,nome)
values('00000000-0000-4000-8000-000000000104','00000000-0000-4000-8000-000000000010','HML-CONCORRENCIA','Item fictício');
insert into gestao.movimentos_material(material_id,origem,destino,quantidade,justificativa,ator)
values('00000000-0000-4000-8000-000000000104','externo','apto_livre',100,'HML','00000000-0000-4000-8000-000000000101');
SQL
PGAPPNAME=cep-hml-separacao $sql > "$logs/separacao.log" 2>&1 <<'SQL' &
begin;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000102"}';
select public.movimentar_demanda_apta_plano('00000000-0000-4000-8000-000000000010',
 '00000000-0000-4000-8000-000000000105','00000000-0000-4000-8000-000000000104','T','separar',80,'HML concorrência');
select pg_sleep(5);
commit;
SQL
a=$!
for i in $(seq 1 60); do
  if $sql -Atc "select exists(select 1 from pg_stat_activity where application_name='cep-hml-separacao' and wait_event='PgSleep')" | grep -qx t; then break; fi
  sleep .05
done
PGAPPNAME=cep-hml-cautela $sql > "$logs/cautela.log" 2>&1 <<'SQL' &
\set VERBOSITY verbose
begin;
set local role authenticated;
set local request.jwt.claims='{"sub":"00000000-0000-4000-8000-000000000101"}';
select public.emitir_cautela('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000106',
 '00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000103','HML concorrência','HML-106',
 '[{"material_id":"00000000-0000-4000-8000-000000000104","quantidade":80}]');
commit;
SQL
b=$!
esperou=false
for i in $(seq 1 60); do
  if $sql -Atc "select exists(select 1 from pg_stat_activity where application_name='cep-hml-cautela' and wait_event_type='Lock' and array_length(pg_blocking_pids(pid),1)>0)" | grep -qx t; then esperou=true; break; fi
  sleep .05
done
wait "$a"
if wait "$b"; then echo 'Falha: ambas as operações foram aceitas'; exit 1; fi
test "$esperou" = true
grep -q '23514: Saldo insuficiente' "$logs/cautela.log"
$sql <<'SQL'
do $$
begin
  assert (select apto_livre=20 and inventario_fisico=100 from gestao.saldos_material where material_id='00000000-0000-4000-8000-000000000104');
  assert gestao.saldo_demanda_apta('00000000-0000-4000-8000-000000000104','T')=80;
  assert not exists(select 1 from gestao.cautelas where id='00000000-0000-4000-8000-000000000106');
end;
$$;
SQL
echo 'PASSOU duas sessões independentes: espera por lock, saldo final 20 livres/80 separados, cautela rejeitada e revertida.'
