create table gestao.anexos_acervo (
  registro_id uuid primary key references gestao.acervo_operacional(id),
  tipo text not null check (tipo in ('application/pdf','image/jpeg','image/png')),
  conteudo bytea not null check (octet_length(conteudo) between 8 and 2097152),
  autor uuid not null references gestao.perfis(usuario_id),
  criado_em timestamptz not null default now()
);
alter table gestao.anexos_acervo enable row level security;
revoke all on table gestao.anexos_acervo from anon,authenticated;

create function gestao.auditar_anexo_acervo() returns trigger
language plpgsql set search_path='' as $$
begin
  insert into gestao.auditoria(ator,tabela,acao,depois)
  select auth.uid(),'anexos_acervo','INSERT',jsonb_build_object('registro_id',new.registro_id,
    'equipagem_id',a.equipagem_id,'tipo',new.tipo,'bytes',octet_length(new.conteudo))
  from gestao.acervo_operacional a where a.id=new.registro_id;
  return null;
end;
$$;
create trigger registrar_auditoria after insert on gestao.anexos_acervo
for each row execute function gestao.auditar_anexo_acervo();

create function gestao.acervo_anexar(p_equipagem uuid,p_registro uuid,p_tipo text,p_base64 text)
returns void language plpgsql security definer set search_path='' as $$
declare
  arquivo bytea;
  assinatura bytea;
  anterior gestao.anexos_acervo%rowtype;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  assinatura:=case p_tipo when 'application/pdf' then decode('255044462d','hex')
    when 'image/jpeg' then decode('ffd8ff','hex') when 'image/png' then decode('89504e470d0a1a0a','hex') end;
  if assinatura is null or char_length(coalesce(p_base64,'')) not between 12 and 2796204 then
    raise exception 'Envie PDF, JPEG ou PNG de até 2 MiB' using errcode='22023';
  end if;
  arquivo:=decode(p_base64,'base64');
  if octet_length(arquivo) not between 8 and 2097152
    or substring(arquivo from 1 for octet_length(assinatura))<>assinatura then
    raise exception 'O conteúdo não corresponde ao formato informado' using errcode='22023';
  end if;
  perform 1 from gestao.acervo_operacional where id=p_registro and equipagem_id=p_equipagem for no key update;
  if not found then raise exception 'Registro não encontrado na equipagem' using errcode='22023'; end if;
  select * into anterior from gestao.anexos_acervo where registro_id=p_registro;
  if found then
    if anterior.tipo=p_tipo and anterior.conteudo=arquivo then return; end if;
    raise exception 'Este registro já possui um anexo preservado' using errcode='23505';
  end if;
  insert into gestao.anexos_acervo(registro_id,tipo,conteudo,autor) values(p_registro,p_tipo,arquivo,auth.uid());
end;
$$;

create function gestao.acervo_anexo(p_equipagem uuid,p_registro uuid,p_conteudo boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (select jsonb_build_object('tipo',x.tipo,'base64',case when p_conteudo then encode(x.conteudo,'base64') end)
    from gestao.anexos_acervo x join gestao.acervo_operacional a on a.id=x.registro_id
    where a.equipagem_id=p_equipagem and a.id=p_registro);
end;
$$;
create function public.acervo_anexar(p_equipagem uuid,p_registro uuid,p_tipo text,p_base64 text)
returns void language sql set search_path='' as $$ select gestao.acervo_anexar(p_equipagem,p_registro,p_tipo,p_base64) $$;
create function public.acervo_anexo(p_equipagem uuid,p_registro uuid,p_conteudo boolean default false)
returns jsonb language sql stable set search_path='' as $$ select gestao.acervo_anexo(p_equipagem,p_registro,p_conteudo) $$;
revoke execute on function gestao.auditar_anexo_acervo() from public,anon,authenticated;
revoke execute on function gestao.acervo_anexar(uuid,uuid,text,text),public.acervo_anexar(uuid,uuid,text,text),
  gestao.acervo_anexo(uuid,uuid,boolean),public.acervo_anexo(uuid,uuid,boolean) from public,anon;
grant execute on function gestao.acervo_anexar(uuid,uuid,text,text),public.acervo_anexar(uuid,uuid,text,text),
  gestao.acervo_anexo(uuid,uuid,boolean),public.acervo_anexo(uuid,uuid,boolean) to authenticated;
