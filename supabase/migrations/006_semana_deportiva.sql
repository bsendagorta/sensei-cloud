-- 006 · Semana deportiva: actividades fijas que la persona ya hace cada semana (barre los lunes, hockey martes y jueves 20:00–21:00…).
-- Formato: [{"days":[1],"name":"Barre","start":"19:00","end":"20:00","intensity":"media"}]  (1 = lunes … 7 = domingo)
alter table public.profiles add column if not exists routine jsonb not null default '[]';
alter table public.athletes add column if not exists routine jsonb not null default '[]';
grant update (routine) on public.athletes to authenticated;
grant update (routine) on public.profiles to authenticated;

create or replace function public.save_routine(p jsonb) returns jsonb language plpgsql security definer set search_path=public as
$$ begin
  if jsonb_typeof(p) <> 'array' then raise exception 'Formato no válido.'; end if;
  update profiles set routine = p where id = auth.uid();
  update athletes set routine = p where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.save_routine(jsonb) to authenticated;

-- Al aprobar, la ficha nueva hereda la semana deportiva del perfil.
create or replace function public.copy_routine_on_link() returns trigger language plpgsql security definer set search_path=public as
$$ begin
  if new.user_id is not null and (new.routine is null or new.routine = '[]'::jsonb) then
    select coalesce(routine, '[]'::jsonb) into new.routine from profiles where id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists athletes_copy_routine on public.athletes;
create trigger athletes_copy_routine before insert or update of user_id on public.athletes for each row execute function public.copy_routine_on_link();
