create function gestao.emitir_cautela_documentada(
  p_equipagem uuid, p_id uuid, p_recebedor uuid, p_entregador uuid,
  p_finalidade text, p_documento text, p_itens jsonb, p_destino text, p_om_secao text,
  p_previsao_devolucao date, p_observacao text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ficha jsonb;
  anterior jsonb;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if char_length(btrim(coalesce(p_destino,''))) not between 1 and 240
    or char_length(btrim(coalesce(p_om_secao,'')))>140
    or char_length(btrim(coalesce(p_observacao,'')))>1000
    or p_previsao_devolucao is null then
    raise exception 'Informe destino, previsão de devolução e dados documentais válidos' using errcode='22023';
  end if;

  select dados_documento->'ficha' into anterior from gestao.cautelas
    where id=p_id and equipagem_id=p_equipagem and ator=auth.uid();
  if not found and p_previsao_devolucao<hoje then
    raise exception 'A previsão de devolução deve ser igual ou posterior à retirada' using errcode='22023';
  end if;
  ficha := jsonb_build_object('destino',btrim(p_destino),'om_secao',nullif(btrim(p_om_secao),''),
    'previsao_devolucao',p_previsao_devolucao,'observacao',nullif(btrim(p_observacao),''));
  if found and anterior is distinct from ficha then
    raise exception 'Os dados documentais da cautela já foram registrados' using errcode='23505';
  end if;
  perform gestao.emitir_cautela(p_equipagem,p_id,p_recebedor,p_entregador,p_finalidade,p_documento,p_itens);
  if anterior is null then
    update gestao.cautelas set dados_documento=dados_documento || jsonb_build_object('ficha',ficha)
      where id=p_id and equipagem_id=p_equipagem and ator=auth.uid();
  end if;
  return p_id;
end;
$$;

create function public.emitir_cautela_documentada(
  p_equipagem uuid, p_id uuid, p_recebedor uuid, p_entregador uuid,
  p_finalidade text, p_documento text, p_itens jsonb, p_destino text, p_om_secao text,
  p_previsao_devolucao date, p_observacao text
) returns uuid language sql set search_path='' as $$
  select gestao.emitir_cautela_documentada(p_equipagem,p_id,p_recebedor,p_entregador,p_finalidade,
    p_documento,p_itens,p_destino,p_om_secao,p_previsao_devolucao,p_observacao)
$$;

create function gestao.ficha_cautela(p_equipagem uuid,p_id uuid) returns jsonb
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
      from gestao.devolucoes d where d.cautela_id=p_id order by d.registrado_em desc,d.id limit 1));
end;
$$;

create or replace function public.documento_cautela(p_equipagem uuid,p_id uuid) returns jsonb
language sql stable set search_path='' as $$
  select gestao.ficha_cautela(p_equipagem,p_id)
$$;

create function gestao.autorizador_cautela(p_equipagem uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select gestao.identidade_documental(p.militar_id)
  from gestao.perfis p join gestao.militares m on m.id=p.militar_id and m.ativo
  where p.usuario_id=auth.uid() and p.ativo and gestao.eh_administrador_equipagem(p_equipagem)
$$;

create or replace function public.preparar_cautelas(p_equipagem uuid) returns jsonb
language sql stable set search_path='' as $$
  select gestao.preparar_cautelas(p_equipagem) ||
    jsonb_build_object('autorizador',gestao.autorizador_cautela(p_equipagem))
$$;

revoke execute on function gestao.emitir_cautela_documentada(uuid,uuid,uuid,uuid,text,text,jsonb,text,text,date,text),
  public.emitir_cautela_documentada(uuid,uuid,uuid,uuid,text,text,jsonb,text,text,date,text),
  gestao.ficha_cautela(uuid,uuid),gestao.autorizador_cautela(uuid) from public,anon;
grant execute on function gestao.emitir_cautela_documentada(uuid,uuid,uuid,uuid,text,text,jsonb,text,text,date,text),
  public.emitir_cautela_documentada(uuid,uuid,uuid,uuid,text,text,jsonb,text,text,date,text),
  gestao.ficha_cautela(uuid,uuid),gestao.autorizador_cautela(uuid) to authenticated;
