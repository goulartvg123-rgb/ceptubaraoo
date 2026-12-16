create table gestao.arquivos_missao (
  id uuid primary key default gen_random_uuid(),
  registro_id uuid not null references gestao.acervo_operacional(id),
  categoria text not null check (categoria in ('foto','video','documento','relatorio')),
  nome text not null check (char_length(nome) between 1 and 180),
  tipo text not null check (tipo in ('image/jpeg','image/png','application/pdf','video/mp4','video/webm')),
  conteudo bytea not null check (octet_length(conteudo) between 8 and 5242880),
  resumo bytea generated always as (sha256(conteudo)) stored,
  autor uuid not null references gestao.perfis(usuario_id),
  criado_em timestamptz not null default now(),
  unique (registro_id,categoria,nome,resumo)
);
alter table gestao.arquivos_missao enable row level security;
revoke all on table gestao.arquivos_missao from public,anon,authenticated;

create function gestao.registrar_arquivo_missao(
  p_equipagem uuid,p_registro uuid,p_categoria text,p_nome text,p_tipo text,p_base64 text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  arquivo bytea;
  nome_arquivo text := btrim(p_nome);
  arquivo_id uuid;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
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
    and a.resumo=sha256(arquivo);
  if found then return arquivo_id; end if;
  if (select count(*) from gestao.arquivos_missao where registro_id=p_registro)>=300 then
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

create function gestao.consultar_arquivos_missao(p_equipagem uuid,p_registro uuid,p_arquivo uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if p_arquivo is not null then
    return (select jsonb_build_object('nome',x.nome,'tipo',x.tipo,'base64',encode(x.conteudo,'base64'))
      from gestao.arquivos_missao x join gestao.acervo_operacional a on a.id=x.registro_id
      where a.equipagem_id=p_equipagem and a.id=p_registro and x.id=p_arquivo);
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'categoria',x.categoria,'nome',x.nome,'tipo',x.tipo)
      order by x.criado_em,x.id),'[]'::jsonb)
    from gestao.arquivos_missao x join gestao.acervo_operacional a on a.id=x.registro_id
    where a.equipagem_id=p_equipagem and a.id=p_registro);
end;
$$;

create function public.registrar_arquivo_missao(
  p_equipagem uuid,p_registro uuid,p_categoria text,p_nome text,p_tipo text,p_base64 text
) returns uuid language sql set search_path='' as $$
  select gestao.registrar_arquivo_missao(p_equipagem,p_registro,p_categoria,p_nome,p_tipo,p_base64)
$$;

create function public.consultar_arquivos_missao(p_equipagem uuid,p_registro uuid,p_arquivo uuid default null)
returns jsonb language sql stable set search_path='' as $$
  select gestao.consultar_arquivos_missao(p_equipagem,p_registro,p_arquivo)
$$;

revoke execute on function gestao.registrar_arquivo_missao(uuid,uuid,text,text,text,text),
  public.registrar_arquivo_missao(uuid,uuid,text,text,text,text),
  gestao.consultar_arquivos_missao(uuid,uuid,uuid),
  public.consultar_arquivos_missao(uuid,uuid,uuid) from public,anon;
grant execute on function gestao.registrar_arquivo_missao(uuid,uuid,text,text,text,text),
  public.registrar_arquivo_missao(uuid,uuid,text,text,text,text),
  gestao.consultar_arquivos_missao(uuid,uuid,uuid),
  public.consultar_arquivos_missao(uuid,uuid,uuid) to authenticated;
