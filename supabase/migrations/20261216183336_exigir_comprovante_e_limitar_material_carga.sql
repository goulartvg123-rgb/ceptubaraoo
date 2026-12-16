create table gestao.comprovantes_material_carga (
  equipagem_id uuid not null references gestao.equipagens(id),
  referencia text not null,
  conteudo bytea not null check (octet_length(conteudo) between 8 and 2097152),
  ator uuid not null references gestao.perfis(usuario_id),
  registrado_em timestamptz not null default now(),
  primary key (equipagem_id, referencia)
);

alter table gestao.comprovantes_material_carga enable row level security;
revoke all on gestao.comprovantes_material_carga from public, anon, authenticated;

create function gestao.registrar_comprovante_material(p_equipagem uuid,p_documento text,p_pdf text)
returns void language plpgsql security definer set search_path='' as $$
declare
  documento text := lower(btrim(p_documento));
  arquivo bytea;
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Somente o Administrador Geral pode registrar documentos de material-carga' using errcode='42501';
  end if;
  if char_length(coalesce(documento,'')) not between 1 and 200
    or char_length(coalesce(p_pdf,'')) not between 12 and 2796204 then
    raise exception 'Informe a referência e anexe o documento em PDF de até 2 MiB' using errcode='22023';
  end if;
  arquivo := decode(p_pdf,'base64');
  if substring(arquivo from 1 for 5) <> convert_to('%PDF-','UTF8') then
    raise exception 'O comprovante precisa ser um PDF' using errcode='22023';
  end if;
  insert into gestao.comprovantes_material_carga(equipagem_id,referencia,conteudo,ator)
  values(p_equipagem,documento,arquivo,auth.uid())
  on conflict(equipagem_id,referencia) do nothing;
  if not exists(select 1 from gestao.comprovantes_material_carga c
      where c.equipagem_id=p_equipagem and c.referencia=documento and c.conteudo=arquivo) then
    raise exception 'Esta referência já está associada a outro PDF' using errcode='23505';
  end if;
end;
$$;

create function public.registrar_comprovante_material(p_equipagem uuid,p_documento text,p_pdf text)
returns void language sql set search_path='' as $$
  select gestao.registrar_comprovante_material(p_equipagem,p_documento,p_pdf)
$$;

revoke execute on function gestao.registrar_comprovante_material(uuid,text,text),
  public.registrar_comprovante_material(uuid,text,text) from public, anon;
grant execute on function gestao.registrar_comprovante_material(uuid,text,text),
  public.registrar_comprovante_material(uuid,text,text) to authenticated;

create function gestao.proteger_carga_documental(p_equipagem uuid,p_documento text)
returns void language plpgsql set search_path='' as $$
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Somente o Administrador Geral pode alterar o material-carga' using errcode='42501';
  end if;
  perform 1 from gestao.equipagens where id=p_equipagem for update;
  if not found or not gestao.eh_administrador_geral() then
    raise exception 'Equipagem indisponível ou acesso revogado' using errcode='42501';
  end if;
  if not exists(select 1 from gestao.comprovantes_material_carga c
    where c.equipagem_id=p_equipagem and c.referencia=lower(btrim(p_documento))) then
    raise exception 'Anexe o documento que respalda este lançamento' using errcode='22023';
  end if;
end;
$$;
revoke execute on function gestao.proteger_carga_documental(uuid,text) from public, anon, authenticated;


create or replace function gestao.cadastrar_material_com_origem(
  p_equipagem uuid, p_id uuid, p_codigo text, p_nome text, p_modelo text,
  p_carga integer, p_aptos integer, p_documento text, p_justificativa text, p_presumido boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  existente gestao.materiais%rowtype;
begin
  perform gestao.proteger_carga_documental(p_equipagem,p_documento);
  if p_presumido is null or (p_presumido and p_carga is distinct from p_aptos)
    or p_id is null or coalesce(p_carga,-1)<0 or coalesce(p_aptos,-1)<0 or p_aptos>p_carga
    or char_length(btrim(coalesce(p_codigo,''))) not between 1 and 80
    or char_length(btrim(coalesce(p_nome,''))) not between 1 and 200
    or char_length(btrim(coalesce(p_modelo,'')))>100
    or char_length(btrim(coalesce(p_documento,''))) not between 1 and 200
    or char_length(btrim(coalesce(p_justificativa,''))) not between 1 and 1000 then
    raise exception 'Informe identificação, saldos iniciais e documentação válidos' using errcode='22023';
  end if;
  select * into existente from gestao.materiais where id=p_id;
  if found then
    if existente.saldo_inicial_presumido=p_presumido and existente.equipagem_id=p_equipagem and existente.codigo=btrim(p_codigo)
      and existente.nome=btrim(p_nome) and existente.modelo is not distinct from nullif(btrim(p_modelo),'')
      and exists(select 1 from gestao.material_carga where material_id=p_id and tipo='inicial'
        and quantidade_nova=p_carga and documento=btrim(p_documento)
        and justificativa=btrim(p_justificativa) and ator=auth.uid())
      and (p_aptos=0 or exists(select 1 from gestao.movimentos_material where id=p_id
        and material_id=p_id and quantidade=p_aptos and ator=auth.uid()))
      and (p_aptos>0 or not exists(select 1 from gestao.movimentos_material where id=p_id)) then return p_id; end if;
    raise exception 'Identificador de cadastro já utilizado' using errcode='23505';
  end if;
  insert into gestao.materiais(id,equipagem_id,codigo,nome,modelo,saldo_inicial_presumido)
  values(p_id,p_equipagem,btrim(p_codigo),btrim(p_nome),nullif(btrim(p_modelo),''),p_presumido);
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
  values(p_id,0,p_carga,'inicial',btrim(p_documento),btrim(p_justificativa),auth.uid());
  if p_aptos>0 then
    insert into gestao.movimentos_material(id,material_id,origem,destino,quantidade,documento,justificativa,ator,presumido)
    values(p_id,p_id,'externo','apto_livre',p_aptos,btrim(p_documento),btrim(p_justificativa),auth.uid(),p_presumido);
  end if;
  return p_id;
end;
$$;

create or replace function gestao.lancar_carga_presumida(p_equipagem uuid,p_documento text,p_itens jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  item record;
  total integer:=0;
begin
  perform gestao.proteger_carga_documental(p_equipagem,p_documento);
  if jsonb_typeof(p_itens) is distinct from 'array' then
    raise exception 'Informe uma lista de materiais' using errcode='22023';
  end if;
  if jsonb_array_length(p_itens) not between 1 and 1000 then
    raise exception 'Informe de 1 a 1000 materiais' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_to_recordset(p_itens) t(codigo text)
    group by upper(btrim(codigo)) having count(*)>1) then
    raise exception 'A lista contém códigos duplicados' using errcode='22023';
  end if;
  for item in select * from jsonb_to_recordset(p_itens) t(codigo text,nome text,modelo text,carga integer)
  loop
    if exists(select 1 from gestao.materiais m where m.equipagem_id=p_equipagem
      and upper(btrim(m.codigo))=upper(btrim(item.codigo))
      and m.id<>md5(p_equipagem::text||':'||upper(btrim(item.codigo)))::uuid) then
      raise exception 'Código já cadastrado na equipagem: %', item.codigo using errcode='23505';
    end if;
    perform gestao.cadastrar_material_com_origem(p_equipagem,
      md5(p_equipagem::text||':'||upper(btrim(item.codigo)))::uuid,
      upper(btrim(item.codigo)),item.nome,item.modelo,item.carga,item.carga,p_documento,
      'Saldo inicial documental presumido. Conferência física e avaliação da condição pendentes.',true);
    total:=total+1;
  end loop;
  return total;
end;
$$;

create or replace function gestao.lancar_material(
  p_equipagem uuid,p_material uuid,p_id uuid,p_tipo text,p_quantidade integer,p_documento text,p_justificativa text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  anterior integer;
  novo integer;
  origem text;
  destino text;
  doc text := btrim(p_documento);
  motivo text := btrim(p_justificativa);
  carga gestao.material_carga%rowtype;
  movimento gestao.movimentos_material%rowtype;
  saldo gestao.saldos_material%rowtype;
begin
  perform gestao.proteger_carga_documental(p_equipagem,p_documento);
  if p_id is null or p_tipo is null or p_tipo not in ('incorporacao','descarga','retificacao','ajuste_entrada','ajuste_saida')
    or coalesce(p_quantidade,-1)<0 or (p_quantidade=0 and p_tipo<>'retificacao')
    or char_length(coalesce(doc,'')) not between 1 and 200
    or char_length(coalesce(motivo,'')) not between 1 and 1000 then
    raise exception 'Informe tipo, quantidade, documento e justificativa' using errcode='22023';
  end if;
  perform 1 from gestao.materiais where id=p_material and equipagem_id=p_equipagem and ativo for update;
  if not found then raise exception 'Material ativo não encontrado na equipagem' using errcode='22023'; end if;

  if p_tipo in ('ajuste_entrada','ajuste_saida') then
    origem := case when p_tipo='ajuste_entrada' then 'externo' else 'apto_livre' end;
    destino := case when origem='externo' then 'apto_livre' else 'externo' end;
    select * into movimento from gestao.movimentos_material where id=p_id;
    if found then
      if movimento.material_id=p_material and movimento.ator=auth.uid() and movimento.origem=origem
        and movimento.destino=destino and movimento.quantidade=p_quantidade and movimento.documento=doc
        and movimento.justificativa=motivo then return p_id; end if;
      raise exception 'Identificador de movimento já utilizado' using errcode='23505';
    end if;
    select * into saldo from gestao.saldos_material where material_id=p_material;
    if p_tipo='ajuste_entrada' and (saldo.carga_oficial is null or saldo.inventario_fisico+p_quantidade>saldo.carga_oficial) then
      raise exception 'A entrada excede a carga oficial. Registre primeiro o documento de incorporação' using errcode='22023';
    end if;
    if p_tipo='ajuste_saida' and p_quantidade>saldo.apto_livre then
      raise exception 'A saída excede o saldo apto e livre' using errcode='22023';
    end if;
    insert into gestao.movimentos_material(id,material_id,origem,destino,quantidade,documento,justificativa,ator)
    values(p_id,p_material,origem,destino,p_quantidade,doc,motivo,auth.uid());
    return p_id;
  end if;

  select * into carga from gestao.material_carga where id=p_id;
  if found then
    if carga.material_id=p_material and carga.ator=auth.uid() and carga.tipo=p_tipo
      and carga.documento=doc and carga.justificativa=motivo and p_quantidade=(case p_tipo
        when 'incorporacao' then carga.quantidade_nova-carga.quantidade_anterior
        when 'descarga' then carga.quantidade_anterior-carga.quantidade_nova
        else carga.quantidade_nova end) then return p_id; end if;
    raise exception 'Identificador de lançamento já utilizado' using errcode='23505';
  end if;
  select quantidade_nova into anterior from gestao.material_carga where material_id=p_material order by ordem desc limit 1;
  if not found then raise exception 'Cadastre a carga inicial' using errcode='22023'; end if;
  novo := case p_tipo when 'incorporacao' then anterior+p_quantidade
    when 'descarga' then anterior-p_quantidade else p_quantidade end;
  if novo<0 or novo=anterior then raise exception 'A alteração deve gerar saldo oficial válido e diferente' using errcode='22023'; end if;
  if exists(select 1 from gestao.material_carga where material_id=p_material and lower(btrim(documento))=lower(doc)) then
    raise exception 'A alteração da carga oficial exige uma nova referência documental para esta peça' using errcode='22023';
  end if;
  select * into saldo from gestao.saldos_material where material_id=p_material;
  if novo < saldo.inventario_fisico then
    raise exception 'A nova carga ficaria abaixo do saldo físico. Confira e regularize o saldo antes da alteração documental' using errcode='22023';
  end if;
  insert into gestao.material_carga(id,material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
  values(p_id,p_material,anterior,novo,p_tipo,doc,motivo,auth.uid());
  return p_id;
end;
$$;
