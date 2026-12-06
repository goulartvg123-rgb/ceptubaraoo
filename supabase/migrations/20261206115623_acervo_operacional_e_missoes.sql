create table gestao.acervo_operacional (
  id uuid primary key,
  equipagem_id uuid not null references gestao.equipagens(id),
  tipo text not null check (tipo in ('missao','foto','documento','manual','procedimento','conhecimento_pratico')),
  natureza text not null check (natureza in ('oficial','pratica','operacional')),
  titulo text not null check (char_length(titulo) between 1 and 200),
  referencia text not null check (char_length(referencia) between 1 and 300),
  descricao text not null check (char_length(descricao)<=2000),
  data_referencia date,
  autor uuid not null references gestao.perfis(usuario_id),
  registrado_em timestamptz not null default now(),
  check ((tipo in ('documento','manual','procedimento') and natureza='oficial')
    or (tipo='conhecimento_pratico' and natureza='pratica')
    or (tipo in ('missao','foto') and natureza='operacional'))
);
alter table gestao.acervo_operacional enable row level security;
revoke all on table gestao.acervo_operacional from anon,authenticated;
create index acervo_operacional_equipagem_registro_idx on gestao.acervo_operacional(equipagem_id,registrado_em desc,id);

create trigger registrar_auditoria after insert or update or delete on gestao.acervo_operacional
for each row execute function gestao.registrar_auditoria();

create function gestao.consultar_acervo(p_equipagem uuid,p_registro uuid default null)
returns setof gestao.acervo_operacional language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then raise exception 'Acesso negado à equipagem' using errcode='42501'; end if;
  return query select a.* from gestao.acervo_operacional a
  where a.equipagem_id=p_equipagem and (p_registro is null or a.id=p_registro)
  order by a.registrado_em desc,a.id limit 100;
end;
$$;

create function gestao.registrar_acervo(p_equipagem uuid,p_id uuid,p_tipo text,p_titulo text,
  p_referencia text,p_descricao text,p_data date) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  natureza_documento text;
  r gestao.acervo_operacional%rowtype;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  natureza_documento := case
    when p_tipo in ('documento','manual','procedimento') then 'oficial'
    when p_tipo='conhecimento_pratico' then 'pratica'
    when p_tipo in ('missao','foto') then 'operacional' end;
  if p_id is null or natureza_documento is null
    or char_length(btrim(coalesce(p_titulo,''))) not between 1 and 200
    or char_length(btrim(coalesce(p_referencia,''))) not between 1 and 300
    or char_length(btrim(coalesce(p_descricao,'')))>2000 then
    raise exception 'Informe a identificação e referência do registro' using errcode='22023';
  end if;
  perform 1 from gestao.equipagens where id=p_equipagem for update;
  select * into r from gestao.acervo_operacional where id=p_id;
  if found then
    if r.equipagem_id=p_equipagem and r.autor=auth.uid() and r.tipo=p_tipo and r.titulo=btrim(p_titulo)
      and r.referencia=btrim(p_referencia) and r.descricao=btrim(coalesce(p_descricao,''))
      and r.data_referencia is not distinct from p_data then return p_id; end if;
    raise exception 'Identificador do registro já utilizado' using errcode='23505';
  end if;
  insert into gestao.acervo_operacional(id,equipagem_id,tipo,natureza,titulo,referencia,descricao,data_referencia,autor)
  values(p_id,p_equipagem,p_tipo,natureza_documento,btrim(p_titulo),btrim(p_referencia),
    btrim(coalesce(p_descricao,'')),p_data,auth.uid());
  return p_id;
end;
$$;

create function public.consultar_acervo(p_equipagem uuid,p_registro uuid default null) returns setof gestao.acervo_operacional
language sql stable set search_path='' as $$ select * from gestao.consultar_acervo(p_equipagem,p_registro) $$;
create function public.registrar_acervo(p_equipagem uuid,p_id uuid,p_tipo text,p_titulo text,
  p_referencia text,p_descricao text,p_data date) returns uuid language sql set search_path='' as $$
  select gestao.registrar_acervo(p_equipagem,p_id,p_tipo,p_titulo,p_referencia,p_descricao,p_data)
$$;
revoke execute on function gestao.consultar_acervo(uuid,uuid),public.consultar_acervo(uuid,uuid),
  gestao.registrar_acervo(uuid,uuid,text,text,text,text,date),public.registrar_acervo(uuid,uuid,text,text,text,text,date) from public,anon;
grant execute on function gestao.consultar_acervo(uuid,uuid),public.consultar_acervo(uuid,uuid),
  gestao.registrar_acervo(uuid,uuid,text,text,text,text,date),public.registrar_acervo(uuid,uuid,text,text,text,text,date) to authenticated;
