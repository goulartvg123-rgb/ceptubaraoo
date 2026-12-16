create table gestao.declaracoes_descarga_plano_dinamico (
  movimento_id uuid primary key references gestao.material_carga(id) deferrable initially deferred,
  parcelas jsonb not null check (jsonb_typeof(parcelas)='object'),
  autor uuid not null references gestao.perfis(usuario_id)
);
create table gestao.ajustes_meta_plano_dinamico (
  movimento_id uuid not null references gestao.material_carga(id),
  material_id uuid not null,
  periodicidade text not null,
  exercicio integer not null,
  data date not null,
  meta_anterior integer not null check (meta_anterior >= 0),
  meta_nova integer not null check (meta_nova >= 0),
  primary key (movimento_id,periodicidade),
  foreign key (material_id,periodicidade,exercicio)
    references gestao.metas_anuais_plano_dinamico(material_id,periodicidade,exercicio)
);
create index ajustes_meta_plano_exercicio_idx
  on gestao.ajustes_meta_plano_dinamico(material_id,periodicidade,exercicio,data);
alter table gestao.declaracoes_descarga_plano_dinamico enable row level security;
alter table gestao.ajustes_meta_plano_dinamico enable row level security;
revoke all on gestao.declaracoes_descarga_plano_dinamico,gestao.ajustes_meta_plano_dinamico from public,anon,authenticated;

create function gestao.recalcular_meta_por_carga() returns trigger
language plpgsql set search_path='' as $$
declare
  dia date := (new.registrado_em at time zone 'America/Sao_Paulo')::date;
  ano integer := extract(year from dia);
  diferenca integer := new.quantidade_nova-new.quantidade_anterior;
  atual gestao.metas_anuais_plano_dinamico%rowtype;
  parcelas jsonb;
  parcela jsonb;
  vinculadas integer;
  atendidas integer;
  ajustada integer;
begin
  if diferenca<0 then
    select d.parcelas into parcelas from gestao.declaracoes_descarga_plano_dinamico d where d.movimento_id=new.id;
  end if;
  for atual in select * from gestao.metas_anuais_plano_dinamico
      where material_id=new.material_id and exercicio=ano and cotas_arquivadas is null
        and (periodicidade='M' or (diferenca<0 and meta>0))
      order by periodicidade for update loop
    if diferenca>0 then
      ajustada := atual.meta+diferenca;
    else
      parcela := parcelas->atual.periodicidade;
      if parcela is null or jsonb_typeof(parcela->'atendidas') is distinct from 'number'
        or (atual.periodicidade<>'M' and jsonb_typeof(parcela->'vinculadas') is distinct from 'number') then
        raise exception 'Informe as parcelas da descarga para a periodicidade %',atual.periodicidade using errcode='22023';
      end if;
      atendidas := (parcela->>'atendidas')::integer;
      vinculadas := case when atual.periodicidade='M' then -diferenca else (parcela->>'vinculadas')::integer end;
      if vinculadas not between 0 and -diferenca or atendidas not between 0 and vinculadas then
        raise exception 'As parcelas da descarga excedem a quantidade autorizada' using errcode='22023';
      end if;
      ajustada := greatest(0,atual.meta-(vinculadas-atendidas));
    end if;
    if ajustada=atual.meta then continue; end if;
    update gestao.metas_anuais_plano_dinamico set meta=ajustada
      where material_id=atual.material_id and periodicidade=atual.periodicidade and exercicio=ano;
    insert into gestao.ajustes_meta_plano_dinamico values(new.id,new.material_id,atual.periodicidade,
      ano,dia,atual.meta,ajustada);
    insert into gestao.auditoria(ator,tabela,acao,depois)
      values(auth.uid(),'metas_anuais_plano_dinamico','UPDATE',
        jsonb_build_object('material_id',new.material_id,'movimento_id',new.id,'periodicidade',atual.periodicidade,
          'exercicio',ano,'meta_anterior',atual.meta,'meta_nova',ajustada));
  end loop;
  return null;
end;
$$;
revoke execute on function gestao.recalcular_meta_por_carga() from public,anon,authenticated;
create trigger recalcular_meta_por_carga after insert on gestao.material_carga
  for each row when (new.tipo in ('incorporacao','descarga') and new.quantidade_nova<>new.quantidade_anterior)
  execute function gestao.recalcular_meta_por_carga();

create function gestao.lancar_descarga_com_plano(
  p_equipagem uuid,p_material uuid,p_id uuid,p_quantidade integer,p_documento text,p_justificativa text,p_parcelas jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  declaracao gestao.declaracoes_descarga_plano_dinamico%rowtype;
begin
  perform gestao.proteger_carga_documental(p_equipagem,p_documento);
  if p_id is null or jsonb_typeof(p_parcelas) is distinct from 'object' then
    raise exception 'Informe o identificador e as parcelas da descarga' using errcode='22023';
  end if;
  select * into declaracao from gestao.declaracoes_descarga_plano_dinamico where movimento_id=p_id;
  if found then
    if declaracao.parcelas is distinct from p_parcelas or declaracao.autor is distinct from auth.uid() then
      raise exception 'Identificador já vinculado a outra declaração de descarga' using errcode='23505';
    end if;
  elsif not exists(select 1 from gestao.material_carga where id=p_id) then
    insert into gestao.declaracoes_descarga_plano_dinamico values(p_id,p_parcelas,auth.uid());
  else
    raise exception 'A descarga já foi registrada por outro procedimento' using errcode='23505';
  end if;
  return gestao.lancar_material(p_equipagem,p_material,p_id,'descarga',p_quantidade,p_documento,p_justificativa);
end;
$$;

create function public.lancar_descarga_com_plano(
  p_equipagem uuid,p_material uuid,p_id uuid,p_quantidade integer,p_documento text,p_justificativa text,p_parcelas jsonb
) returns uuid language sql set search_path='' as $$
  select gestao.lancar_descarga_com_plano(p_equipagem,p_material,p_id,p_quantidade,p_documento,p_justificativa,p_parcelas)
$$;
revoke execute on function gestao.lancar_descarga_com_plano(uuid,uuid,uuid,integer,text,text,jsonb),
  public.lancar_descarga_com_plano(uuid,uuid,uuid,integer,text,text,jsonb) from public,anon;
grant execute on function gestao.lancar_descarga_com_plano(uuid,uuid,uuid,integer,text,text,jsonb),
  public.lancar_descarga_com_plano(uuid,uuid,uuid,integer,text,text,jsonb) to authenticated;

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
        'ajustes', (select coalesce(jsonb_agg(jsonb_build_object('data',j.data,
            'variacao',j.meta_nova-j.meta_anterior) order by c.ordem),'[]'::jsonb)
          from gestao.ajustes_meta_plano_dinamico j join gestao.material_carga c on c.id=j.movimento_id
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
