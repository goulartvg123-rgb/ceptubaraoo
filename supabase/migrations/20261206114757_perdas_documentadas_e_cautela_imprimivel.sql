create table gestao.anexos_perda (
  id uuid primary key references gestao.perdas_material(id),
  pdf bytea not null check (octet_length(pdf) between 5 and 2097152)
);
alter table gestao.anexos_perda enable row level security;
revoke all on table gestao.anexos_perda from anon,authenticated;

create function gestao.registrar_perda_documentada(p_equipagem uuid,p_id uuid,p_item uuid,
  p_quantidade integer,p_referencia text,p_pdf text,p_justificativa text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  arquivo bytea;
  anterior gestao.perdas_material%rowtype;
  ref text := btrim(p_referencia);
  motivo text := btrim(p_justificativa);
begin
  if not gestao.pode_operar_equipagem(p_equipagem) or not exists(
    select 1 from gestao.permissoes
    where usuario_id=auth.uid() and equipagem_id=p_equipagem and papel='administrador'
  ) then
    raise exception 'Somente administrador da equipagem pode registrar perdas' using errcode='42501';
  end if;
  if p_id is null or coalesce(p_quantidade,0)<=0 or char_length(coalesce(ref,'')) not between 1 and 200
    or char_length(coalesce(motivo,'')) not between 1 and 1000
    or char_length(coalesce(p_pdf,'')) not between 8 and 2796204 then
    raise exception 'Informe quantidade, referência DIEx, justificativa e PDF de até 2 MiB' using errcode='22023';
  end if;
  arquivo := decode(p_pdf,'base64');
  if octet_length(arquivo)>2097152 or substring(arquivo from 1 for 5)<>convert_to('%PDF-','UTF8') then
    raise exception 'Anexe o DIEx em PDF de até 2 MiB' using errcode='22023';
  end if;
  perform 1 from gestao.itens_cautela where id=p_item and equipagem_id=p_equipagem for update;
  if not found then raise exception 'Item não encontrado na equipagem' using errcode='22023'; end if;
  select * into anterior from gestao.perdas_material where id=p_id;
  if found then
    if anterior.item_cautela_id=p_item and anterior.ator=auth.uid() and anterior.quantidade=p_quantidade
      and anterior.diex_referencia=ref and anterior.justificativa=motivo and exists(
        select 1 from gestao.anexos_perda where id=p_id and pdf=arquivo
      ) then return p_id; end if;
    raise exception 'Identificador da perda já utilizado' using errcode='23505';
  end if;
  insert into gestao.perdas_material(id,item_cautela_id,quantidade,diex_referencia,diex_arquivo,justificativa,ator)
  values(p_id,p_item,p_quantidade,ref,p_id::text,motivo,auth.uid());
  insert into gestao.anexos_perda(id,pdf) values(p_id,arquivo);
  return p_id;
end;
$$;

create function gestao.documento_cautela(p_equipagem uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  documento jsonb;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  select jsonb_build_object('id',c.id,'data',c.criado_em,'finalidade',c.finalidade,'documento',c.dados_documento->>'referencia',
    'participantes',c.dados_documento->'participantes','situacao',s.situacao,'itens',(
      select coalesce(jsonb_agg(jsonb_build_object('codigo',m.codigo,'nome',m.nome,'quantidade',i.quantidade,
        'devolvido',p.devolvido,'pendente',p.pendente,'perdido',p.perdido) order by m.codigo),'[]'::jsonb)
      from gestao.itens_cautela i join gestao.pendencias_cautela p on p.item_cautela_id=i.id
      join gestao.materiais m on m.id=i.material_id where i.cautela_id=c.id
    ))
  into documento from gestao.cautelas c join gestao.situacao_cautelas s on s.id=c.id
  where c.equipagem_id=p_equipagem and c.id=p_id;
  if not found then raise exception 'Cautela não encontrada na equipagem' using errcode='22023'; end if;
  return documento;
end;
$$;

create function public.registrar_perda_documentada(p_equipagem uuid,p_id uuid,p_item uuid,
  p_quantidade integer,p_referencia text,p_pdf text,p_justificativa text) returns uuid
language sql set search_path='' as $$
  select gestao.registrar_perda_documentada(p_equipagem,p_id,p_item,p_quantidade,p_referencia,p_pdf,p_justificativa)
$$;
create function public.documento_cautela(p_equipagem uuid,p_id uuid) returns jsonb
language sql stable set search_path='' as $$ select gestao.documento_cautela(p_equipagem,p_id) $$;
revoke execute on function gestao.registrar_perda_documentada(uuid,uuid,uuid,integer,text,text,text),
  public.registrar_perda_documentada(uuid,uuid,uuid,integer,text,text,text),gestao.documento_cautela(uuid,uuid),
  public.documento_cautela(uuid,uuid) from public,anon;
grant execute on function gestao.registrar_perda_documentada(uuid,uuid,uuid,integer,text,text,text),
  public.registrar_perda_documentada(uuid,uuid,uuid,integer,text,text,text),gestao.documento_cautela(uuid,uuid),
  public.documento_cautela(uuid,uuid) to authenticated;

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
