alter table gestao.movimentos_material
  drop constraint movimentos_material_origem_check,
  drop constraint movimentos_material_destino_check,
  add constraint movimentos_material_origem_check check (origem in
    ('externo','apto_livre','apto_separado','cautelado','avaliacao','manutencao','inservivel','perdido')),
  add constraint movimentos_material_destino_check check (destino in
    ('externo','apto_livre','apto_separado','cautelado','avaliacao','manutencao','inservivel','perdido'));

create table gestao.movimentos_demanda_plano (
  movimento_id uuid primary key references gestao.movimentos_material(id),
  periodicidade text not null check (periodicidade in ('T','S','A'))
);
alter table gestao.movimentos_demanda_plano enable row level security;
revoke all on gestao.movimentos_demanda_plano from public,anon,authenticated;

create function gestao.saldo_demanda_apta(p_material uuid,p_periodicidade text,p_ate timestamptz default 'infinity')
returns bigint language sql stable set search_path='' as $$
  select coalesce(sum(case when m.destino='apto_separado' then m.quantidade else -m.quantidade end),0)
  from gestao.movimentos_material m join gestao.movimentos_demanda_plano d on d.movimento_id=m.id
  where m.material_id=p_material and d.periodicidade=p_periodicidade and m.registrado_em<p_ate
$$;
revoke execute on function gestao.saldo_demanda_apta(uuid,text,timestamptz) from public,anon,authenticated;

create function gestao.movimentar_demanda_apta_plano(
  p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_acao text,p_quantidade integer,p_justificativa text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  origem_mov text;
  destino_mov text;
  motivo text := nullif(btrim(p_justificativa),'');
  anterior gestao.movimentos_material%rowtype;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if p_id is null or coalesce(p_quantidade,0)<=0 or not coalesce(p_periodicidade in ('T','S','A'),false)
    or not coalesce(p_acao in ('separar','liberar'),false) or motivo is null or length(motivo)>1000
    or not exists(select 1 from gestao.materiais where id=p_material and equipagem_id=p_equipagem and ativo) then
    raise exception 'Informe componente ativo, periodicidade, quantidade e justificativa' using errcode='22023';
  end if;
  origem_mov := case when p_acao='separar' then 'apto_livre' else 'apto_separado' end;
  destino_mov := case when p_acao='separar' then 'apto_separado' else 'apto_livre' end;
  select * into anterior from gestao.movimentos_material where id=p_id;
  if found then
    if (anterior.material_id,anterior.origem,anterior.destino,anterior.quantidade,anterior.justificativa,anterior.ator)
      is not distinct from (p_material,origem_mov,destino_mov,p_quantidade,motivo,auth.uid())
      and exists(select 1 from gestao.movimentos_demanda_plano where movimento_id=p_id and periodicidade=p_periodicidade) then
      return p_id;
    end if;
    raise exception 'Identificador do movimento já utilizado' using errcode='23505';
  end if;
  if p_acao='liberar' and p_quantidade>gestao.saldo_demanda_apta(p_material,p_periodicidade) then
    raise exception 'Quantidade superior à demanda apta separada nesta periodicidade' using errcode='23514';
  end if;
  insert into gestao.movimentos_material(id,material_id,origem,destino,quantidade,justificativa,ator)
    values(p_id,p_material,origem_mov,destino_mov,p_quantidade,motivo,auth.uid());
  insert into gestao.movimentos_demanda_plano values(p_id,p_periodicidade);
  return p_id;
end;
$$;

create function gestao.consultar_demanda_apta_plano(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',m.id,'codigo',m.codigo,'nome',m.nome,'livre',s.apto_livre,
    'T',gestao.saldo_demanda_apta(m.id,'T'),'S',gestao.saldo_demanda_apta(m.id,'S'),
    'A',gestao.saldo_demanda_apta(m.id,'A')) order by m.codigo,m.id),'[]'::jsonb)
    from gestao.materiais m join gestao.saldos_material s on s.material_id=m.id
    where m.equipagem_id=p_equipagem and m.ativo);
end;
$$;

create function public.movimentar_demanda_apta_plano(
  p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_acao text,p_quantidade integer,p_justificativa text
) returns uuid language sql set search_path='' as $$
  select gestao.movimentar_demanda_apta_plano(p_equipagem,p_id,p_material,p_periodicidade,p_acao,p_quantidade,p_justificativa)
$$;
create function public.consultar_demanda_apta_plano(p_equipagem uuid) returns jsonb
language sql stable set search_path='' as $$
  select gestao.consultar_demanda_apta_plano(p_equipagem)
$$;
revoke execute on function gestao.movimentar_demanda_apta_plano(uuid,uuid,uuid,text,text,integer,text),
  public.movimentar_demanda_apta_plano(uuid,uuid,uuid,text,text,integer,text),
  gestao.consultar_demanda_apta_plano(uuid),public.consultar_demanda_apta_plano(uuid) from public,anon;
grant execute on function gestao.movimentar_demanda_apta_plano(uuid,uuid,uuid,text,text,integer,text),
  public.movimentar_demanda_apta_plano(uuid,uuid,uuid,text,text,integer,text),
  gestao.consultar_demanda_apta_plano(uuid),public.consultar_demanda_apta_plano(uuid) to authenticated;
