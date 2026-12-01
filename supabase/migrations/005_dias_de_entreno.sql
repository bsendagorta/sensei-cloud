-- 005 · Días de entrenamiento de cada deportista (1 = lunes … 7 = domingo). Los demás son de descanso.
alter table public.profiles add column if not exists training_days smallint[];
alter table public.athletes add column if not exists training_days smallint[];
grant update (training_days) on public.athletes to authenticated;
grant update (training_days) on public.profiles to authenticated;

create or replace function public.save_questionnaire(p jsonb) returns jsonb language plpgsql security definer set search_path=public as
$$ declare td smallint[] := (select array_agg(x::smallint order by x::int) from jsonb_array_elements_text(coalesce(p->'training_days','[]'::jsonb)) x);
begin
  update profiles set name = coalesce(nullif(p->>'name',''), name), goal = p->>'goal', level = p->>'level', sex = p->>'sex',
    height_cm = (p->>'height_cm')::numeric, weight_kg = (p->>'weight_kg')::numeric, birth_year = (p->>'birth_year')::int,
    training_days = td, days_per_week = coalesce(array_length(td, 1), (p->>'days_per_week')::int), onboarded = true where id = auth.uid();
  update athletes set level = p->>'level', sex = p->>'sex', height_cm = (p->>'height_cm')::numeric, weight_kg = (p->>'weight_kg')::numeric,
    birth_year = (p->>'birth_year')::int, training_days = td, days_per_week = coalesce(array_length(td, 1), (p->>'days_per_week')::int) where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.review_user(p_user uuid, p_ok boolean, p_goal text default null) returns jsonb language plpgsql security definer set search_path=public as
$$ declare p profiles; aid uuid; created boolean := false;
begin
  if not is_admin() then raise exception 'Solo el administrador puede aprobar accesos.'; end if;
  select * into p from profiles where id = p_user; if not found then raise exception 'Cuenta no encontrada.'; end if;
  update profiles set status = case when p_ok then 'approved' else 'rejected' end where id = p_user;
  if not p_ok then return jsonb_build_object('ok', true); end if;
  select id into aid from athletes where user_id = p_user or (coach_id = auth.uid() and lower(email) = lower(p.email)) limit 1;
  if aid is null then
    insert into athletes (coach_id, user_id, email, name, goal, level, sex, height_cm, weight_kg, birth_year, days_per_week, training_days)
    values (auth.uid(), p_user, p.email, coalesce(p.name, p.email), coalesce(p_goal, p.goal, 'aena_h'), p.level, p.sex, p.height_cm, p.weight_kg, p.birth_year, p.days_per_week, p.training_days)
    returning id into aid;
    created := true;
  else
    update athletes set user_id = coalesce(user_id, p_user) where id = aid;
  end if;
  return jsonb_build_object('ok', true, 'athlete_id', aid, 'created', created);
end $$;
