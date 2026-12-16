create function gestao.verificar_novo_comprovante_material() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1
    from gestao.materiais m
    join gestao.comprovantes_material_carga atual
      on atual.equipagem_id=m.equipagem_id and atual.referencia=lower(btrim(new.documento))
    join gestao.material_carga h on h.material_id=m.id
    join gestao.comprovantes_material_carga anterior
      on anterior.equipagem_id=m.equipagem_id and anterior.referencia=lower(btrim(h.documento))
    where m.id=new.material_id and anterior.conteudo=atual.conteudo
  ) then
    raise exception 'Anexe um novo documento de respaldo. Este PDF já foi usado para alterar a carga desta peça'
      using errcode='22023';
  end if;
  return new;
end;
$$;
revoke execute on function gestao.verificar_novo_comprovante_material() from public, anon, authenticated;
create trigger material_carga_comprovante_distinto
before insert on gestao.material_carga for each row
when (new.tipo <> 'inicial')
execute function gestao.verificar_novo_comprovante_material();
