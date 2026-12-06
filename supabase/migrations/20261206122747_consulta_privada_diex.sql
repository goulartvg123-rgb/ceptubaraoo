create function gestao.consultar_perdas_cautela(p_equipagem uuid,p_cautela uuid)
returns table(id uuid, referencia text, quantidade integer, tem_anexo boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  return query select p.id,p.diex_referencia,p.quantidade,a.id is not null
    from gestao.perdas_material p join gestao.itens_cautela i on i.id=p.item_cautela_id
    left join gestao.anexos_perda a on a.id=p.id
    where i.equipagem_id=p_equipagem and i.cautela_id=p_cautela
    order by p.registrado_em desc,p.id;
end;
$$;
create function gestao.baixar_diex(p_equipagem uuid,p_perda uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare arquivo text;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  select encode(a.pdf,'base64') into arquivo from gestao.anexos_perda a
    join gestao.perdas_material p on p.id=a.id
    join gestao.itens_cautela i on i.id=p.item_cautela_id
    where i.equipagem_id=p_equipagem and p.id=p_perda;
  if not found then raise exception 'DIEx indisponível nesta equipagem' using errcode='22023'; end if;
  return arquivo;
end;
$$;
create function public.consultar_perdas_cautela(p_equipagem uuid,p_cautela uuid)
returns table(id uuid, referencia text, quantidade integer, tem_anexo boolean)
language sql stable set search_path='' as $$ select * from gestao.consultar_perdas_cautela(p_equipagem,p_cautela) $$;
create function public.baixar_diex(p_equipagem uuid,p_perda uuid) returns text
language sql stable set search_path='' as $$ select gestao.baixar_diex(p_equipagem,p_perda) $$;
revoke execute on function gestao.consultar_perdas_cautela(uuid,uuid), public.consultar_perdas_cautela(uuid,uuid),
  gestao.baixar_diex(uuid,uuid), public.baixar_diex(uuid,uuid) from public,anon;
grant execute on function gestao.consultar_perdas_cautela(uuid,uuid), public.consultar_perdas_cautela(uuid,uuid),
  gestao.baixar_diex(uuid,uuid), public.baixar_diex(uuid,uuid) to authenticated;
