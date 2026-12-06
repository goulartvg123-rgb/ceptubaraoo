
create function gestao.eh_administrador_geral() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    and exists(select 1 from gestao.administrador_geral a join gestao.perfis p using (usuario_id)
      where a.usuario_id=auth.uid() and p.ativo)
$$;
revoke execute on function gestao.eh_administrador_geral() from public, anon, authenticated;
create or replace function public.designar_administrador_equipagem(p_usuario uuid,p_equipagem uuid) returns void language sql security invoker set search_path='' as $$ select gestao.alterar_permissao(p_equipagem,p_usuario,'administrador') $$;
revoke execute on function public.designar_administrador_equipagem(uuid,uuid) from public, anon;
grant execute on function public.designar_administrador_equipagem(uuid,uuid) to authenticated;
CREATE OR REPLACE FUNCTION gestao.listar_equipagens_administracao()
 RETURNS TABLE(id uuid, codigo text, nome text, estado text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select e.id,e.codigo,e.nome,e.estado from gestao.equipagens e where auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and exists(select 1 from gestao.administrador_geral a join gestao.perfis p on p.usuario_id=a.usuario_id and p.ativo=true where a.usuario_id=auth.uid()) order by e.nome $function$;
CREATE OR REPLACE FUNCTION public.listar_equipagens_administracao()  RETURNS TABLE(id uuid, codigo text, nome text, estado text)  language sql stable security invoker set search_path='' as $$ select * from gestao.listar_equipagens_administracao() $$;
revoke execute on function public.listar_equipagens_administracao(),gestao.listar_equipagens_administracao() from public, anon;
grant execute on function public.listar_equipagens_administracao(),gestao.listar_equipagens_administracao() to authenticated;
CREATE OR REPLACE FUNCTION gestao.listar_solicitacoes_administracao()
 RETURNS TABLE(id bigint, usuario_id uuid, equipagem_id uuid, status text, justificativa text, solicitado_em timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select s.id,s.usuario_id,s.equipagem_id,s.status,s.justificativa,s.solicitado_em from gestao.solicitacoes_acesso s where auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and (exists(select 1 from gestao.administrador_geral a join gestao.perfis p on p.usuario_id=a.usuario_id and p.ativo where a.usuario_id=auth.uid()) or exists(select 1 from gestao.permissoes pe join gestao.perfis p on p.usuario_id=pe.usuario_id and p.ativo where pe.usuario_id=auth.uid() and pe.equipagem_id=s.equipagem_id and pe.papel='administrador')) order by s.solicitado_em desc limit 200 $function$;
CREATE OR REPLACE FUNCTION public.listar_solicitacoes_administracao()  RETURNS TABLE(id bigint, usuario_id uuid, equipagem_id uuid, status text, justificativa text, solicitado_em timestamp with time zone)  language sql stable security invoker set search_path='' as $$ select * from gestao.listar_solicitacoes_administracao() $$;
revoke execute on function public.listar_solicitacoes_administracao(),gestao.listar_solicitacoes_administracao() from public, anon;
grant execute on function public.listar_solicitacoes_administracao(),gestao.listar_solicitacoes_administracao() to authenticated;
CREATE OR REPLACE FUNCTION gestao.listar_usuarios_administracao()
 RETURNS TABLE(usuario_id uuid, email text, ativo boolean, nome text, administrador_geral boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select u.id,u.email,p.ativo,coalesce(m.nome_guerra,m.nome_completo,''),exists(select 1 from gestao.administrador_geral a where a.usuario_id=u.id) from auth.users u left join gestao.perfis p on p.usuario_id=u.id left join gestao.militares m on m.id=p.militar_id where auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and exists(select 1 from gestao.administrador_geral a join gestao.perfis ap on ap.usuario_id=a.usuario_id and ap.ativo=true where a.usuario_id=auth.uid()) order by u.created_at desc $function$;
CREATE OR REPLACE FUNCTION public.listar_usuarios_administracao()  RETURNS TABLE(usuario_id uuid, email text, ativo boolean, nome text, administrador_geral boolean)  language sql stable security invoker set search_path='' as $$ select * from gestao.listar_usuarios_administracao() $$;
revoke execute on function public.listar_usuarios_administracao(),gestao.listar_usuarios_administracao() from public, anon;
grant execute on function public.listar_usuarios_administracao(),gestao.listar_usuarios_administracao() to authenticated;
CREATE OR REPLACE FUNCTION gestao.meu_acesso_administrativo()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and exists (select 1 from gestao.administrador_geral a join gestao.perfis p on p.usuario_id=a.usuario_id where a.usuario_id=auth.uid() and p.ativo=true); $function$;
CREATE OR REPLACE FUNCTION public.meu_acesso_administrativo()  RETURNS boolean  language sql stable security invoker set search_path='' as $$ select gestao.meu_acesso_administrativo() $$;
revoke execute on function public.meu_acesso_administrativo(),gestao.meu_acesso_administrativo() from public, anon;
grant execute on function public.meu_acesso_administrativo(),gestao.meu_acesso_administrativo() to authenticated;
