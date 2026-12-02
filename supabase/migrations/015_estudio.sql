-- Estudio: personas que se apuntan con un enlace público (sin cuenta en la app) y enlazan su Garmin para que el algoritmo aprenda.
-- Solo el administrador ve sus datos y lo aprendido. Cada inscripción tiene una clave secreta (se guarda solo su huella)
-- para que esa persona pueda terminar de enlazar Garmin desde el mismo navegador.
alter table public.athletes add column if not exists study boolean not null default false;
alter table public.athletes add column if not exists enroll_hash text;
alter table public.athletes add column if not exists consent_at timestamptz;
create index if not exists athletes_enroll_hash on public.athletes (enroll_hash) where enroll_hash is not null;
revoke select (enroll_hash) on public.athletes from authenticated, anon;
notify pgrst, 'reload schema';
