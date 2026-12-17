do $$
begin
  if exists (select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job where jobname='cep-plano-dinamico-virada-anual';
  end if;
end;
$$;

create function gestao.arquivar_exercicio_plano_dinamico(p_equipagem uuid,p_exercicio integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  ano_corrente integer := extract(year from now() at time zone 'America/Sao_Paulo');
  resultado jsonb;
  primeiro integer;
begin
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  perform gestao.travar_equipagem_operacional(p_equipagem);
  if not gestao.eh_administrador_equipagem(p_equipagem) then
    raise exception 'Administração da equipagem requerida' using errcode='42501';
  end if;
  if p_exercicio is null or p_exercicio not between 1900 and least(2200,ano_corrente-1) then
    raise exception 'Selecione um exercício encerrado' using errcode='22023';
  end if;

  select min(a.exercicio) into primeiro
  from gestao.metas_anuais_plano_dinamico a
  join gestao.materiais m on m.id=a.material_id
  where m.equipagem_id=p_equipagem and a.arquivado_em is null and a.exercicio<=p_exercicio;
  if primeiro is null then
    return jsonb_build_object('metasArquivadas',0,'metasIniciadas',0);
  end if;
  if primeiro<p_exercicio then
    raise exception 'Arquive primeiro o exercício %', primeiro using errcode='22023';
  end if;

  resultado := gestao.virar_exercicio_plano_dinamico(make_date(p_exercicio+1,1,1),p_equipagem);
  insert into gestao.auditoria(ator,tabela,acao,depois)
    values(auth.uid(),'metas_anuais_plano_dinamico','UPDATE',
      resultado || jsonb_build_object('equipagem_id',p_equipagem,'exercicio_arquivado',p_exercicio));
  return resultado;
end;
$$;

create function public.arquivar_exercicio_plano_dinamico(p_equipagem uuid,p_exercicio integer)
returns jsonb language sql set search_path='' as $$
  select gestao.arquivar_exercicio_plano_dinamico(p_equipagem,p_exercicio)
$$;
revoke execute on function gestao.arquivar_exercicio_plano_dinamico(uuid,integer),
  public.arquivar_exercicio_plano_dinamico(uuid,integer) from public,anon;
grant execute on function gestao.arquivar_exercicio_plano_dinamico(uuid,integer),
  public.arquivar_exercicio_plano_dinamico(uuid,integer) to authenticated;
