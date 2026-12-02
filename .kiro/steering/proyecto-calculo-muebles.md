# Calculadora de Cortes para Muebles + Habitación (Nancy)

**Leer primero al retomar este proyecto:** `HANDOFF.md` (sección 0), `CONTEXTO.md` (sección 8 = lo último que se habló) y `README.md`.

- Repo `Nancyms1012/calculo-muebles`, rama `main`, sitio estático (index.html, styles.css, app.js), sin build. Publicada en **https://calculo-muebles.pages.dev** (Cloudflare Pages, preset None, output `/`). Deploy = `git push` a `main`.
- Datos en `localStorage` (`calcMuebles_v1`, `calcMuebles_ui`) y respaldo `.json`.
- Usuaria: Nancy. Español con voseo, centímetros, melamina (el cálculo siempre gira piezas). No puede instalar software. Tras cada publicación debe recargar con **Ctrl+Shift+R**.
- Los **colores de las piezas los eligió ella** (techo `#6699FF`, piso morado, verticales `#FF0DFF`, repisa `#66FFFF`, tubo gris): no cambiarlos.
- Pestañas: 🪵 Cortes (diseñador, piezas, tablas, resultado, revisar medidas, plano de armado, vista 3D, “Contame tu idea”) y 🏠 Habitación.

## Trampas
- No usar la clase CSS `.vista` (choca con `#vista-mueble`); usar `.pagina`.
- Todo campo nuevo del estado va en `porDefecto()` **y** en `migrar()`.
- Un SVG que se exporta a PNG lleva estilos en línea (no clases CSS).
- En el sandbox: `bash -lc 'node --check app.js'`; la lógica pura se prueba en Node con `require('./app.js')` y la interfaz con jsdom; los dibujos/WebGL en el navegador de Playwright con `page.setContent(html)` (no abre `file:` ni `localhost`).

## Estado reciente
Puertas (delante, bisagras) y cajones (correderas metálicas de 1,3 cm por lado, fondo igual) ya están hechos, con códigos P1/C1, 3D abrible, revisión y plano. Cortes tiene 4 sub-pestañas (Lo que necesito · Diseñador · Contame tu idea · Piezas y resultado). Detalle en `CONTEXTO.md` §8 y `HANDOFF.md` §4.5.
