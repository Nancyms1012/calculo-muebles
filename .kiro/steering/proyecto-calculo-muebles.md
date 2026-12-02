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

## Pendiente (última conversación)
Nancy preguntó por qué no se ven las **puertas** ni hay **cajones/gavetas**. Ya decidió que las puertas van **delante con bisagras**. Faltan sus respuestas sobre cajones (correderas, material del fondo) y confirmar por cuál empezar (lo natural: puertas). Plan técnico en `HANDOFF.md` §9.
