-- Cambiar el nombre propio desde Perfil: actualiza la cuenta y la ficha de deportista enlazada.
create or replace function public.set_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception 'Sin sesión.'; end if;
  if char_length(n) < 2 or char_length(n) > 60 then raise exception 'El nombre debe tener entre 2 y 60 caracteres.'; end if;
  update public.profiles set name = n where id = auth.uid();
  update public.athletes set name = n where user_id = auth.uid();
end $$;
revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_my_name(text) to authenticated;
notify pgrst, 'reload schema';
