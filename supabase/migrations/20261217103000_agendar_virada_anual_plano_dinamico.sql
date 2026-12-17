create extension if not exists pg_cron;

select cron.schedule(
  'cep-plano-dinamico-virada-anual',
  '15 3 * * *',
  'select gestao.virar_exercicio_plano_dinamico();'
);
