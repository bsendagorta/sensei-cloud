-- 003 · Eliminar deportistas y cuentas (solo el administrador).
-- Borrar la ficha borra en cascada sus pruebas, controles, sesiones, Garmin, Strava y conexiones.
-- Con p_account = true también se borra su cuenta de acceso (no podrá entrar sin volver a pedir acceso).
create or replace function public.delete_athlete(p_athlete uuid, p_account boolean default false) returns jsonb language plpgsql security definer set search_path=public, auth as
$$ declare a athletes;
begin
  if not is_admin() then raise exception 'Solo el administrador puede eliminar deportistas.'; end if;
  select * into a from athletes where id = p_athlete and coach_id = auth.uid(); if not found then raise exception 'Deportista no encontrado.'; end if;
  if a.user_id = auth.uid() then raise exception 'No puedes eliminar tu propia ficha desde aquí.'; end if;
  delete from athletes where id = p_athlete;
  if p_account and a.user_id is not null then delete from auth.users where id = a.user_id and id <> auth.uid(); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.delete_athlete(uuid, boolean) to authenticated;

-- Eliminar una cuenta sin ficha (solicitud pendiente o rechazada).
create or replace function public.delete_account(p_user uuid) returns jsonb language plpgsql security definer set search_path=public, auth as
$$ begin
  if not is_admin() then raise exception 'Solo el administrador puede eliminar cuentas.'; end if;
  if p_user = auth.uid() then raise exception 'No puedes eliminar tu propia cuenta.'; end if;
  if exists (select 1 from profiles where id = p_user and role = 'admin') then raise exception 'No se puede eliminar a un administrador.'; end if;
  delete from auth.users where id = p_user;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.delete_account(uuid) to authenticated;
