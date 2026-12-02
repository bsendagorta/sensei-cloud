-- Objetivos del deportista: marca objetivo por prueba (oposición) o ritmo objetivo por segmento (resistencia).
-- Resistencia: {"swim": segundos por 100 m, "bike": km/h, "run": segundos por km}. Oposición: {"<clave de prueba>": valor en su unidad}.
alter table public.athletes add column if not exists targets jsonb not null default '{}'::jsonb;
