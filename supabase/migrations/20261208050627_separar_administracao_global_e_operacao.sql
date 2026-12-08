create or replace function gestao.pode_operar_equipagem(p_equipagem uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null
    and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    and exists (
      select 1 from gestao.permissoes pe join gestao.perfis p on p.usuario_id=pe.usuario_id and p.ativo
      where pe.usuario_id=auth.uid() and pe.equipagem_id=p_equipagem
        and pe.papel in ('administrador','operador')
    )
$$;

create or replace function gestao.eh_administrador_equipagem(p_equipagem uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select gestao.pode_operar_equipagem(p_equipagem) and exists(
    select 1 from gestao.permissoes where usuario_id=auth.uid() and equipagem_id=p_equipagem and papel='administrador'
  )
$$;

create function gestao.salvar_equipagem(p_id uuid,p_codigo text,p_nome text,p_estado text) returns uuid
language plpgsql security definer set search_path='' as $$
declare atual gestao.equipagens%rowtype;
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Administração Geral requerida' using errcode='42501';
  end if;
  if p_id is null or coalesce(p_codigo,'') !~ '^[a-z][a-z0-9_]{0,39}$'
    or char_length(btrim(coalesce(p_nome,''))) not between 1 and 150
    or coalesce(p_estado,'') not in ('preparacao','validacao','operacional') then
    raise exception 'Informe código, nome e estado válidos' using errcode='22023';
  end if;
  insert into gestao.equipagens(id,codigo,nome,estado) values(p_id,p_codigo,btrim(p_nome),p_estado)
  on conflict(id) do nothing;
  select * into strict atual from gestao.equipagens where id=p_id for update;
  if atual.codigo<>p_codigo then
    raise exception 'O código permanente da equipagem não pode ser alterado' using errcode='22023';
  end if;
  if (atual.nome,atual.estado) is distinct from (btrim(p_nome),p_estado) then
    update gestao.equipagens set nome=btrim(p_nome),estado=p_estado where id=p_id;
  end if;
  return p_id;
end;
$$;
create function public.salvar_equipagem(p_id uuid,p_codigo text,p_nome text,p_estado text) returns uuid
language sql set search_path='' as $$ select gestao.salvar_equipagem(p_id,p_codigo,p_nome,p_estado) $$;
revoke execute on function gestao.salvar_equipagem(uuid,text,text,text),public.salvar_equipagem(uuid,text,text,text) from public,anon;
grant execute on function gestao.salvar_equipagem(uuid,text,text,text),public.salvar_equipagem(uuid,text,text,text) to authenticated;
do $$
begin
  if not exists(select 1 from pg_trigger where tgrelid='gestao.equipagens'::regclass and tgname='registrar_auditoria') then
    create trigger registrar_auditoria after insert or update or delete on gestao.equipagens
    for each row execute function gestao.registrar_auditoria();
  end if;
end;
$$;

create or replace function gestao.emitir_cautela(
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
  if militar is null or not gestao.eh_administrador_equipagem(p_equipagem) then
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

create or replace function gestao.preparar_cautelas(p_equipagem uuid) returns jsonb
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
  pode_emitir := militar is not null and gestao.eh_administrador_equipagem(p_equipagem);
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
    'cautelas', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.prioridade,d.data desc,d.id),'[]'::jsonb)
      from (
        select c.id,s.situacao,s.pendente,c.finalidade,c.criado_em data,
          case when s.situacao in ('aberta','parcial') then 0 else 1 end prioridade
        from gestao.cautelas c join gestao.situacao_cautelas s on s.id=c.id
        where c.equipagem_id=p_equipagem
        order by prioridade,c.criado_em desc,c.id limit 100
      ) d
    ),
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

create or replace function gestao.consultar_auditoria_equipagem(p_equipagem uuid) returns table (
  ocorrido_em timestamptz, ator uuid, tabela text, acao text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not gestao.eh_administrador_geral() and not gestao.eh_administrador_equipagem(p_equipagem) then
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
