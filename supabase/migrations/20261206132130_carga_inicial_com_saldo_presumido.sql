alter table gestao.materiais add column saldo_inicial_presumido boolean not null default false;

create function gestao.cadastrar_material_com_origem(
  p_equipagem uuid, p_id uuid, p_codigo text, p_nome text, p_modelo text,
  p_carga integer, p_aptos integer, p_documento text, p_justificativa text, p_presumido boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  existente gestao.materiais%rowtype;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if p_presumido is null or (p_presumido and p_carga is distinct from p_aptos)
    or p_id is null or coalesce(p_carga,-1)<0 or coalesce(p_aptos,-1)<0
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


revoke execute on function gestao.cadastrar_material_com_origem(uuid,uuid,text,text,text,integer,integer,text,text,boolean)
from public,anon,authenticated;

create or replace function gestao.cadastrar_material(
  p_equipagem uuid,p_id uuid,p_codigo text,p_nome text,p_modelo text,
  p_carga integer,p_aptos integer,p_documento text,p_justificativa text
) returns uuid language sql security definer set search_path='' as $$
  select gestao.cadastrar_material_com_origem(p_equipagem,p_id,p_codigo,p_nome,p_modelo,
    p_carga,p_aptos,p_documento,p_justificativa,false)
$$;

create function gestao.lancar_carga_presumida(p_equipagem uuid,p_documento text,p_itens jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  item record;
  total integer:=0;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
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
  perform 1 from gestao.equipagens where id=p_equipagem for update;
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

create function public.lancar_carga_presumida(p_equipagem uuid,p_documento text,p_itens jsonb)
returns integer language sql set search_path='' as $$
  select gestao.lancar_carga_presumida(p_equipagem,p_documento,p_itens)
$$;
revoke execute on function gestao.lancar_carga_presumida(uuid,text,jsonb),public.lancar_carga_presumida(uuid,text,jsonb)
from public,anon;
grant execute on function gestao.lancar_carga_presumida(uuid,text,jsonb),public.lancar_carga_presumida(uuid,text,jsonb)
to authenticated;

create or replace function gestao.consultar_material_carga(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;

  return jsonb_build_object('condicoes', gestao.saldos_por_condicao(p_equipagem), 'materiais', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'codigo', m.codigo, 'nome', m.nome, 'modelo', m.modelo, 'carga', s.carga_oficial,
      'fisico', s.inventario_fisico, 'apto', s.apto_livre,
      'saldo_inicial_presumido', m.saldo_inicial_presumido,
      'ultima_conferencia', (
        select max(f.finalizado_em) from gestao.itens_conferencia i
        join gestao.conferencias f on f.id=i.conferencia_id
        where i.material_id=m.id and f.estado='finalizada'
      )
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
