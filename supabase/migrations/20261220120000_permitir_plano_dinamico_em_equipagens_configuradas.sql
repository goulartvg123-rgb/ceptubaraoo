create or replace function gestao.registrar_rotina_plano_dinamico(
  p_equipagem uuid,p_id uuid,p_material uuid,p_periodicidade text,p_tipo text,
  p_data date,p_quantidade integer,p_observacao text,p_anterior uuid,p_justificativa text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  registro gestao.lancamentos_plano_dinamico%rowtype;
  autor_original uuid;
  observacao text := nullif(btrim(p_observacao),'');
  justificativa text := nullif(btrim(p_justificativa),'');
begin
  if not gestao.pode_operar_equipagem(p_equipagem) then
    raise exception 'Acesso negado à equipagem' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if p_id is null or p_material is null or p_data is null
    or p_data > (now() at time zone 'America/Sao_Paulo')::date
    or coalesce(p_quantidade,0) <= 0
    or not coalesce(p_periodicidade in ('M','T','S','A'),false)
    or not coalesce(p_tipo in ('inspecao','intervencao'),false)
    or coalesce(char_length(observacao),0) > 2000
    or coalesce(char_length(justificativa),0) > 1000
    or (p_anterior is null) <> (justificativa is null) then
    raise exception 'Informe data, quantidade e dados da rotina. Correções exigem justificativa.' using errcode='22023';
  end if;

  select * into registro from gestao.lancamentos_plano_dinamico where id=p_id;
  if found then
    if (registro.equipagem_id,registro.material_id,registro.periodicidade,registro.tipo,registro.data_execucao,
        registro.quantidade,registro.observacao,registro.anterior_id,registro.justificativa,registro.autor)
      is not distinct from
       (p_equipagem,p_material,p_periodicidade,p_tipo,p_data,p_quantidade,observacao,p_anterior,justificativa,auth.uid()) then
      return p_id;
    end if;
    raise exception 'Identificador de lançamento já utilizado' using errcode='23505';
  end if;

  if p_anterior is not null then
    with recursive cadeia as (
      select id,anterior_id,autor from gestao.lancamentos_plano_dinamico
        where id=p_anterior and equipagem_id=p_equipagem
      union all
      select l.id,l.anterior_id,l.autor from gestao.lancamentos_plano_dinamico l
        join cadeia c on c.anterior_id=l.id
    )
    select autor into autor_original from cadeia where anterior_id is null;
    if not found or (autor_original <> auth.uid() and not gestao.eh_administrador_equipagem(p_equipagem)) then
      raise exception 'A correção cabe ao autor do lançamento ou à administração da equipagem' using errcode='42501';
    end if;
    if exists(select 1 from gestao.lancamentos_plano_dinamico where anterior_id=p_anterior) then
      raise exception 'O lançamento já tem uma revisão. Atualize antes de corrigir.' using errcode='23505';
    end if;
  end if;
  if not exists(select 1 from gestao.materiais where id=p_material and equipagem_id=p_equipagem and ativo) then
    raise exception 'Informe um componente ativo da equipagem' using errcode='22023';
  end if;

  insert into gestao.lancamentos_plano_dinamico(
    id,equipagem_id,material_id,anterior_id,periodicidade,tipo,data_execucao,quantidade,observacao,justificativa,autor)
  values(p_id,p_equipagem,p_material,p_anterior,p_periodicidade,p_tipo,p_data,p_quantidade,observacao,justificativa,auth.uid());
  return p_id;
end;
$$;
