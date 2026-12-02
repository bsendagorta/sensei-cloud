-- Análisis de Sensei hechos con Claude (previsión + evaluación). Los ve el deportista y su entrenador; los escribe la función «review».
create table if not exists public.ai_reviews (id bigserial primary key, athlete_id uuid not null references public.athletes(id) on delete cascade,
  created_at timestamptz not null default now(), model text, data jsonb not null);
create index if not exists ai_reviews_athlete on public.ai_reviews (athlete_id, created_at desc);
alter table public.ai_reviews enable row level security;
create policy "ver analisis" on public.ai_reviews for select using (is_coach_of(athlete_id) or is_self(athlete_id));
grant select on public.ai_reviews to authenticated;
notify pgrst, 'reload schema';
