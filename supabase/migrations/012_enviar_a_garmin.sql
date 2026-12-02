-- Enviar sesiones planificadas al calendario de Garmin Connect (y al reloj).
-- garmin_push: 'pending' (enviar en la próxima sincronización), 'sent', 'error'. El proceso de GitHub hace el envío.
alter table public.sessions add column if not exists garmin_push text check (garmin_push in ('pending', 'sent', 'error'));
alter table public.sessions add column if not exists garmin_workout_id bigint;
alter table public.sessions add column if not exists garmin_push_msg text;
alter table public.sessions add column if not exists garmin_push_at timestamptz;
-- Entrenamientos que hay que quitar de Garmin (la sesión se borró o se volvió a enviar). Solo la clave de servicio.
create table if not exists public.garmin_trash (id bigserial primary key, athlete_id uuid not null, workout_id bigint not null, created_at timestamptz not null default now());
alter table public.garmin_trash enable row level security;
revoke all on public.garmin_trash from anon, authenticated;
create or replace function public.garmin_trash_on_delete() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.garmin_workout_id is not null then insert into garmin_trash (athlete_id, workout_id) values (old.athlete_id, old.garmin_workout_id); end if;
  return old;
end $$;
drop trigger if exists sessions_garmin_trash on public.sessions;
create trigger sessions_garmin_trash after delete on public.sessions for each row execute function public.garmin_trash_on_delete();
notify pgrst, 'reload schema';
