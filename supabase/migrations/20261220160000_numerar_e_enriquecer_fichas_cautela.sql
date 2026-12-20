alter table gestao.equipagens add column prefixo_cautela text unique
  check (prefixo_cautela ~ '^[A-Z]{3}$');
update gestao.equipagens e set prefixo_cautela=p.prefixo
from (values ('bailey','BLY'),('portada_leve','PTL'),('passadeira','PSL'),
  ('cordas','SCD'),('bote','BTE'),('motor_popa','MDP')) p(codigo,prefixo)
where e.codigo=p.codigo;
alter table gestao.cautelas add column numero_apresentacao text unique;
create table gestao.sequencias_cautela (
  equipagem_id uuid not null references gestao.equipagens,
  exercicio integer not null,
  ultimo bigint not null check (ultimo>0),
  primary key(equipagem_id,exercicio)
);
alter table gestao.sequencias_cautela enable row level security;
revoke all on gestao.sequencias_cautela from public,anon,authenticated;

create function gestao.proximo_numero_cautela(p_equipagem uuid,p_instante timestamptz) returns text
language plpgsql security definer set search_path='' as $$
declare
  dia date;
  prefixo text;
  sequencial text;
begin
  select prefixo_cautela into prefixo from gestao.equipagens where id=p_equipagem for update;
  if prefixo is null then
    raise exception 'Configure o prefixo da equipagem antes de emitir cautelas' using errcode='22023';
  end if;
  dia := (p_instante at time zone 'America/Sao_Paulo')::date;
  insert into gestao.sequencias_cautela(equipagem_id,exercicio,ultimo)
    values(p_equipagem,extract(year from dia)::integer,1)
    on conflict(equipagem_id,exercicio) do update set ultimo=gestao.sequencias_cautela.ultimo+1
    returning ultimo::text into sequencial;
  return prefixo||' '||to_char(dia,'DDMMYY')||' '||
    lpad(sequencial,greatest(3,length(sequencial)),'0');
end;
$$;
revoke execute on function gestao.proximo_numero_cautela(uuid,timestamptz) from public,anon,authenticated;
create function gestao.numerar_cautela() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  new.criado_em := clock_timestamp();
  new.numero_apresentacao := gestao.proximo_numero_cautela(new.equipagem_id,new.criado_em);
  return new;
end;
$$;
revoke execute on function gestao.numerar_cautela() from public,anon,authenticated;
create trigger numerar_cautela before insert on gestao.cautelas
  for each row execute function gestao.numerar_cautela();

create function gestao.configurar_prefixo_cautela(p_equipagem uuid,p_prefixo text) returns text
language plpgsql security definer set search_path='' as $$
declare
  prefixo text := upper(btrim(p_prefixo));
begin
  if not gestao.eh_administrador_geral() then
    raise exception 'Administração geral requerida' using errcode='42501';
  end if;
  if not coalesce(prefixo ~ '^[A-Z]{3}$',false) then
    raise exception 'Informe um prefixo de três letras' using errcode='22023';
  end if;
  if exists(select 1 from gestao.cautelas
    where equipagem_id<>p_equipagem and split_part(numero_apresentacao,' ',1)=prefixo) then
    raise exception 'Prefixo pertence ao histórico de outra equipagem' using errcode='23505';
  end if;
  update gestao.equipagens set prefixo_cautela=prefixo where id=p_equipagem;
  if not found then raise exception 'Equipagem não encontrada' using errcode='22023'; end if;
  return prefixo;
end;
$$;
create function public.configurar_prefixo_cautela(p_equipagem uuid,p_prefixo text) returns text
language sql set search_path='' as $$
  select gestao.configurar_prefixo_cautela(p_equipagem,p_prefixo)
$$;
revoke execute on function gestao.configurar_prefixo_cautela(uuid,text),public.configurar_prefixo_cautela(uuid,text) from public,anon;
grant execute on function gestao.configurar_prefixo_cautela(uuid,text),public.configurar_prefixo_cautela(uuid,text) to authenticated;

create or replace function gestao.contexto_fichas_cautela(p_equipagem uuid) returns jsonb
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
      'referencia',coalesce(c.numero_apresentacao,c.dados_documento->>'referencia'),'previsao',c.dados_documento->'ficha'->>'previsao_devolucao',
      'recebedor',c.dados_documento->'participantes'->'recebedor'->>'nome_guerra') order by ord),'[]'::jsonb)
      from jsonb_array_elements(dados->'cautelas') with ordinality as x(linha,ord)
      join gestao.cautelas c on c.id=(linha->>'id')::uuid and c.equipagem_id=p_equipagem));
end;
$$;

create or replace function gestao.documento_cautela(p_equipagem uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  documento jsonb;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  select jsonb_build_object('id',c.id,'data',c.criado_em,'finalidade',c.finalidade,'documento',coalesce(c.numero_apresentacao,c.dados_documento->>'referencia'),
    'participantes',c.dados_documento->'participantes','situacao',s.situacao,'itens',(
      select coalesce(jsonb_agg(jsonb_build_object('codigo',m.codigo,'nome',m.nome,'quantidade',i.quantidade,
        'carga',saldos.carga_oficial,
        'alteracoes',(select string_agg(
          case when r.id is not null then (r.quantidades->>'impeditivo')||' com impedimento'
            when d.condicao='pendente_inspecao' then d.quantidade||' aguardando inspeção'
            when d.condicao='alterado' then d.quantidade||' com alteração' else d.quantidade||' aptas' end,
          ' · ' order by d.id)
          from gestao.itens_devolucao d left join gestao.inspecoes_retorno_plano r on r.item_id=d.id
          where d.item_cautela_id=i.id),
        'conferencias',(select string_agg(r.id::text, ' · ' order by r.registrado_em,r.id)
          from gestao.itens_devolucao d join gestao.inspecoes_retorno_plano r on r.item_id=d.id
          where d.item_cautela_id=i.id),
        'devolvido',p.devolvido,'pendente',p.pendente,'perdido',p.perdido) order by m.codigo),'[]'::jsonb)
      from gestao.itens_cautela i join gestao.pendencias_cautela p on p.item_cautela_id=i.id
      join gestao.materiais m on m.id=i.material_id
      left join gestao.saldos_material saldos on saldos.material_id=m.id where i.cautela_id=c.id
    ))
  into documento from gestao.cautelas c join gestao.situacao_cautelas s on s.id=c.id
  where c.equipagem_id=p_equipagem and c.id=p_id;
  if not found then raise exception 'Cautela não encontrada na equipagem' using errcode='22023'; end if;
  return documento;
end;
$$;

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
    'devolucoes',(select coalesce(jsonb_agg(jsonb_build_object(
      'data',d.registrado_em,'conferente',d.recebedor_snapshot,
      'observacao',(select string_agg(i.observacao,' · ' order by i.item_cautela_id)
        from gestao.itens_devolucao i where i.devolucao_id=d.id))
      order by d.registrado_em,d.id),'[]'::jsonb)
      from gestao.devolucoes d where d.cautela_id=p_id),
    'pendencias',(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'codigo',m.codigo,
      'nome',m.nome,'pendente',p.pendente) order by m.codigo,i.id),'[]'::jsonb)
      from gestao.itens_cautela i join gestao.materiais m on m.id=i.material_id
      join gestao.pendencias_cautela p on p.item_cautela_id=i.id
      where i.cautela_id=p_id and p.pendente>0));
end;
$$;


create function gestao.militar_responsavel_cautela(p_usuario uuid) returns uuid
language sql stable set search_path='' as $$
  select m.id from gestao.perfis p join gestao.militares m on m.id=p.militar_id
  where p.usuario_id=p_usuario and p.ativo and m.ativo
    and nullif(btrim(m.numero),'') is not null and nullif(btrim(m.graduacao),'') is not null
    and nullif(btrim(m.nome_guerra),'') is not null
$$;
create function gestao.militar_autorizador_equipagem(p_equipagem uuid) returns uuid
language sql stable set search_path='' as $$
  select gestao.militar_responsavel_cautela(p.usuario_id) from gestao.permissoes p
  where p.equipagem_id=p_equipagem and p.papel='administrador'
$$;
revoke execute on function gestao.militar_responsavel_cautela(uuid),gestao.militar_autorizador_equipagem(uuid)
  from public,anon,authenticated;

create or replace function gestao.autorizador_cautela(p_equipagem uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select gestao.identidade_documental(gestao.militar_autorizador_equipagem(p_equipagem))
  where gestao.pode_operar_equipagem(p_equipagem)
$$;

CREATE OR REPLACE FUNCTION gestao.emitir_cautela(p_equipagem uuid, p_id uuid, p_recebedor uuid, p_entregador uuid, p_finalidade text, p_documento text, p_itens jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  militar uuid;
  autorizador uuid;
  gravados integer;
  existente gestao.cautelas%rowtype;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  perform 1 from gestao.equipagens where id = p_equipagem for update;
  militar := gestao.militar_responsavel_cautela(auth.uid());
  if militar is null then
    raise exception 'Vincule sua conta a um cadastro militar ativo com graduação, número e nome' using errcode='42501';
  end if;
  if p_id is null or char_length(btrim(coalesce(p_finalidade, ''))) not between 1 and 500
    or char_length(btrim(coalesce(p_documento, ''))) not between 1 and 200
    or jsonb_typeof(p_itens) is distinct from 'array' then
    raise exception 'Informe documento, finalidade e itens da cautela' using errcode = '22023';
  end if;
  if jsonb_array_length(p_itens) not between 1 and 300 then
    raise exception 'Informe de 1 a 300 itens' using errcode = '22023';
  end if;
  if not exists (select 1 from gestao.militares_da_equipagem(p_equipagem) where id = p_recebedor)
 then
    raise exception 'Selecione participantes ativos da equipagem' using errcode = '22023';
  end if;

  select * into existente from gestao.cautelas where id = p_id;
  if found then
    if existente.equipagem_id = p_equipagem and existente.ator = auth.uid() and existente.recebedor_id = p_recebedor
      and (existente.entregador_id = militar or existente.entregador_id = p_entregador) and existente.finalidade = btrim(p_finalidade)
      and existente.dados_documento->>'referencia' = btrim(p_documento)
      and (select jsonb_agg(jsonb_build_object('material_id', material_id, 'quantidade', quantidade) order by material_id)
        from gestao.itens_cautela where cautela_id = p_id) = (
        select jsonb_agg(to_jsonb(x) order by material_id)
        from jsonb_to_recordset(p_itens) x(material_id uuid, quantidade integer)
      ) then return p_id; end if;
    raise exception 'Identificador da cautela já utilizado' using errcode = '23505';
  end if;
  autorizador := gestao.militar_autorizador_equipagem(p_equipagem);
  if autorizador is null then
    raise exception 'Regularize o cadastro militar do administrador designado da equipagem' using errcode='42501';
  end if;
  insert into gestao.cautelas(id, equipagem_id, recebedor_id, entregador_id, autorizador_id, dados_documento, finalidade, ator)
  values (p_id, p_equipagem, p_recebedor, militar, autorizador, jsonb_build_object('referencia', btrim(p_documento)),
    btrim(p_finalidade), auth.uid());
  insert into gestao.itens_cautela(cautela_id, equipagem_id, material_id, quantidade)
  select p_id, p_equipagem, m.id, x.quantidade
  from jsonb_to_recordset(p_itens) x(material_id uuid, quantidade integer)
  join gestao.materiais m on m.id = x.material_id and m.equipagem_id = p_equipagem and m.ativo
  where x.quantidade > 0
  order by m.id;
  get diagnostics gravados = row_count;
  if gravados <> jsonb_array_length(p_itens) then
    raise exception 'A cautela contém material ou quantidade inválidos' using errcode = '22023';
  end if;
  return p_id;
end;
$function$;

CREATE OR REPLACE FUNCTION gestao.emitir_cautela_documentada(p_equipagem uuid, p_id uuid, p_recebedor uuid, p_entregador uuid, p_finalidade text, p_documento text, p_itens jsonb, p_destino text, p_om_secao text, p_previsao_devolucao date, p_observacao text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ficha jsonb;
  anterior jsonb;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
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
$function$;

CREATE OR REPLACE FUNCTION gestao.emitir_cautela_com_participantes(p_equipagem uuid, p_id uuid, p_recebedor jsonb, p_entregador jsonb, p_finalidade text, p_documento text, p_itens jsonb, p_destino text, p_om_secao text, p_previsao_devolucao date, p_observacao text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  recebedor uuid;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if gestao.militar_responsavel_cautela(auth.uid()) is null then
    raise exception 'Regularize o cadastro militar vinculado à sua conta' using errcode='42501';
  end if;
  recebedor := gestao.resolver_participante_cautela(p_equipagem,p_recebedor);
  return gestao.emitir_cautela_documentada(p_equipagem,p_id,recebedor,gestao.militar_responsavel_cautela(auth.uid()),
    p_finalidade,p_documento,p_itens,p_destino,p_om_secao,p_previsao_devolucao,p_observacao);
end;
$function$;

CREATE OR REPLACE FUNCTION gestao.preparar_cautelas(p_equipagem uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  militar uuid;
  pode_emitir boolean;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  militar := gestao.militar_responsavel_cautela(auth.uid());
  pode_emitir := militar is not null and gestao.militar_autorizador_equipagem(p_equipagem) is not null;
  return jsonb_build_object(
    'vinculado', militar is not null, 'entregador',gestao.identidade_documental(militar), 'pode_emitir', pode_emitir,
    'militares', case when pode_emitir then (
      select coalesce(jsonb_agg(to_jsonb(m) order by m.nome, m.id), '[]'::jsonb)
      from gestao.militares_da_equipagem(p_equipagem) m
    ) else '[]'::jsonb end,
    'materiais', case when pode_emitir then (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'codigo', m.codigo, 'apto', s.apto_livre)
        order by m.codigo, m.id), '[]'::jsonb)
      from gestao.materiais m join gestao.saldos_material s on s.material_id = m.id
      where m.equipagem_id = p_equipagem and m.ativo and s.apto_livre > 0
    ) else '[]'::jsonb end,
    'cautelas', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.prioridade,d.data desc,d.id),'[]'::jsonb)
      from (
        select c.id,s.situacao,s.pendente,c.finalidade,c.criado_em data,
          case when s.situacao in ('aberta','parcial') then 0 else 1 end prioridade
        from gestao.cautelas c join gestao.situacao_cautelas s on s.id=c.id
        where c.equipagem_id=p_equipagem
        order by prioridade,c.criado_em desc,c.id limit 100
      ) d
    ),
    'pendencias', (
      select coalesce(jsonb_agg(to_jsonb(p) order by p.data desc, p.id), '[]'::jsonb)
      from (
        select i.id, c.id cautela, c.finalidade, c.criado_em data, m.codigo, m.nome, pe.pendente
        from gestao.cautelas c
        join gestao.itens_cautela i on i.cautela_id = c.id
        join gestao.materiais m on m.id = i.material_id
        join gestao.pendencias_cautela pe on pe.item_cautela_id = i.id
        where c.equipagem_id = p_equipagem and pe.pendente > 0
        order by c.criado_em desc, i.id limit 300
      ) p
    )
  );
end;
$function$;

create or replace function gestao.registrar_devolucao_item(p_equipagem uuid, p_id uuid, p_item uuid, p_quantidade integer, p_condicao text, p_observacao text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  militar uuid;
  cautela uuid;
  nota text := nullif(btrim(p_observacao), '');
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_id is null or coalesce(p_quantidade, 0) <= 0 or p_condicao is null or p_condicao not in ('apto', 'alterado', 'pendente_inspecao')
    or (p_condicao = 'alterado' and nota is null) or char_length(coalesce(nota, '')) > 1000 then
    raise exception 'Informe quantidade e condição. Para condição alterada, descreva a ocorrência' using errcode = '22023';
  end if;

  perform gestao.travar_equipagem_operacional(p_equipagem);
  militar := gestao.militar_responsavel_cautela(auth.uid());
  if militar is null then
    raise exception 'A devolução exige perfil vinculado a militar ativo' using errcode = '42501';
  end if;
  select cautela_id into cautela from gestao.itens_cautela
  where id = p_item and equipagem_id = p_equipagem for update;
  if not found then
    raise exception 'Item não encontrado na equipagem' using errcode = '22023';
  end if;
  if exists (select 1 from gestao.devolucoes where id = p_id) then
    if exists (
      select 1 from gestao.devolucoes d join gestao.itens_devolucao i on i.devolucao_id = d.id
      where d.id = p_id and d.ator = auth.uid() and d.cautela_id = cautela
        and i.item_cautela_id = p_item and i.quantidade = p_quantidade and i.condicao = p_condicao
        and i.observacao is not distinct from nota
    ) then return p_id; end if;
    raise exception 'Identificador da devolução já utilizado' using errcode = '23505';
  end if;
  if p_condicao <> 'pendente_inspecao' then
    raise exception 'Registre a devolução para inspeção antes de destinar o material' using errcode='22023';
  end if;
  insert into gestao.devolucoes(id, cautela_id, recebedor_id, ator)
  values (p_id, cautela, militar, auth.uid());
  insert into gestao.itens_devolucao(devolucao_id, cautela_id, item_cautela_id, quantidade, condicao, observacao)
  values (p_id, cautela, p_item, p_quantidade, p_condicao, nota);
  return p_id;
end;
$function$;


CREATE OR REPLACE FUNCTION gestao.contexto_equipagens()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ator uuid := auth.uid();
  geral boolean;
begin
  if ator is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
    or exists (select 1 from gestao.perfis where usuario_id = ator and not ativo) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;

  select exists (
    select 1 from gestao.administrador_geral a
    join gestao.perfis p on p.usuario_id = a.usuario_id and p.ativo
    where a.usuario_id = ator
  ) into geral;

  return jsonb_build_object('geral', geral, 'equipagens', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'nome', e.nome, 'codigo', e.codigo, 'estado', e.estado, 'prefixo_cautela',e.prefixo_cautela,
      'papel', coalesce(p.papel, 'visitante')
    ) order by e.nome, e.id), '[]'::jsonb)
    from gestao.equipagens e
    left join gestao.permissoes p on p.equipagem_id = e.id and p.usuario_id = ator
      and exists (select 1 from gestao.perfis f where f.usuario_id = ator and f.ativo)
  ));
end;
$function$;

create or replace function gestao.consultar_retornos_para_inspecao(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',d.id,'codigo',m.codigo,'nome',m.nome,'quantidade',d.quantidade,
    'referencia',coalesce(c.numero_apresentacao,c.dados_documento->>'referencia')) order by c.criado_em,d.id),'[]'::jsonb)
  from gestao.itens_devolucao d join gestao.itens_cautela i on i.id=d.item_cautela_id
  join gestao.cautelas c on c.id=i.cautela_id join gestao.materiais m on m.id=i.material_id
  where i.equipagem_id=p_equipagem and d.condicao='pendente_inspecao'
    and not exists(select 1 from gestao.inspecoes_retorno_plano r where r.item_id=d.id));
end;
$$;

CREATE OR REPLACE FUNCTION gestao.consultar_operacao_equipagem(p_equipagem uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'cautelas', (
      select coalesce(jsonb_agg(to_jsonb(c) order by c.criado_em desc, c.id), '[]'::jsonb)
      from (
        select c.id,coalesce(c.numero_apresentacao,c.dados_documento->>'referencia') as numero,c.finalidade, c.criado_em, s.situacao, s.pendente, s.perdido
        from gestao.cautelas c join gestao.situacao_cautelas s on s.id = c.id
        where c.equipagem_id = p_equipagem
        order by c.criado_em desc, c.id limit 100
      ) c
    ),
    'devolucoes', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.registrado_em desc, d.id), '[]'::jsonb)
      from (
        select d.id,d.cautela_id,max(coalesce(c.numero_apresentacao,c.dados_documento->>'referencia')) as numero,d.registrado_em,
          coalesce(sum(case when i.condicao='apto' then i.quantidade
            when r.id is not null then i.quantidade-(r.quantidades->>'impeditivo')::integer else 0 end),0) aptos,
          coalesce(sum(case when i.condicao='alterado' then i.quantidade
            else (r.quantidades->>'impeditivo')::integer end),0) alterados,
          coalesce(sum(i.quantidade) filter (where i.condicao='pendente_inspecao' and r.id is null),0) aguardando_inspecao
        from gestao.devolucoes d join gestao.cautelas c on c.id = d.cautela_id
        left join gestao.itens_devolucao i on i.devolucao_id = d.id
        left join gestao.inspecoes_retorno_plano r on r.item_id=i.id
        where c.equipagem_id = p_equipagem
        group by d.id order by d.registrado_em desc, d.id limit 100
      ) d
    ),
    'manutencao', (
      select coalesce(jsonb_agg(to_jsonb(o) order by o.criado_em desc, o.id), '[]'::jsonb)
      from (
        select o.id, o.criado_em, m.codigo, m.nome, o.descricao, o.estado, s.pendente, s.recuperado, s.inservivel
        from gestao.ocorrencias_manutencao o
        join gestao.materiais m on m.id = o.material_id
        join gestao.saldos_ocorrencias s on s.id = o.id
        where m.equipagem_id = p_equipagem
        order by o.criado_em desc, o.id limit 100
      ) o
    ),
    'bloqueios', (
      select coalesce(jsonb_agg(to_jsonb(b) order by b.inicio desc, b.id), '[]'::jsonb)
      from (
        select id, inicio, fim, motivo
        from gestao.bloqueios_manutencao
        where equipagem_id = p_equipagem
        order by inicio desc, id limit 100
      ) b
    )
  );
end;
$function$;
