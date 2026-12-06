create function gestao.consultar_preventiva(p_equipagem uuid,p_ano integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  inicio date;
  fim date;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  if p_ano is null or p_ano not between 1900 and 2200 then
    raise exception 'Informe um ano válido' using errcode='22023';
  end if;
  inicio := make_date(p_ano,1,1);
  fim := make_date(p_ano+1,1,1);
  return jsonb_build_object(
    'administracao',gestao.eh_administrador_equipagem(p_equipagem),
    'materiais',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'codigo',codigo,'nome',nome) order by codigo),'[]'::jsonb)
      from gestao.materiais where equipagem_id=p_equipagem and ativo),
    'agenda',(select coalesce(jsonb_agg(jsonb_build_object('data',a.data_prevista,'codigo',m.codigo,'nome',m.nome,
      'periodicidade',a.periodicidade,'procedimento',a.procedimento) order by a.data_prevista,m.codigo,a.id),'[]'::jsonb)
      from gestao.agenda_manutencao a join gestao.materiais m on m.id=a.material_id
      where m.equipagem_id=p_equipagem and a.data_prevista>=inicio and a.data_prevista<fim),
    'execucoes',(select coalesce(jsonb_agg(jsonb_build_object('data',e.data_execucao,'codigo',m.codigo,'nome',m.nome,
      'periodicidade',e.periodicidade,'quantidade',e.quantidade,'observacao',e.observacao) order by e.data_execucao desc,m.codigo,e.id),'[]'::jsonb)
      from gestao.execucoes_manutencao e join gestao.materiais m on m.id=e.material_id
      where m.equipagem_id=p_equipagem and e.data_execucao>=inicio and e.data_execucao<fim),
    'metas',(select coalesce(jsonb_agg(jsonb_build_object('mes',p.mes,'codigo',m.codigo,'nome',m.nome,'meta',p.meta,
      'realizado',p.realizado,'cumprido',p.cumprido,'saldo',p.saldo) order by p.mes,m.codigo),'[]'::jsonb)
      from gestao.progresso_manutencao p join gestao.materiais m on m.id=p.material_id
      where m.equipagem_id=p_equipagem and p.mes>=inicio and p.mes<fim),
    'bloqueios',(select coalesce(jsonb_agg(to_jsonb(b) order by b.inicio,b.id),'[]'::jsonb)
      from gestao.bloqueios_manutencao b where b.equipagem_id=p_equipagem and b.inicio<fim and b.fim>=inicio)
  );
end;
$$;

create function gestao.registrar_preventiva(p_equipagem uuid,p_id uuid,p_tipo text,p_material uuid,p_data date,p_fim date,
  p_periodicidade text,p_quantidade integer,p_texto text) returns void
language plpgsql security definer set search_path='' as $$
declare
  texto text := btrim(p_texto);
  responsavel uuid;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) or (p_tipo in ('meta','agenda','bloqueio')
    and not gestao.eh_administrador_equipagem(p_equipagem)) then
    raise exception 'Acesso negado para esta operação de manutenção' using errcode='42501';
  end if;
  if p_id is null or p_tipo is null or p_tipo not in ('meta','agenda','bloqueio','execucao','ocorrencia') then
    raise exception 'Tipo de registro inválido' using errcode='22023';
  end if;
  if p_tipo<>'ocorrencia' and p_data is null then
    raise exception 'Informe a data do registro' using errcode='22023';
  end if;
  if p_tipo in ('agenda','execucao') and (p_periodicidade is null or p_periodicidade not in ('M','T','S','A')) then
    raise exception 'Escolha a periodicidade' using errcode='22023';
  end if;
  if p_tipo<>'meta' and char_length(coalesce(texto,'')) not between 1 and 1000 then
    raise exception 'Informe procedimento, referência ou observação' using errcode='22023';
  end if;
  perform 1 from gestao.equipagens where id=p_equipagem for update;
  if p_tipo<>'bloqueio' and not exists(select 1 from gestao.materiais
      where id=p_material and equipagem_id=p_equipagem and ativo) then
    raise exception 'Material ativo não encontrado na equipagem' using errcode='22023';
  end if;
  if p_tipo='meta' then
    if coalesce(p_quantidade,-1)<0 or extract(day from p_data)<>1 then
      raise exception 'Informe o primeiro dia do mês e uma meta não negativa' using errcode='22023';
    end if;
    insert into gestao.metas_manutencao(id,material_id,mes,quantidade) values(p_id,p_material,p_data,p_quantidade)
    on conflict(material_id,mes) do update set quantidade=excluded.quantidade
    where metas_manutencao.quantidade is distinct from excluded.quantidade;
  elsif p_tipo='agenda' then
    if exists(select 1 from gestao.agenda_manutencao where id=p_id and material_id=p_material
      and data_prevista=p_data and periodicidade=p_periodicidade and procedimento=texto) then return; end if;
    insert into gestao.agenda_manutencao(id,material_id,data_prevista,periodicidade,procedimento)
    values(p_id,p_material,p_data,p_periodicidade,texto);
  elsif p_tipo='bloqueio' then
    if p_fim is null or p_fim<p_data then raise exception 'Informe o fim do bloqueio' using errcode='22023'; end if;
    if exists(select 1 from gestao.bloqueios_manutencao where id=p_id and equipagem_id=p_equipagem
      and inicio=p_data and fim=p_fim and motivo=texto) then return; end if;
    insert into gestao.bloqueios_manutencao(id,equipagem_id,inicio,fim,motivo)
    values(p_id,p_equipagem,p_data,p_fim,texto);
  elsif p_tipo='execucao' then
    if p_data>(now() at time zone 'America/Sao_Paulo')::date or coalesce(p_quantidade,0)<=0 then
      raise exception 'Informe uma execução realizada e quantidade positiva' using errcode='22023';
    end if;
    select m.id into responsavel from gestao.perfis p join gestao.militares m on m.id=p.militar_id and m.ativo
    where p.usuario_id=auth.uid() and p.ativo;
    if responsavel is null then raise exception 'Vincule o responsável a militar ativo' using errcode='42501'; end if;
    if exists(select 1 from gestao.execucoes_manutencao where id=p_id and material_id=p_material and ator=auth.uid()
      and data_execucao=p_data and periodicidade=p_periodicidade and quantidade=p_quantidade and observacao=texto) then return; end if;
    insert into gestao.execucoes_manutencao(id,material_id,data_execucao,periodicidade,quantidade,responsavel_id,observacao,ator)
    values(p_id,p_material,p_data,p_periodicidade,p_quantidade,responsavel,texto,auth.uid());
  else
    if coalesce(p_quantidade,0)<=0 then raise exception 'Informe quantidade positiva' using errcode='22023'; end if;
    if exists(select 1 from gestao.ocorrencias_manutencao where id=p_id and material_id=p_material and ator=auth.uid()
      and quantidade=p_quantidade and descricao=texto and item_devolucao_id is null) then return; end if;
    insert into gestao.ocorrencias_manutencao(id,material_id,quantidade,descricao,ator)
    values(p_id,p_material,p_quantidade,texto,auth.uid());
  end if;
end;
$$;

create function public.consultar_preventiva(p_equipagem uuid,p_ano integer) returns jsonb
language sql stable set search_path='' as $$ select gestao.consultar_preventiva(p_equipagem,p_ano) $$;
create function public.registrar_preventiva(p_equipagem uuid,p_id uuid,p_tipo text,p_material uuid,p_data date,p_fim date,
  p_periodicidade text,p_quantidade integer,p_texto text) returns void
language sql set search_path='' as $$
  select gestao.registrar_preventiva(p_equipagem,p_id,p_tipo,p_material,p_data,p_fim,p_periodicidade,p_quantidade,p_texto)
$$;
revoke execute on function gestao.consultar_preventiva(uuid,integer),public.consultar_preventiva(uuid,integer),
  gestao.registrar_preventiva(uuid,uuid,text,uuid,date,date,text,integer,text),
  public.registrar_preventiva(uuid,uuid,text,uuid,date,date,text,integer,text) from public,anon;
grant execute on function gestao.consultar_preventiva(uuid,integer),public.consultar_preventiva(uuid,integer),
  gestao.registrar_preventiva(uuid,uuid,text,uuid,date,date,text,integer,text),
  public.registrar_preventiva(uuid,uuid,text,uuid,date,date,text,integer,text) to authenticated;

do $$
declare
  tab text;
begin
  foreach tab in array array['agenda_manutencao','metas_manutencao','bloqueios_manutencao','execucoes_manutencao'] loop
    if not exists(select 1 from pg_trigger where tgrelid=to_regclass('gestao.'||tab) and tgname='registrar_auditoria') then
      execute format('create trigger registrar_auditoria after insert or update or delete on gestao.%I for each row execute function gestao.registrar_auditoria()',tab);
    end if;
  end loop;
end;
$$;
