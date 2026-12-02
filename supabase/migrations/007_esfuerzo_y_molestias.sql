-- Esfuerzo percibido y molestias por sesión hecha: para aprender qué carga precede a las molestias de cada deportista.
alter table public.sessions add column if not exists rpe smallint check (rpe between 1 and 10);
alter table public.sessions add column if not exists pain smallint check (pain between 0 and 10);
alter table public.sessions add column if not exists pain_area text check (char_length(pain_area) <= 60);
