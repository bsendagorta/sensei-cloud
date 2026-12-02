-- El entrenador (admin) cambia el nombre de un deportista: su ficha y, si tiene, su cuenta.
create or replace function public.set_athlete_name(p_athlete uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, '')); u uuid;
begin
  if not is_admin() then raise exception 'Solo el entrenador puede cambiar el nombre de otro deportista.'; end if;
  if char_length(n) < 2 or char_length(n) > 60 then raise exception 'El nombre debe tener entre 2 y 60 caracteres.'; end if;
  update public.athletes set name = n where id = p_athlete returning user_id into u;
  if u is not null then update public.profiles set name = n where id = u; end if;
end $$;
revoke all on function public.set_athlete_name(uuid, text) from public, anon;
grant execute on function public.set_athlete_name(uuid, text) to authenticated;
notify pgrst, 'reload schema';
