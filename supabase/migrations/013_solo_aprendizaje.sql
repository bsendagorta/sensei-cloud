-- Deportista «solo aprendizaje»: Sensei aprende de sus datos, pero no le propone planificación ni envía nada a su Garmin
-- (su entrenamiento lo lleva otra persona y ya está en su calendario de Garmin).
alter table public.athletes add column if not exists learning_only boolean not null default false;
grant update (learning_only) on public.athletes to authenticated;
notify pgrst, 'reload schema';
