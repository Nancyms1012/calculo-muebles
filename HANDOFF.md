# HANDOFF — Guía técnica para continuar el trabajo

Estado: **funcional, publicado y en `main`**. Este documento sirve para retomar el desarrollo sin perder nada. Complementa a [`README.md`](README.md) (uso) y [`CONTEXTO.md`](CONTEXTO.md) (por qué y decisiones).

- Repo: `Nancyms1012/calculo-muebles`, rama `main`, deploy = `git push` (Cloudflare Pages: preset None, sin build, output `/`).
- **App publicada: https://calculo-muebles.pages.dev** (verificada: sirve esta app con todas las funciones). Una vez dicho, el dominio propio es opcional (`muebles.raceclubhub.com` desde *Custom domains* del proyecto).
- Sin dependencias, sin `package.json`, sin build, sin tests automáticos en el repo (las pruebas se hicieron con scripts temporales, ver §8).

## 0. Si es un chat nuevo: leé esto primero

1. Leé `CONTEXTO.md` (quién es Nancy, decisiones, **§8 = lo último que se habló y lo pendiente**) y este archivo (cómo está hecho).
2. **Funciones que ya existen** (no rehacer): diseñador de frente con tipos de pieza y colores · piezas calculadas solas · optimizador de cortes (melamina, siempre gira, rellena sobrantes entre tablas) · varios muebles con ✔ para el cálculo · Revisar medidas con corrección automática · Plano de armado (PNG/PDF) · # de pieza en el esquema de corte · **Vista 3D (WebGL)** · **“Contame tu idea y la dibujo”** (texto → diseño, con reglas) · pestaña **Habitación** (paredes una por una, puertas sobre pared, ventanas, alfombras, división interna, muebles en L, frente, espacios libres, “¿dónde cabe?”, traer muebles de madera) · secciones contraíbles · respaldo `.json`.
3. **Puertas y cajones ya están hechos** (ver `CONTEXTO.md` §8 y §4.5 de este archivo). Cortes tiene 4 sub-pestañas (`data-sub` en cada `<section>`, `mostrarSub`, `expandir` cambia de sub-pestaña sola).
4. Cómo trabajar con ella: español con voseo, centímetros, cambios chicos y probados, mostrar capturas/resultado, **recargar con Ctrl+Shift+R** después de cada publicación, y **no cambiar los colores que ella eligió**.
5. Validar siempre: `node --check app.js` (con `bash -lc`), probar con jsdom y, para dibujos, con el navegador real (ver §8).

---

## 1. Estructura de archivos

```
index.html   Estructura. Barra de pestañas + dos <main class="pagina">:
             #vista-cortes  (🪵 Cortes)  y  #vista-hab (🏠 Habitación)
styles.css   Estilos. Incluye reglas de impresión (@media print y body.print-plano / body.print-hab)
app.js       Toda la lógica (≈2200 líneas), en 3 zonas:
             1) LÓGICA PURA (arriba, sin DOM, exportada con module.exports para probar en Node)
             2) INTERFAZ  → bloque  if (typeof document !== 'undefined') { ... }
             3) module.exports (al final)
```

Secciones de `index.html` (cada una es un `section.card` con un `<h2>`; el JS las vuelve contraíbles):

- **Cortes:** 📝 Lo que necesito · 1. Diseño del mueble (plantillas) · ✏ Diseñador · 2. Piezas a cortar · 3. Tablas que venden · Resultado (`#resultado`, oculto hasta calcular) · ✅ Revisar medidas · 📐 Plano de armado · Respaldo
- **Habitación:** 🏠 Habitación (+ `<details>` de paredes) · 🛋 Agregar muebles · 📐 Plano de la habitación · ✏ Muebles de la habitación · 📏 Medidas para colocar

---

## 2. Modelo de datos (`estado`)

Se guarda completo en `localStorage['calcMuebles_v1']` (JSON) y es lo que exporta/importa el respaldo. La interfaz (secciones contraídas, pestaña) va aparte en `calcMuebles_ui`.

```js
estado = {
  v2: true,
  plantilla: 'mesa', valores: {...},          // plantilla elegida y sus campos
  stock: [{nombre, largo, ancho, espesor, precio}],   // tablas que venden
  kerf: 0.3, rotar: false /*ignorado: siempre se gira*/, unir: true,
  notas: '',
  muebles: [{                                  // pestañas de muebles de madera
    uid, nombre, incluir /*✔ para el cálculo*/,
    diseno: { ancho, alto, prof, esp, el: [pieza...] },
    piezas: [{nombre, largo, ancho, espesor, cant}]   // “piezas adicionales”
  }],
  activo: 0,
  // ⚠ estado.diseno y estado.piezas son ALIAS del mueble activo (ver sincronizar/serializar)
  planoModo: 'activo'|'todos', revModo: 'activo'|'todos',
  habs: [{                                     // habitaciones / distribuciones
    nombre, ancho, largo,                      // caja que contiene al cuarto (derivada si hay paredes)
    paredes?: [{len, giro:'D'|'I'}],           // si falta → rectángulo ancho×largo
    sx, sy,                                    // desplazamiento acumulado del origen (ver §6)
    items: [item...]
  }],
  habActiva: 0,
  presetsHab: { 'Cama queen': {w, h} },        // medidas guardadas de los muebles predeterminados
  misPresets: [{nombre, w, h, color}],         // muebles propios guardados con ★
  habPaso: { on: false, cm: 60 }               // aviso opcional de pasos angostos en la revisión de la habitación
}
```

**Pieza del diseñador (`diseno.el[]`):**
`{ id, nombre, tipo?, orient:'H'|'V', largo, esp, prof, x, y, tubo? }`
`y` crece hacia abajo (0 = techo del mueble). Para `H` el rectángulo es `largo × esp`; para `V`, `esp × largo`. El tubo tiene `tubo:true`, `esp` = diámetro, `prof = 0`.

**Item de habitación (`habs[].items[]`):**
`{ id, nombre, tipo:'mueble'|'alfombra'|'puerta'|'ventana'|'tabique', w, h, x, y, rot:0|90|180|270, color, origen?, frente? }`
`forma` (solo muebles): `'L'` para un mueble en L (cualquier otro valor / ausente = rectangular). Con `forma:'L'`: `w`, `h` = medidas **totales** (caja), `da` = profundidad del brazo que recorre **todo el ancho arriba**, `db` = profundidad del brazo que recorre **todo el fondo a la izquierda** (mueble sin girar; el hueco queda abajo-derecha), `espejo` = invierte izquierda/derecha. `ajustarL(it)` mantiene `5 ≤ da ≤ h−5` y `5 ≤ db ≤ w−5`.
`frente` (solo muebles) = lado de la raya negra **respecto al mueble sin girar**: `'abajo'` (por defecto) | `'arriba'` | `'izq'` | `'der'` | `'ninguno'`. El lado que se ve en el plano depende del giro: `frenteVisual(it)` y `frenteLocalDesdeVisual(v, rot)` convierten (el selector de la lista y el botón 🧭 trabajan con el lado **visible**).
`origen` = `uid` del mueble de madera del que vino. **Puertas** además: `pared, pos, bisagra:'ini'|'fin', afuera` (fuente de verdad) y `x, y, rot, flip, ax, ay, bx, by` (derivados por `ubicarPuerta`, no editar a mano).

**Migración:** `migrar(s)` (dentro del bloque de interfaz) completa cualquier campo nuevo con valores por defecto. **Todo campo nuevo del estado debe inicializarse ahí** para no romper proyectos viejos ni respaldos `.json` antiguos.

**Alias importante:** `estado.diseno`/`estado.piezas` apuntan a los del mueble activo. Antes de leer varios muebles hay que llamar `sincronizar()`; `serializar()` los excluye al guardar. Al cambiar de pestaña se usa `irAMueble(i)`.

---

## 3. Mapa de funciones

### Lógica pura (testeable en Node)

| Área | Funciones |
|---|---|
| Optimizador de cortes | `empacar`, `mejorEspacio`, `colocar`, `optimizar`, `expandirTiras`, `retazosDe`, `calcularPlan` |
| Diseño → piezas | `piezasDesdeDiseno(el, numPorId?)`, `materialesDesdeDiseno` (el tubo va aparte), `numerosDeDiseno(d)` (mapa id → nº de pieza, **el mismo que `calcularPlano().el[].n`**) |
| Plantillas | `PLANTILLAS` (mesa, banco, librero, gabinete, tabla, otro) con `campos`, `piezas(v)`, `dibujo(v)` |
| Colores | `COLORES`, `COLORES_OTROS`, `colorDe(nombre)`, `leyendaHTML` |
| Plano de armado | `calcularPlano(d)`, `svgPlano`, `pasaPor`, `sugerirArreglo`, `fixExtremo` |
| Revisión de medidas | `revisarDiseno(d)` → `{pl, problemas, notas, okPiezas}` |
| Habitación | `geomHab`, `rectDentro`, `distParedes`, `ubicarPuerta`, `cerrarParedes`, `rectHab`, `revisarHabitacion(hb, {paso}?)`, `posicionLibre`, `snapMove`, `PRESETS_HAB`, `nuevaHab`, `paredesRect`, `esRectangular` |
| Habitación: formas | `esL`, `ajustarL`, `areaItem`, `puntosL` (contorno local), **`partesHab(it)`** (rectángulos reales que ocupa un elemento en coordenadas de la habitación: 1 si es rectangular, 2 si es una L), `partesObst(hb, ignorarId)` (todas las partes de muebles / divisiones / giro de puertas, cada una con `.it`), `hayCruce`, `distLibresItem` |
| Habitación: frente y espacios | `LADOS`, `frenteVisual`, `frenteLocalDesdeVisual` · `obstaculosHab`, `distLibres` (vecino más cercano por lado: pared o mueble), `espaciosEntre` (pares que se miran de frente), `rejillaLibre` / `mayorRectLibre` / `espaciosLibres` (rectángulos libres más grandes), `cabeEnLibre` |
| Utilidades | `r(n)` redondea a 2 decimales · `fN(n)` formatea 1 decimal con coma · `escH` escapa HTML |

**Idea → diseño (lógica pura):** `interpretarIdea(texto, {esp})` → `{ok, spec, supuestos, avisos}` y `construirIdea(spec)` → `{diseno, piezas, resumen, avisos}`; `IDEA_TIPOS` (tipos de mueble con medidas y elementos típicos), `IDEA_EJEMPLOS`, `PAL_NUM`.
- **Cómo interpreta:** normaliza el texto (minúsculas, sin tildes, coma decimal → punto), detecta el **tipo** por la palabra que aparece primero, las **medidas** con palabras clave (“120 de ancho”, “ancho 120”, “profundidad”, “largo” = ancho) o con “120 x 200 x 50” (orden ancho × alto × fondo; sin unidad, un número ≤ 4,5 se toma como metros), el **espesor** (“tablas de 1.6”, 0,5–6 cm) y los **elementos** (repisas, divisiones, tubo, puertas) por cláusulas (se parte el texto en `, ; . y e con además también más`), con números en cifras o palabras (un…doce), negaciones (“sin …”) y lado (“izquierda/derecha/cada”). “dividido en N espacios” = N−1 divisiones.
- **Regla de los valores típicos:** si el texto **no menciona** repisas, divisiones, tubo ni puertas, se usan los típicos del tipo; si menciona **alguno**, lo no mencionado queda en 0. Si habla de izquierda/derecha y no hay división, agrega 1.
- **Cómo arma el diseño:** costados `x=0` y `A−e`, techo y piso **entre** los costados, divisiones con `cw = (A−2e−n·e)/(n+1)`; el tubo sin lado cruza todo el ancho (la revisión lo acepta con nota de agujero), con lado o “cada” va por espacio; si hay tubo, las repisas de ese espacio se ponen **debajo de la zona para colgar** (a ≥ 105 cm del techo si el mueble es alto) y se avisa si quedan < 90 cm libres para colgar. Las repisas se reparten parejo (`gap = (libre − m·e)/(m+1)`), con separación mínima de 10 cm. Las **puertas** salen como `piezas` adicionales (`largo = alto`, `ancho = A/n − 0,4`). Escritorio/mesa = tablero + 2 costados.
- **Garantía de calce:** todo diseño generado se probó con `revisarDiseno` (0 errores) en 14+ frases distintas; si se agrega un tipo nuevo, repetir esa prueba.
- **Interfaz:** `dibujarIdea()` (destino “nuevo” = pestaña nueva, “reemplazar”), `ideaUndo` (deshacer de **un** nivel, busca el mueble por `uid`), chips con `IDEA_EJEMPLOS`. El texto escrito se guarda en `estado.ideaTexto`.
- **Agregar un tipo:** una entrada en `IDEA_TIPOS` (regex, nombre, medidas y elementos típicos). **Una palabra nueva de elemento:** agregarla a la lista de sustantivos de `buscar(...)`. Los sustantivos son expresiones regulares: cuidar el plural (`divisi(?:on|ones)`, no `divisiones?`).

**Vista 3D (lógica pura):** `modelo3D(d)` convierte el diseño en cajas y tubos 3D; `mallas3D(modelo, selId, colorFn, {caja})` arma los vértices (posición 3 + normal 3 + color 3) de triángulos y líneas; `m4mul`, `m4persp`, `m4look`, `rgbHex`, `VISTAS_3D` (yaw/pitch de cada botón). **Ejes:** X = izquierda→derecha, Y = hacia arriba (0 = piso, `Y = alto − y` del diseño), Z = hacia el frente (0 = atrás). Cada pieza ocupa de z = 0 hasta su `prof`; el tubo es un cilindro centrado en z = fondo/2. Las **piezas adicionales no se dibujan** (no tienen posición).

### Interfaz (dentro de `if (typeof document !== 'undefined')`)

`cargar/guardar/migrar/serializar/sincronizar` · `iniciar` · muebles: `irAMueble`, `incluidos`, `piezasDeMueble`, `todasLasPiezas` · diseñador: `nuevoEl`, `pintarCanvas`, `clampEl` · resultado: `pintarResultado` · revisión: `generarRevision`, `corregirTodo`, `aplicarFix` · plano: `generarPlano`, `descargarPng` · habitación: `mostrarVista`, `pintarHab`, `refrescarHab`, `construirHabSvg`, `dibujarItemHab`, `aplicarParedes`, `agregarItemHab`, `presetsHab`, `moverPuertaA` · secciones: `iniciarColapsables`, 3D: `crearVisor3D(canvas)` (WebGL: programa de sombreado, cámara orbital, eventos de puntero/rueda/pellizco), `pedir3D` (dibuja en el siguiente cuadro; se llama desde `pintarCanvas`, al expandir una sección, al volver a la pestaña de cortes y en el arranque), `dibujar3D`.

---

## 4. Algoritmos clave

### 4.1 Optimizador de cortes (`optimizar` / `empacar`)
- Agrupa piezas **por espesor**; para cada espesor prueba cada tabla del stock de ese espesor y elige la mejor (con precio: la más barata; sin precio: la de menos tablas).
- Empaque **guillotina** con rectángulos libres. Cada pieza se coloca en el **mejor hueco de cualquier tabla ya abierta** (esto aprovecha sobrantes entre muebles) y, si no cabe, abre otra tabla.
- Se prueban **6 órdenes** (`ORDENES`: área, lado largo, alto, largo, perímetro, lado corto) × **3 heurísticas** de hueco (`HEUR`: `bss`, `bls`, `baf`) y se queda la que usa **menos tablas** (empate: la de menos área usada en la última tabla).
- `calcularPlan(..., rotar=true, unir)`: en la interfaz se llama siempre con `rotar = true` (melamina).
- Piezas con `m` (índice de mueble) para rotularlas M1, M2… en los esquemas.
- **Medida original vs. medida colocada:** al girar una pieza, `bin.piezas[].w/h` son las medidas **según el dibujo** (ya giradas), y `rot:true` indica el giro. Para **mostrar** al usuario se usan siempre `lw × lh` (= largo × ancho **tal como se escribió**) y `↻` si `rot`. **Nunca mostrar `w × h` de una pieza colocada** (un costado de 180×50 saldría como 50×180 y la lista lo trataría como otra pieza). La lista de cortes agrupa por `lw|lh` y en “En tabla #” marca con `↻` las tablas donde esa pieza va girada (`3 ↻` = todas giradas en la tabla 3; `3 (2 ↻)` = 2 de las que van en la 3).
- **Número de pieza (`n`):** `piezasDeMueble(i)` agrega a cada pieza del diseño `nums: [n1, n2…]` (una por unidad, calculadas con `numerosDeDiseno`, es decir, la numeración del plano de armado). `calcularPlan` asigna `n = nums[i]` a cada unidad, `expandirTiras` lo hereda (todas las tiras de una pieza comparten el mismo `n`) y `colocar` lo guarda en `bin.piezas[].n`. **Estilo para imprimir:** todos los rótulos del esquema de corte (piezas y “sobra”) van en **negro, negrita y sin borde ni sombra** (`fill="#000" font-weight="bold" stroke="none"`, sin `paint-order`); si el texto de un retazo no cabe, se acorta a solo las medidas o se omite. Ancho de letra estimado: `0.64 × tamaño`. En el esquema el rótulo se elige entre `M1 #5 Costado 180×30` → `M1 #5 Costado 180×30` con nombre corto → `M1 #5 180×30` → `M1 #5` → `#5` según quepa en el ancho de la pieza. Las **piezas adicionales** no tienen número (columna “—”). Ojo: el número depende de la posición en el diseño; si se cambia el diseño hay que volver a **Calcular** y a **Generar plano**.

### 4.2 Revisión de medidas (`revisarDiseno`)
Orden de reglas (cada una puede traer `fix` automático):
0. **Borde:** piso/techo/costados (por nombre) separados 0,05–5 cm del borde del mueble → error + fix. **Si hay alguno, devuelve de inmediato** (lo demás depende de esto) con un aviso “corregí primero y volvé a revisar”.
1. **Superposiciones** (`calcularPlano().choques`). Si es una vertical que entra por el extremo en una horizontal que la rodea, se explica en la regla 4 (no se duplica).
2. **Fuera del mueble**; 2b. **Tubo** que termina dentro de una vertical (si la atraviesa de lado a lado es una *nota* de agujero, no un error).
3. **Horizontales/tubos**: largo = espacio entre las verticales vecinas (si no, “hueco” + fix).
4. **Verticales**: largo y posición entre la horizontal de arriba y la de abajo, **incluyendo** la horizontal en la que la vertical se mete por su extremo (cuando está “en medio” de ella). Si el largo es correcto pero la posición no → tipo `ubicacion` (“tiene la medida correcta pero está mal ubicada”).
5. **Totales** (las piezas ocupan lo que dice el mueble), 6. **Fondos distintos**.
`corregirTodo(mi)` aplica los `fix` en bucle (máx. 6 vueltas) hasta que no queden.

### 4.3 Geometría de la habitación (`geomHab`)
- Recorre `paredes` empezando en (0,0) hacia la derecha; `giro 'D'` = +90° horario, `'I'` = −90°. `cierra` = vuelve a (0,0) con rumbo “este”. Normaliza para que la caja empiece en (0,0) y devuelve `{pts, walls[{a,b,dx,dy,len,nx,ny,dir}], w, h, area, horario, sx, sy, falta}`.
- La normal hacia **adentro** de cada pared es `(-dy, dx)`.
- `rectDentro` = 4 esquinas (recortadas 0,5 cm) dentro del polígono (ray casting) + ninguna pared cruza el interior.
- `ubicarPuerta`: a partir de `(pared, pos, w, bisagra, afuera)` calcula la caja del abanico (`x,y`), la rotación y el espejo (`flip`) con la transformación `translate(c) rotate(rot) [scale(-1,1)] translate(-w/2,-h/2)`; verificado en las 16 combinaciones (4 paredes × bisagra × adentro/afuera).
- `snapMove`: se pega (≤ 4 cm) a paredes, vértices, centro y bordes de otros elementos; si no, a la cuadrícula.
- **Espacios:** `distLibres` mide, desde el rectángulo de un mueble, hasta la pared (rayo desde el centro) y hasta los obstáculos (muebles, divisiones y el **giro de puertas que abren hacia adentro**) que se superponen en el eje perpendicular. `espaciosEntre` lista los pares sin otro obstáculo en medio. Los **espacios libres** salen de una rejilla (celda ≈ 2,5 cm, máx. 200 celdas por lado; una celda es libre si su centro está dentro del cuarto y fuera de obstáculos) con el algoritmo del **mayor rectángulo en un histograma**, repetido 3 veces tapando lo ya usado; son **aproximados** (±1–2 cm). `cabeEnLibre` usa sumas acumuladas sobre la misma rejilla y prueba las dos orientaciones.
- **Formas (L):** el dibujo y `partesHab` usan la **misma transformación**: `translate(centro) rotate(rot) [scale(-1,1) si espejo] translate(-w/2,-h/2)`, con el centro de la caja ya girada (`rectHab`). Verificado en las 8 combinaciones (4 giros × espejo) contra una cuenta independiente. **Regla:** para colisiones, distancias, espacios libres, `snapMove` y `posicionLibre` se usan **las partes** (`partesHab`/`partesObst`), nunca la caja (`rectHab`), salvo para saber si algo se sale del cuarto (caja) o para el giro/clamp. `espaciosEntre` ignora pares de partes del mismo mueble y deja, por par de muebles, la separación más chica. La etiqueta del mueble en L se dibuja sobre su parte más grande y la raya del frente va en los **dos lados interiores** (donde te sentás); su selector solo tiene “Lado interior” / “Sin marca”.
- **Pasos angostos** (opcional, `habPaso`): aviso cuando la separación entre dos obstáculos (o entre un mueble de ≥ 40 cm de frente y una pared) está entre 10 cm y el mínimo configurado; menos de 10 cm se considera “pegado”.

---

### 4.4 Vista 3D (WebGL propio, sin librerías)
- Un solo programa de sombreado con luz fija relativa a la cámara; los triángulos se dibujan con `polygonOffset` y las aristas (líneas) encima, con prueba de profundidad `LEQUAL`. Piso + rejilla cada 10 cm (más marcada cada 50).
- Cámara orbital: `yaw`, `pitch` (−10° a 89°), `zoom` (0,3–6×); la distancia se calcula con el radio de la caja que contiene todo. `preserveDrawingBuffer: true` para poder exportar PNG con `toDataURL`.
- Si el navegador no tiene WebGL, `crearVisor3D` lanza error, se muestra un aviso y el resto de la app sigue igual (en jsdom/Node no hay WebGL: allí solo se prueba `modelo3D`/`mallas3D`).
- Solo se dibuja si la sección no está contraída, la pestaña de cortes está visible y el canvas tiene ancho (`clientWidth > 0`).
- **Insertar las secciones “🧊 Vista 3D” y “💡 Contame tu idea” movió los índices** de las secciones contraídas guardadas en `calcMuebles_ui` (efecto menor).

### 4.6 Proyectos
`leerProyectos()`, `CLAVE` por proyecto (`claveDe`), `irAProyecto` (guarda y `location.reload()`). Un estado nuevo para un proyecto nuevo sale de `porDefecto()` (stock incluido).

### 4.5 Puertas y cajones
- Datos: `diseno.puertas=[{x,y,w,h,esp,bisagra}]`, `diseno.cajones=[{x,y,w,h,prof}]`, `diseno.holgura` (1,3). Se inicializan en `nuevoDiseno()`, `migrar()` y `dis()`. Sin ids: los códigos son por posición (P1…, C1…).
- Lógica pura (exportada): `geomCajon`, `piezasPuertasCajones`, `herrajesPuertasCajones`, `puertasPorDelante`, `espaciosDiseno`, `profCorredera`, `revisarPuertasCajones`, `ordNums`/`etq` (códigos mezclados número/texto). `modelo3D(d,{p,c})` devuelve `puertas` y `cajones`; `mallas3D` los gira/desliza según `m.pT`/`m.cT` (0–1).
- Los códigos P/C van como `nums` de texto: ordenar y mostrar siempre con `ordNums` y `etq`.
- Cada mueble tiene `origen` ('manual'|'idea'); usar `origenDe(m)`. Para borrar un mueble usar `quitarMueble(idx)` (no splice + irAMueble: sincronizar() pisaría al vecino).
- `data-sub` puede tener varias sub-pestañas separadas por espacio (`mostrarSub` usa `split(' ')`).
- UI: panel `#pc-panel` (un `<details class="sub-det">`); las tablas usan `data-pu`/`data-ca` (no `data-d`, que es de las tablas del diseño).

## 5. Convenciones de dibujo

- Todo SVG usa **atributos en línea** (no clases CSS) para poder exportarlo a PNG.
- El PNG se genera serializando el SVG → `Image` → `canvas` ×2 → `toBlob`.
- Etiquetas con halo blanco (`stroke="#fff" paint-order="stroke"`).
- Selección = contorno rojo discontinuo; conflicto = contorno rojo grueso; distancias a paredes = verde discontinuo; guías de ajuste = magenta discontinuo.

---

## 6. Trampas conocidas (¡leer antes de tocar!)

1. **Choque de nombres CSS:** la clase `.vista` ya es del pequeño dibujo `#vista-mueble` (`max-width: 360px`). Una vez se la puse a los `<main>` y la página quedó angosta. Los contenedores de pestañas usan **`.pagina`**. Antes de crear una clase nueva: `grep -n "\.nombre" styles.css`.
2. **`[hidden]` pierde contra `display:`**: por eso existen `main[hidden]`, `.row[hidden]`, `.madera-panel[hidden]` en el CSS. Si ocultás con `hidden` un elemento con `display:flex/grid`, agregá su regla.
3. **Secciones contraíbles:** `iniciarColapsables()` mueve el contenido de cada sección a `.card-body` **después** de cargar. Los `id` siguen funcionando, pero hay que expandir antes de hacer `scrollIntoView` (ya existe `expandir(sec)`). El estado contraído se guarda **por posición** (índice) en `calcMuebles_ui`: insertar una sección nueva en el medio corre los índices guardados (efecto menor).
4. **IDs numéricos con decimales** (`Date.now()+Math.random()`): al leerlos de `data-*` usar `Number(...)`.
5. **`rect.y2 > Hh`** etc.: en `calcularPlano` los elementos traen `w`/`h` del **rectángulo** (ya orientado) además de `largo`/`esp`; para una vertical `h` = su largo. No confundir con `largo`.
6. **Habitación y desplazamiento del origen:** si las paredes se extienden hacia la izquierda/arriba del punto de partida, `geomHab` normaliza y cambia `sx/sy`; `aplicarParedes(hb)` mueve los muebles la diferencia para que no “salten”. Cualquier cambio de paredes debe pasar por `aplicarParedes` (lo hace `tocoParedes`).
7. **Atajos de teclado:** `Supr` borra la pieza del diseñador **solo** en la vista Cortes (`vistaActual === 'cortes'`); en Habitación hay otro manejador. Mantener esa guarda.
8. **Casilla “Girar piezas”:** quedó fija y deshabilitada (el cálculo siempre gira). `estado.rotar` ya no se usa.
9. **Impresión:** `body.print-plano` / `body.print-hab` se agregan solo durante `window.print()` y ocultan el resto con `!important`.

---

## 7. Cómo agregar cosas (recetas)

- **Un tipo de pieza nuevo en el diseñador:** botón en `#d-botones` con `data-tipo`; entrada en el objeto `defs` de `nuevoEl`; si necesita color, regla en `COLORES`; si no es madera, tratarlo como el tubo (`materialesDesdeDiseno`).
- **Un mueble predeterminado nuevo de la habitación:** una fila en `PRESETS_HAB` `[nombre, ancho, fondo, color]`.
- **Una regla nueva de revisión:** agregarla en `revisarDiseno` con `add(nivel, tipo, texto, piezas, fix?)`; el `fix` es `{id, x?, y?, largo?}`. Probarla con `corregirTodo`.
- **Un campo nuevo en `estado`:** valor por defecto en `porDefecto()` **y** en `migrar()`.
- **Cambiar cómo se dibuja el frente:** `dibujarItemHab` (rama de mueble); hay una casilla global `#hab-frente`.
- **Una forma nueva de mueble (ej. en U):** agregar los parámetros a `ajustarL`-like, el contorno en `puntosL`, las partes en `partesHab` (rectángulos locales → habitación), la rama de dibujo en `dibujarItemHab`, y el selector en el panel `#hab-forma-ed`. Todo lo demás (revisión, distancias, espacios) ya trabaja con partes.
- **Un tipo nuevo de elemento de habitación:** `TIPO_TXT`, rama en `dibujarItemHab`, orden de dibujo en `construirHabSvg`, y decidir si es obstáculo (`ES_OBSTACULO`).

---

## 8. Cómo se probó (para repetirlo)

No hay tests en el repo; se usaron scripts temporales **fuera del repo** (p. ej. `/projects/sandbox/_jt`, borrado al terminar):

- **Lógica pura:** `const A = require('./app.js')` y llamar `calcularPlan`, `revisarDiseno`, `geomHab`, `ubicarPuerta`, etc. con diseños armados a mano. Casos útiles: ver §5 de `CONTEXTO.md`.
- **Interfaz:** `jsdom` (`npm i jsdom` en una carpeta temporal): cargar `index.html` quitando la etiqueta `<script src="app.js">`, `runScripts:'outside-only'`, `window.eval(app.js)`, y simular clics/inputs. Hay que **stubear** `confirm`, `alert`, `HTMLElement.prototype.scrollIntoView` y, para arrastrar, `createSVGPoint`, `getScreenCTM`, `setPointerCapture`.
- **Vista real:** el navegador de Playwright del sandbox **no abre `file:`** ni `localhost`; se renderizó con `page.setContent(<svg…>)` y `browser_take_screenshot`. Los glifos emoji/flechas pueden verse como cuadritos en ese navegador de prueba, no en uno normal.
- **Entorno del sandbox:** `node` no está en el PATH directo → usar `bash -lc 'node …'`. `/tmp` no siempre es accesible desde el `cwd` del repo.
- Siempre: `node --check app.js` antes de cada commit.

---

**Probar la vista 3D en un navegador real (Playwright del sandbox):** el navegador no abre `file:`/`localhost`, pero sí `page.setContent(html)`. Se armó un archivo `.js` con `async (page) => { const html = <JSON.stringify de index.html con styles.css y app.js inline>; ... }` dentro de `/projects/sandbox/.kiro/artifacts/screenshots/` (único directorio permitido para `filename`), y un *shim* de `localStorage` (en `about:blank` da `SecurityError`). WebGL **sí** funciona (SwiftShader). Luego `page.mouse` para arrastrar y `browser_take_screenshot` sobre `#v3d-canvas`.

## 9. Pendientes y mejoras posibles

**Pedido por Nancy y aún sin resolver: puertas visibles + cajones/gavetas** (ver `CONTEXTO.md` §8 para las 3 preguntas abiertas). Una vez respondidas, el plan técnico sugerido es:

- **Puertas** (hoy son solo `piezas` adicionales sin posición; **decidido: batientes con bisagras, montadas por delante**, es decir, `montaje:'frente'` y no hace falta soportar corredizas ni encajadas por ahora): agregar un elemento de diseño nuevo, p. ej. `{tipo:'puerta', orient:'F' (frontal), x, y, w (ancho), h (alto), esp, bisagra:'izq'|'der'}`. Con 2 puertas las bisagras van en los costados exteriores; con 1, a elegir (por defecto izquierda).
  - Diseñador: dibujar un recuadro translúcido/punteado sobre el frente (con un arco o línea de bisagra) sin tapar lo de atrás.
  - Cortes: `piezasDesdeDiseno` debe emitir la pieza `largo = h, ancho = w, espesor = esp` (hoy ignora lo que no sea `H`/`V`); retirar la pieza “Puerta” de `construirIdea` (hoy va a `piezas`).
  - 3D: nueva caja en `modelo3D` con `z0 = P, z1 = P + esp` (montaje por delante) y botón **“Abrir / cerrar puertas”** que rota la caja alrededor del borde de la bisagra (ángulo ~100°).
  - Revisión: la puerta no debe disparar “se montan” con las piezas de atrás (excluirla de `calcularPlano().choques` o ponerla en otra capa); colores: agregar `Puerta` a `COLORES`.
  - “Contame tu idea”: ya reconoce “puertas” (cantidad); pasar a crear los elementos reales.
- **Cajones**: elemento `{tipo:'cajon', x, y, w (hueco), h (alto del frente), prof}` que **genera 5 piezas** (frente, 2 lados, trasera, fondo) con holgura de correderas (propuesta 1,3 cm por lado; largo de corredera ≈ fondo del hueco redondeado hacia abajo a 30/35/40/45/50). El fondo puede ser de otro espesor (→ otra tabla en “Tablas que venden”; `calcularPlan` agrupa por espesor, así que ya lo soporta). 3D: frente visible y opción de abrir.
- **Habitación**: las puertas de **muebles** no afectan; solo la distancia “frente libre” podría considerarse al abrir.

**Pregunta antigua sin respuesta:** *¿la división del cuarto de su hija necesita una abertura / puerta?* (hoy las puertas de la habitación solo van en paredes del contorno).

**Ideas (no pedidas):**
- “Contame tu idea”: versión con **IA real** (función de Cloudflare Pages + API de un modelo de lenguaje; requiere llave y tiene costo), dibujar cajones, dos o más filas de repisas con alturas dichas (“repisa a 60 cm del piso”) y entender medidas de la habitación también.
- Vista 3D: mostrar también la **habitación** en 3D (muebles con su altura), puertas del mueble, vista explosionada y modo “girar solo”.
- Campo “Espesor de las tablas” del mueble: preguntar si se aplica a todas las tablas existentes (hoy solo afecta las piezas nuevas).
- Cargar las plantillas (mesa/librero/gabinete) directamente en el diseñador.
- Editor manual de acomodo dentro de cada tabla (hoy es automático).
- Habitación: vista de frente con alturas, giros libres, paredes no ortogonales, puertas en divisiones.
- Sincronización en la nube (Cloudflare Workers KV, plan que ella ya tiene) para varios dispositivos.
- Pruebas automáticas dentro del repo (hoy son scripts descartables).
- Quitar `estado.rotar` del modelo y la casilla visual cuando ya no haga falta.
- Habitación: que las distancias de espacios consideren también las alfombras/ventanas si algún día hace falta; hoy no cuentan como obstáculos.
- Más formas de mueble (en U, esquinero redondeado) y que el escritorio en L del selector pueda guardar sus brazos al usar “★ Guardar en mi lista” (hoy solo guarda ancho y fondo).

---

## 10. Checklist antes de publicar

1. `node --check app.js`
2. Probar a mano: calcular un mueble, “Revisar medidas”, generar plano, abrir Habitación, arrastrar un mueble, exportar/importar `.json`.
3. Si se agregó un campo al estado → está en `porDefecto()` y `migrar()`.
4. `git add index.html styles.css app.js README.md CONTEXTO.md HANDOFF.md` → `git commit` → `git push` (a `main`).
5. Avisar a Nancy que recargue con **Ctrl+Shift+R**.

> Si algo falla en un proyecto ya guardado, pedirle el respaldo `.json` (“📤 Exportar proyecto”) y reproducirlo importándolo.
