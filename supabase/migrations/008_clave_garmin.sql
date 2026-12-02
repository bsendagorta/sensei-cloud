-- Clave de cifrado de las credenciales de Garmin, compartida por la función «garmin» y el proceso de GitHub.
-- Antes se derivaba de la clave de servicio, pero cada lado tenía una clave de servicio distinta (formato nuevo y antiguo).
-- Solo la lee la clave de servicio: RLS activo sin políticas y sin permisos para anon ni authenticated.
create table if not exists public.app_keys (name text primary key, value text not null);
alter table public.app_keys enable row level security;
revoke all on public.app_keys from anon, authenticated;
insert into public.app_keys (name, value) values ('garmin', encode(extensions.gen_random_bytes(32), 'base64')) on conflict (name) do nothing;
