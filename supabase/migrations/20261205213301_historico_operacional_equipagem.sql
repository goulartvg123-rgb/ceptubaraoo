create function gestao.consultar_operacao_equipagem(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'cautelas', (
      select coalesce(jsonb_agg(to_jsonb(c) order by c.criado_em desc, c.id), '[]'::jsonb)
      from (
        select c.id, c.finalidade, c.criado_em, s.situacao, s.pendente, s.perdido
        from gestao.cautelas c join gestao.situacao_cautelas s on s.id = c.id
        where c.equipagem_id = p_equipagem
        order by c.criado_em desc, c.id limit 100
      ) c
    ),
    'devolucoes', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.registrado_em desc, d.id), '[]'::jsonb)
      from (
        select d.id, d.cautela_id, d.registrado_em,
          coalesce(sum(i.quantidade) filter (where i.condicao = 'apto'), 0) aptos,
          coalesce(sum(i.quantidade) filter (where i.condicao = 'alterado'), 0) alterados
        from gestao.devolucoes d join gestao.cautelas c on c.id = d.cautela_id
        left join gestao.itens_devolucao i on i.devolucao_id = d.id
        where c.equipagem_id = p_equipagem
        group by d.id order by d.registrado_em desc, d.id limit 100
      ) d
    ),
    'manutencao', (
      select coalesce(jsonb_agg(to_jsonb(o) order by o.criado_em desc, o.id), '[]'::jsonb)
      from (
        select o.id, o.criado_em, m.codigo, m.nome, o.descricao, o.estado, s.pendente, s.recuperado, s.inservivel
        from gestao.ocorrencias_manutencao o
        join gestao.materiais m on m.id = o.material_id
        join gestao.saldos_ocorrencias s on s.id = o.id
        where m.equipagem_id = p_equipagem
        order by o.criado_em desc, o.id limit 100
      ) o
    ),
    'bloqueios', (
      select coalesce(jsonb_agg(to_jsonb(b) order by b.inicio desc, b.id), '[]'::jsonb)
      from (
        select id, inicio, fim, motivo
        from gestao.bloqueios_manutencao
        where equipagem_id = p_equipagem
        order by inicio desc, id limit 100
      ) b
    )
  );
end;
$$;

create function gestao.consultar_auditoria_equipagem(p_equipagem uuid) returns table (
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
    where a.tabela in ('permissoes', 'solicitacoes_acesso', 'conferencias', 'itens_conferencia', 'cautelas', 'itens_cautela')
      and (a.depois->>'equipagem_id' = p_equipagem::text or a.antes->>'equipagem_id' = p_equipagem::text)
    order by a.ocorrido_em desc, a.id desc limit 100;
end;
$$;

create function public.consultar_operacao_equipagem(p_equipagem uuid) returns jsonb
language sql stable set search_path = '' as $$
  select gestao.consultar_operacao_equipagem(p_equipagem)
$$;

create function public.consultar_auditoria_equipagem(p_equipagem uuid) returns table (
  ocorrido_em timestamptz, ator uuid, tabela text, acao text
)
language sql stable set search_path = '' as $$
  select * from gestao.consultar_auditoria_equipagem(p_equipagem)
$$;

revoke execute on function gestao.consultar_operacao_equipagem(uuid), gestao.consultar_auditoria_equipagem(uuid),
  public.consultar_operacao_equipagem(uuid), public.consultar_auditoria_equipagem(uuid) from public, anon;
grant execute on function gestao.consultar_operacao_equipagem(uuid), gestao.consultar_auditoria_equipagem(uuid),
  public.consultar_operacao_equipagem(uuid), public.consultar_auditoria_equipagem(uuid) to authenticated;
