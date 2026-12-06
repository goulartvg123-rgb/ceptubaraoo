-- Estrutura reservada. Sem gatilho, RPC, rotina de gravação ou dados oficiais.
create table gestao.historico_capacidade (
  id uuid primary key default gen_random_uuid(),
  equipagem_id uuid not null references gestao.equipagens(id),
  registrado_em timestamptz not null default now(),
  versao_motor text not null check (length(btrim(versao_motor)) > 0),
  versao_mapa text not null check (length(btrim(versao_mapa)) > 0),
  cenario jsonb not null check (jsonb_typeof(cenario)='object'),
  resultado_anterior jsonb check (jsonb_typeof(resultado_anterior)='object'),
  novo_resultado jsonb not null check (jsonb_typeof(novo_resultado)='object'),
  origem text not null check (length(btrim(origem)) > 0),
  movimento_id uuid references gestao.movimentos_material(id),
  responsavel_id uuid not null references gestao.perfis(usuario_id)
);
create index historico_capacidade_equipagem_registrado
  on gestao.historico_capacidade(equipagem_id, registrado_em desc);
alter table gestao.historico_capacidade enable row level security;
revoke all on table gestao.historico_capacidade from public, anon, authenticated;
