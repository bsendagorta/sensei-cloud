-- 004 · Cuestionario inicial (prueba, nivel, sexo, altura, peso) y seguridad del perfil.

-- Datos del cuestionario: en el perfil (los rellena la persona al entrar) y en la ficha (los usa el entrenador).
alter table public.profiles add column if not exists goal text, add column if not exists level text check (level in ('principiante','intermedio','avanzado')),
  add column if not exists sex text check (sex in ('hombre','mujer')), add column if not exists height_cm numeric, add column if not exists weight_kg numeric,
  add column if not exists birth_year int, add column if not exists days_per_week int, add column if not exists onboarded boolean not null default false;
alter table public.athletes add column if not exists level text check (level in ('principiante','intermedio','avanzado')),
  add column if not exists sex text check (sex in ('hombre','mujer')), add column if not exists height_cm numeric, add column if not exists weight_kg numeric,
  add column if not exists birth_year int, add column if not exists days_per_week int;
grant update (level, sex, height_cm, weight_kg, birth_year, days_per_week) on public.athletes to authenticated;

-- Nadie puede cambiarse a sí mismo el rol ni el estado de aprobación: solo se pueden editar estas columnas.
revoke update on public.profiles from authenticated, anon;
grant update (name, goal, level, sex, height_cm, weight_kg, birth_year, days_per_week, onboarded) on public.profiles to authenticated;

-- Guardar el cuestionario: perfil propio y, si ya tiene ficha, también la ficha.
create or replace function public.save_questionnaire(p jsonb) returns jsonb language plpgsql security definer set search_path=public as
$$ begin
  update profiles set name = coalesce(nullif(p->>'name',''), name), goal = p->>'goal', level = p->>'level', sex = p->>'sex',
    height_cm = (p->>'height_cm')::numeric, weight_kg = (p->>'weight_kg')::numeric, birth_year = (p->>'birth_year')::int,
    days_per_week = (p->>'days_per_week')::int, onboarded = true where id = auth.uid();
  update athletes set level = p->>'level', sex = p->>'sex', height_cm = (p->>'height_cm')::numeric, weight_kg = (p->>'weight_kg')::numeric,
    birth_year = (p->>'birth_year')::int, days_per_week = (p->>'days_per_week')::int where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.save_questionnaire(jsonb) to authenticated;

-- Al aprobar: la ficha nueva se crea con lo que respondió en el cuestionario.
create or replace function public.review_user(p_user uuid, p_ok boolean, p_goal text default null) returns jsonb language plpgsql security definer set search_path=public as
$$ declare p profiles; aid uuid; created boolean := false;
begin
  if not is_admin() then raise exception 'Solo el administrador puede aprobar accesos.'; end if;
  select * into p from profiles where id = p_user; if not found then raise exception 'Cuenta no encontrada.'; end if;
  update profiles set status = case when p_ok then 'approved' else 'rejected' end where id = p_user;
  if not p_ok then return jsonb_build_object('ok', true); end if;
  select id into aid from athletes where user_id = p_user or (coach_id = auth.uid() and lower(email) = lower(p.email)) limit 1;
  if aid is null then
    insert into athletes (coach_id, user_id, email, name, goal, level, sex, height_cm, weight_kg, birth_year, days_per_week)
    values (auth.uid(), p_user, p.email, coalesce(p.name, p.email), coalesce(p_goal, p.goal, 'aena_h'), p.level, p.sex, p.height_cm, p.weight_kg, p.birth_year, p.days_per_week)
    returning id into aid;
    created := true;
  else
    update athletes set user_id = coalesce(user_id, p_user) where id = aid;
  end if;
  return jsonb_build_object('ok', true, 'athlete_id', aid, 'created', created);
end $$;
grant execute on function public.review_user(uuid, boolean, text) to authenticated;

-- El nombre que se escribe al crear la cuenta con email y contraseña.
create or replace function public.on_new_user() returns trigger language plpgsql security definer set search_path=public as
$$ declare adm boolean := lower(new.email) = 'bsendagorta@gmail.com';
begin
  insert into profiles (id, email, name, role, status)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), case when adm then 'admin' else 'athlete' end, case when adm then 'approved' else 'pending' end)
  on conflict (id) do nothing;
  update athletes set user_id = new.id where user_id is null and lower(email) = lower(new.email);
  return new;
end $$;
