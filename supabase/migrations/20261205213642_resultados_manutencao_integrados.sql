create function gestao.registrar_resultado_manutencao(
  p_equipagem uuid, p_ocorrencia uuid, p_id uuid, p_quantidade integer, p_resultado text, p_observacao text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  anterior gestao.resultados_manutencao%rowtype;
  observacao_limpa text := btrim(p_observacao);
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_id is null or coalesce(p_quantidade, 0) <= 0
    or p_resultado is null or p_resultado not in ('recuperado', 'inservivel')
    or observacao_limpa is null or char_length(observacao_limpa) not between 1 and 1000 then
    raise exception 'Informe quantidade, resultado e observação válidos' using errcode = '22023';
  end if;

  perform 1 from gestao.ocorrencias_manutencao o
  join gestao.materiais m on m.id = o.material_id
  where o.id = p_ocorrencia and m.equipagem_id = p_equipagem
  for no key update of o;
  if not found then
    raise exception 'Ocorrência não encontrada na equipagem' using errcode = '22023';
  end if;

  select * into anterior from gestao.resultados_manutencao where id = p_id;
  if found then
    if anterior.ocorrencia_id = p_ocorrencia and anterior.ator = auth.uid()
      and anterior.quantidade = p_quantidade and anterior.resultado = p_resultado
      and anterior.observacao = observacao_limpa then
      return p_id;
    end if;
    raise exception 'Identificador de resultado já utilizado' using errcode = '23505';
  end if;

  -- Os gatilhos existentes verificam a pendência, movimentam o saldo e encerram a ocorrência.
  insert into gestao.resultados_manutencao(id, ocorrencia_id, quantidade, resultado, observacao, ator)
  values (p_id, p_ocorrencia, p_quantidade, p_resultado, observacao_limpa, auth.uid());
  return p_id;
end;
$$;

create function gestao.avancar_ocorrencia_manutencao(
  p_equipagem uuid, p_ocorrencia uuid, p_estado_anterior text, p_estado text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  estado_atual text;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_estado_anterior is null or p_estado is null
    or p_estado not in ('aguardando_manutencao', 'em_manutencao', 'aguardando_pecas') then
    raise exception 'Estado de manutenção inválido' using errcode = '22023';
  end if;

  select o.estado into estado_atual from gestao.ocorrencias_manutencao o
  join gestao.materiais m on m.id = o.material_id
  where o.id = p_ocorrencia and m.equipagem_id = p_equipagem
  for no key update of o;
  if not found then
    raise exception 'Ocorrência não encontrada na equipagem' using errcode = '22023';
  end if;
  if estado_atual = p_estado then return; end if;
  if estado_atual <> p_estado_anterior then
    raise exception 'O estado mudou. Atualize a ocorrência antes de tentar novamente' using errcode = '22023';
  end if;

  update gestao.ocorrencias_manutencao set estado = p_estado where id = p_ocorrencia;
end;
$$;

create function public.registrar_resultado_manutencao(
  p_equipagem uuid, p_ocorrencia uuid, p_id uuid, p_quantidade integer, p_resultado text, p_observacao text
) returns uuid language sql set search_path = '' as $$
  select gestao.registrar_resultado_manutencao(p_equipagem, p_ocorrencia, p_id, p_quantidade, p_resultado, p_observacao)
$$;

create function public.avancar_ocorrencia_manutencao(
  p_equipagem uuid, p_ocorrencia uuid, p_estado_anterior text, p_estado text
) returns void language sql set search_path = '' as $$
  select gestao.avancar_ocorrencia_manutencao(p_equipagem, p_ocorrencia, p_estado_anterior, p_estado)
$$;

revoke execute on function gestao.registrar_resultado_manutencao(uuid, uuid, uuid, integer, text, text),
  gestao.avancar_ocorrencia_manutencao(uuid, uuid, text, text),
  public.registrar_resultado_manutencao(uuid, uuid, uuid, integer, text, text),
  public.avancar_ocorrencia_manutencao(uuid, uuid, text, text) from public, anon;
grant execute on function gestao.registrar_resultado_manutencao(uuid, uuid, uuid, integer, text, text),
  gestao.avancar_ocorrencia_manutencao(uuid, uuid, text, text),
  public.registrar_resultado_manutencao(uuid, uuid, uuid, integer, text, text),
  public.avancar_ocorrencia_manutencao(uuid, uuid, text, text) to authenticated;

create or replace function gestao.consultar_auditoria_equipagem(p_equipagem uuid) returns table (
  ocorrido_em timestamptz, ator uuid, tabela text, acao text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) or not (
    exists (select 1 from gestao.administrador_geral where usuario_id = auth.uid())
    or exists (select 1 from gestao.permissoes
      where equipagem_id = p_equipagem and usuario_id = auth.uid() and papel = 'administrador')
  ) then
    raise exception 'Acesso administrativo requerido para consultar auditoria' using errcode = '42501';
  end if;

  return query
    select a.ocorrido_em, a.ator, a.tabela, a.acao
    from gestao.auditoria a
    where (
      a.tabela in ('permissoes', 'solicitacoes_acesso', 'conferencias', 'itens_conferencia', 'cautelas', 'itens_cautela')
      and p_equipagem::text in (a.depois->>'equipagem_id', a.antes->>'equipagem_id')
    ) or (
      a.tabela in ('ocorrencias_manutencao', 'movimentos_material', 'material_carga')
      and exists (
        select 1 from gestao.materiais m where m.equipagem_id = p_equipagem
          and m.id::text in (a.depois->>'material_id', a.antes->>'material_id')
      )
    ) or (
      a.tabela = 'resultados_manutencao' and exists (
        select 1 from gestao.ocorrencias_manutencao o join gestao.materiais m on m.id = o.material_id
        where m.equipagem_id = p_equipagem
          and o.id::text in (a.depois->>'ocorrencia_id', a.antes->>'ocorrencia_id')
      )
    )
    order by a.ocorrido_em desc, a.id desc limit 100;
end;
$$;

