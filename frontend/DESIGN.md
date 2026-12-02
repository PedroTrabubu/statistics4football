# Stats4Football · Sistema de diseño

Guía para pasar el rediseño al código **tal cual está decidido**. La referencia visual es el lienzo del mockup
(«Stats4Football rediseño» en claude.ai); este documento recoge sus valores y reglas para no tener que adivinarlos.

Versión de escritorio cerrada el 2026-11-20. El móvil **no está diseñado**: se hace después (ver «Pendiente»).

---

## 1. Principios

1. **Identidad propia, nada de «hecho con IA».** Fuera Inter, Instrument Serif, píldoras, tarjetas muy redondeadas,
   degradados y bloques grises. Una sola familia, Archivo.
2. **Fondo blanco limpio** (`#FFFFFF`) y tinta casi negra. Ningún bloque con fondo gris: los grupos se separan con
   líneas, no con fondos.
3. **Verde y rojo solo significan «se cumplió» / «no se cumplió».** Todo lo demás va en tinta y grises.
   Excepciones decididas: los colores de **zona** de la clasificación (Champions, Europa League, Conference, descenso)
   y **V/E/D** (cuadritos, letras y barra de forma: verde/gris/rojo).
4. **Sin píldoras.** Ni para estados, ni para fechas, ni para etiquetas. Texto con jerarquía (versalitas, negrita,
   raya) en su lugar.
5. **El córner es la firma.** El logo y el dato de porcentaje son la misma figura. Solo representa un porcentaje o una
   probabilidad; no se usa para otra cosa (la predecibilidad, por ejemplo, va en una escala, no en córner).
6. **Se llega antes al contenido.** Cabeceras bajas, filtros finos, nada que obligue a hacer scroll para empezar.
7. **No se pierde ninguna función de localhost.** El rediseño cambia la presentación; la lógica, las llamadas a la
   API, las rutas y los textos traducidos se conservan (ver §9).

---

## 2. Tokens

Sustituyen a los de `src/styles/tokens.css` (que hoy cargan Inter, Inter Tight, Instrument Serif y JetBrains Mono).
El tema se sigue fijando con `<html data-theme="light|dark">` y `src/lib/theme.ts` (Sistema / Claro / Oscuro).

### Color · tema claro

| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#FFFFFF` | Fondo de página y de paneles (`--panel` igual) |
| `--ink` | `#121212` | Texto principal, filetes, barra del local |
| `--ink2` | `#3A3A38` | Texto secundario (frases, descripciones) |
| `--muted` | `#5F5F5B` | Etiquetas, notas, datos de apoyo |
| `--rule` | `#E3E3DF` | Líneas finas grises entre filas |
| `--line` | `#8C8C86` | Bordes de controles, gris de «empate» |
| `--hover` | `rgba(17,17,17,.04)` | Fondo al pasar el ratón (solo hover, nunca fijo) |
| `--biro` | `#1A44D6` | Hover de enlaces del menú |
| `--hit` / `--hit-ink` / `--hit-bg` | `#177A3D` / `#146B35` / `rgba(23,122,61,.11)` | Se cumplió (relleno / texto / fondo suave) |
| `--miss` / `--miss-ink` / `--miss-bg` | `#C0392B` / `#A32D21` / `rgba(192,57,43,.09)` | No se cumplió |
| `--rest` | `rgba(192,57,43,.14)` | Resto de una barra (lo que no se cumplió) |
| `--hatch` | `rgba(18,18,18,.28)` | Rayado de muestra pequeña |
| `--c1`…`--c5` | `#A9D7B7` `#7BC293` `#4FA770` `#2B8A4F` `#177A3D` | Los 5 verdes del córner (de menos a más) |
| `--g1`…`--g5` | `#CFE8D6` `#9ED3AE` `#5FB97D` `#2E9A55` `#177A3D` | Verdes de rellenos y escalas |
| `--ucl` / `--uel` / `--uecl` | `#177A3D` / `#1A44D6` / `#2A7FBF` | Zonas (descenso usa `--miss`) |

### Color · tema oscuro

| Token | Valor | | Token | Valor |
|---|---|---|---|---|
| `--bg` | `#131311` | | `--hit` / `--hit-ink` | `#3DBA6C` / `#5FD08A` |
| `--ink` | `#EEEBE3` | | `--miss` / `--miss-ink` | `#F2685C` / `#FF8A80` |
| `--ink2` | `#CFCBC0` | | `--hit-bg` / `--miss-bg` | `rgba(61,186,108,.13)` / `rgba(242,104,92,.11)` |
| `--muted` | `#A29E93` | | `--rest` | `rgba(242,104,92,.16)` |
| `--rule` | `#2E2D29` | | `--c1`…`--c5` | `#2D5A3E` `#2E7A4E` `#33975C` `#39AE67` `#3DBA6C` |
| `--line` | `#6E6A60` | | `--g1`…`--g5` | `#1F3A2A` `#24563A` `#2C7A4D` `#36A262` `#3DBA6C` |
| `--hover` | `rgba(238,235,227,.05)` | | `--ucl` / `--uel` / `--uecl` | `#3DBA6C` / `#7D98FF` / `#6CC3F0` |
| `--biro` | `#7D98FF` | | `--hatch` | `rgba(238,235,227,.3)` |

### Tipografía

- **Archivo** (Google Fonts, ejes `wdth 62..125`, `wght 100..900`):
  `https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&display=swap`
- Cuerpo: Archivo, `font-stretch: 100%`, 15 px, interlínea 1,5, `-webkit-font-smoothing: antialiased`.
- **Estrecha** (titulares y cifras grandes, clase `.cond`): `font-stretch: 66%; font-weight: 800; letter-spacing: -0.005em`.
- Cifras: `font-variant-numeric: tabular-nums` (clase `.num`).

| Uso | Tamaño | Estilo |
|---|---|---|
| Título de página | 56 px (48 si es largo, > 22 caracteres) | estrecha, interlínea .92 |
| Cifra grande de cabecera | 38–46 px | estrecha; el «%» al 55 % del tamaño |
| Título de sección plegable (Ficha) | 26 px | estrecha |
| Secciones del menú lateral | 17 px | `font-stretch: 75%`, 700 |
| Texto | 15 px (14 en controles) | 400 / 600 |
| Notas, fila de ligas, mercados del lateral | 13–13,5 px | 500 |
| Versalitas (antetítulos, nombres de filtros, cabeceras de columna) | 10,5–12 px | 700, mayúsculas, `letter-spacing .05–.08em`, `--muted` |

### Medidas

- Contenido **a todo el ancho** de su columna (junto al menú lateral), con 32 px de margen (16 px en móvil).
- Radios: 4 px en controles, 2–3 px en barras y cuadritos. Nada de radios grandes.
- Sin sombras salvo en los (i) desplegados.

---

## 3. Sistema de líneas

Una sola jerarquía en toda la web («las barras gordas separan y heterogeneizan»):

| Tipo | Valor | Dónde |
|---|---|---|
| **Fina de tinta** | 1 px `--ink` | Lo que abre algo que se lee hacia abajo: títulos de columna, de sección, de grupo, sección abierta |
| **Fina gris** | 1 px `--rule` | Entre filas y debajo de las barras de filtros |
| **Ninguna** | — | Encima de las barras de filtros; alrededor de la cabecera (desde 2026-11-23 sin la raya gruesa de 3 px encima: «no tiene sentido» con la barra superior y el lateral) |

Marcas que no separan (pestaña o liga activa, rayas de referencia de las gráficas, marca de fila seleccionada) quedan
fuera de esta regla.

---

## 4. Componentes

### Logo «Córner»
SVG `viewBox="0 0 100 100"`: L verde + cuadro **rojo relleno** arriba a la derecha (dibujado, no superpuesto).
```html
<svg viewBox="0 0 100 100"><path d="M0 4A4 4 0 0 1 4 0H52V48H100V96A4 4 0 0 1 96 100H4A4 4 0 0 1 0 96Z" fill="var(--hit)"/>
<rect x="64.5" y="3.5" width="32" height="32" rx="2" fill="var(--miss)"/></svg>
```
Junto al nombre «Stats4Football» en estrecha 30 px. El logo lleva a **Partidos** (no hay portada).

### Córner de datos
El dato de porcentaje de cada equipo/pick. El verde ocupa el % de la superficie y el cuadro rojo relleno de la esquina,
el resto. Verde más intenso cuanto más alto (5 niveles); **rayado** si la muestra es pequeña (< 5 partidos).
```ts
const lv = (p: number) => p < 40 ? 1 : p < 55 ? 2 : p < 70 ? 3 : p < 85 ? 4 : 5; // --c1..--c5
function corner(p: number) {               // p en 0..100 → path del verde y cuadro rojo
  const n = 100 * Math.sqrt(1 - p / 100), s = n - 9;
  if (s < 12) return { d: "M0 4A4 4 0 0 1 4 0H96A4 4 0 0 1 100 4V96A4 4 0 0 1 96 100H4A4 4 0 0 1 0 96Z", x: 0, w: 0 };
  const e = (100 - n).toFixed(1), nn = n.toFixed(1);
  const d = 100 - n > 8 ? `M0 4A4 4 0 0 1 4 0H${e}V${nn}H100V96A4 4 0 0 1 96 100H4A4 4 0 0 1 0 96Z` : `M0 0H${e}V${nn}H100V100H0Z`;
  return { d, x: +(100 - s + 3.5).toFixed(1), w: Math.max(0, s - 7) };  // <rect x y=3.5 width=w height=w rx=2>
}
```
El % va fuera, a la derecha; el escudo fuera, junto al nombre.

### Navegación (armazón: `Layout` + `styles/s4f-shell.css`)
- **Barra superior fija** (56 px): logo + selector de idioma (ES/EN/FR) + tema. Nada más (la liga va en cada página).
  Lo que se queda fijo al bajar (filtros, pestañas, índice de la Ficha) va justo debajo (`--sbh: 56px`).
- **Menú lateral** (240 px, fijo bajo la barra): Partidos · ESTADÍSTICAS (Clasificación, Porcentajes, Rachas,
  Árbitros) · PRONÓSTICOS (Picks probables, Alta probabilidad, Aciertos) · Mi seguimiento. Secciones en estrecha 75 %
  17 px con icono de línea; la activa en tinta con raya de 3 px a la izquierda. Bloques con rótulo en versalitas.
  La Ficha marca **Partidos**. Pie fijo abajo: Glosario y el botón «« / »» de plegar.
- **Mercados de Porcentajes** (solo dentro de Porcentajes): grupos Goles · Resultado · Córners y tiros · Tarjetas y
  faltas, en **acordeón** (uno abierto; de inicio, el del mercado actual). Enlaces de 13,5 px, el activo con ■.
  Al cambiar de estadística se conservan equipo, periodo, búsqueda y posición.
- **Plegado:** el lateral queda solo con iconos (64 px) y el contenido gana el ancho; se recuerda en el navegador.
- **Móvil:** hamburguesa en la barra superior que abre el mismo lateral por encima del contenido.
### Cabecera de página (`PageHero`, una sola para toda la web)
- **Una fila**, sin líneas: título 44 px estrecha a la izquierda (lo elegido si la página elige algo: «Ambos marcan:
  Sí») · cifras clave solo si dicen algo que no está debajo (`aside`) · a la derecha, **liga y temporada**.
- **Picks, Alta y Rachas, sin cifras en la cabecera**: solo el título. Su cifra (una) va en el enlace a Aciertos, a la
  derecha de la barra de la jornada (`components/HitRateLink.tsx`): «Acierto 26/27: 78 % →», el mismo dato que se ve al
  llegar (sale del mismo fichero de Aciertos, de la liga y la temporada que se ven); en Rachas, «Siguieron: 71 % →», del
  estudio. Sin dato, «Ver aciertos →». Mi seguimiento sí conserva sus cifras.
- Sin antetítulo ni frase de «para qué sirve»: el lateral ya dice dónde se está. Lo que explique el método va al
  Glosario o a «Cómo se calcula» (`children`, debajo de la fila, mientras no se revise cada página).
- **Selector de liga** (`LeagueSwitch`, se pinta en el hueco de la cabecera): logos de las ligas atenuados (50 %),
  la activa con su nombre y raya de 2 px; «Todas» delante donde existe; cada página con sus ligas. Sin placa blanca:
  en el tema oscuro los logos de tinta oscura (Premier, Ligue 1, Champions) se pintan en blanco.

### Barra de filtros (nivel 2) y fila de la lista (nivel 3)
Mockup aprobado: lienzo «Barra de filtros común» (claude.ai). Piezas en `components/s4f/Filters.tsx` (`FilterBar`,
`FilterGroup`, `DayFilter`, `ListRow`, `TextOptions`), estilos en `s4f-shell.css` (`.fbx`, `.lrow`, `.topt`, `.th-sort`).
Hechas: Rachas y Picks probables; el resto, pendiente de pasar a estas piezas.
- **Barra = lo que cambia los datos**, en **una fila**, fija bajo la barra de arriba, a 20 px del título: controles de
  **32 px** (44 en móvil), línea gris debajo. Orden fijo: la jornada (‹ › con su menú) · los filtros · al final a la
  derecha el **buscador corto** (crece hasta 240 px; reparte con 170 para no saltar de línea).
- Cada filtro con su **nombre en versalitas** (FUERZA, MERCADO, LÍNEA, PARTIDOS). Botones de una sola línea; el
  número, pequeño y gris tras el texto («Alta 22»). **Día** (2026-11-28, mirando FotMob, Sofascore, BBC, ESPN, BeSoccer y
  OneFootball): **tira de pestañas como la fila de ligas**, sin cajas ni nombre delante (con la fecha se entiende):
  «Todos» (o «Jornada» en Partidos) aparte tras un filete · «**Hoy** 28 · **Mañana** 29 · **Lun** 30 · **Mar** 1 dic…»
  (día en negrita, número en gris, el mes solo donde cambia); el elegido con la raya de 2 px de la liga; sin nada, gris
  claro y sin pulsar; cuántos hay, al pasar el ratón. Si no cabe, se desliza con el elegido centrado y el borde
  difuminado por donde hay más. **Hasta 5 opciones cortas, botones; con más o si no caben, desplegable** con su número
  («Todas (58)»).
- **Fila de la lista = cómo se ven**, justo debajo y sin fijar: texto de 12,5 px en gris, **sin cajas**. Cuántos hay y
  el **orden con sus opciones a la vista** («58 rachas · ordenadas por **más raras** · más largas»; el elegido en tinta y
  subrayado), la leyenda, la vista y las acciones como texto, avisos cortos y, a la derecha, el enlace a Aciertos con
  su cifra. La cabecera de la columna marca el orden activo (▼) y también ordena al pulsarla. Sin colores nuevos.
- Segmentados (`.seg`/`.dseg`): borde 1 px `--line`, radio 4 px; el elegido en tinta con texto blanco. Pestañas de
  vista: texto estrecho 18 px subrayado (no píldoras). **Temporada**: siempre en la cabecera, «26/27 ▾» sin rótulo.

### Barra 1X2
Fina (6–8 px), a lo ancho de su bloque, tres tramos separados 3 px: **local `--ink`**, **empate ink al 30 %**,
**visitante ink al 66 %**. Porcentajes encima (o en la línea de cada equipo en las tarjetas); el favorito en negrita.
En jugados, ✓ verde / ✗ rojo junto al favorito.

### Tarjeta de partido (Partidos y «Otros partidos» de la Ficha)
Rejilla de **3 por fila** (2 < 960 px, 1 < 600 px), separación 32–36 px, línea gris debajo de cada tarjeta y fina de
tinta encima de la rejilla.
- Día en versalitas a la izquierda; hora (o «FINAL») en negrita a la derecha.
- Dos líneas de equipo: escudo 24 px · nombre 16 px · puesto en gris pequeño («7.º») · **su %** a la derecha
  (estrecha 24 px; el favorito en tinta, el resto gris).
- Barra 1X2 fina con «Empate 27 %» al lado.
- Jugado: marcador en lugar del % (ganador en tinta, perdedor gris; empate los dos en tinta), y debajo la barra con
  los tres % y el ✓/✗ del favorito.
- Toda la tarjeta enlaza a la Ficha; hover = nombre subrayado.

### Fecha de los partidos
En las listas, «2 nov 2026» (`formatMatchDate`), en una línea.

### Nombres de equipo
La API usa los de Football-Data.co.uk («Ath Bilbao», «Man United»). La web enseña el **nombre real del club**,
completo y con sus tildes, el mismo en los tres idiomas («Athletic Club», «Manchester United», «Bayern München»;
sin siglas legales como FC, CF o AFC salvo cuando son parte del nombre: «1. FC Köln», «Hamburger SV»). En móvil, donde
no cabe (dos equipos en una línea, columnas estrechas), el **corto** de siempre con sus tildes («Ath Bilbao»,
«La Coruña»); en frases y filas con sitio, el real. Tabla en `lib/teamNames.ts` (solo los que cambian);
`api/client` cambia cada respuesta al llegar; escudos, buscador y peticiones vuelven al de la API (`apiTeamName`);
el corto, con `components/s4f/TeamLabel`.

### Móvil (≤ 599 px) y tablet (≤ 899 px)
- Móvil y tablet: barra limpia, el logo a la izquierda y la hamburguesa a la derecha; el menú, a pantalla completa.
  El idioma y el tema, sin protagonismo: los mismos botones pequeños de la barra de escritorio, en gris, a la derecha
  de Glosario al pie del menú (su menú se abre hacia arriba). En escritorio siguen arriba.
- **Ningún scroll lateral a ningún ancho** (comprobado de 360 a 1280 px en todas las páginas): lo que depende del
  sitio va por el ancho de su caja, no de la pantalla (también vale para un portátil con el menú abierto): las
  tablas de Clasificación (en tablet), Aciertos y Mi seguimiento se deslizan dentro de su caja; las tarjetas de Alta y de
  Aciertos, tantas columnas como quepan (260 px mínimo); Rachas en fichas por debajo de 960 px de lista; la
  cabecera de columnas de Porcentajes solo si la fila cabe en una línea; nombre corto en tarjetas estrechas.
- Móvil: cabecera recogida: título a 28 px (baja de línea si no cabe) y debajo las
  ligas en una sola línea que se desliza (la elegida, a la vista) con la temporada al final de esa línea.
- Barra de filtros sin fijar y **plegada** si tiene dos filtros o más: una línea con lo elegido («OPCIÓN Sí ·
  PARTIDOS Temporada») y el botón «Filtros», que abre cada filtro en su fila (etiqueta alineada, controles de
  44 px). La jornada, el día, las pestañas y el buscador siguen a la vista (el día no cuenta para plegar). El día va a
  todo lo ancho en **dos líneas** (HOY en versalitas / 28 grande, botones de 48 px). Día, las pestañas y los índices de
  sección se deslizan de lado.
- Fila de la lista **plegada**: a la vista, cuántos y el orden; la leyenda, la vista, las acciones y el enlace a
  Aciertos, dentro de «Más ▾» (si son dos cosas o más). Nada se quita: solo se pliega.
- Nada ensancha la página: las tablas anchas (Aciertos, Mi seguimiento) se deslizan dentro de su caja con la primera
  columna fija; los bloques de varias columnas se apilan; las filas de dos equipos pasan a dos líneas (fecha, cifra
  y Sí/No arriba; equipos y marcador debajo). Comprobado pulsando cada botón que abre algo (desplegables, (i),
  filas plegables) a 360 y 390 px en todas las páginas.
- **Desplegables y (i)** (Comparar, jornadas, idioma, tema, fichas): nunca más anchos que la pantalla menos 8 px por
  lado y, si se salen por un lado, `lib/useKeepInView` los recoloca dentro (cambiando `left`, no con transform: el
  navegador seguía contando la posición de antes). Las rejillas de jornadas, de 6 en 6.
- **Clasificación en móvil: tablas cortas** (como FotMob o Sofascore), enteras sin deslizar: una tira de pestañas
  pequeñas (14 px, como las ligas y los días) y en cada una de 2 a 6 columnas de ancho fijo: Clasificación (PJ G E
  P DG Pts) · Forma (Pts, Pts/PJ y la racha) · Goles (GF GC GF/PJ GC/PJ) · Más de (+1,5 +2,5 +3,5 Ambos) · Porterías
  y descanso (P. a 0, No marca, +0,5, Gana) · Córners y tarjetas. Todas las columnas siguen en alguna, ordenables y
  con el mapa de calor; rótulos cortos donde no caben. En tablet y ordenador, las 3 vistas de siempre.
- Nombre oculto para el lector de pantalla (`.tn-l` en móvil): dentro del texto (inline-block de 1 px), nunca
  `position:absolute`: escapaba de las cajas que se deslizan y ensanchaba la página.
- Ajustes de cada página en `styles/s4f-movil.css`; la barra común y el menú, en `styles/s4f-shell.css`.

### Hora y marcador
Hora en recuadro con borde de 1,5 px tinta, radio 4 px, cifras estrechas. Marcador en bloque negro (texto blanco).

### Fila de equipo en Porcentajes
Córner + % | escudo, nombre, forma | total (n/N + barra de 24 px con % dentro) | local | visitante. El primero
desplegado; «Desplegar todos» arriba. Al desplegar: barras local/visitante de 16 px con n/N y los partidos con fondo
verde/rojo suave y «Sí/No»; el propio equipo atenuado. Leyenda explícita («Marcaron los dos / Alguno no marcó»).

### Información (i)
Botón redondo de 24 px con «i». Al abrir: **ficha blanca**, borde 1 px `--line`, **filete negro de 3 px arriba**,
título en versalitas estrechas 16 px con línea gris debajo, párrafos de 13 px, sombra suave. Nunca bocadillos negros.

### Medidor de fuerza y escala de predecibilidad
Fuerza: 3 barritas de 6/10/14 px (llenas en tinta según alta/media/baja) + texto. Predecibilidad: escala de 3 bandas
(Baja/Media/Alta) con marca de 4 px; nunca en córner.

### Cuadritos
10 × 10 px, radio 2 px: verde = se cumplió, rojo = no; en forma, V verde / E gris / D rojo. Indicar el sentido
(«del más antiguo al más reciente →») cuando haya una tabla al lado que se lea al revés.

### Zonas de la clasificación
Colores de zona (excepción al verde/rojo): Champions `--ucl`, Europa League `--uel`, Conference `--uecl`, descenso
`--miss`; en Segunda, ascenso con el de Champions y promoción con el de Europa League. Tramos por liga en
`lib/zones.ts`: el reparto **habitual** (las plazas de una temporada concreta pueden cambiar por copas o plazas extra).

### Secciones plegables (Ficha)
Fila de 62 px: número (12 px gris) · título estrecho 26 px · su dato en una línea · chevron. Abierta: **sin fondo**,
línea fina de tinta debajo. Barra 01–09 fija arriba, siempre visible, solo con los enlaces; «Desplegar todas / Plegar
todas» va a la derecha del título del primer grupo (fuera de la barra fija); el enlace activo/hover se subraya. Al saltar a una sección, el título queda bajo la barra fija (margen de scroll).

### Animaciones (recuperar)
Barra que crece (`scaleX` 0→1, .6 s), córner que crece, conteo del %, cuadritos que aparecen (`pop` .35 s).
Todas desactivadas con `prefers-reduced-motion`.

---

## 5. Páginas (escritorio)

**Portada:** se elimina como entrada. `/` lleva a **Partidos**. Sus textos (qué es la web, que no es una casa de
apuestas, juego responsable) van al pie y, más adelante, a una página «Cómo funciona». `LandingPage` se retira.

**Partidos** (`/football/matches`): cabecera de una fila (título · ligas · temporada), sin fichas (fuera «Próximo
partido», que repetía «Por jugar», y la ficha del acierto). Con una liga, **barra fija** con «‹ Jornada 13 · 20–23 nov ›»
(abre una rejilla de 38 jornadas: raya = jugadas, punto = actual) y **DÍA** al lado. Debajo, una fila: a la izquierda
la **leyenda corta** (Local · Empate · Visitante · ✓ Acertó el favorito · ✗ Falló) y a la derecha lo jugado:
10 cuadritos · «x/10 jugados · Favorito n/10 · **Temporada 52,7 %**» (acierto del 1X2 del modelo en la temporada,
enlace a Aciertos con esa liga y temporada; sale de `/hit-rate/slice`, `result_1x2`; sin datos, no sale). Luego las
**tarjetas de partido** y, al pie, «Porcentajes del modelo (Elo + Dixon-Coles). **Cómo se calcula**» → Glosario
(#basico). Fuera «Programado/Jugado» y «vs».
Se abre en **«Todas»** (sin ?league=; no cambia la liga elegida en el resto de la web): DÍA arriba (sin fijar), la
leyenda una vez, un bloque por liga con su logo, nombre, temporada y su barra fija de la jornada (lo jugado a la
derecha de la barra, sin el acierto) y el pie del modelo una vez al final. DÍA (de partida, **hoy** si hay partidos de
las ligas que se ven; si no, «Jornada»; elegida a mano va en la URL, ?day=all): «Jornada» (por jornada), **ayer** (sus
resultados), hoy y los 6 días siguientes con cuántos partidos tienen; un día enseña sus partidos de cada liga, jugados o no. La jornada de
partida es la próxima con partidos pendientes. En cada lista, primero **«Por jugar»** y debajo **«Ya jugados»** (los
rótulos solo si hay de los dos). Puesto de cada equipo = clasificación antes de la jornada (no en Champions).

**Ficha del partido** (`/football/matches/:id`):
- Cabecera común en una fila: escudo 64 · nombre (estrecha hasta 46 px) · hora/marcador · nombre · escudo; antetítulo
  «LaLiga · Temporada 26/27 · Jornada 13 · fecha». Vuelta «← Partidos · Jornada 13».
- **Resumen** en dos grupos (no es repetición de las secciones: uno resume, la otra es la sección):
  Predicciones del modelo (01 Resultado + mejor doble oportunidad · 02 Picks: pick del partido + predecibilidad ·
  03 Estadísticas previstas/del partido + duelo de córners) y Contexto (04 Clasificación con «7 / PUESTO» ·
  05 Forma · 06 Enfrentamientos).
- **Secciones plegadas con su dato**, un nombre por bloque igual en resumen, fila y barra: 01 Resultado ·
  02 Picks · 03 Estadísticas · 04 Clasificación (escalera de puntos de los 20 con zonas) · 05 Forma (Comparativa ·
  últimos 5 + Últimos 10 partidos) · 06 Enfrentamientos · 07 Temporada · 08 Árbitro (selectores con muestra, perfil
  en 3 columnas: puntos, tarjetas y rojas; debajo, partidos con expulsión, penaltis y partidos con penalti, cada %
  con la raya de la liga; «Con estos equipos» con córner y cuadritos, líneas como mapa de calor, penaltis incluidos) · 09 Otros partidos (**desplegada** de
  inicio, tarjetas 3 × 3).
- «Alta confianza» en texto tinta + raya del umbral 80 % en las barras. Picks = ranking con córner.

**Clasificación** (`/football/standings`): cabecera común; tabla propia (no la «tipo Opta»), zonas, racha al final.
Cabecera con tres cifras: líder, último de la primera zona (Champions o ascenso directo) y primero en descenso,
cada una con su distancia. Temporada en la fila de ligas. En «Goles y descanso» (10 columnas) los anchos fijos no
caben: columnas flexibles y cabecera en dos líneas. Mapa de calor con `--heat` (verde del mockup, otro en oscuro).

**Porcentajes** (`/football/stats/:stat`): cabecera = **titular**: el equipo que más veces cumple lo elegido (córner
64 px, %, escudo y nombre) + dos frases fijas («Marcaron los dos en 9 de sus 12 partidos.» / «20 puntos más que la
media de la liga (55 %).»); sigue a los filtros; bloque del título de 420 px fijo para que no salte. Filtros con nombre;
el título dice lo elegido («Ambos marcan: No», «Córners: Más de 9,5»). La leyenda y la primera frase del titular
usan frases cortas propias de cada estadística (`lib/marketPhrases.ts`): «Marcaron los dos / Alguno no marcó»,
«Hubo más de 9,5 córners en 10 de sus 12 partidos.», «Sacó más de 4,5 córners», «Su rival marcó…», «Los dos vieron…».
Córners: Local y Visitante lado a lado.

**Picks probables** (`/football/probable-picks`): título «Picks probables» (el del menú), sin cifras; temporada junto a las
ligas, siempre a la vista. **Sin pestañas: se recorren las jornadas como en Partidos.** Barra común en una fila:
«‹ Jornada 14 · 27–30 nov ›» (con la rejilla de la temporada: raya = picks cumplidos, punto verde = próxima), DÍA y
FUERZA; fila de la lista con «Jornadas 14 y 23 · fechas», «**12 partidos** · 72 picks por jugar», el aviso de la fuerza
y, a la derecha, «Acierto 26/27: 78 % →» (de la temporada elegida). De partida, la **próxima jornada** (sus picks
por jugar); hacia atrás, las jugadas con sus picks comprobados (la barra, con la jornada y FUERZA; lo acertado, en el
resumen de la jornada). En una temporada anterior, la última jugada. El resumen y la tabla por equipo están en
Aciertos (05 Picks y 01 Equipos). Tarjetas por partido en 2
columnas (predecibilidad con escala mini, pick del partido, picks en filas, duelo de córners); jugadas con fondo
verde/rojo suave + ✓/✗. En Próxima jornada, los partidos de esa jornada ya jugados van debajo de los pendientes,
bajo «Ya jugados», con su resultado y sus picks comprobados. El recuadro del «Pick del partido» **sin fondo gris ni raya negra gruesa**: blanco con línea
fina encima. Las (i) de las tarjetas usan la ficha `.pop` (cabecera con título y valor, apartados con cifras):
`PopCard` en `components/s4f/InfoCard.tsx`.

**Alta probabilidad** (`/football/high-probability`): cabecera solo con el título (el acierto va en el enlace a Aciertos). Sin
segundo titular. **Sin pestañas: se recorren las jornadas como en Partidos**, con el selector común
(`components/s4f/MatchdayNav.tsx`): «Por jugar ‹ Próxima jornada ›» o «5 de 7 (71 %) ‹ Jornada 13 · 26/27 ›»; la
rejilla, agrupada por temporada, con la raya de acertadas y el punto verde de la próxima. De partida, la próxima: Día
con botones y tarjetas en 3 columnas (córner de la probabilidad del modelo, barra con la raya del mercado, ventaja,
medidor de muestra); sin selecciones, una frase corta y «Ver cómo les fue a las anteriores» (lleva a la última jugada).
Una jugada: sus selecciones con ✓/✗. Con **«Todas»**, un bloque por liga (logo y nombre, `components/s4f/LeagueHead`,
el mismo de Partidos) con su propia barra, porque cada liga va por su jornada; sin selecciones, «Sin selecciones por
ahora.». «Acierto 26/27: x % →» a la derecha de la barra (con «Todas», una vez al pie). El resumen y la tabla por equipo
están en Aciertos (06 Alta prob. y 01 Equipos). **Pie**: «Cómo elige las selecciones» plegado y «Aún sin validar: …».

**Rachas** (`/football/streaks`): cabecera solo con el título; cuántas siguieron al partido siguiente va en el
enlace a Aciertos («Siguieron: 71 % →», del estudio, que se calcula por trozos en segundo plano al abrir la página).
Barra común en una fila: jornada, DÍA, MERCADO (desplegable con el número de cada uno; vacíos sin pulsar) y el
buscador. Fila de la lista: «58 rachas · ordenadas por **más raras** · más largas» (si hubo que bajar el mínimo de
partidos, lo dice la cuenta), «Contexto: **Cualquiera** · Todos los partidos · En casa · Fuera de casa» y el enlace;
las cabeceras Seguidos y Rareza marcan el orden y ordenan. Tabla con liga, frase (lo normal en la liga y desde cuándo; la rareza va
solo en su columna), cuadritos de los seguidos, barra de rareza logarítmica, próximo partido y fecha. **Pie**:
«¿Qué es la rareza?» y «Qué rachas salen», plegados. **Sin pestañas: se recorren las jornadas** con el selector común
(la próxima, con las fechas de los próximos 7 días, y hacia atrás las jugadas de esta temporada con rachas, que salen
del estudio cuando acaba de calcularse): una jugada enseña en la fila de la lista «Siguieron x de y» y «Desplegar todos», y las
rachas de cada partido plegadas por partido (el primero abierto). «¿Se prolongan las rachas?» y su tabla por equipo
están en Aciertos (07 Rachas), a donde lleva ese enlace. El estudio (`lib/streakStudy.ts`) y sus vistas
(`components/streaks/StreakStudy.tsx`) los comparten las dos páginas. Sin la etiqueta «Calculado con datos anteriores».

**Mi seguimiento** (`/football/my-bets`, antes «Mis apuestas»): tablero Apuestas. Cabecera común con tres cifras
(beneficio neto, dónde más ganas, dónde más pierdes): con apuestas propias, las **suyas**; sin ellas o viendo el
ejemplo, las del ejemplo con su rótulo. Importar va fuera de la cabecera: franja con el estado y «Importar o
actualizar» que despliega el cuadro (pegar, subir .html, copia de seguridad, borrar con confirmación en la propia
página, sin `window.confirm`; el informe con sus cuadritos). Barra fija con Año, Casa y Deporte en botones, el mes
elegido como «Mes: … ✕» y las secciones numeradas. Resumen grande con barra acertadas/falladas y, al lado, el
recuadro de la Supercuota (sin ella, con y sin promoción en dos fichas). Secciones con título grande y nota a la
derecha: año a año, mes a mes (gráfico apilado y tabla), evolución, dónde ganas y dónde pierdes, dinero real,
desgloses (tabla con barra de acierto y raya de la cuota), promociones con su evidencia, «Más detalle» plegado,
hábitos, equipos y tenistas en fichas, y la lista de apuestas (las de la última importación marcadas). Verde y rojo
solo en dinero y diferencias. Probar **solo** en `http://[::1]:5173` con «Ver con datos de ejemplo».

**Aciertos** (`/football/hit-rate`): tablero Aciertos. Liga en la fila de ligas («Todas» por defecto; la Champions
con «(no evaluada)») y en la URL como antes. Cabecera de una fila (título y ligas). Barra fija con la temporada en
botones (de partida, la última con datos, 26/27; «Todas» va en la URL, ?season=all) y las secciones numeradas. Debajo, sin titular ni frase, las tarjetas por modelo (córner, acierto, ventaja,
barra con la raya de la referencia, partidos y esta temporada) y, bajo ellas, la ventaja de cada modelo sobre su
referencia (raya en 0, franja del margen al 95 %, cuadro lleno si no es suerte y hueco si lo es; cada fila lleva a
su sección). **Pie**: «Cómo se lee cada cifra» plegado, con el enlace al glosario. 01 Dónde aciertan más: matriz liga × modelo con ▲ y ▼ (sin raya negra encima) y la fila de si se
repite; equipos con Modelo en botones, orden por columna y sus partidos desplegados. 02–06: cuatro cifras por
modelo y tablas con barra de acierto, referencia y ventaja con su margen; la de temporadas, plegada. En **05 Picks**,
además, el pick del partido por temporada y el índice de predecibilidad (con una liga; con «Todas», una línea para
elegirla). En **06 Alta prob.**, el margen liga a liga (22/23–24/25 y 25/26–26/27 con su intervalo). **07 Rachas**:
«¿Se prolongan las rachas?» y por equipo (las dos últimas temporadas, sea cual sea la elegida; se calcula al acercarse
a la sección). Se llega desde «Ver aciertos →» de Picks, Alta y Rachas con `?league=…#ac-<sección>`: la página baja a
la sección cuando carga (y otra vez mientras se asienta, salvo que el usuario se mueva). Sin distinguir «guardado
antes» de «calculado con datos anteriores»: todas cuentan como previas al partido.

**Pie de página** (Alta, Rachas, Aciertos): las explicaciones de método van al final, plegadas (`.page-foot` en
s4f-shell.css, botón `.fx` de 13 px), no entre la cabecera y los datos.

**Glosario** (`/football/glossary`): tablero Glosario. Cabecera solo con el título. Barra fina y fija con las
secciones numeradas (01 Lo básico … 06 Aciertos, enlaces a su ancla) y el buscador corto a la derecha: sin mayúsculas
ni tildes, lo que coincide marcado y «3 términos con «x»» debajo. Cada sección con su número, título en estrecha
grande, cuántos términos y «Ver en Porcentajes →» (o su página); cada término en dos columnas (nombre en estrecha 25 px,
definición de 16 px). Tarjetas y Puntos de tarjeta, en Mercados (sin la marca «Nueva» del lienzo).

**Árbitros** (`/football/stats/referees`): sin tablero en el mockup; **se queda con las filas de Porcentajes**
(decisión del usuario, 2026-11-26): córner y % de la línea elegida, cuadritos, media por partido, intervalo del 95 % y
si se separa de la liga, barra del total; al desplegar, sus partidos. Se probó un mapa de calor árbitro × línea (como
«Líneas» de la Ficha) y se descartó. **«Árbitros de la jornada»** (2026-12-02), el mismo menú que «Comparar partido de
la jornada» de Porcentajes: cada partido pendiente de la siguiente jornada con su árbitro designado y su % en la opción
elegida, encima de la hora; al elegir uno, su nombre va al buscador y su fila se despliega. Sin designar («Sin
designar») o sin partidos en la temporada, no se puede elegir. Si hoy hay partidos de otra jornada (adelantados o
aplazados), van antes en un bloque «Hoy · 2 dic · Jornada 23»; también en el menú de Porcentajes. Mercado
**Penaltis** (alguno / ninguno / 2 o más). Al desplegar un árbitro, sus **partidos ya designados y por jugar** van
delante, en gris (ni verde ni rojo): cuadrito gris, la hora en lugar del marcador (enlace a la ficha) y «—» en los
datos; en el mismo orden que el resto (el próximo, justo encima del último jugado). Solo en la temporada en curso o
en todas.

**Picks (combinadas)** (`/football/picks`): oculta con `SHOW_BETTING=false`; fuera del rediseño por ahora.

---

## 6. Detalles a corregir al implementar (vistos en la revisión)

- Fila de ligas igual en todas las páginas: «26/27» (no «Temporada 26/27 (actual)») y nombres cortos (Hypermotion,
  Premier…), también en Alta probabilidad.
- Aciertos: las marcas de «mejor de la columna» sin rayas negras gruesas (basta la flecha ▲). Hecho.
- Estados del menú definidos: normal, activo (raya) y hover (`--biro`).

---

## 7. Lo que NO se pasa del mockup

- Las barras «Solo para comparar» y todos los conmutadores de variantes.
- Datos y fechas de ejemplo (Athletic–Espanyol, jornada 13…); en código todo sale de la API.
- Controles que en el mockup no hacen nada (p. ej. «Total del partido ▾» de Córners) se conectan a la lógica real.
- Variantes descartadas que quedan en el código del mockup (cabecera grande, franja, 3 primeros, Jornada, fila densa,
  lista + clasificación de Partidos, árbitro antiguo, modo sin plegar de la Ficha).

---

## 8. Implementación

- Rama `feat/...` nueva; commits separados por tema; nada a `main` ni push sin pedirlo.
- Orden: **base común** (tokens + Archivo + modo oscuro, navegación de 2 filas + ligas + submenú fijo, cabecera común,
  barra de filtros con nombres, sistema de líneas, córner y barra 1X2 como componentes) → páginas decididas
  (Porcentajes primero) → Ficha → Partidos → resto → móvil.
- `src/styles/tokens.css` y `src/styles/redesign.css` (intento anterior: Inter, píldoras, radios grandes) se
  sustituyen por los tokens de §2; `index.css` se limpia de lo que deje de usarse.
- Los textos nuevos van a `src/locales/{es,en,fr}`; el mockup solo está en español.
- Hojas: `s4f.css` (base) carga antes que la de cada página. El bloque final de los tableros (barras compactas y
  filetes finos de §3) va en la base con `.s4f.s4f` para que gane como en el mockup, donde es lo último. Todas las
  hojas acaban cargadas a la vez: una regla de una clase suelta (`.n`, `.pop`, `.ctl .dseg`) se acota a su página.
- Antes de rediseñar cada página, inventario de lo que hace en localhost (§9) y comprobación al terminar.

---

## 9. Funciones de localhost que hay que conservar

Inventario de partida; se completa página a página antes de tocarla.

- **Global:** rutas actuales y redirecciones de las antiguas (`LegacyRedirect`); liga elegida compartida entre páginas
  y en la URL (`?league=`); idioma ES/EN/FR; tema Sistema/Claro/Oscuro; `SHOW_BETTING`; pie con juego responsable.
- **Partidos:** liga (incluida **«Todas»**: un bloque por liga con su título), temporada, jornada anterior/siguiente y
  selector, progreso jugados/total, aviso de jornada estimada, partidos agrupados por día, estados de carga/vacío/error.
- **Ficha:** los 9 bloques con todas sus vistas (acierto histórico por temporada, tabla de aciertos ordenable,
  calibración, tabla completa de clasificación, predictor/estadísticas jugadas con «ver lo previsto», Elo con (i),
  últimos partidos Todos / Local-visitante, H2H Todos / en casa de, árbitro con enlace a su página y selectores,
  método y aviso de los picks); sin clasificación ni predictor en Champions; sin «Otros partidos» si no hay jornada;
  carga y error por bloque; enlaces `#seccion` abren su sección.
- **Clasificación:** 3 vistas; Total / Local / Visitante / Últimos 5; mínimo de partidos; mapa de calor; racha; orden
  por columna asc/desc; # = posición real; gris con < 5 PJ; aviso sin córners; vacío filtrado; leyenda y ocultos.
- **Porcentajes:** las 18 estadísticas y Penaltis (2026-12-02); opción, línea, periodo y búsqueda; orden; comparar partido de
  la jornada; detalle Local/Visitante · Todos; desplegar todos.
- **Árbitros:** los mercados de partido (con Penaltis); temporada o todas; opción, línea, periodo y búsqueda; orden;
  comparar dos; árbitros de la jornada; desplegar todos; llegada desde la ficha con `?referee=`.
- **Picks probables:** las 4 vistas, días, fuerza, jornadas jugadas, resumen y tabla de aciertos ordenable.
- **Alta probabilidad, Rachas, Aciertos, Glosario:** todas las vistas y filtros actuales (inventario detallado
  pendiente).
- **Mis apuestas:** importación (Winamax, bet365), copia de seguridad, filtros (año, casa, deporte, mes), dinero real,
  promociones, hábitos, equipos. Los datos viven en el navegador del usuario: **nunca** se tocan ni se usan para
  probar; para probar, «Ver con datos de ejemplo».

---

## 10. Pendiente

- **Tablet (600–899 px):** revisar página a página.
- Página «Cómo funciona» (lo básico del Glosario + resumen de Aciertos + textos de la antigua portada).
- La BD guarda «F.C. København» con la «ø» rota (la tabla de nombres lo tapa en pantalla; el fallo es de la carga).
- Zonas oficiales por temporada (hoy: reparto habitual de cada liga en `lib/zones.ts`).
- Idea de backend: un «pick de la jornada» salido de un modelo y medido en Aciertos.
- Ideas de Opta aún no hechas: tabla prevista (probabilidad de título/Europa/descenso), portada de liga tipo panel.
