alter table gestao.arquivos_missao add column excluido_em timestamptz;
alter table gestao.anexos_acervo add column excluido_em timestamptz;

create unique index arquivos_missao_ativos_unicos
  on gestao.arquivos_missao(registro_id,categoria,nome,resumo) where excluido_em is null;
alter table gestao.arquivos_missao drop constraint arquivos_missao_registro_id_categoria_nome_resumo_key;

create function gestao.excluir_foto_acervo(p_equipagem uuid,p_registro uuid,p_arquivo uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  categoria_registro text;
  alvo text;
begin
  if not (gestao.eh_administrador_geral() or gestao.eh_administrador_equipagem(p_equipagem)) then
    raise exception 'Administração Geral ou da equipagem requerida' using errcode='42501';
  end if;

  select a.tipo into categoria_registro from gestao.acervo_operacional a
    where a.id=p_registro and a.equipagem_id=p_equipagem for no key update;
  if not found then return false; end if;
  if not (gestao.eh_administrador_geral() or gestao.eh_administrador_equipagem(p_equipagem)) then
    raise exception 'Administração Geral ou da equipagem requerida' using errcode='42501';
  end if;

  if p_arquivo is not null and categoria_registro='missao' then
    alvo := 'arquivos_missao';
    update gestao.arquivos_missao set excluido_em=now()
      where id=p_arquivo and registro_id=p_registro and categoria='foto' and excluido_em is null;
  elsif p_arquivo is null and categoria_registro in ('foto','missao') then
    alvo := 'anexos_acervo';
    update gestao.anexos_acervo set excluido_em=now()
      where registro_id=p_registro and tipo in ('image/jpeg','image/png') and excluido_em is null;
  else
    return false;
  end if;
  if not found then return false; end if;

  insert into gestao.auditoria(ator,tabela,acao,depois)
    values(auth.uid(),alvo,'UPDATE',jsonb_build_object('registro_id',p_registro,'equipagem_id',p_equipagem,
      'arquivo_id',p_arquivo,'excluido_em',now()));
  return true;
end;
$$;

create function public.excluir_foto_acervo(p_equipagem uuid,p_registro uuid,p_arquivo uuid default null)
returns boolean language sql set search_path='' as $$
  select gestao.excluir_foto_acervo(p_equipagem,p_registro,p_arquivo)
$$;
revoke execute on function gestao.excluir_foto_acervo(uuid,uuid,uuid),
  public.excluir_foto_acervo(uuid,uuid,uuid) from public,anon;
grant execute on function gestao.excluir_foto_acervo(uuid,uuid,uuid),
  public.excluir_foto_acervo(uuid,uuid,uuid) to authenticated;

create or replace function gestao.consultar_acervo(p_equipagem uuid,p_registro uuid default null)
returns setof gestao.acervo_operacional language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_visualizar_galeria() then
    raise exception 'Entre para visualizar a galeria' using errcode='42501';
  end if;
  if gestao.pode_operar_equipagem(p_equipagem) then
    return query select a.* from gestao.acervo_operacional a
      where a.equipagem_id=p_equipagem and (p_registro is null or a.id=p_registro)
        and not (a.tipo='foto' and exists(select 1 from gestao.anexos_acervo x
          where x.registro_id=a.id and x.excluido_em is not null))
      order by a.registrado_em desc,a.id limit 100;
    return;
  end if;
  return query select a.id,a.equipagem_id,a.tipo,a.natureza,a.titulo,
    null::text,null::text,a.data_referencia,null::uuid,null::timestamptz
    from gestao.acervo_operacional a
    where a.equipagem_id=p_equipagem
      and (p_registro is null or a.id=p_registro)
      and (
        (a.tipo='missao' and exists(select 1 from gestao.arquivos_missao x
          where x.registro_id=a.id and x.categoria='foto' and x.excluido_em is null))
        or (gestao.eh_administrador_geral() and a.tipo in ('foto','missao')
          and exists(select 1 from gestao.anexos_acervo x where x.registro_id=a.id
            and x.excluido_em is null and x.tipo in ('image/jpeg','image/png')))
      )
    order by a.registrado_em desc,a.id limit 100;
end;
$$;

create or replace function gestao.registrar_arquivo_missao(
  p_equipagem uuid,p_registro uuid,p_categoria text,p_nome text,p_tipo text,p_base64 text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  arquivo bytea;
  nome_arquivo text := btrim(p_nome);
  arquivo_id uuid;
begin
  if p_categoria='foto' then
    if not gestao.pode_operar_equipagem(p_equipagem) or not exists(
      select 1 from gestao.permissoes where equipagem_id=p_equipagem
        and usuario_id=auth.uid() and papel='operador'
    ) then
      raise exception 'Somente operadores da equipagem podem enviar fotos' using errcode='42501';
    end if;
  elsif not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  perform 1 from gestao.acervo_operacional
  where id=p_registro and equipagem_id=p_equipagem and tipo='missao' for no key update;
  if not found then raise exception 'Missão não encontrada na equipagem' using errcode='22023'; end if;
  if coalesce(char_length(nome_arquivo),0) not between 1 and 180 or nome_arquivo ~ '[[:cntrl:]/]' or strpos(nome_arquivo,chr(92))>0
    or char_length(coalesce(p_base64,'')) not between 12 and 6990508
    or not coalesce(case p_categoria
      when 'foto' then p_tipo in ('image/jpeg','image/png')
      when 'video' then p_tipo in ('video/mp4','video/webm')
      when 'documento' then p_tipo='application/pdf'
      when 'relatorio' then p_tipo='application/pdf' end,false) then
    raise exception 'Informe um arquivo do formato selecionado e de até 5 MiB' using errcode='22023';
  end if;
  arquivo := decode(p_base64,'base64');
  if octet_length(arquivo) not between 8 and 5242880 or not (case p_tipo
    when 'image/jpeg' then substring(arquivo from 1 for 3)=decode('ffd8ff','hex')
    when 'image/png' then substring(arquivo from 1 for 8)=decode('89504e470d0a1a0a','hex')
    when 'application/pdf' then substring(arquivo from 1 for 5)=convert_to('%PDF-','UTF8')
    when 'video/mp4' then substring(arquivo from 5 for 4)=convert_to('ftyp','UTF8')
    when 'video/webm' then substring(arquivo from 1 for 4)=decode('1a45dfa3','hex')
  end) then
    raise exception 'O conteúdo não corresponde ao formato informado' using errcode='22023';
  end if;
  select id into arquivo_id from gestao.arquivos_missao a
    where a.registro_id=p_registro and a.categoria=p_categoria and a.nome=nome_arquivo
    and a.resumo=sha256(arquivo) and a.excluido_em is null;
  if found then return arquivo_id; end if;
  if (select count(*) from gestao.arquivos_missao where registro_id=p_registro and excluido_em is null)>=300 then
    raise exception 'A missão atingiu o limite de 300 arquivos' using errcode='22023';
  end if;
  insert into gestao.arquivos_missao(registro_id,categoria,nome,tipo,conteudo,autor)
    values(p_registro,p_categoria,nome_arquivo,p_tipo,arquivo,auth.uid()) returning id into arquivo_id;
  insert into gestao.auditoria(ator,tabela,acao,depois)
    values(auth.uid(),'arquivos_missao','INSERT',jsonb_build_object('id',arquivo_id,'registro_id',p_registro,
      'equipagem_id',p_equipagem,'categoria',p_categoria,'tipo',p_tipo,'bytes',octet_length(arquivo)));
  return arquivo_id;
end;
$$;

create or replace function gestao.consultar_arquivos_missao(p_equipagem uuid,p_registro uuid,p_arquivo uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  acesso_operacional boolean := gestao.pode_operar_equipagem(p_equipagem);
begin
  if not gestao.pode_visualizar_galeria() then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if p_arquivo is not null then
    return (select jsonb_build_object('nome',x.nome,'tipo',x.tipo,'base64',encode(x.conteudo,'base64'))
      from gestao.arquivos_missao x join gestao.acervo_operacional a on a.id=x.registro_id
      where a.equipagem_id=p_equipagem and a.id=p_registro and x.id=p_arquivo and x.excluido_em is null
        and (acesso_operacional or x.categoria='foto'));
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'categoria',x.categoria,'nome',x.nome,'tipo',x.tipo)
      order by x.criado_em,x.id),'[]'::jsonb)
    from gestao.arquivos_missao x join gestao.acervo_operacional a on a.id=x.registro_id
    where a.equipagem_id=p_equipagem and a.id=p_registro and x.excluido_em is null
      and (acesso_operacional or x.categoria='foto'));
end;
$$;

create or replace function gestao.acervo_anexo(p_equipagem uuid,p_registro uuid,p_conteudo boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not (gestao.pode_operar_equipagem(p_equipagem) or gestao.eh_administrador_geral()) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (select jsonb_build_object('tipo',x.tipo,'base64',case when p_conteudo then encode(x.conteudo,'base64') end)
    from gestao.anexos_acervo x join gestao.acervo_operacional a on a.id=x.registro_id
    where a.equipagem_id=p_equipagem and a.id=p_registro and x.excluido_em is null
      and (gestao.pode_operar_equipagem(p_equipagem)
        or (a.tipo in ('foto','missao') and x.tipo in ('image/jpeg','image/png'))));
end;
$$;

create or replace function gestao.referencia_material(p_equipagem uuid, p_material uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (
    select jsonb_build_object('id',a.id,'titulo',a.titulo,'referencia',a.referencia,'tipo_anexo',x.tipo)
    from gestao.referencias_material r
    join gestao.materiais m on m.id=r.id
    join gestao.acervo_operacional a on a.id=r.registro_id
    left join gestao.anexos_acervo x on x.registro_id=a.id and x.excluido_em is null
    where m.id=p_material and m.ativo and m.equipagem_id=p_equipagem and a.equipagem_id=p_equipagem
  );
end;
$$;
