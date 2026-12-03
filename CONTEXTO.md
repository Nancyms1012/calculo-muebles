# CONTEXTO — Por qué existe esta app y qué se decidió

Este documento explica el **por qué** (usuaria, problema, decisiones, reglas del dominio). Para el **cómo** técnico mirá [`HANDOFF.md`](HANDOFF.md); para el uso, [`README.md`](README.md).

---

## 1. Quién la usa y para qué

- **Usuaria:** Nancy (GitHub: `Nancyms1012`), Costa Rica. Arma muebles de **melamina/madera** para su casa (por ejemplo un **clóset / perchero** para el cuarto de su hija, una cómoda, estantes).
- **Problema original (palabras de ella):** “necesito una app donde pueda hacer el diseño, colocar las medidas del mueble y colocar las medidas totales de tabla que venden para que la app me indique **cuántas tablas y de qué medidas debo cortar** (según diseño) y **cuántas tablas totales debo comprar**”.
- **Segundo problema (agregado después):** poder armar la **distribución de una habitación** (medidas del cuarto, muebles, puertas, divisiones) “con lógica similar” a la del diseñador de muebles.

### Preferencias y restricciones de la usuaria

- **Idioma:** toda la interfaz en **español con voseo** (“Tocá”, “Escribí”, “Agregá”).
- **Unidades:** **centímetros**. Moneda en colones (₡) para el precio opcional de las tablas.
- **No puede instalar software** en su computadora de trabajo: todo se publica con `git push` o por el panel web (Cloudflare Pages). Por eso la app es **estática**, sin build, sin dependencias.
- Usa **Cloudflare Pages** para sus apps (otras apps suyas: lista de compras, cierre de caja, control de etapas, etc.). Para esta, la configuración recomendada es preset **None**, sin build command, output `/`.
- Cuando algo cambia, tiene que **recargar con Ctrl+Shift+R** (el navegador le guarda la versión vieja).
- Le gusta ver los resultados **dibujados** y con colores distintos por tipo de pieza (los colores concretos los eligió ella, ver §4).
- Trabaja desde el **celular y la computadora**: el diseño tiene que funcionar con el dedo (arrastrar) y con mouse.

---

## 2. Decisiones de diseño importantes (y por qué)

| Decisión | Motivo |
|---|---|
| **App 100 % estática** (HTML/CSS/JS en 3 archivos) | No puede instalar nada; despliegue con `git push`; cero mantenimiento de servidores. |
| **Datos en `localStorage` + exportar/importar `.json`** | Sin backend. El `.json` sirve de respaldo y para pasar entre dispositivos. (Sincronizar en la nube con Cloudflare Workers KV es una idea futura, no se hizo.) |
| **El cálculo SIEMPRE puede girar piezas** | Las láminas son de **melamina**: no tienen veta, así que girar no afecta. (La casilla vieja “Permitir girar” quedó fija y bloqueada.) |
| **Las piezas se calculan solas desde el diseño** | Ella dijo: “tú debes calcular las piezas a cortar según el diseño”. Ya no se copian a mano a una lista; la lista de “piezas adicionales” es solo para lo que no está dibujado. |
| **Acomodo automático, sin editor manual** | Cuando preguntó cómo aprovechar un sobrante, eligió “preferiblemente reacomodo automático”. Por eso el optimizador prueba muchas estrategias y rellena huecos de **todas** las tablas abiertas. |
| **Varios muebles = pestañas** con casilla ✔ “incluir en el cálculo” | Para aprovechar sobrantes entre muebles y para comparar **opción 1 vs opción 2** de un mismo mueble (duplicar y cambiar la distribución interna). |
| **Techo y piso van ENTRE los costados** | Si se hacen del ancho total se superponen en las esquinas y no calzan al armar. |
| **“Revisar medidas” como si fuera con cinta métrica** | Ella armaba las medidas a mano y quería validar que calcen. Compara cada pieza con sus vecinas (ver `HANDOFF.md`). |
| **Una pestaña aparte para la habitación** | Pidió “una sección o tab totalmente aparte”. |
| **Habitación: paredes pared por pared (ángulos de 90°)** | Pidió “tamaño de cada pared” para cuartos que no son rectángulo perfecto. Se modela como contorno ortogonal recorrido en sentido horario. |
| **Puertas siempre sobre una pared** | Una puerta “real” pertenece a una pared (hueco + giro). Se arrastra deslizándose por las paredes. |
| **Elegir qué muebles de madera traer a la habitación** | No todos son del cuarto de su hija y hay copias (misma medida externa, distinta distribución interna). |

---

## 3. Reglas del dominio (para no equivocarse al tocar el código)

### Cortes
- Una pieza se define por **largo × ancho × espesor × cantidad**. El **espesor** debe coincidir con el de alguna tabla del stock; si no, el cálculo avisa.
- **Kerf** (grosor del corte de sierra): 0,3 cm por defecto. Cada pieza “consume” su medida + kerf; la última de una fila no paga corte (el rectángulo libre inicial se agranda en `kerf`).
- Si una pieza es **más ancha que la tabla** y “Unir tablas” está activo, se parte en **tiras** a encolar (la app lo avisa).
- **Retazos** reportados: sobrantes con ambos lados ≥ 5 cm.
- El tubo para ropa **no es madera**: sale aparte en “Otros materiales”.
- Un **tubo puede atravesar una división** (agujero en la división): es normal, no es un error; la app dice a qué altura hacer el agujero (Ø del tubo + 0,2 cm de holgura).

### Diseñador (vista de frente)
- Coordenadas en cm; **y crece hacia abajo** (y = 0 es el techo del mueble). La “altura desde el piso” del plano es `alto − y`.
- Cada pieza: `orient` `'H'` (horizontal) o `'V'` (vertical), `largo` (a lo largo de la pieza), `esp` (grosor), `prof` (fondo, pasa a ser el **ancho** de la pieza a cortar), `x`, `y`.
- Piezas “de borde” (se revisan pegadas al borde del mueble): **piso/inferior**, **techo/superior**, **costado/lateral** (por nombre).

### Habitación (vista desde arriba)
- Coordenadas en cm con el origen en la **esquina superior izquierda** de la caja que contiene al cuarto; `x` a la derecha, `y` hacia abajo.
- Cada mueble: `w` = ancho, `h` = fondo; el **frente** está hacia abajo cuando `rot = 0` (la raya negra gruesa).
- Contorno: lista de paredes `{len, giro}` recorridas **en sentido horario** desde arriba-izquierda hacia la derecha. `giro: 'D'` = esquina normal, `'I'` = esquina que entra (como en una “L”). Para cerrar, `#D − #I = 4`.
- “Inicio” de una pared = su extremo de salida en ese recorrido (la flecha del rótulo indica el sentido).

---

## 4. Colores elegidos por la usuaria (no cambiarlos sin preguntar)

| Pieza | Color |
|---|---|
| Techo / superior | `#6699FF` |
| Piso / inferior | `#a77be0` (morado) |
| Tablas verticales (costado, división, lateral) | `#FF0DFF` |
| Repisa | `#66FFFF` |
| Tubo para ropa | `#a9b2ba` (gris) |
| Otras piezas | paleta por nombre (`COLORES_OTROS`) |

El color se decide por el **nombre** de la pieza (expresiones regulares en `COLORES`). Si ella renombra una pieza y pierde el color, es por eso.

---

## 5. Casos reales que moldearon las reglas (útiles como pruebas)

- **Perchero con división:** una repisa de ancho completo que cruza una división no puede ser una sola pieza (hay que partirla en dos). Pero una **división que “entra” 2 cm en el piso** debe **acortarse** para quedar **montada sobre el piso** (no cortar el piso).
- **Perchero con tubo de 90 cm** que atraviesa la división central: correcto, solo hay que hacerle agujero.
- **Altura total 190, techo y piso de 1,6 cm:** la división correcta mide `190 − 1,6 − 1,6 = 186,8`. El error que vio ella venía de que el **piso había quedado en su posición vieja** (diseñado con 2,5 cm) y la división, corrida 0,9 cm. Ahora la revisión dice “tiene la medida correcta pero está mal ubicada” y al cambiar el grosor de un piso este **sigue pegado abajo**.
- **Sobrante aprovechable:** “en la tabla 5 sobra un pedazo que sirve para el piso inferior del mueble 3” → el optimizador rellena huecos de todas las tablas abiertas.
- **La raya negra de los muebles (Habitación):** representa el **frente** (donde se usa / abren puertas o cajones), no el fondo. Se validó con una mesita de 38 × 28: la raya siempre cae sobre un lado de 38 (el ancho) en las 4 orientaciones. Aun así generó confusión (en muchos planos una línea gruesa marca la parte de atrás), por eso se agregó la opción **Frente** (lado elegible o “sin marca”).
- **“¿Cuánto espacio queda entre un mueble y otro, o espacios vacíos?”:** se resolvió con distancias al vecino más cercano, tabla de separaciones, espacios libres y “¿cabe?”.
- **Escritorio en L:** pidió que al agregar el “escritorio en L” se **dibuje esa forma**. Un rectángulo ocuparía de más (la silla del hueco daría “se monta”), así que los muebles ahora pueden tener **partes** (un L = 2 rectángulos) y todas las revisiones, distancias y espacios libres usan las partes, no la caja.
- **Cuarto de su hija:** tiene **una división (pared interna)** que separa una de las paredes del cuarto → tipo de elemento `tabique`. Algunos de sus muebles no van en ese cuarto y uno está **duplicado** (misma medida externa, distinta distribución interna) → selector de muebles a traer con aviso de copias.

---

## 6. Línea de tiempo de lo construido (en orden)

1. Calculadora básica: piezas + tablas + optimizador + esquemas. Repo `calculo-muebles` creado y publicado.
2. Opción “Otro” (piezas a mano), notas “Lo que necesito” y **Diseñador visual** (arrastrar).
3. Profundidad del mueble; botones de borrar; tipos de pieza (techo, piso, costado, división, repisa, tubo para ropa).
4. **Piezas calculadas solas** desde el diseño; colores por tipo (los eligió ella); medidas dentro de cada pieza.
5. **Varios muebles** (pestañas) y casilla ✔ para elegir cuáles entran al cálculo; reacomodo automático mejorado (melamina: siempre gira).
6. Plantilla “Tabla o estante”; **Plano de armado** (PNG/PDF); **Revisar medidas** con corrección automática; plano y revisión **por pestaña**.
7. Tubo que atraviesa divisiones + **agujero dibujado**; **secciones contraíbles**.
8. **Pestaña Habitación**: muebles, giro, puertas, ventanas, alfombras, revisión, medidas para colocar, exportación.
9. Arreglos: ancho de página (choque de nombre de clase CSS); división montada sobre el piso; validación con espesor 1,6.
10. Habitación: **paredes una por una** (cuartos en L), **puertas sobre pared**, **división interna**, **elegir qué muebles de madera traer**, **modificar y guardar medidas** de los muebles predeterminados.
11. Documentación (`README`, `CONTEXTO`, `HANDOFF`).
12. Habitación: **frente** elegible por mueble (la raya negra confundía), **espacios entre muebles**, **espacios libres**, **“¿dónde cabe?”**, aviso de **pasos angostos**.
13. Cortes: **# de pieza del Plano de armado** también en el esquema de corte y en la lista de cortes.
14. Habitación: **mueble en L** (escritorio en L dibujado como L real; el hueco cuenta como espacio libre).
15. Esquema de corte con **letras negras, en negrita y sin sombra** (para imprimir).
16. Cortes: arreglo de piezas que salían “invertidas” (50×180 en vez de 180×50): se muestra siempre **largo × ancho como se escribió** y ↻ si va girada.
17. App **publicada** en Cloudflare Pages: **https://calculo-muebles.pages.dev** (verificado que corresponde a esta app).
18. **Vista 3D del mueble** (pedido tras ver otra app en un reel de Facebook donde el mueble se ve en 3D y se gira). WebGL propio, sin librerías.
19. **“Contame tu idea y la dibujo”**: describe el mueble con una frase y la app lo dibuja (con reglas en español, sin IA ni servidor; resumen de lo entendido y deshacer).
20. **Último mensaje de la sesión:** preguntó *por qué no se ven las puertas y por qué no hay gavetas/cajones*. Se le explicó el motivo y se le hicieron 3 preguntas (ver §8). **Quedó pendiente de su respuesta.**

---

## 7. Ideas que ella no pidió pero podrían servir (sin hacer)

- Que el campo “Espesor de las tablas” del mueble pregunte si se aplica a todas las tablas (como ya hace “Profundidad”).
- Que las plantillas (mesa, librero, gabinete) se carguen directamente en el diseñador.
- Vista de frente (alturas) en la habitación; giros libres; paredes no ortogonales.
- Puertas también en las divisiones internas.
- Sincronización en la nube (Cloudflare Workers KV, que ella ya paga) para usar la app desde varios dispositivos.

---

## 8. Lo último que se hizo y lo pendiente

**✅ HECHO (nov 2026): puertas visibles y cajones con correderas, más sub-pestañas en Cortes.**

Respuestas de Nancy: (1) puertas **delante con bisagras**; (2) cajones con **correderas metálicas**, holgura que ella escribió “1,3mm” y luego **aclaró que son 1,3 cm** por lado (editable en el panel, `diseno.holgura`), **fondo del mismo material**; (3) **ambas** cosas.
- **Puertas** (`diseno.puertas`): batientes por delante, cubren el frente; 2+ puertas → bisagras en los extremos; 1 → izquierda. Botón “Poner puertas” (1–6), tabla editable (ancho, alto, izq., arriba, bisagra). Código **P1, P2…** en lista de cortes y plano. Bisagras: 2 hasta 100 cm de alto, 3 hasta 150, 4 hasta 200, 5 más.
- **Cajones** (`diseno.cajones`): se agregan en un espacio entre divisiones, apilados desde el piso. 5 piezas del mismo espesor: frente (abertura − 0,4 × alto − 0,4), 2 lados (largo = corredera, alto = frente − 3,5), trasera y fondo (ancho de caja − 2 espesores; el fondo mide corredera − espesor). Ancho de caja = abertura − 2 × holgura. Código **C1, C2…**. Corredera por defecto: la más larga (de 5 en 5, máx. 60) que cabe en el fondo.
- **3D**: botones “Abrir / cerrar puertas” y “Abrir / cerrar cajones” (animados).
- **Revisión**: cajón que choca con tablas u otro cajón, muy angosto (<20), corredera más larga que el fondo útil; puertas que se montan, muy anchas (>60) o que tapan cajones (aviso).
- **Plano de armado**: tabla extra con P y C, medidas y posición. **Herrajes** (bisagras y correderas) se listan aparte.
- **Contame tu idea**: entiende “2 puertas”, “3 cajones”, “3 cajones a la derecha”; cómoda sin más datos = 3 cajones; mesa de noche = 1 cajón + 1 repisa; las puertas ya no son “piezas adicionales”.
- **Sub-pestañas en Cortes** (pedido de Nancy): 📝 Lo que necesito (notas + 1. Diseño del mueble) · ✏ Diseñador (con 3D) · 💡 Contame tu idea · 🧮 Piezas y resultado (piezas, tablas, calcular, resultado, revisión, plano, respaldo; la 4.ª la agregué yo para no dejar esas secciones sin lugar).

**Ajustes posteriores (pedidos de Nancy):**
- “Contraer todas / Expandir todas” actúa sobre la sub-pestaña visible y también cierra los bloques desplegables del Diseñador (Puertas y cajones, Lista de tablas).
- **Contame tu idea** muestra ahí mismo el dibujo de frente (`#ia-canvas`) y la Vista 3D (la sección 3D lleva `data-sub="diseno idea"`); ya no hace falta ir al Diseñador.
- **Piezas y resultado**: desplegable “Muebles que voy a hacer” (`#inc-det`) para elegir qué muebles entran al cálculo; es el mismo dato `incluir` de las casillas ✔ de las pestañas de muebles.

- **Corregir la idea** (pedido de Nancy): después de dibujar, el botón pasa a “🔁 Corregir y dibujar de nuevo” y reemplaza **el mismo mueble** (`estado.ideaUid`), sin crear otra pestaña. “Deshacer” vuelve a como estaba antes de ese dibujo; si el dibujo había creado un mueble nuevo, lo quita y avisa a qué mueble volvió (antes confundía porque cambiaba al mueble anterior sin explicar).

- **Muebles separados por origen** (pedido de Nancy): cada mueble tiene `origen` `'manual'` (Diseñador, lo dibuja ella) o `'idea'` (Contame tu idea, lo dibuja la app). El Diseñador solo muestra y edita los manuales; Contame tu idea solo los de idea (pestañas 💡, dibujo, 3D, “Corregir y dibujar de nuevo”, “Nueva idea”, “Pasar al Diseñador”, “Quitar esta idea”). Al cambiar de sub-pestaña se activa el último mueble del tipo correspondiente (`asegurarMueble`). Siempre existe al menos un mueble manual. El filtro “Muebles que voy a hacer” junta los dos tipos. Los muebles viejos de antes de este cambio quedaron como manuales (se pueden borrar con 🗑).
- Se corrigió un error de “Eliminar este mueble”: al borrar, el diseño borrado se copiaba sobre el mueble vecino (`quitarMueble`).

- **Cambiar el espesor de todas las tablas** (pedido de Nancy): botón “↔ Aplicar espesor a TODAS las tablas y recalcular” (y pregunta al cambiar el campo Espesor). Pega techo/piso/costados a los bordes, mantiene el centro de divisiones y repisas, recalcula largos con las correcciones automáticas de la revisión (a lo ancho se resta el espesor de cada costado/división) y reajusta cajones y puertas (`aplicarEspesorTodas`). Los tubos no cambian de diámetro. Corregido (nov 2026): las tablas pegadas arriba/izquierda se salían 0,1–0,3 cm al cambiar el espesor, y el tubo que terminaba dentro de una tabla no tenía corrección automática (ahora `revisarDiseno` le ofrece acortarlo).

- **Proyectos independientes** (pedido de Nancy): selector 📁 Proyecto arriba (nuevo, duplicar, renombrar, eliminar). Cada proyecto guarda TODO aparte (muebles, habitaciones, tablas que venden, notas). El primero ("Proyecto 1") usa la clave de siempre `calcMuebles_v1`; los demás `calcMuebles_v1_<id>`; la lista está en `calcMuebles_proyectos_v1`. Cambiar de proyecto guarda y recarga la página. Exportar/Importar trabaja sobre el proyecto activo.

- **Regla (zócalo)** (pedido de Nancy): pieza con solo ancho y alto (sin fondo) para tapar el hueco entre la parte de abajo del piso del mueble y el piso de la casa. `diseno.reglas=[{x,y,w,h,esp}]`, código **R1…**, botón “▭ Agregar regla (zócalo)” en el panel de puertas y cajones: toma sola el hueco bajo el piso y el ancho entre costados; si el piso está pegado abajo avisa que hay que subirlo. Sale en dibujo, 3D (a ras del frente), lista de cortes, plano y revisión (choques / fuera del mueble).

- **Deshacer / Rehacer** (pedido de Nancy): botones ↩ ↪ en el Diseñador y Ctrl+Z / Ctrl+Y. Historial por mueble en memoria (`historiales`, se pierde al cerrar o recargar la página), guarda el diseño completo y las piezas adicionales; hasta 60 pasos; varias teclas seguidas en un campo cuentan como un paso. No cubre eliminar un mueble entero ni cambios en Habitación.

- **Puertas de distintos tamaños** (pedido de Nancy): “Poner puertas” (1–6) crea puertas iguales y reemplaza las que haya; “➕ Agregar una puerta” suma una más sin tocar las demás (sin límite) y la tabla permite editar ancho, alto, Izq., Arriba y bisagra de cada una; ⧉ duplica una puerta.

- **Colores de puertas arriba/abajo** (pedido de Nancy): las puertas se comparan entre sí (`nombresPuertas`): las que tienen el centro más arriba son “Puerta (arriba)” (café claro `#e8c07d`) y las más abajo “Puerta (abajo)” (café más oscuro `#8b5a2b`); si todas están a la misma altura se llaman “Puerta” (un solo color). Se ve en el dibujo, el 3D, la leyenda, la lista de cortes y el plano.

- **Fondo (respaldo)** (pedido de Nancy): panel de atrás del closet con su propio espesor (más delgado, 0,3 cm por defecto) y su propia tabla en “Tablas que venden”. `diseno.fondos=[{x,y,w,h,esp}]`, código **F1…**, botón “▦ Agregar fondo (respaldo)”: cubre todo el mueble y agrega una tabla de ejemplo 244×122×0,3 si no hay de ese espesor. Cambiar el espesor general NO toca el fondo. Sale en dibujo, 3D (detrás), lista de cortes (tabla aparte por espesor), plano y revisión.

- **Contraer los dibujos del Resultado** (pedido de Nancy): los esquemas de corte van en un bloque desplegable con botones “Contraer todos los dibujos / Expandir todos”, y cada tabla se puede contraer sola tocando su título. Al imprimir todo se abre solo (`beforeprint`) y después vuelve a como estaba.

**Otras pendientes menores:** ver `HANDOFF.md` §9 (ideas) y la pregunta antigua: *¿la división del cuarto de su hija necesita una abertura o puerta?* (hoy las puertas solo van en las paredes del contorno).
