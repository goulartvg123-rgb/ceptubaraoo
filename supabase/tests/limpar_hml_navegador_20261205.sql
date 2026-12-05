-- Lote exclusivo da homologação de 05/12/2026. A prévia sempre termina em rollback.
-- Depois de conferir a prévia, somente o responsável pelo banco deve trocar o
-- rollback final por commit para efetivar a limpeza deste lote.
begin;

lock table gestao.material_carga in access exclusive mode;

do $$
begin
  if (select count(*) from auth.users
      where id in ('0824172a-8ba7-4f19-8ec9-468a139be076', 'e861a727-230a-4792-90d0-e4211a9c46ed')
        and email = 'cep-hml-' || id || '@example.invalid') <> 2
    or (select count(*) from gestao.equipagens
      where id in ('82a82379-e863-4652-9c99-bc753d080dd6', '422935f6-6c94-4b83-8d92-921682528156')
        and codigo = 'hml_' || replace(id::text, '-', '') and nome like 'HML navegador %') <> 2
    or not exists (
      select 1 from gestao.materiais where id = '7434f871-a601-46f7-9e98-3ba8afde807e'
        and equipagem_id = '82a82379-e863-4652-9c99-bc753d080dd6' and codigo = 'HML-NAV'
    )
    or not exists (
      select 1 from gestao.material_carga where id = '272c41b3-0369-48ab-b9a3-d5b52c6c5418'
        and material_id = '7434f871-a601-46f7-9e98-3ba8afde807e' and documento = 'HML navegador'
    )
    or not exists (
      select 1 from gestao.conferencias where id = 'b1fa58d1-b04e-420a-967c-e56b82a3f9e9'
        and equipagem_id = '82a82379-e863-4652-9c99-bc753d080dd6'
        and ator = 'e861a727-230a-4792-90d0-e4211a9c46ed'
    )
    or not exists (
      select 1 from gestao.solicitacoes_acesso where id = 3 and justificativa = 'HML navegador: aprovação'
        and usuario_id = 'e861a727-230a-4792-90d0-e4211a9c46ed'
        and equipagem_id = '82a82379-e863-4652-9c99-bc753d080dd6'
    ) then
    raise exception 'Inventário HML divergente. Nenhum registro foi removido.';
  end if;
end;
$$;

delete from gestao.itens_conferencia
where conferencia_id = 'b1fa58d1-b04e-420a-967c-e56b82a3f9e9'
  and material_id = '7434f871-a601-46f7-9e98-3ba8afde807e';

delete from gestao.conferencias where id = 'b1fa58d1-b04e-420a-967c-e56b82a3f9e9';

-- O bloqueio exclusivo limita a desativação do gatilho a esta transação.
-- O gatilho de auditoria continua ativo.
alter table gestao.material_carga disable trigger bloquear_edicao;
delete from gestao.material_carga where id = '272c41b3-0369-48ab-b9a3-d5b52c6c5418';
alter table gestao.material_carga enable trigger bloquear_edicao;

delete from gestao.materiais where id = '7434f871-a601-46f7-9e98-3ba8afde807e';
delete from gestao.solicitacoes_acesso where id = 3;

delete from gestao.permissoes
where equipagem_id = '82a82379-e863-4652-9c99-bc753d080dd6'
  and (usuario_id, papel) in (
    ('0824172a-8ba7-4f19-8ec9-468a139be076'::uuid, 'administrador'),
    ('e861a727-230a-4792-90d0-e4211a9c46ed'::uuid, 'operador')
  );

delete from gestao.perfis
where usuario_id in ('0824172a-8ba7-4f19-8ec9-468a139be076', 'e861a727-230a-4792-90d0-e4211a9c46ed');

delete from auth.users
where id in ('0824172a-8ba7-4f19-8ec9-468a139be076', 'e861a727-230a-4792-90d0-e4211a9c46ed')
  and email = 'cep-hml-' || id || '@example.invalid';

delete from gestao.equipagens where id in (
  '82a82379-e863-4652-9c99-bc753d080dd6', '422935f6-6c94-4b83-8d92-921682528156'
);

select
  (select count(*) from gestao.equipagens where nome like 'HML navegador %') as equipagens_restantes,
  (select count(*) from auth.users where id in
    ('0824172a-8ba7-4f19-8ec9-468a139be076', 'e861a727-230a-4792-90d0-e4211a9c46ed')) as contas_restantes,
  (select tgenabled from pg_trigger where tgrelid = 'gestao.material_carga'::regclass
    and tgname = 'bloquear_edicao') as bloqueio_carga;
rollback;
