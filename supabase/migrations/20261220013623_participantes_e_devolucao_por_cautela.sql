create table gestao.participantes_historico_cautela (
  equipagem_id uuid not null references gestao.equipagens,
  militar_id uuid not null references gestao.militares,
  numero_chave text not null,
  primary key(equipagem_id,militar_id),
  unique(equipagem_id,numero_chave)
);
alter table gestao.participantes_historico_cautela enable row level security;
revoke all on gestao.participantes_historico_cautela from public,anon,authenticated;

create or replace function gestao.militares_da_equipagem(p_equipagem uuid) returns table(id uuid,nome text)
language sql stable set search_path='' as $$
  select m.id, concat_ws(' ',m.graduacao,m.nome_guerra)
  from gestao.militares m
  where m.ativo and (
    exists(select 1 from gestao.perfis p where p.militar_id=m.id and p.ativo and (
      p.usuario_id=auth.uid() or exists(select 1 from gestao.permissoes pe
        where pe.equipagem_id=p_equipagem and pe.usuario_id=p.usuario_id)))
    or exists(select 1 from gestao.participantes_historico_cautela h
      where h.equipagem_id=p_equipagem and h.militar_id=m.id)
  ) order by 2,1
$$;

create or replace function gestao.identidade_documental(p_militar uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('id',id,'graduacao',graduacao,'nome_completo',nome_completo,
    'nome_guerra',nome_guerra,'numero',numero,'funcao',funcao)
  from gestao.militares where id=p_militar
$$;

create function gestao.resolver_participante_cautela(p_equipagem uuid,p_pessoa jsonb) returns uuid
language plpgsql set search_path='' as $$
declare
  v_graduacao text := btrim(coalesce(p_pessoa->>'graduacao',''));
  v_numero text := btrim(coalesce(p_pessoa->>'numero',''));
  v_guerra text := btrim(coalesce(p_pessoa->>'nome_guerra',''));
  ids uuid[];
  militar gestao.militares%rowtype;
begin
  if length(v_graduacao) not between 1 and 50 or length(v_numero) not between 1 and 50
    or length(v_guerra) not between 1 and 100 then
    raise exception 'Informe graduação, número e nome de guerra dos participantes' using errcode='22023';
  end if;
  select array_agg(m.id) into ids
    from gestao.militares_da_equipagem(p_equipagem) e join gestao.militares m on m.id=e.id
    where lower(btrim(m.numero))=lower(v_numero);
  if cardinality(ids)>1 then
    raise exception 'O número informado corresponde a mais de um militar da equipagem' using errcode='22023';
  end if;
  if ids[1] is not null then
    select * into strict militar from gestao.militares where id=ids[1];
    if lower(btrim(militar.graduacao))<>lower(v_graduacao) or lower(btrim(militar.nome_guerra))<>lower(v_guerra) then
      raise exception 'Graduação ou nome de guerra diverge do militar já identificado pelo número informado' using errcode='22023';
    end if;
  else
    insert into gestao.militares(graduacao,numero,nome_guerra,nome_completo)
      values(v_graduacao,v_numero,v_guerra,v_guerra) returning * into militar;
  end if;
  insert into gestao.participantes_historico_cautela(equipagem_id,militar_id,numero_chave)
    values(p_equipagem,militar.id,lower(v_numero)) on conflict(equipagem_id,militar_id) do nothing;
  return militar.id;
end;
$$;
revoke execute on function gestao.resolver_participante_cautela(uuid,jsonb) from public,anon,authenticated;

create function gestao.emitir_cautela_com_participantes(
  p_equipagem uuid,p_id uuid,p_recebedor jsonb,p_entregador jsonb,
  p_finalidade text,p_documento text,p_itens jsonb,p_destino text,p_om_secao text,
  p_previsao_devolucao date,p_observacao text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  recebedor uuid;
  entregador uuid;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if gestao.autorizador_cautela(p_equipagem) is null then
    raise exception 'Vincule a conta do administrador a um militar ativo' using errcode='42501';
  end if;
  recebedor := gestao.resolver_participante_cautela(p_equipagem,p_recebedor);
  entregador := gestao.resolver_participante_cautela(p_equipagem,p_entregador);
  return gestao.emitir_cautela_documentada(p_equipagem,p_id,recebedor,entregador,
    p_finalidade,p_documento,p_itens,p_destino,p_om_secao,p_previsao_devolucao,p_observacao);
end;
$$;

create function public.emitir_cautela_com_participantes(
  p_equipagem uuid,p_id uuid,p_recebedor jsonb,p_entregador jsonb,
  p_finalidade text,p_documento text,p_itens jsonb,p_destino text,p_om_secao text,
  p_previsao_devolucao date,p_observacao text
) returns uuid language sql set search_path='' as $$
  select gestao.emitir_cautela_com_participantes(p_equipagem,p_id,p_recebedor,p_entregador,
    p_finalidade,p_documento,p_itens,p_destino,p_om_secao,p_previsao_devolucao,p_observacao)
$$;

create function gestao.contexto_fichas_cautela(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare dados jsonb;
begin
  dados := gestao.preparar_cautelas(p_equipagem);
  return dados || jsonb_build_object(
    'autorizador',gestao.autorizador_cautela(p_equipagem),
    'participantes_historico',case when gestao.autorizador_cautela(p_equipagem) is not null then (
      select coalesce(jsonb_agg(jsonb_build_object('numero',m.numero,'graduacao',m.graduacao,
        'nome_guerra',m.nome_guerra) order by m.nome_guerra,m.numero),'[]'::jsonb)
      from gestao.militares_da_equipagem(p_equipagem) e join gestao.militares m on m.id=e.id
      where nullif(btrim(m.numero),'') is not null
    ) else '[]'::jsonb end,
    'cautelas',(select coalesce(jsonb_agg(linha || jsonb_build_object(
      'referencia',c.dados_documento->>'referencia','previsao',c.dados_documento->'ficha'->>'previsao_devolucao',
      'recebedor',c.dados_documento->'participantes'->'recebedor'->>'nome_guerra') order by ord),'[]'::jsonb)
      from jsonb_array_elements(dados->'cautelas') with ordinality as x(linha,ord)
      join gestao.cautelas c on c.id=(linha->>'id')::uuid and c.equipagem_id=p_equipagem));
end;
$$;

create or replace function public.preparar_cautelas(p_equipagem uuid) returns jsonb
language sql stable set search_path='' as $$ select gestao.contexto_fichas_cautela(p_equipagem) $$;

create or replace function gestao.ficha_cautela(p_equipagem uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  documento jsonb;
begin
  documento := gestao.documento_cautela(p_equipagem,p_id);
  return documento || jsonb_build_object(
    'ficha',(select c.dados_documento->'ficha' from gestao.cautelas c
      where c.id=p_id and c.equipagem_id=p_equipagem),
    'ultima_devolucao',(select jsonb_build_object('data',d.registrado_em,'conferente',d.recebedor_snapshot,
      'observacao',(select string_agg(i.observacao,' · ' order by i.item_cautela_id)
        from gestao.itens_devolucao i where i.devolucao_id=d.id))
      from gestao.devolucoes d where d.cautela_id=p_id order by d.registrado_em desc,d.id limit 1),
    'pendencias',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'codigo',m.codigo,
      'nome',m.nome,'pendente',p.pendente) order by m.codigo,i.id),'[]'::jsonb)
      from gestao.itens_cautela i join gestao.materiais m on m.id=i.material_id
      join gestao.pendencias_cautela p on p.item_cautela_id=i.id
      where i.cautela_id=p_id and p.pendente>0));
end;
$$;

revoke execute on function gestao.contexto_fichas_cautela(uuid),
  gestao.emitir_cautela_com_participantes(uuid,uuid,jsonb,jsonb,text,text,jsonb,text,text,date,text),
  public.emitir_cautela_com_participantes(uuid,uuid,jsonb,jsonb,text,text,jsonb,text,text,date,text) from public,anon;
grant execute on function gestao.contexto_fichas_cautela(uuid),
  gestao.emitir_cautela_com_participantes(uuid,uuid,jsonb,jsonb,text,text,jsonb,text,text,date,text),
  public.emitir_cautela_com_participantes(uuid,uuid,jsonb,jsonb,text,text,jsonb,text,text,date,text) to authenticated;
