-- As alterações de papel bloqueiam a mesma linha de equipagem.
-- As gravações aguardam esse bloqueio antes da última checagem de autorização.
create function gestao.travar_equipagem_operacional(p_equipagem uuid)
returns void language plpgsql set search_path='' as $$
begin
  perform 1 from gestao.equipagens where id=p_equipagem for update;
  if not found or not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
end;
$$;
revoke execute on function gestao.travar_equipagem_operacional(uuid) from public,anon,authenticated;


create or replace function gestao.registrar_devolucao_item(
  p_equipagem uuid, p_id uuid, p_item uuid, p_quantidade integer, p_condicao text, p_observacao text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  militar uuid;
  cautela uuid;
  nota text := nullif(btrim(p_observacao), '');
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_id is null or coalesce(p_quantidade, 0) <= 0 or p_condicao is null or p_condicao not in ('apto', 'alterado')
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
  insert into gestao.devolucoes(id, cautela_id, recebedor_id, ator)
  values (p_id, cautela, militar, auth.uid());
  -- Os gatilhos existentes limitam a devolução à pendência, movimentam o saldo
  -- e abrem uma ocorrência de manutenção quando a condição é alterada.
  insert into gestao.itens_devolucao(devolucao_id, cautela_id, item_cautela_id, quantidade, condicao, observacao)
  values (p_id, cautela, p_item, p_quantidade, p_condicao, nota);
  return p_id;
end;
$$;

create or replace function gestao.registrar_resultado_manutencao(
  p_equipagem uuid, p_ocorrencia uuid, p_id uuid, p_quantidade integer, p_resultado text, p_observacao text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  anterior gestao.resultados_manutencao%rowtype;
  observacao_limpa text := btrim(p_observacao);
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_id is null or coalesce(p_quantidade, 0) <= 0
    or p_resultado is null or p_resultado not in ('recuperado', 'inservivel')
    or observacao_limpa is null or char_length(observacao_limpa) not between 1 and 1000 then
    raise exception 'Informe quantidade, resultado e observação válidos' using errcode = '22023';
  end if;

  perform gestao.travar_equipagem_operacional(p_equipagem);
  perform 1 from gestao.ocorrencias_manutencao o
  join gestao.materiais m on m.id = o.material_id
  where o.id = p_ocorrencia and m.equipagem_id = p_equipagem
  for no key update of o;
  if not found then
    raise exception 'Ocorrência não encontrada na equipagem' using errcode = '22023';
  end if;

  select * into anterior from gestao.resultados_manutencao where id = p_id;
  if found then
    if anterior.ocorrencia_id = p_ocorrencia and anterior.ator = auth.uid()
      and anterior.quantidade = p_quantidade and anterior.resultado = p_resultado
      and anterior.observacao = observacao_limpa then
      return p_id;
    end if;
    raise exception 'Identificador de resultado já utilizado' using errcode = '23505';
  end if;

  -- Os gatilhos existentes verificam a pendência, movimentam o saldo e encerram a ocorrência.
  insert into gestao.resultados_manutencao(id, ocorrencia_id, quantidade, resultado, observacao, ator)
  values (p_id, p_ocorrencia, p_quantidade, p_resultado, observacao_limpa, auth.uid());
  return p_id;
end;
$$;

create or replace function gestao.avancar_ocorrencia_manutencao(
  p_equipagem uuid, p_ocorrencia uuid, p_estado_anterior text, p_estado text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  estado_atual text;
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode = '42501';
  end if;
  if p_estado_anterior is null or p_estado is null
    or p_estado not in ('aguardando_manutencao', 'em_manutencao', 'aguardando_pecas') then
    raise exception 'Estado de manutenção inválido' using errcode = '22023';
  end if;

  perform gestao.travar_equipagem_operacional(p_equipagem);
  select o.estado into estado_atual from gestao.ocorrencias_manutencao o
  join gestao.materiais m on m.id = o.material_id
  where o.id = p_ocorrencia and m.equipagem_id = p_equipagem
  for no key update of o;
  if not found then
    raise exception 'Ocorrência não encontrada na equipagem' using errcode = '22023';
  end if;
  if estado_atual = p_estado then return; end if;
  if estado_atual <> p_estado_anterior then
    raise exception 'O estado mudou. Atualize a ocorrência antes de tentar novamente' using errcode = '22023';
  end if;

  update gestao.ocorrencias_manutencao set estado = p_estado where id = p_ocorrencia;
end;
$$;

create or replace function gestao.registrar_perda_documentada(p_equipagem uuid,p_id uuid,p_item uuid,
  p_quantidade integer,p_referencia text,p_pdf text,p_justificativa text) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  arquivo bytea;
  anterior gestao.perdas_material%rowtype;
  ref text := btrim(p_referencia);
  motivo text := btrim(p_justificativa);
begin
  if not gestao.pode_operar_equipagem(p_equipagem) or not exists(
    select 1 from gestao.permissoes
    where usuario_id=auth.uid() and equipagem_id=p_equipagem and papel='administrador'
  ) then
    raise exception 'Somente administrador da equipagem pode registrar perdas' using errcode='42501';
  end if;
  if p_id is null or coalesce(p_quantidade,0)<=0 or char_length(coalesce(ref,'')) not between 1 and 200
    or char_length(coalesce(motivo,'')) not between 1 and 1000
    or char_length(coalesce(p_pdf,'')) not between 8 and 2796204 then
    raise exception 'Informe quantidade, referência DIEx, justificativa e PDF de até 2 MiB' using errcode='22023';
  end if;
  arquivo := decode(p_pdf,'base64');
  if octet_length(arquivo)>2097152 or substring(arquivo from 1 for 5)<>convert_to('%PDF-','UTF8') then
    raise exception 'Anexe o DIEx em PDF de até 2 MiB' using errcode='22023';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not exists(select 1 from gestao.permissoes where usuario_id=auth.uid()
    and equipagem_id=p_equipagem and papel='administrador') then
    raise exception 'Somente administrador da equipagem pode registrar perdas' using errcode='42501';
  end if;
  perform 1 from gestao.itens_cautela where id=p_item and equipagem_id=p_equipagem for update;
  if not found then raise exception 'Item não encontrado na equipagem' using errcode='22023'; end if;
  select * into anterior from gestao.perdas_material where id=p_id;
  if found then
    if anterior.item_cautela_id=p_item and anterior.ator=auth.uid() and anterior.quantidade=p_quantidade
      and anterior.diex_referencia=ref and anterior.justificativa=motivo and exists(
        select 1 from gestao.anexos_perda where id=p_id and pdf=arquivo
      ) then return p_id; end if;
    raise exception 'Identificador da perda já utilizado' using errcode='23505';
  end if;
  insert into gestao.perdas_material(id,item_cautela_id,quantidade,diex_referencia,diex_arquivo,justificativa,ator)
  values(p_id,p_item,p_quantidade,ref,p_id::text,motivo,auth.uid());
  insert into gestao.anexos_perda(id,pdf) values(p_id,arquivo);
  return p_id;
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
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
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

create or replace function gestao.registrar_preventiva(p_equipagem uuid,p_id uuid,p_tipo text,p_material uuid,p_data date,p_fim date,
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
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if p_tipo in ('meta','agenda','bloqueio') and not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Acesso negado para esta operação de manutenção' using errcode='42501';
  end if;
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
