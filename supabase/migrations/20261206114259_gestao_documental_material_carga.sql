create function gestao.eh_administrador_equipagem(p_equipagem uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select gestao.pode_operar_equipagem(p_equipagem) and (
    gestao.eh_administrador_geral() or exists (
      select 1 from gestao.permissoes where usuario_id=auth.uid()
        and equipagem_id=p_equipagem and papel='administrador'
    )
  )
$$;

create function gestao.cadastrar_material(
  p_equipagem uuid, p_id uuid, p_codigo text, p_nome text, p_modelo text,
  p_carga integer, p_aptos integer, p_documento text, p_justificativa text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  existente gestao.materiais%rowtype;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if p_id is null or coalesce(p_carga,-1)<0 or coalesce(p_aptos,-1)<0
    or char_length(btrim(coalesce(p_codigo,''))) not between 1 and 80
    or char_length(btrim(coalesce(p_nome,''))) not between 1 and 200
    or char_length(btrim(coalesce(p_modelo,'')))>100
    or char_length(btrim(coalesce(p_documento,''))) not between 1 and 200
    or char_length(btrim(coalesce(p_justificativa,''))) not between 1 and 1000 then
    raise exception 'Informe identificação, saldos iniciais e documentação válidos' using errcode='22023';
  end if;
  perform 1 from gestao.equipagens where id=p_equipagem for update;
  select * into existente from gestao.materiais where id=p_id;
  if found then
    if existente.equipagem_id=p_equipagem and existente.codigo=btrim(p_codigo)
      and existente.nome=btrim(p_nome) and existente.modelo is not distinct from nullif(btrim(p_modelo),'')
      and exists(select 1 from gestao.material_carga where material_id=p_id and tipo='inicial'
        and quantidade_nova=p_carga and documento=btrim(p_documento)
        and justificativa=btrim(p_justificativa) and ator=auth.uid())
      and (p_aptos=0 or exists(select 1 from gestao.movimentos_material where id=p_id
        and material_id=p_id and quantidade=p_aptos and ator=auth.uid()))
      and (p_aptos>0 or not exists(select 1 from gestao.movimentos_material where id=p_id)) then return p_id; end if;
    raise exception 'Identificador de cadastro já utilizado' using errcode='23505';
  end if;
  insert into gestao.materiais(id,equipagem_id,codigo,nome,modelo)
  values(p_id,p_equipagem,btrim(p_codigo),btrim(p_nome),nullif(btrim(p_modelo),''));
  insert into gestao.material_carga(material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
  values(p_id,0,p_carga,'inicial',btrim(p_documento),btrim(p_justificativa),auth.uid());
  if p_aptos>0 then
    insert into gestao.movimentos_material(id,material_id,origem,destino,quantidade,documento,justificativa,ator)
    values(p_id,p_id,'externo','apto_livre',p_aptos,btrim(p_documento),btrim(p_justificativa),auth.uid());
  end if;
  return p_id;
end;
$$;

create function gestao.lancar_material(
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
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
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
  insert into gestao.material_carga(id,material_id,quantidade_anterior,quantidade_nova,tipo,documento,justificativa,ator)
  values(p_id,p_material,anterior,novo,p_tipo,doc,motivo,auth.uid());
  return p_id;
end;
$$;

create function gestao.saldos_por_condicao(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return coalesce((
    select jsonb_object_agg(material_id, saldos)
    from (
      select e.material_id,jsonb_object_agg(e.condicao,e.saldo) saldos
      from (
        select a.material_id,a.condicao,sum(a.qtd) saldo
        from gestao.movimentos_material v join gestao.materiais m on m.id=v.material_id
        cross join lateral (values(v.material_id,v.origem,-v.quantidade),(v.material_id,v.destino,v.quantidade)) a(material_id,condicao,qtd)
        where m.equipagem_id=p_equipagem and a.condicao<>'externo'
        group by a.material_id,a.condicao
      ) e group by e.material_id
    ) dados
  ),'{}'::jsonb);
end;
$$;

create function public.cadastrar_material(p_equipagem uuid,p_id uuid,p_codigo text,p_nome text,p_modelo text,
  p_carga integer,p_aptos integer,p_documento text,p_justificativa text)
returns uuid language sql set search_path='' as $$
  select gestao.cadastrar_material(p_equipagem,p_id,p_codigo,p_nome,p_modelo,p_carga,p_aptos,p_documento,p_justificativa)
$$;
create function public.lancar_material(p_equipagem uuid,p_material uuid,p_id uuid,p_tipo text,p_quantidade integer,
  p_documento text,p_justificativa text)
returns uuid language sql set search_path='' as $$
  select gestao.lancar_material(p_equipagem,p_material,p_id,p_tipo,p_quantidade,p_documento,p_justificativa)
$$;
create function public.saldos_por_condicao(p_equipagem uuid)
returns jsonb language sql stable set search_path='' as $$ select gestao.saldos_por_condicao(p_equipagem) $$;

revoke execute on function gestao.eh_administrador_equipagem(uuid) from public,anon,authenticated;
revoke execute on function gestao.cadastrar_material(uuid,uuid,text,text,text,integer,integer,text,text),
  public.cadastrar_material(uuid,uuid,text,text,text,integer,integer,text,text),
  gestao.lancar_material(uuid,uuid,uuid,text,integer,text,text), public.lancar_material(uuid,uuid,uuid,text,integer,text,text),
  gestao.saldos_por_condicao(uuid),public.saldos_por_condicao(uuid) from public,anon;
grant execute on function gestao.cadastrar_material(uuid,uuid,text,text,text,integer,integer,text,text),
  public.cadastrar_material(uuid,uuid,text,text,text,integer,integer,text,text),
  gestao.lancar_material(uuid,uuid,uuid,text,integer,text,text), public.lancar_material(uuid,uuid,uuid,text,integer,text,text),
  gestao.saldos_por_condicao(uuid),public.saldos_por_condicao(uuid) to authenticated;

create or replace function gestao.consultar_material_carga(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;

  return jsonb_build_object('condicoes', gestao.saldos_por_condicao(p_equipagem), 'materiais', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'codigo', m.codigo, 'nome', m.nome, 'modelo', m.modelo, 'carga', s.carga_oficial,
      'fisico', s.inventario_fisico, 'apto', s.apto_livre
    ) order by m.codigo, m.modelo, m.id), '[]'::jsonb)
    from gestao.materiais m
    left join gestao.saldos_material s on s.material_id = m.id
    where m.equipagem_id = p_equipagem and m.ativo
  ), 'conferencias', (
    select coalesce(jsonb_agg(to_jsonb(c) order by c.criado_em desc, c.id desc), '[]'::jsonb)
    from (
      select f.id, f.tipo, f.estado, f.criado_em, f.finalizado_em
      from gestao.conferencias f where f.equipagem_id = p_equipagem
      order by f.criado_em desc, f.id desc limit 100
    ) c
  ));
end;
$$;
