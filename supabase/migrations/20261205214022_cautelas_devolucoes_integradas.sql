create function gestao.militares_da_equipagem(p_equipagem uuid) returns table(id uuid, nome text)
language sql stable set search_path = '' as $$
  select distinct m.id, concat_ws(' ', m.graduacao, m.nome_guerra)
  from gestao.militares m join gestao.perfis p on p.militar_id = m.id and p.ativo
  where m.ativo and (p.usuario_id = auth.uid() or exists (
    select 1 from gestao.permissoes pe where pe.equipagem_id = p_equipagem and pe.usuario_id = p.usuario_id
  ))
  order by 2, 1
$$;

create function gestao.preparar_cautelas(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  militar uuid;
  pode_emitir boolean;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  select m.id into militar from gestao.perfis p join gestao.militares m on m.id = p.militar_id and m.ativo
  where p.usuario_id = auth.uid() and p.ativo;
  pode_emitir := militar is not null and (
    exists (select 1 from gestao.administrador_geral where usuario_id = auth.uid())
    or exists (select 1 from gestao.permissoes
      where usuario_id = auth.uid() and equipagem_id = p_equipagem and papel = 'administrador')
  );
  return jsonb_build_object(
    'vinculado', militar is not null, 'pode_emitir', pode_emitir,
    'militares', case when pode_emitir then (
      select coalesce(jsonb_agg(to_jsonb(m) order by m.nome, m.id), '[]'::jsonb)
      from gestao.militares_da_equipagem(p_equipagem) m
    ) else '[]'::jsonb end,
    'materiais', case when pode_emitir then (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'codigo', m.codigo, 'apto', s.apto_livre)
        order by m.codigo, m.id), '[]'::jsonb)
      from gestao.materiais m join gestao.saldos_material s on s.material_id = m.id
      where m.equipagem_id = p_equipagem and m.ativo and s.apto_livre > 0
    ) else '[]'::jsonb end,
    'pendencias', (
      select coalesce(jsonb_agg(to_jsonb(p) order by p.data desc, p.id), '[]'::jsonb)
      from (
        select i.id, c.id cautela, c.finalidade, c.criado_em data, m.codigo, m.nome, pe.pendente
        from gestao.cautelas c
        join gestao.itens_cautela i on i.cautela_id = c.id
        join gestao.materiais m on m.id = i.material_id
        join gestao.pendencias_cautela pe on pe.item_cautela_id = i.id
        where c.equipagem_id = p_equipagem and pe.pendente > 0
        order by c.criado_em desc, i.id limit 300
      ) p
    )
  );
end;
$$;

create function gestao.emitir_cautela(
  p_equipagem uuid, p_id uuid, p_recebedor uuid, p_entregador uuid,
  p_finalidade text, p_documento text, p_itens jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  militar uuid;
  gravados integer;
  existente gestao.cautelas%rowtype;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  perform 1 from gestao.equipagens where id = p_equipagem for update;
  select m.id into militar from gestao.perfis p join gestao.militares m on m.id = p.militar_id and m.ativo
  where p.usuario_id = auth.uid() and p.ativo;
  if militar is null or not gestao.pode_operar_equipagem(p_equipagem) or not (
    exists (select 1 from gestao.administrador_geral where usuario_id = auth.uid())
    or exists (select 1 from gestao.permissoes
      where usuario_id = auth.uid() and equipagem_id = p_equipagem and papel = 'administrador')
  ) then
    raise exception 'A emissão exige administrador vinculado a militar ativo' using errcode = '42501';
  end if;
  if p_id is null or char_length(btrim(coalesce(p_finalidade, ''))) not between 1 and 500
    or char_length(btrim(coalesce(p_documento, ''))) not between 1 and 200
    or jsonb_typeof(p_itens) is distinct from 'array' then
    raise exception 'Informe documento, finalidade e itens da cautela' using errcode = '22023';
  end if;
  if jsonb_array_length(p_itens) not between 1 and 300 then
    raise exception 'Informe de 1 a 300 itens' using errcode = '22023';
  end if;
  if not exists (select 1 from gestao.militares_da_equipagem(p_equipagem) where id = p_recebedor)
    or not exists (select 1 from gestao.militares_da_equipagem(p_equipagem) where id = p_entregador) then
    raise exception 'Selecione participantes ativos da equipagem' using errcode = '22023';
  end if;

  select * into existente from gestao.cautelas where id = p_id;
  if found then
    if existente.equipagem_id = p_equipagem and existente.ator = auth.uid() and existente.recebedor_id = p_recebedor
      and existente.entregador_id = p_entregador and existente.finalidade = btrim(p_finalidade)
      and existente.dados_documento->>'referencia' = btrim(p_documento)
      and (select jsonb_agg(jsonb_build_object('material_id', material_id, 'quantidade', quantidade) order by material_id)
        from gestao.itens_cautela where cautela_id = p_id) = (
        select jsonb_agg(to_jsonb(x) order by material_id)
        from jsonb_to_recordset(p_itens) x(material_id uuid, quantidade integer)
      ) then return p_id; end if;
    raise exception 'Identificador da cautela já utilizado' using errcode = '23505';
  end if;
  insert into gestao.cautelas(id, equipagem_id, recebedor_id, entregador_id, autorizador_id, dados_documento, finalidade, ator)
  values (p_id, p_equipagem, p_recebedor, p_entregador, militar, jsonb_build_object('referencia', btrim(p_documento)),
    btrim(p_finalidade), auth.uid());
  insert into gestao.itens_cautela(cautela_id, equipagem_id, material_id, quantidade)
  select p_id, p_equipagem, m.id, x.quantidade
  from jsonb_to_recordset(p_itens) x(material_id uuid, quantidade integer)
  join gestao.materiais m on m.id = x.material_id and m.equipagem_id = p_equipagem and m.ativo
  where x.quantidade > 0
  order by m.id;
  get diagnostics gravados = row_count;
  if gravados <> jsonb_array_length(p_itens) then
    raise exception 'A cautela contém material ou quantidade inválidos' using errcode = '22023';
  end if;
  return p_id;
end;
$$;

create function gestao.registrar_devolucao_item(
  p_equipagem uuid, p_id uuid, p_item uuid, p_quantidade integer, p_condicao text, p_observacao text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  militar uuid;
  cautela uuid;
  nota text := nullif(btrim(p_observacao), '');
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_id is null or coalesce(p_quantidade, 0) <= 0 or p_condicao is null or p_condicao not in ('apto', 'alterado')
    or (p_condicao = 'alterado' and nota is null) or char_length(coalesce(nota, '')) > 1000 then
    raise exception 'Informe quantidade e condição. Para condição alterada, descreva a ocorrência' using errcode = '22023';
  end if;

  select m.id into militar from gestao.perfis p join gestao.militares m on m.id = p.militar_id and m.ativo
  where p.usuario_id = auth.uid() and p.ativo;
  if militar is null then
    raise exception 'A devolução exige perfil vinculado a militar ativo' using errcode = '42501';
  end if;
  select cautela_id into cautela from gestao.itens_cautela
  where id = p_item and equipagem_id = p_equipagem for update;
  if not found then
    raise exception 'Item não encontrado na equipagem' using errcode = '22023';
  end if;
  if exists (select 1 from gestao.devolucoes where id = p_id) then
    if exists (
      select 1 from gestao.devolucoes d join gestao.itens_devolucao i on i.devolucao_id = d.id
      where d.id = p_id and d.ator = auth.uid() and d.cautela_id = cautela
        and i.item_cautela_id = p_item and i.quantidade = p_quantidade and i.condicao = p_condicao
        and i.observacao is not distinct from nota
    ) then return p_id; end if;
    raise exception 'Identificador da devolução já utilizado' using errcode = '23505';
  end if;
  insert into gestao.devolucoes(id, cautela_id, recebedor_id, ator)
  values (p_id, cautela, militar, auth.uid());
  -- Os gatilhos existentes limitam a devolução à pendência, movimentam o saldo
  -- e abrem uma ocorrência de manutenção quando a condição é alterada.
  insert into gestao.itens_devolucao(devolucao_id, cautela_id, item_cautela_id, quantidade, condicao, observacao)
  values (p_id, cautela, p_item, p_quantidade, p_condicao, nota);
  return p_id;
end;
$$;

create function public.preparar_cautelas(p_equipagem uuid) returns jsonb
language sql stable set search_path = '' as $$
  select gestao.preparar_cautelas(p_equipagem)
$$;

create function public.emitir_cautela(
  p_equipagem uuid, p_id uuid, p_recebedor uuid, p_entregador uuid, p_finalidade text, p_documento text, p_itens jsonb
) returns uuid language sql set search_path = '' as $$
  select gestao.emitir_cautela(p_equipagem, p_id, p_recebedor, p_entregador, p_finalidade, p_documento, p_itens)
$$;

create function public.registrar_devolucao_item(
  p_equipagem uuid, p_id uuid, p_item uuid, p_quantidade integer, p_condicao text, p_observacao text
) returns uuid language sql set search_path = '' as $$
  select gestao.registrar_devolucao_item(p_equipagem, p_id, p_item, p_quantidade, p_condicao, p_observacao)
$$;

revoke execute on function gestao.militares_da_equipagem(uuid), gestao.preparar_cautelas(uuid),
  gestao.emitir_cautela(uuid, uuid, uuid, uuid, text, text, jsonb),
  gestao.registrar_devolucao_item(uuid, uuid, uuid, integer, text, text),
  public.preparar_cautelas(uuid), public.emitir_cautela(uuid, uuid, uuid, uuid, text, text, jsonb),
  public.registrar_devolucao_item(uuid, uuid, uuid, integer, text, text) from public, anon;
grant execute on function gestao.preparar_cautelas(uuid), gestao.emitir_cautela(uuid, uuid, uuid, uuid, text, text, jsonb),
  gestao.registrar_devolucao_item(uuid, uuid, uuid, integer, text, text), public.preparar_cautelas(uuid),
  public.emitir_cautela(uuid, uuid, uuid, uuid, text, text, jsonb),
  public.registrar_devolucao_item(uuid, uuid, uuid, integer, text, text) to authenticated;
