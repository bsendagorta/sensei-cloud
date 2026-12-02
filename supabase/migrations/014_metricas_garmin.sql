-- Métricas de forma que calcula Garmin (VO2máx, estado de entrenamiento, predicciones, umbral láctico, resistencia, FTP, peso).
create table if not exists public.garmin_metrics (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  date date not null, kind text not null, data jsonb not null,
  primary key (athlete_id, date, kind));
alter table public.garmin_metrics enable row level security;
create policy "ver metricas" on public.garmin_metrics for select using (is_coach_of(athlete_id) or is_self(athlete_id));
grant select on public.garmin_metrics to authenticated;
notify pgrst, 'reload schema';
