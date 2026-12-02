# Sensei · sistema de diseño

Estética de telemetría deportiva: datos densos y legibles de un vistazo, sobre fondo casi negro, con un único acento. Los valores viven en `web/tokens.css`; las reglas, en `web/style.css`.

## Color
| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#09090B` | Fondo de la app y de la pantalla de carga |
| `--surface` | `#111114` | Tarjetas (borde `1px solid #222228`, sin sombras) |
| `--surface-2/3` | `#17171B` / `#1D1D22` | Campos, filas internas, barras vacías |
| `--line` | `#222228` | Bordes y divisores |
| `--text` / `--text-2` / `--text-3` | `#F4F4F5` / `#A1A1AA` / `#71717A` | Texto principal, secundario, terciario |
| `--accent` | `#F43F5E` | Rojo señal: estado activo, acción principal, «hoy», semana en curso |
| `--go` | `#34D399` (+12 %) | Recuperación, buen rendimiento, sesión hecha |
| `--warn` | `#FBBF24` (+12 %) | Carga, atención, sin tendencia |
| `--stop` | `#F87171` (+12 %) | Sobrecarga, alerta, borrar |

Estados: fondo translúcido al 12 % con texto brillante (`.pill.t-*`, `.micro`, `.m-alerts`). Nunca óvalos sólidos.
Colores de marca de terceros solo en sus propios elementos (Strava `#FC4C02`, Garmin `#007CC3`, botón de Google blanco).

## Tipografía
- Titulares y cabeceras: **Barlow Condensed** 600/700, en mayúsculas con espaciado leve.
- Texto: **Inter** 400–700.
- Cifras, cronos, marcas, fechas y contadores: **JetBrains Mono**, siempre con `font-variant-numeric: tabular-nums`.
Se cargan desde Google Fonts con respaldo a fuentes del sistema (si no cargan, la app sigue funcionando).

## Geometría
- Radio `6px` en botones, pestañas, badges y campos; `10px` como máximo en tarjetas.
- Sin tarjetas grises dentro de tarjetas grises: dentro de una tarjeta se usan filas con divisores o rejillas de 1 px.
- Espaciado base 12–16 px; ancho máximo del contenido 1080 px.

## Navegación
- Pestañas de la ficha (Hoy, Previsión, Calendario, Controles, Pruebas): texto con subrayado rojo de 2 px en la activa.
- Navegación global (Equipo, Calendario, Perfil): barra inferior en móvil; **barra lateral fija** de 216 px en escritorio (> 900 px).

## Componentes
- **Tarjeta de prueba**: nota en badge translúcido, marca de hoy y al examen en una rejilla, micro-etiquetas de tendencia y barra de progreso del 5 al 10.
- **Silueta muscular**: cuerpo `#141418`, zonas por estado (recuperado, habitual, cargado, sobrecarga, sin trabajo) y leyenda en una línea.
- **Calendario**: planificada = contorno discontinuo; hecha = verde translúcido con ✓; fija (semana deportiva) = neutra; hoy = borde rojo.
- **Pantalla de carga**: fondo `#09090B`, marca y una barra fina con el acento (estilos mínimos en línea en `index.html` para evitar el destello blanco).

## Textos
La interfaz habla de «Sensei». Las propuestas generadas con IA se indican como tales en el pie de la propuesta.
