-- Sensei en la nube · esquema de Supabase (Postgres + autenticación + seguridad por filas).
-- Se ejecuta una vez en Supabase → SQL Editor → New query → pegar → Run.
-- Roles: «admin» (entrenador: ve y planifica a sus deportistas) y «athlete» (ve y registra lo suyo).
-- Strava: por sus condiciones de API, sus datos solo los ve el propio deportista, nunca el entrenador.

create extension if not exists pgcrypto;

-- Perfiles: uno por cuenta. Se crea solo al registrarse.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  name text,
  role text not null default 'athlete' check (role in ('admin','athlete')),
  created_at timestamptz not null default now()
);

-- Deportistas: los crea el entrenador. user_id se enlaza solo cuando esa persona entra con su email.
create table if not exists public.athletes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references auth.users on delete cascade,
  user_id uuid unique references auth.users on delete set null,
  email text,
  name text not null,
  exam_name text,
  exam_date date,
  exam_date_confirmed boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);
create unique index if not exists athletes_coach_email on public.athletes (coach_id, lower(email));

-- Pruebas de cada deportista: cada uno con su oposición y su baremo.
-- Nota lineal: «at5» es la marca que vale un 5 y «at10» la que vale un 10 (para AENA es el mismo baremo de 3 a 6 puntos).
create table if not exists public.tests (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes on delete cascade,
  key text not null,
  name text not null,
  unit text not null,
  at5 numeric not null,
  at10 numeric not null,
  protocol text,
  sort int not null default 0,
  unique (athlete_id, key)
);

-- Controles: marcas reales (o estimadas, marcadas como tales).
create table if not exists public.controls (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes on delete cascade,
  test_key text not null,
  date date not null,
  value numeric not null,
  estimated boolean not null default false,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists controls_athlete on public.controls (athlete_id, date);

-- Sesiones: planificadas o realizadas, con sus bloques en orden (mismo formato que Sensei 2.5).
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes on delete cascade,
  date date not null,
  time text,
  status text not null default 'planned' check (status in ('planned','completed')),
  name text not null,
  type text not null default 'other',
  minutes numeric,
  distance numeric,
  blocks jsonb not null default '[]',
  notes text,
  garmin_id text,
  local_id text,
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
create index if not exists sessions_athlete on public.sessions (athlete_id, date);
create unique index if not exists sessions_local on public.sessions (athlete_id, local_id) where local_id is not null;

-- Datos de Garmin (los sube la sincronización de cada deportista). El entrenador puede verlos.
create table if not exists public.garmin_activities (
  athlete_id uuid not null references public.athletes on delete cascade,
  id text not null,
  date date not null,
  data jsonb not null,
  primary key (athlete_id, id)
);
create table if not exists public.garmin_wellness (
  athlete_id uuid not null references public.athletes on delete cascade,
  date date not null,
  data jsonb not null,
  primary key (athlete_id, date)
);

-- Datos de Strava: solo para el propio deportista (condiciones de la API de Strava).
create table if not exists public.strava_activities (
  athlete_id uuid not null references public.athletes on delete cascade,
  id text not null,
  date date not null,
  data jsonb not null,
  primary key (athlete_id, id)
);

-- Credenciales de integraciones: nunca legibles desde la app; solo las funciones del servidor.
create table if not exists public.integrations (
  athlete_id uuid primary key references public.athletes on delete cascade,
  garmin jsonb,
  strava jsonb,
  updated_at timestamptz not null default now()
);

-- ── Funciones de permiso ──
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'admin') $$;
create or replace function public.is_coach_of(a uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists (select 1 from athletes where id = a and coach_id = auth.uid()) $$;
create or replace function public.is_self(a uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists (select 1 from athletes where id = a and user_id = auth.uid()) $$;

-- Al registrarse: crea el perfil y enlaza la ficha de deportista con ese email, si el entrenador ya la creó.
create or replace function public.on_new_user() returns trigger language plpgsql security definer set search_path=public as
$$ begin
  insert into profiles (id, email, name) values (new.id, new.email, split_part(new.email, '@', 1)) on conflict (id) do nothing;
  update athletes set user_id = new.id where user_id is null and lower(email) = lower(new.email);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.on_new_user();

-- ── Seguridad por filas ──
alter table public.profiles enable row level security;
alter table public.athletes enable row level security;
alter table public.tests enable row level security;
alter table public.controls enable row level security;
alter table public.sessions enable row level security;
alter table public.garmin_activities enable row level security;
alter table public.garmin_wellness enable row level security;
alter table public.strava_activities enable row level security;
alter table public.integrations enable row level security;

drop policy if exists "perfil propio" on public.profiles;
create policy "perfil propio" on public.profiles for select using (id = auth.uid() or is_admin());
drop policy if exists "editar nombre propio" on public.profiles;
create policy "editar nombre propio" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));

drop policy if exists "ver deportista" on public.athletes;
create policy "ver deportista" on public.athletes for select using (coach_id = auth.uid() or user_id = auth.uid());
drop policy if exists "crear deportista" on public.athletes;
create policy "crear deportista" on public.athletes for insert with check (coach_id = auth.uid() and is_admin() and (user_id is null or user_id = auth.uid()));
drop policy if exists "editar deportista" on public.athletes;
create policy "editar deportista" on public.athletes for update using (coach_id = auth.uid());
drop policy if exists "borrar deportista" on public.athletes;
create policy "borrar deportista" on public.athletes for delete using (coach_id = auth.uid());
-- El enlace con la cuenta del deportista lo hace solo el registro (trigger): nadie lo cambia desde la app.
revoke update on public.athletes from authenticated, anon;
grant update (email, name, exam_name, exam_date, exam_date_confirmed, notes) on public.athletes to authenticated;

drop policy if exists "ver pruebas" on public.tests;
create policy "ver pruebas" on public.tests for select using (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "gestionar pruebas" on public.tests;
create policy "gestionar pruebas" on public.tests for all using (is_coach_of(athlete_id)) with check (is_coach_of(athlete_id));

drop policy if exists "ver controles" on public.controls;
create policy "ver controles" on public.controls for select using (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "añadir controles" on public.controls;
create policy "añadir controles" on public.controls for insert with check (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "editar controles" on public.controls;
create policy "editar controles" on public.controls for update using (is_coach_of(athlete_id) or (is_self(athlete_id) and created_by = auth.uid()));
drop policy if exists "borrar controles" on public.controls;
create policy "borrar controles" on public.controls for delete using (is_coach_of(athlete_id) or (is_self(athlete_id) and created_by = auth.uid()));

drop policy if exists "ver sesiones" on public.sessions;
create policy "ver sesiones" on public.sessions for select using (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "añadir sesiones" on public.sessions;
create policy "añadir sesiones" on public.sessions for insert with check (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "editar sesiones" on public.sessions;
create policy "editar sesiones" on public.sessions for update using (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "borrar sesiones" on public.sessions;
create policy "borrar sesiones" on public.sessions for delete using (is_coach_of(athlete_id) or (is_self(athlete_id) and created_by = auth.uid()));

drop policy if exists "ver garmin" on public.garmin_activities;
create policy "ver garmin" on public.garmin_activities for select using (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "subir garmin propio" on public.garmin_activities;
create policy "subir garmin propio" on public.garmin_activities for all using (is_self(athlete_id)) with check (is_self(athlete_id));
drop policy if exists "ver bienestar" on public.garmin_wellness;
create policy "ver bienestar" on public.garmin_wellness for select using (is_coach_of(athlete_id) or is_self(athlete_id));
drop policy if exists "subir bienestar propio" on public.garmin_wellness;
create policy "subir bienestar propio" on public.garmin_wellness for all using (is_self(athlete_id)) with check (is_self(athlete_id));

-- Strava: solo el propio deportista (el entrenador no tiene política de lectura).
drop policy if exists "strava solo propio" on public.strava_activities;
create policy "strava solo propio" on public.strava_activities for select using (is_self(athlete_id));

-- integrations: sin políticas → ningún usuario de la app puede leerlas ni escribirlas; solo el servidor (service role).

-- ── Primer administrador ──
-- Después de entrar por primera vez en la app con tu email, ejecuta (cambiando el email si hace falta):
-- update public.profiles set role = 'admin' where email = 'bsendagorta@gmail.com';
