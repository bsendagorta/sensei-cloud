-- 002 · Acceso con permiso del administrador y objetivo de cada deportista.
-- Cada cuenta nueva queda «pendiente» hasta que el administrador la apruebe; mientras, no ve ningún dato.

alter table public.profiles add column if not exists status text not null default 'pending' check (status in ('pending','approved','rejected'));
update public.profiles set status = 'approved' where role = 'admin' or id in (select user_id from public.athletes where user_id is not null);

-- Objetivo: oposición (pruebas con baremo) o prueba de resistencia (triatlón, 10 km, 40 km en bici…).
alter table public.athletes add column if not exists goal text not null default 'aena_h';
grant update (goal) on public.athletes to authenticated;

create or replace function public.is_approved() returns boolean language sql stable security definer set search_path=public as
$$ select exists (select 1 from profiles where id = auth.uid() and status = 'approved') $$;
-- El deportista solo ve su ficha si su cuenta está aprobada.
create or replace function public.is_self(a uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists (select 1 from athletes where id = a and user_id = auth.uid()) and public.is_approved() $$;
drop policy if exists "ver deportista" on public.athletes;
create policy "ver deportista" on public.athletes for select using (coach_id = auth.uid() or (user_id = auth.uid() and public.is_approved()));

-- Al registrarse: el administrador entra aprobado; el resto, pendiente.
create or replace function public.on_new_user() returns trigger language plpgsql security definer set search_path=public as
$$ declare adm boolean := lower(new.email) = 'bsendagorta@gmail.com';
begin
  insert into profiles (id, email, name, role, status)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), case when adm then 'admin' else 'athlete' end, case when adm then 'approved' else 'pending' end)
  on conflict (id) do nothing;
  update athletes set user_id = new.id where user_id is null and lower(email) = lower(new.email);
  return new;
end $$;

-- Aprobar o rechazar (solo el administrador). Al aprobar, crea su ficha si no existe y devuelve su id.
create or replace function public.review_user(p_user uuid, p_ok boolean, p_goal text default 'aena_h') returns jsonb language plpgsql security definer set search_path=public as
$$ declare p profiles; aid uuid; created boolean := false;
begin
  if not is_admin() then raise exception 'Solo el administrador puede aprobar accesos.'; end if;
  select * into p from profiles where id = p_user; if not found then raise exception 'Cuenta no encontrada.'; end if;
  update profiles set status = case when p_ok then 'approved' else 'rejected' end where id = p_user;
  if not p_ok then return jsonb_build_object('ok', true); end if;
  select id into aid from athletes where user_id = p_user or (coach_id = auth.uid() and lower(email) = lower(p.email)) limit 1;
  if aid is null then
    insert into athletes (coach_id, user_id, email, name, goal) values (auth.uid(), p_user, p.email, coalesce(p.name, p.email), p_goal) returning id into aid;
    created := true;
  else
    update athletes set user_id = p_user where id = aid and user_id is null;
  end if;
  return jsonb_build_object('ok', true, 'athlete_id', aid, 'created', created);
end $$;
grant execute on function public.review_user(uuid, boolean, text) to authenticated;
