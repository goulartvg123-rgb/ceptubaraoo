alter table gestao.movimentos_material
  drop constraint movimentos_material_origem_check,
  drop constraint movimentos_material_destino_check,
  add constraint movimentos_material_origem_check check (origem in
    ('externo','apto_livre','apto_separado','retorno_separado','cautelado','avaliacao','manutencao','inservivel','perdido')),
  add constraint movimentos_material_destino_check check (destino in
    ('externo','apto_livre','apto_separado','retorno_separado','cautelado','avaliacao','manutencao','inservivel','perdido'));


alter table gestao.itens_devolucao drop constraint itens_devolucao_condicao_check,
  add constraint itens_devolucao_condicao_check check (condicao in ('apto','alterado','pendente_inspecao'));

create or replace function gestao.movimentar_devolucao() returns trigger
language plpgsql set search_path='' as $$
declare
  material uuid;
  saldo_pendente bigint;
  destino_movimento text;
begin
  select material_id into material from gestao.itens_cautela where id=new.item_cautela_id for update;
  select pendente into saldo_pendente from gestao.pendencias_cautela where item_cautela_id=new.item_cautela_id;
  if saldo_pendente<new.quantidade then
    raise exception 'Devolucao excede pendencia' using errcode='23514';
  end if;
  destino_movimento := case new.condicao
    when 'pendente_inspecao' then 'retorno_separado'
    when 'apto' then 'apto_livre' else 'avaliacao' end;
  insert into gestao.movimentos_material(material_id,origem,destino,quantidade,justificativa,ator)
    values(material,'cautelado',destino_movimento,new.quantidade,'Devolucao item '||new.id,auth.uid());
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION gestao.registrar_devolucao_item(p_equipagem uuid, p_id uuid, p_item uuid, p_quantidade integer, p_condicao text, p_observacao text)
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
  select m.id into militar from gestao.perfis p join gestao.militares m on m.id = p.militar_id and m.ativo
  where p.usuario_id = auth.uid() and p.ativo;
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

create table gestao.inspecoes_retorno_plano (
  id uuid primary key,
  item_id uuid not null unique references gestao.itens_devolucao,
  material_id uuid not null references gestao.materiais,
  autor uuid not null references gestao.perfis(usuario_id),
  data date not null,
  registrado_em timestamptz not null default now(),
  quantidades jsonb not null,
  adicional integer not null check (adicional>=0),
  observacao text,
  foto_tipo text,
  foto bytea,
  check ((foto_tipo is null)=(foto is null))
);
alter table gestao.inspecoes_retorno_plano enable row level security;
revoke all on gestao.inspecoes_retorno_plano from public,anon,authenticated;

create function gestao.inspecionar_retorno_plano(
  p_equipagem uuid,p_id uuid,p_item uuid,p_livre integer,p_trimestral integer,p_semestral integer,
  p_anual integer,p_impeditivo integer,p_adicional integer,p_observacao text,p_foto_tipo text,p_foto_base64 text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  lote record;
  anterior gestao.inspecoes_retorno_plano%rowtype;
  dia date := (now() at time zone 'America/Sao_Paulo')::date;
  ano integer := extract(year from dia);
  nota text := nullif(btrim(p_observacao),'');
  distribuicao jsonb := jsonb_build_object('livre',p_livre,'T',p_trimestral,'S',p_semestral,'A',p_anual,'impeditivo',p_impeditivo);
  assinatura bytea;
  imagem bytea;
  movimento uuid;
  fatia record;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  select d.id,d.quantidade,i.material_id into lote
  from gestao.itens_devolucao d join gestao.itens_cautela i on i.id=d.item_cautela_id
  where d.id=p_item and i.equipagem_id=p_equipagem and d.condicao='pendente_inspecao';
  if not found then
    raise exception 'Retorno pendente de inspeção não encontrado na equipagem' using errcode='22023';
  end if;
  if p_id is null or p_adicional is null or p_adicional not between 0 and lote.quantidade
    or least(p_livre,p_trimestral,p_semestral,p_anual,p_impeditivo)<0
    or (p_livre::bigint+p_trimestral+p_semestral+p_anual+p_impeditivo) is distinct from lote.quantidade::bigint
    or coalesce(length(nota),0)>1000 or (p_foto_tipo is null)<>(p_foto_base64 is null)
    or (p_impeditivo>0 and (nota is null or p_foto_tipo is null)) then
    raise exception 'Destine todas as peças do retorno. Alteração impeditiva exige foto e justificativa' using errcode='22023';
  end if;
  if p_foto_tipo is not null then
    assinatura := case p_foto_tipo when 'image/jpeg' then decode('ffd8ff','hex')
      when 'image/png' then decode('89504e470d0a1a0a','hex') end;
    if assinatura is null or length(p_foto_base64)>2796204 then
      raise exception 'Envie uma imagem JPEG ou PNG de até 2 MiB' using errcode='22023';
    end if;
    imagem := decode(p_foto_base64,'base64');
    if octet_length(imagem)>2097152 or substring(imagem from 1 for length(assinatura))<>assinatura then
      raise exception 'Imagem de evidência inválida' using errcode='22023';
    end if;
  end if;
  select * into anterior from gestao.inspecoes_retorno_plano where id=p_id;
  if found then
    if (anterior.item_id,anterior.autor,anterior.quantidades,anterior.adicional,anterior.observacao,anterior.foto_tipo,anterior.foto)
      is not distinct from (p_item,auth.uid(),distribuicao,p_adicional,nota,p_foto_tipo,imagem) then
      return p_id;
    end if;
    raise exception 'Identificador de inspeção já utilizado' using errcode='23505';
  end if;
  if exists(select 1 from gestao.inspecoes_retorno_plano where item_id=p_item) then
    raise exception 'Este lote já foi inspecionado' using errcode='23505';
  end if;
  if p_adicional>0 then
    update gestao.metas_anuais_plano_dinamico set meta=meta+p_adicional
    where material_id=lote.material_id and periodicidade='M' and exercicio=ano and arquivado_em is null and meta is not null;
    if not found then
      raise exception 'Inicialize a meta mensal do exercício antes de registrar demanda adicional' using errcode='22023';
    end if;
  end if;
  insert into gestao.inspecoes_retorno_plano(id,item_id,material_id,autor,data,quantidades,adicional,observacao,foto_tipo,foto)
    values(p_id,p_item,lote.material_id,auth.uid(),dia,distribuicao,p_adicional,nota,p_foto_tipo,imagem);
  for fatia in select * from (values
    ('apto_livre',null,p_livre),('apto_separado','T',p_trimestral),('apto_separado','S',p_semestral),
    ('apto_separado','A',p_anual),('avaliacao',null,p_impeditivo)) f(destino,periodicidade,quantidade)
    where quantidade>0 loop
    insert into gestao.movimentos_material(material_id,origem,destino,quantidade,justificativa,ator)
      values(lote.material_id,'retorno_separado',fatia.destino,fatia.quantidade,'Inspeção de retorno '||p_id,auth.uid())
      returning id into movimento;
    if fatia.periodicidade is not null then
      insert into gestao.movimentos_demanda_plano values(movimento,fatia.periodicidade);
    end if;
  end loop;
  if p_impeditivo>0 then
    insert into gestao.ocorrencias_manutencao(material_id,quantidade,descricao,item_devolucao_id,ator)
      values(lote.material_id,p_impeditivo,nota,p_item,auth.uid());
  end if;
  return p_id;
end;
$$;

create function gestao.consultar_retornos_para_inspecao(p_equipagem uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',d.id,'codigo',m.codigo,'nome',m.nome,'quantidade',d.quantidade,
    'referencia',c.dados_documento->>'referencia') order by c.criado_em,d.id),'[]'::jsonb)
  from gestao.itens_devolucao d join gestao.itens_cautela i on i.id=d.item_cautela_id
  join gestao.cautelas c on c.id=i.cautela_id join gestao.materiais m on m.id=i.material_id
  where i.equipagem_id=p_equipagem and d.condicao='pendente_inspecao'
    and not exists(select 1 from gestao.inspecoes_retorno_plano r where r.item_id=d.id));
end;
$$;

create function public.inspecionar_retorno_plano(
  p_equipagem uuid,p_id uuid,p_item uuid,p_livre integer,p_trimestral integer,p_semestral integer,
  p_anual integer,p_impeditivo integer,p_adicional integer,p_observacao text,p_foto_tipo text,p_foto_base64 text
) returns uuid language sql set search_path='' as $$
  select gestao.inspecionar_retorno_plano(p_equipagem,p_id,p_item,p_livre,p_trimestral,p_semestral,
    p_anual,p_impeditivo,p_adicional,p_observacao,p_foto_tipo,p_foto_base64)
$$;
create function public.consultar_retornos_para_inspecao(p_equipagem uuid) returns jsonb
language sql stable set search_path='' as $$
  select gestao.consultar_retornos_para_inspecao(p_equipagem)
$$;
revoke execute on function gestao.inspecionar_retorno_plano(uuid,uuid,uuid,integer,integer,integer,integer,integer,integer,text,text,text),
  public.inspecionar_retorno_plano(uuid,uuid,uuid,integer,integer,integer,integer,integer,integer,text,text,text),
  gestao.consultar_retornos_para_inspecao(uuid),public.consultar_retornos_para_inspecao(uuid) from public,anon;
grant execute on function gestao.inspecionar_retorno_plano(uuid,uuid,uuid,integer,integer,integer,integer,integer,integer,text,text,text),
  public.inspecionar_retorno_plano(uuid,uuid,uuid,integer,integer,integer,integer,integer,integer,text,text,text),
  gestao.consultar_retornos_para_inspecao(uuid),public.consultar_retornos_para_inspecao(uuid) to authenticated;

create view gestao.variacoes_meta_plano with (security_invoker=true) as
  select a.material_id,a.periodicidade,a.exercicio,a.data,
    a.meta_nova::bigint-a.meta_anterior as variacao,c.registrado_em
  from gestao.ajustes_meta_plano_dinamico a join gestao.material_carga c on c.id=a.movimento_id
  union all
  select material_id,'M',extract(year from data)::integer,data,adicional,registrado_em
  from gestao.inspecoes_retorno_plano where adicional>0;
revoke all on gestao.variacoes_meta_plano from public,anon,authenticated;

create or replace function gestao.consultar_calendario_plano_dinamico(
  p_equipagem uuid,p_ano integer,p_periodicidade text
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio date;
  fim date;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if not coalesce(p_ano between 1900 and 2200,false)
    or not coalesce(p_periodicidade in ('M','T','S','A'),false) then
    raise exception 'Informe ano e periodicidade válidos' using errcode='22023';
  end if;
  inicio := make_date(p_ano,1,1);
  fim := make_date(p_ano+1,1,1);
  return jsonb_build_object(
    'podeInicializar', p_periodicidade='M' and p_ano=extract(year from hoje)::int and gestao.eh_administrador_equipagem(p_equipagem),
    'mesesEncerrados',case when hoje < inicio then 0 when hoje >= fim then 12 else extract(month from hoje)::int-1 end,
    'componentes',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',m.id,'codigo',m.codigo,'nome',m.nome,'meta',a.meta,'cotasArquivadas',a.cotas_arquivadas,'mesInicio',a.mes_inicio,
        'fechamento',case when a.arquivado_em is not null then jsonb_build_object(
          'executado',a.executado_no_fechamento,'deficit',a.deficit_no_fechamento,
          'excedente',a.excedente_no_fechamento) end,
        'ajustes', (select coalesce(jsonb_agg(jsonb_build_object('data',j.data,
            'variacao',j.variacao) order by j.data,j.registrado_em),'[]'::jsonb)
          from gestao.variacoes_meta_plano j
          where j.material_id=a.material_id and j.periodicidade=a.periodicidade and j.exercicio=a.exercicio))
        order by m.codigo,m.id),'[]'::jsonb)
      from gestao.materiais m
      left join gestao.metas_anuais_plano_dinamico a
        on a.material_id=m.id and a.exercicio=p_ano and a.periodicidade=p_periodicidade
      where m.equipagem_id=p_equipagem and (
        m.ativo or a.material_id is not null or exists(
          select 1 from gestao.lancamentos_vigentes_plano_dinamico l
          where l.equipagem_id=p_equipagem and l.material_id=m.id and l.periodicidade=p_periodicidade
            and l.data_execucao>=inicio and l.data_execucao<fim)
      )),
    'resultados',(select coalesce(jsonb_agg(jsonb_build_object(
        'componente',l.material_id,'dataExecucao',l.data_execucao,'submetidas',l.quantidade,
        'recuperadas',r.recuperadas) order by l.data_execucao,l.id),'[]'::jsonb)
      from gestao.lancamentos_vigentes_plano_dinamico l
      join gestao.resultados_rotina_plano_dinamico r on r.lancamento_id=l.id
      where l.equipagem_id=p_equipagem and l.periodicidade=p_periodicidade
        and l.data_execucao>=inicio and l.data_execucao<fim and l.tipo='intervencao'),
    'lancamentos',(select coalesce(jsonb_agg(jsonb_build_object(
        'id',l.id,'equipagem',l.equipagem_id,'componente',l.material_id,'periodicidade',l.periodicidade,
        'dataExecucao',l.data_execucao,'quantidade',l.quantidade) order by l.data_execucao,l.id),'[]'::jsonb)
      from gestao.lancamentos_vigentes_plano_dinamico l
      where l.equipagem_id=p_equipagem and l.periodicidade=p_periodicidade
        and l.data_execucao>=inicio and l.data_execucao<fim
        and l.tipo=case when p_periodicidade='M' then 'inspecao' else 'intervencao' end)
  );
end;
$$;

create or replace function gestao.virar_exercicio_plano_dinamico(
  p_hoje date default (now() at time zone 'America/Sao_Paulo')::date,p_equipagem uuid default null
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ano integer := extract(year from p_hoje);
  abertura timestamptz := make_date(ano,1,1)::timestamp at time zone 'America/Sao_Paulo';
  eq uuid;
  atual gestao.metas_anuais_plano_dinamico%rowtype;
  corte timestamptz;
  realizado bigint[];
  total bigint;
  variacao bigint;
  mudancas jsonb;
  cotas integer[];
  fechadas integer := 0;
  iniciadas integer := 0;
  inseridas integer;
begin
  if p_hoje is null or p_hoje > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Informe uma data de processamento válida' using errcode='22023';
  end if;
  for eq in select distinct m.equipagem_id from gestao.metas_anuais_plano_dinamico a
    join gestao.materiais m on m.id=a.material_id where a.exercicio<ano and (p_equipagem is null or m.equipagem_id=p_equipagem) order by m.equipagem_id loop
    -- Serializa com alterações de carga, decisões e lançamentos da equipagem.
    perform 1 from gestao.equipagens where id=eq for update;
    for atual in select a.* from gestao.metas_anuais_plano_dinamico a
      join gestao.materiais m on m.id=a.material_id
      where m.equipagem_id=eq and a.exercicio<ano and a.arquivado_em is null
      order by a.exercicio,a.material_id,a.periodicidade loop
      corte := make_date(atual.exercicio+1,1,1)::timestamp at time zone 'America/Sao_Paulo';

      -- Reproduz a revisão vigente na virada, ainda que o agendamento rode depois.
      with execucoes as (
        select l.data_execucao as dia,l.quantidade from gestao.lancamentos_plano_dinamico l
        where l.material_id=atual.material_id and l.equipagem_id=eq and l.periodicidade=atual.periodicidade
          and l.tipo=case when atual.periodicidade='M' then 'inspecao' else 'intervencao' end
          and l.data_execucao>=make_date(atual.exercicio,1,1)
          and l.data_execucao<make_date(atual.exercicio+1,1,1)
          and l.registrado_em<corte
          and not exists(select 1 from gestao.lancamentos_plano_dinamico r
            where r.anterior_id=l.id and r.registrado_em<corte)
          and not exists(select 1 from gestao.solicitacoes_exclusao_plano_dinamico s
            join gestao.decisoes_exclusao_plano_dinamico d on d.solicitacao_id=s.id
            where s.lancamento_id=l.id and d.deferida and d.registrado_em<corte)
      ), ajustes_mes as (
        select extract(month from a.data)::int as mes,sum(a.variacao) as delta,max(a.data) as dia
        from gestao.variacoes_meta_plano a
        where a.material_id=atual.material_id and a.periodicidade=atual.periodicidade
          and a.exercicio=atual.exercicio and a.registrado_em<corte
        group by 1
      )
      select
        array(select coalesce((select sum(e.quantidade) from execucoes e where extract(month from e.dia)=mes),0)
          from generate_series(1,12) mes order by mes),
        (select coalesce(sum(quantidade),0) from execucoes),
        (select coalesce(sum(delta),0) from ajustes_mes),
        (select coalesce(jsonb_object_agg(a.mes,jsonb_build_object('variacao',a.delta,'realizado',
          coalesce((select sum(e.quantidade) from execucoes e where extract(month from e.dia)=a.mes and e.dia<=a.dia),0))), '{}'::jsonb)
          from ajustes_mes a)
      into realizado,total,variacao,mudancas;

      cotas := coalesce(atual.cotas_arquivadas,
        gestao.apurar_cotas_fechamento(atual.meta::bigint-variacao,atual.mes_inicio,realizado,mudancas));
      update gestao.metas_anuais_plano_dinamico set cotas_arquivadas=cotas,
        arquivado_em=now(),executado_no_fechamento=total,
        deficit_no_fechamento=greatest(0,atual.meta-total),excedente_no_fechamento=greatest(0,total-atual.meta)
      where material_id=atual.material_id and periodicidade=atual.periodicidade and exercicio=atual.exercicio;
      fechadas := fechadas+1;
    end loop;

    -- Só equipes que já iniciaram cobertura entram na abertura automática.
    -- O saldo provém da carga oficial na virada; períodos específicos aguardam demanda.
    if exists(select 1 from gestao.metas_anuais_plano_dinamico a
      join gestao.materiais m on m.id=a.material_id
      where m.equipagem_id=eq and a.exercicio<ano and a.periodicidade='M') then
      insert into gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio,meta,carga_origem_id)
      select m.id,'M',ano,c.quantidade_nova,c.id from gestao.materiais m
      cross join lateral (
        select id,quantidade_nova from gestao.material_carga
        where material_id=m.id and registrado_em<abertura order by ordem desc limit 1
      ) c
      where m.equipagem_id=eq and m.ativo
      on conflict(material_id,periodicidade,exercicio) do nothing;
      get diagnostics inseridas=row_count;
      iniciadas := iniciadas+inseridas;
    end if;
  end loop;
  return jsonb_build_object('metasArquivadas',fechadas,'metasIniciadas',iniciadas);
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
        select c.id, c.finalidade, c.criado_em, s.situacao, s.pendente, s.perdido
        from gestao.cautelas c join gestao.situacao_cautelas s on s.id = c.id
        where c.equipagem_id = p_equipagem
        order by c.criado_em desc, c.id limit 100
      ) c
    ),
    'devolucoes', (
      select coalesce(jsonb_agg(to_jsonb(d) order by d.registrado_em desc, d.id), '[]'::jsonb)
      from (
        select d.id, d.cautela_id, d.registrado_em,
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

create or replace function gestao.fluxo_ocorrencia() returns trigger
language plpgsql set search_path='' as $$
declare
  origem text;
  destino text;
  pendentes bigint;
  recuperadas bigint;
  estado_esperado text;
begin
  if tg_op='INSERT' then
    if new.estado<>'avaliacao' then
      raise exception 'Ocorrencia deve iniciar em avaliacao' using errcode='23514';
    end if;
    if new.item_devolucao_id is null then
      origem := 'apto_livre';
      destino := 'avaliacao';
    elsif not exists (
      select 1 from gestao.itens_devolucao d join gestao.itens_cautela i on i.id=d.item_cautela_id
      where d.id=new.item_devolucao_id and i.material_id=new.material_id and (
        (d.condicao='alterado' and d.quantidade=new.quantidade)
        or (d.condicao='pendente_inspecao' and exists (
          select 1 from gestao.inspecoes_retorno_plano r
          where r.item_id=d.id and (r.quantidades->>'impeditivo')::integer=new.quantidade
        ))
      )
    ) then
      raise exception 'Devolucao invalida' using errcode='23514';
    end if;
    pendentes := new.quantidade;
  else
    if new.material_id<>old.material_id or new.quantidade<>old.quantidade
      or new.item_devolucao_id is distinct from old.item_devolucao_id then
      raise exception 'Identidade imutavel' using errcode='23514';
    end if;
    if new.estado=old.estado then return new; end if;
    if old.estado in ('recuperado','inservivel','encerrado_misto') then
      raise exception 'Ocorrencia encerrada' using errcode='23514';
    end if;
    select old.quantidade-coalesce(sum(quantidade),0),coalesce(sum(quantidade) filter(where resultado='recuperado'),0)
      into pendentes,recuperadas from gestao.resultados_manutencao where ocorrencia_id=old.id;
    if pendentes=0 then
      estado_esperado := case when recuperadas=old.quantidade then 'recuperado'
        when recuperadas=0 then 'inservivel' else 'encerrado_misto' end;
      if new.estado<>estado_esperado then
        raise exception 'Resultado inconsistente' using errcode='23514';
      end if;
      return new;
    end if;
    if (old.estado,new.estado) not in (
      ('avaliacao','aguardando_manutencao'),('aguardando_manutencao','em_manutencao'),
      ('em_manutencao','aguardando_pecas'),('aguardando_pecas','em_manutencao')
    ) then
      raise exception 'Use registro de resultado' using errcode='23514';
    end if;
    origem := case when old.estado='avaliacao' then 'avaliacao' else 'manutencao' end;
    destino := 'manutencao';
  end if;
  if origem is not null and origem<>destino then
    insert into gestao.movimentos_material(material_id,origem,destino,quantidade,justificativa,ator)
      values(new.material_id,origem,destino,pendentes,'Ocorrencia '||new.id,auth.uid());
  end if;
  return new;
end;
$$;
