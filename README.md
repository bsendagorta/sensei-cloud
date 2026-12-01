# Sensei en la nube

Versión web de Sensei para el iPhone (se instala en la pantalla de inicio) y para varias personas:

- **Entrenador (admin)**: ve a todos sus deportistas, planifica su calendario, registra controles y configura las pruebas y el baremo de cada uno.
- **Deportista**: ve su «Hoy», su calendario y sus controles, y registra lo suyo. No ve a los demás.

Cada deportista puede preparar una oposición distinta, con sus propias pruebas y su baremo.

## Qué hay

| Carpeta | Qué es |
|---|---|
| `web/` | La app (HTML, CSS y JavaScript sin compilación). Se publica tal cual. |
| `supabase/schema.sql` | Base de datos, cuentas y permisos (quién ve qué). |
| `tests/` | Pruebas de la lógica (`node tests/core.test.mjs`). |

Sin configurar la nube, la app funciona en **modo de prueba**: los datos se guardan solo en ese navegador, con un entrenador y dos deportistas de ejemplo.

## Puesta en marcha (lo haces tú, una vez)

### 1. Base de datos (Supabase, gratis)
1. Crea una cuenta en supabase.com y un proyecto nuevo (región Europa).
2. En el proyecto: **SQL Editor → New query**, pega todo `supabase/schema.sql` y pulsa **Run**.
3. **Authentication → URL Configuration**: en *Site URL* pon la dirección donde publiques la app (paso 2).
4. **Project Settings → API**: copia *Project URL* y la clave *anon public* en `web/config.js`.
   La clave *service_role* no va nunca en la app.

### 2. Publicar la app (GitHub Pages, gratis)
1. Crea un repositorio en GitHub (por ejemplo `sensei-cloud`) y sube esta carpeta.
2. En el repositorio: **Settings → Pages → Deploy from a branch**, rama `main`, carpeta `/web`.
   (Si GitHub no ofrece `/web`, usa la acción de Pages o mueve el contenido de `web/` a `docs/`.)
3. La dirección será `https://<tu-usuario>.github.io/sensei-cloud/`.

### 3. Tu cuenta de entrenador
1. Abre la dirección, escribe tu email y entra con el enlace que te llega.
2. En Supabase → SQL Editor ejecuta:
   `update public.profiles set role = 'admin' where email = 'tu@email.com';`
3. Recarga la app: verás **Equipo**. Añádete como deportista con tu mismo email.

### 4. En el iPhone
Abre la dirección en **Safari → Compartir → Añadir a pantalla de inicio**. Se abre a pantalla completa, como una app.

### 5. Invitar a un deportista
En **Equipo → +** escribe su nombre, **su email**, su oposición y elige las pruebas. Cuando esa persona entre en la app con ese email, verá solo su ficha.

## Quién ve qué (lo impone la base de datos, no la app)

| Dato | Entrenador | Deportista |
|---|---|---|
| Ficha, pruebas y baremo | Ve y edita | Ve |
| Controles y sesiones | Ve, añade, edita y borra | Ve, añade y edita los suyos |
| Garmin (actividades, sueño, VFC) | Ve | Ve y sube los suyos |
| Strava | **No lo ve** | Solo él |
| Credenciales de Garmin/Strava | Nadie desde la app | Nadie desde la app |

Strava solo permite mostrar los datos de un usuario a ese mismo usuario: por eso el entrenador no los ve.

## Fases

1. **Hecha** · Cuentas y roles, equipo, ficha por deportista (Hoy, calendario, controles, pruebas), calendario del equipo, instalación en iPhone y modo de prueba.
2. **Siguiente** · El mismo motor de previsión que Sensei 2.5 (aprende de cada control, series de entreno, músculos) y sincronización con la app del Mac: sube tus controles, sesiones y datos de Garmin a tu ficha y baja lo que planifiques desde el móvil.
3. Garmin por deportista: cada uno conecta su cuenta desde su perfil; un proceso programado baja sus actividades, series, tramos, sueño y VFC.
4. Strava por deportista (conexión oficial OAuth), visible solo para él.
