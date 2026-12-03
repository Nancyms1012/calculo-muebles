'use strict';
/* ====== LÓGICA (sin DOM, testeable) ====== */

const EPS = 1e-6;

// Empaca piezas (cada una {nombre,w,h}) en tablas W x H con cortes guillotina.
function empacar(piezas, W, H, kerf, rotar, orden, heur) {
  const lista = piezas.slice().sort(orden);
  const bins = [];
  for (const p of lista) {
    // Buscar el mejor hueco en CUALQUIER tabla ya abierta (así se rellenan sobrantes de tablas previas).
    let mejor = null;
    for (let b = 0; b < bins.length; b++) {
      const c = mejorEspacio(bins[b], b, p, kerf, rotar, heur);
      if (c && (!mejor || c.score < mejor.score - EPS)) mejor = c;
    }
    if (!mejor) {
      bins.push({ libres: [{ x: 0, y: 0, w: W + kerf, h: H + kerf }], piezas: [] });
      mejor = mejorEspacio(bins[bins.length - 1], bins.length - 1, p, kerf, rotar, heur);
      if (!mejor) return null;
    }
    colocar(bins[mejor.bin], mejor, p, kerf);
  }
  return bins;
}

// heur: cómo puntuar un hueco (menor = mejor). bss=lado corto, bls=lado largo, baf=área sobrante.
function mejorEspacio(bin, b, p, kerf, rotar, heur) {
  let mejor = null;
  const orient = [[p.w, p.h, false]];
  if (rotar && Math.abs(p.w - p.h) > EPS) orient.push([p.h, p.w, true]);
  bin.libres.forEach((f, idx) => {
    for (const [w, h, rot] of orient) {
      const pw = w + kerf, ph = h + kerf;
      if (pw <= f.w + EPS && ph <= f.h + EPS) {
        const dw = f.w - pw, dh = f.h - ph;
        let score;
        if (heur === 'bls') score = Math.max(dw, dh);
        else if (heur === 'baf') score = f.w * f.h - pw * ph;
        else score = Math.min(dw, dh); // 'bss'
        if (!mejor || score < mejor.score - EPS) mejor = { bin: b, idx, rot, score, w, h };
      }
    }
  });
  return mejor;
}

function colocar(bin, m, p, kerf) {
  const f = bin.libres[m.idx];
  const pw = m.w + kerf, ph = m.h + kerf;
  bin.piezas.push({ nombre: p.nombre, m: p.m, n: p.n, lw: p.w, lh: p.h, x: f.x, y: f.y, w: m.w, h: m.h, rot: m.rot });
  bin.libres.splice(m.idx, 1);
  const rw = f.w - pw, rh = f.h - ph;
  let r1, r2;
  if (rw < rh) { // corte horizontal largo
    r1 = { x: f.x + pw, y: f.y, w: rw, h: ph };
    r2 = { x: f.x, y: f.y + ph, w: f.w, h: rh };
  } else {
    r1 = { x: f.x + pw, y: f.y, w: rw, h: f.h };
    r2 = { x: f.x, y: f.y + ph, w: pw, h: rh };
  }
  if (r1.w > EPS && r1.h > EPS) bin.libres.push(r1);
  if (r2.w > EPS && r2.h > EPS) bin.libres.push(r2);
}

// Piezas más anchas que la tabla se arman uniendo tiras (encolado).
function expandirTiras(lista, L, A, rotar) {
  const out = [];
  for (const p of lista) {
    const cabeAsi = p.w <= L + EPS && p.h <= A + EPS;
    const cabeGirada = rotar && p.h <= L + EPS && p.w <= A + EPS;
    if (cabeAsi || cabeGirada || p.w > L + EPS) { out.push(p); continue; }
    const n = Math.ceil(p.h / A - EPS);
    const h = Math.round((p.h / n) * 100) / 100;
    for (let i = 1; i <= n; i++) out.push({ nombre: `${p.nombre} (tira ${i}/${n})`, w: p.w, h, tira: true, m: p.m, n: p.n });
  }
  return out;
}

const ORDENES = [
  (a, b) => b.w * b.h - a.w * a.h,                 // área desc
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h), // lado largo desc
  (a, b) => b.h - a.h || b.w - a.w,                // alto desc
  (a, b) => b.w - a.w || b.h - a.h,                // largo desc
  (a, b) => (b.w + b.h) - (a.w + a.h),             // perímetro desc
  (a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h), // lado corto desc
];
const HEUR = ['bss', 'bls', 'baf'];

function optimizar(piezas, W, H, kerf, rotar) {
  // piezas: [{nombre,w,h}] ya expandidas. W = largo tabla, H = ancho tabla.
  const orientadas = piezas.map(p => ({ ...p }));
  let mejor = null;
  for (const orden of ORDENES) {
    for (const heur of HEUR) {
      const r = empacar(orientadas, W, H, kerf, rotar, orden, heur);
      if (!r) continue;
      const usada = r.reduce((s, b) => s + b.piezas.reduce((t, q) => t + q.w * q.h, 0), 0);
      const area = usada;
      // Preferir menos tablas; a igualdad, concentrar el desperdicio (menos área usada en la última tabla).
      const ult = r.length ? r[r.length - 1].piezas.reduce((t, q) => t + q.w * q.h, 0) : 0;
      const cand = { bins: r, area, n: r.length, ult };
      if (!mejor || cand.n < mejor.n - EPS || (Math.abs(cand.n - mejor.n) < EPS && cand.ult < mejor.ult - EPS)) mejor = cand;
    }
  }
  return mejor;
}

// Retazos aprovechables (sobrantes) de una tabla ya empacada, recortados a los bordes de la tabla.
function retazosDe(bin, L, A, kerf, minimo) {
  const out = [];
  for (const f of bin.libres) {
    const w = Math.min(f.w, L - f.x), h = Math.min(f.h, A - f.y);
    if (w >= minimo - EPS && h >= minimo - EPS) out.push({ x: f.x, y: f.y, w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 });
  }
  return out;
}

// Calcula el plan completo. Devuelve {grupos, errores, totalTablas, costoTotal}
function calcularPlan(piezas, stock, kerf, rotar, unir) {
  const errores = [];
  const grupos = [];
  const porEspesor = new Map();
  for (const p of piezas) {
    if (!(p.largo > 0 && p.ancho > 0 && p.cant > 0)) continue;
    const k = +p.espesor;
    if (!porEspesor.has(k)) porEspesor.set(k, []);
    for (let i = 0; i < p.cant; i++) {
      porEspesor.get(k).push({ nombre: p.nombre || 'Pieza', w: +p.largo, h: +p.ancho, m: p.m, n: p.nums ? p.nums[i] : undefined });
    }
  }
  for (const [esp, lista] of porEspesor) {
    const opciones = stock.filter(s => Math.abs(+s.espesor - esp) < EPS && s.largo > 0 && s.ancho > 0);
    if (!opciones.length) {
      errores.push(`Hay piezas de ${esp} cm de espesor, pero en la sección 3 no hay tablas de ${esp} cm. Agregá una tabla de ese espesor (o cambiá el espesor de las piezas).`);
      continue;
    }
    let elegida = null;
    for (const s of opciones) {
      const exp = unir ? expandirTiras(lista, +s.largo, +s.ancho, rotar) : lista;
      const res = optimizar(exp, +s.largo, +s.ancho, kerf, rotar);
      if (!res) continue;
      const n = res.bins.length;
      const costo = (+s.precio || 0) * n;
      const cand = { stock: s, res, n, costo, tiras: unir ? exp.filter(p => p.tira).length : 0 };
      const tienePrecio = +s.precio > 0;
      if (!elegida) elegida = cand;
      else if (tienePrecio && elegida.costo > 0 ? costo < elegida.costo : n < elegida.n) elegida = cand;
    }
    if (!elegida) {
      // Detectar piezas que no caben
      const s = opciones[0];
      const malas = lista.filter(p => !(p.w <= s.largo && p.h <= s.ancho) && !(rotar && p.h <= s.largo && p.w <= s.ancho));
      const nombres = [...new Set(malas.map(p => `${p.nombre} (${p.w}×${p.h})`))].join(', ');
      errores.push(`Hay piezas de ${esp} cm que no caben en ninguna tabla disponible: ${nombres || 'revisá medidas'}. Considerá activar “permitir girar” o unir tablas.`);
      continue;
    }
    const areaPiezas = elegida.res.area;
    const areaTablas = elegida.n * elegida.stock.largo * elegida.stock.ancho;
    grupos.push({
      espesor: esp,
      stock: elegida.stock,
      tablas: elegida.res.bins,
      n: elegida.n,
      costo: elegida.costo,
      desperdicio: 1 - areaPiezas / areaTablas,
      tiras: elegida.tiras,
    });
  }
  return {
    grupos, errores,
    totalTablas: grupos.reduce((s, g) => s + g.n, 0),
    costoTotal: grupos.reduce((s, g) => s + g.costo, 0),
  };
}

function piezasDesdeDiseno(el, numPorId) {
  const m = new Map();
  for (const e of el) {
    if (e.tubo) continue;
    const p = { nombre: e.nombre || 'Pieza', largo: r(e.largo), ancho: r(e.prof), espesor: r(e.esp), cant: 1 };
    const k = [p.nombre, p.largo, p.ancho, p.espesor].join('|');
    const n = numPorId ? numPorId.get(e.id) : undefined;
    if (m.has(k)) { const q = m.get(k); q.cant++; if (n !== undefined) q.nums.push(n); }
    else { p.nums = n !== undefined ? [n] : []; m.set(k, p); }
  }
  return [...m.values()];
}
// Número de cada pieza del diseño: es EL MISMO que muestra el plano de armado (id -> n).
function numerosDeDiseno(d) {
  const mp = new Map();
  if (d && d.el && d.el.length) calcularPlano(d).el.forEach(e => mp.set(e.id, e.n));
  return mp;
}

// Tubos para ropa: no se cortan de tabla, se listan aparte.
function materialesDesdeDiseno(el) {
  const m = new Map();
  for (const e of el) {
    if (!e.tubo) continue;
    const k = r(e.largo) + '|' + r(e.esp);
    if (m.has(k)) m.get(k).cant++; else m.set(k, { nombre: e.nombre || 'Tubo para ropa', largo: r(e.largo), diametro: r(e.esp), cant: 1 });
  }
  return [...m.values()];
}

/* ====== PLANTILLAS ====== */
const PLANTILLAS = {
  mesa: {
    nombre: 'Mesa / Escritorio',
    campos: [['largo', 'Largo total', 140], ['ancho', 'Ancho total', 70], ['alto', 'Alto total', 75],
      ['eTop', 'Espesor tablero', 3], ['ePata', 'Grosor patas (cuadradas)', 7], ['aTrav', 'Ancho travesaños', 8], ['eTrav', 'Espesor travesaños', 2.5]],
    piezas: v => [
      { nombre: 'Tablero', largo: v.largo, ancho: v.ancho, espesor: v.eTop, cant: 1 },
      { nombre: 'Pata', largo: r(v.alto - v.eTop), ancho: v.ePata, espesor: v.ePata, cant: 4 },
      { nombre: 'Travesaño largo', largo: r(v.largo - 2 * v.ePata - 4), ancho: v.aTrav, espesor: v.eTrav, cant: 2 },
      { nombre: 'Travesaño corto', largo: r(v.ancho - 2 * v.ePata - 4), ancho: v.aTrav, espesor: v.eTrav, cant: 2 },
    ],
    dibujo: v => dibujoMesa(v),
  },
  banco: {
    nombre: 'Banco',
    campos: [['largo', 'Largo', 100], ['ancho', 'Ancho', 30], ['alto', 'Alto', 45],
      ['eTop', 'Espesor asiento', 3], ['ePata', 'Grosor patas', 5], ['aTrav', 'Ancho travesaños', 7], ['eTrav', 'Espesor travesaños', 2.5]],
    piezas: v => PLANTILLAS.mesa.piezas(v).map(p => p.nombre === 'Tablero' ? { ...p, nombre: 'Asiento' } : p),
    dibujo: v => dibujoMesa(v),
  },
  librero: {
    nombre: 'Librero / Estante',
    campos: [['ancho', 'Ancho total', 80], ['alto', 'Alto total', 180], ['fondo', 'Fondo', 30],
      ['esp', 'Espesor de tablas', 2], ['repisas', 'Repisas intermedias', 4]],
    piezas: v => [
      { nombre: 'Lateral', largo: v.alto, ancho: v.fondo, espesor: v.esp, cant: 2 },
      { nombre: 'Tapa', largo: r(v.ancho - 2 * v.esp), ancho: v.fondo, espesor: v.esp, cant: 1 },
      { nombre: 'Base', largo: r(v.ancho - 2 * v.esp), ancho: v.fondo, espesor: v.esp, cant: 1 },
      { nombre: 'Repisa', largo: r(v.ancho - 2 * v.esp), ancho: v.fondo, espesor: v.esp, cant: v.repisas },
    ],
    dibujo: v => dibujoCaja(v, v.repisas, false),
  },
  gabinete: {
    nombre: 'Gabinete con puertas',
    campos: [['ancho', 'Ancho total', 80], ['alto', 'Alto total', 90], ['fondo', 'Fondo', 40],
      ['esp', 'Espesor de tablas', 1.8], ['repisas', 'Repisas intermedias', 1]],
    piezas: v => [
      { nombre: 'Lateral', largo: v.alto, ancho: v.fondo, espesor: v.esp, cant: 2 },
      { nombre: 'Tapa', largo: r(v.ancho - 2 * v.esp), ancho: v.fondo, espesor: v.esp, cant: 1 },
      { nombre: 'Base', largo: r(v.ancho - 2 * v.esp), ancho: v.fondo, espesor: v.esp, cant: 1 },
      { nombre: 'Repisa', largo: r(v.ancho - 2 * v.esp), ancho: r(v.fondo - 1), espesor: v.esp, cant: v.repisas },
      { nombre: 'Puerta', largo: v.alto, ancho: r(v.ancho / 2 - 0.2), espesor: v.esp, cant: 2 },
    ],
    dibujo: v => dibujoCaja(v, v.repisas, true),
  },
  tabla: {
    nombre: 'Tabla o estante',
    campos: [['largo', 'Largo', 100], ['ancho', 'Ancho (fondo)', 30], ['esp', 'Espesor', 1.8], ['cant', 'Cantidad', 1]],
    piezas: v => [{ nombre: 'Tabla o estante', largo: v.largo, ancho: v.ancho, espesor: v.esp, cant: Math.max(1, Math.round(v.cant) || 1) }],
    dibujo: v => dibujoTabla(v),
  },
  otro: {
    nombre: 'Otro (digitar mis propias piezas)',
    campos: [],
    piezas: () => [],
    dibujo: () => '<text x="150" y="95" text-anchor="middle" font-size="13" fill="#6d5f52">Diseño personalizado</text><text x="150" y="115" text-anchor="middle" font-size="11" fill="#6d5f52">Agregá tus piezas en la sección 2</text>',
  },
};

// Color por tipo de pieza, para identificarlas fácil.
const COLORES = [
  ['Techo / superior', /techo|superior|tapa/, '#6699FF'],
  ['Piso / inferior', /piso|inferior|base/, '#a77be0'],
  ['Vertical (costado / división)', /costado|lateral|divisi|vertical/, '#FF0DFF'],
  ['Repisa', /repisa|estante/, '#66FFFF'],
  ['Tubo para ropa', /tubo/, '#a9b2ba'],
  ['Puerta de arriba', /puerta.*arriba/, '#e8c07d'],
  ['Puerta de abajo', /puerta.*abajo/, '#8b5a2b'],
  ['Puerta', /puerta/, '#e8c07d'],
  ['Cajón', /cajon/, '#7fd1a8'],
  ['Fondo (respaldo)', /respaldo/, '#cdb891'],
  ['Regla (zócalo)', /regla|zocalo/, '#d9a066'],
];
const COLORES_OTROS = ['#e6c84a', '#4fc3c9', '#c98f6b', '#b5d65a', '#e58fd1', '#8aa0e8'];
function colorDe(nombre) {
  const n = String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [, re, c] of COLORES) if (re.test(n)) return c;
  let h = 0;
  for (const ch of n.replace(/\s*\(tira.*$/, '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORES_OTROS[h % COLORES_OTROS.length];
}
function leyendaHTML(nombres) {
  const vistos = new Map();
  for (const n of nombres) { const base = String(n).replace(/\s*\(tira.*$/, ''); if (!vistos.has(base)) vistos.set(base, colorDe(base)); }
  return '<div class="leyenda">' + [...vistos].map(([n, c]) => `<span><i style="background:${c}"></i>${String(n).replace(/[&<>]/g, '')}</span>`).join('') + '</div>';
}

function r(n) { return Math.round(n * 100) / 100; }

function dibujoMesa(v) {
  const W = 300, Hh = 200, pad = 20;
  const esc = Math.min((W - 2 * pad) / v.largo, (Hh - 2 * pad - 14) / v.alto);
  const w = v.largo * esc, h = v.alto * esc, x0 = (W - w) / 2, y0 = pad;
  const et = Math.max(v.eTop * esc, 3), ep = Math.max(v.ePata * esc, 3);
  const at = v.aTrav * esc;
  return `
  <rect x="${x0}" y="${y0}" width="${w}" height="${et}" fill="#c89a63" stroke="#6b4423"/>
  <rect x="${x0 + ep}" y="${y0 + et}" width="${w - 2 * ep}" height="${at}" fill="#d9b585" stroke="#6b4423"/>
  <rect x="${x0}" y="${y0 + et}" width="${ep}" height="${h - et}" fill="#b07d45" stroke="#6b4423"/>
  <rect x="${x0 + w - ep}" y="${y0 + et}" width="${ep}" height="${h - et}" fill="#b07d45" stroke="#6b4423"/>
  <text x="${W / 2}" y="${y0 + h + 14}" text-anchor="middle" font-size="11">${v.largo} × ${v.alto} cm (fondo ${v.ancho})</text>`;
}

function dibujoTabla(v) {
  const W = 300, Hh = 200, pad = 30;
  const esc = Math.min((W - 2 * pad) / Math.max(v.largo, 1), (Hh - 2 * pad) / Math.max(v.ancho, 1));
  const w = v.largo * esc, h = v.ancho * esc, x0 = (W - w) / 2, y0 = (Hh - h) / 2 - 8;
  return `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#66FFFF" stroke="#333"/>
  <text x="${W / 2}" y="${y0 + h / 2}" text-anchor="middle" dominant-baseline="middle" font-size="12">${v.largo} × ${v.ancho} × ${v.esp} cm${(v.cant || 1) > 1 ? ' (x' + v.cant + ')' : ''}</text>
  <text x="${W / 2}" y="${y0 + h + 16}" text-anchor="middle" font-size="11">largo ${v.largo} cm</text>
  <text transform="translate(${x0 - 8},${y0 + h / 2}) rotate(-90)" text-anchor="middle" font-size="11">ancho ${v.ancho} cm</text>`;
}

function dibujoCaja(v, repisas, puertas) {
  const W = 300, Hh = 200, pad = 16;
  const esc = Math.min((W - 2 * pad) / v.ancho, (Hh - 2 * pad - 14) / v.alto);
  const w = v.ancho * esc, h = v.alto * esc, x0 = (W - w) / 2, y0 = pad;
  const e = Math.max(v.esp * esc, 2.5);
  let s = `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#f3e6d2" stroke="#6b4423"/>
  <rect x="${x0}" y="${y0}" width="${e}" height="${h}" fill="#b07d45"/>
  <rect x="${x0 + w - e}" y="${y0}" width="${e}" height="${h}" fill="#b07d45"/>
  <rect x="${x0}" y="${y0}" width="${w}" height="${e}" fill="#b07d45"/>
  <rect x="${x0}" y="${y0 + h - e}" width="${w}" height="${e}" fill="#b07d45"/>`;
  const n = +repisas || 0;
  for (let i = 1; i <= n; i++) {
    const y = y0 + (h * i) / (n + 1) - e / 2;
    s += `<rect x="${x0}" y="${y}" width="${w}" height="${e}" fill="#b07d45"/>`;
  }
  if (puertas) {
    s += `<rect x="${x0 + 1}" y="${y0 + 1}" width="${w / 2 - 1.5}" height="${h - 2}" fill="#c89a63aa" stroke="#6b4423"/>
    <rect x="${x0 + w / 2 + 0.5}" y="${y0 + 1}" width="${w / 2 - 1.5}" height="${h - 2}" fill="#c89a63aa" stroke="#6b4423"/>`;
  }
  s += `<text x="${W / 2}" y="${y0 + h + 14}" text-anchor="middle" font-size="11">${v.ancho} × ${v.alto} cm (fondo ${v.fondo})</text>`;
  return s;
}

/* ====== PLANO DE ARMADO ====== */
function fN(n) { return (Math.round(n * 10) / 10).toString().replace('.', ','); }
function escH(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// Tablas verticales que un tubo atraviesa por el medio (el tubo pasa por un agujero en ellas).
function pasaPor(t, vs, A) {
  if (t.x < -0.05 || t.x2 > A + 0.05) return []; // fuera del mueble: no tiene sentido hablar de agujeros
  return vs.filter(v => v.x > t.x + 0.05 && v.x2 < t.x2 - 0.05 && Math.min(v.y2, t.y2) - Math.max(v.y, t.y) > 0.05);
}

// Convierte un diseño en medidas de armado. Coordenadas del diseño: x desde la izquierda, y desde ARRIBA.
function calcularPlano(d) {
  const A = +d.ancho, Hh = +d.alto;
  const el = d.el.map(e => {
    const horiz = e.orient !== 'V';
    const w = horiz ? +e.largo : +e.esp, h = horiz ? +e.esp : +e.largo;
    return Object.assign({}, e, { w, h, x2: e.x + w, y2: e.y + h });
  });
  const hs = el.filter(e => e.orient !== 'V' && !e.tubo).sort((a, b) => a.y - b.y || a.x - b.x);
  const vs = el.filter(e => e.orient === 'V').sort((a, b) => a.x - b.x || a.y - b.y);
  const ts = el.filter(e => e.tubo).sort((a, b) => a.y - b.y);
  const orden = hs.concat(vs, ts);
  orden.forEach((e, i) => { e.n = i + 1; });

  // Espacio libre (alto) entre una tabla horizontal y la siguiente que tiene debajo
  const luces = [];
  for (const a of hs) {
    let sig = null;
    for (const b of hs) {
      if (b === a || b.y < a.y2 - 0.01) continue;
      if (Math.min(a.x2, b.x2) - Math.max(a.x, b.x) <= 0.01) continue;
      if (!sig || b.y < sig.y) sig = b;
    }
    if (sig && sig.y - a.y2 > 0.05) luces.push({ y1: a.y2, y2: sig.y, luz: r(sig.y - a.y2), de: a, a: sig });
  }
  // Espacio libre (ancho) entre tablas verticales
  const anchosLibres = [];
  for (let i = 0; i < vs.length - 1; i++) {
    const a = vs[i], b = vs[i + 1];
    if (Math.min(a.y2, b.y2) - Math.max(a.y, b.y) > 0.01 && b.x - a.x2 > 0.05)
      anchosLibres.push({ luz: r(b.x - a.x2), de: a, a: b });
  }
  // Piezas que se superponen (no calzarían al armar)
  const choques = [];
  const duras = el.filter(e => !e.tubo);
  for (let i = 0; i < duras.length; i++) for (let j = i + 1; j < duras.length; j++) {
    const a = duras[i], b = duras[j];
    const ox = Math.min(a.x2, b.x2) - Math.max(a.x, b.x), oy = Math.min(a.y2, b.y2) - Math.max(a.y, b.y);
    if (ox > 0.05 && oy > 0.05) choques.push({ a, b, ox: r(ox), oy: r(oy) });
  }

  const idsChoque = new Set();
  choques.forEach(c => { idsChoque.add(c.a.n); idsChoque.add(c.b.n); });

  const filas = orden.map(e => {
    let medidas, pos;
    if (e.tubo) {
      const cy = e.y + e.h / 2;
      medidas = `${fN(e.largo)} cm de largo · Ø ${fN(e.esp)}`;
      pos = `Centro del tubo a ${fN(Hh - cy)} cm del piso. Desde la izquierda: ${fN(e.x)} cm (hasta ${fN(e.x2)} cm).`;
      pasaPor(e, vs, A).forEach(v => {
        pos += ` Atraviesa ${v.n}. ${v.nombre}: hacerle un agujero de Ø ${fN(e.esp)} cm (un poco más grande para que pase), con el centro a ${fN(Hh - cy)} cm del piso (${fN(cy - v.y)} cm desde el borde superior de esa pieza).`;
      });
    } else if (e.orient === 'V') {
      medidas = `${fN(e.largo)} × ${fN(e.prof)} × ${fN(e.esp)}`;
      pos = `Borde izquierdo a ${fN(e.x)} cm del lado izquierdo (borde derecho a ${fN(e.x2)} cm; ${fN(A - e.x2)} cm del lado derecho). Va desde ${fN(Hh - e.y2)} hasta ${fN(Hh - e.y)} cm de altura.`;
    } else {
      medidas = `${fN(e.largo)} × ${fN(e.prof)} × ${fN(e.esp)}`;
      pos = `Cara superior a ${fN(Hh - e.y)} cm del piso (cara inferior a ${fN(Hh - e.y2)} cm). Desde la izquierda: ${fN(e.x)} cm (hasta ${fN(e.x2)} cm; ${fN(A - e.x2)} cm del lado derecho).`;
    }
    return { n: e.n, nombre: e.nombre, medidas, pos, tubo: !!e.tubo, choque: idsChoque.has(e.n) };
  });
  choques.forEach(c => { c.sugerencia = sugerirArreglo(c); });
  return { A, Hh, prof: +d.prof, el: orden, hs, vs, ts, luces, anchosLibres, choques, filas, idsChoque };
}

// Qué hacer para que dos piezas superpuestas calcen.
function sugerirArreglo(c) {
  const a = c.a, b = c.b;
  const h = a.orient !== 'V' ? a : (b.orient !== 'V' ? b : null);
  const v = a.orient === 'V' ? a : (b.orient === 'V' ? b : null);
  const nom = e => `${e.n}. ${e.nombre}`;
  if (h && v && h !== v) {
    if (v.x > h.x + 0.05 && v.x2 < h.x2 - 0.05) {
      const arriba = v.y < h.y - 0.05, abajo = v.y2 > h.y2 + 0.05;
      if (arriba && !abajo) { // la vertical viene de arriba y entra en la horizontal: debe quedar apoyada encima
        return `${nom(v)} se mete ${fN(r(v.y2 - h.y))} cm dentro de ${nom(h)}. Para dejarla montada sobre ${nom(h)}, acortala a ${fN(r(h.y - v.y))} cm de alto (que termine justo donde empieza ${nom(h)}). Otra opción: cortar ${nom(h)} en dos piezas.`;
      }
      if (abajo && !arriba) { // la vertical viene de abajo y entra en la horizontal: queda pegada debajo
        return `${nom(v)} se mete ${fN(r(h.y2 - v.y))} cm dentro de ${nom(h)}. Para dejarla pegada debajo de ${nom(h)}, acortala a ${fN(r(v.y2 - h.y2))} cm de alto (que empiece justo donde termina ${nom(h)}). Otra opción: cortar ${nom(h)} en dos piezas.`;
      }
      const izq = r(v.x - h.x), der = r(h.x2 - v.x2);
      return `La pieza ${nom(h)} atraviesa a ${nom(v)}. Cortala en DOS piezas: una de ${fN(izq)} cm (a la izquierda) y otra de ${fN(der)} cm (a la derecha), o quitá una de las dos.`;
    }
    if (v.x <= h.x + 0.05) {
      return `La pieza ${nom(v)} choca con el extremo de ${nom(h)}. Acortá ${nom(h)} a ${fN(r(h.x2 - v.x2))} cm y empezala a ${fN(v.x2)} cm desde la izquierda.`;
    }
    return `La pieza ${nom(v)} choca con el extremo de ${nom(h)}. Acortá ${nom(h)} a ${fN(r(v.x - h.x))} cm.`;
  }
  if (h && !v) {
    const alto = Math.min(a.y2, b.y2) - Math.max(a.y, b.y);
    return `${nom(a)} y ${nom(b)} están en el mismo lugar (se montan ${fN(r(alto))} cm de alto). Mové una más arriba o más abajo, o borrá la que sobre.`;
  }
  return `${nom(a)} y ${nom(b)} se montan. Separalas o acortá una de las dos.`;
}

// Arreglo automático cuando una horizontal choca con el EXTREMO de una vertical (acortarla).
function fixExtremo(c) {
  const a = c.a, b = c.b, E = 0.05;
  const h = a.orient !== 'V' ? a : (b.orient !== 'V' ? b : null);
  const v = a.orient === 'V' ? a : (b.orient === 'V' ? b : null);
  if (!h || !v || h === v) return null;
  if (v.x > h.x + E && v.x2 < h.x2 - E) {
    const arriba = v.y < h.y - E, abajo = v.y2 > h.y2 + E;
    if (arriba && !abajo) { const largo = r(h.y - v.y); return largo > 0 ? { id: v.id, largo } : null; }          // queda montada sobre h
    if (abajo && !arriba) { const largo = r(v.y2 - h.y2); return largo > 0 ? { id: v.id, y: h.y2, largo } : null; } // queda pegada debajo de h
    return null; // la atraviesa por completo: hay que partir la horizontal
  }
  if (v.x <= h.x + E) {
    const largo = r(h.x2 - v.x2);
    return largo > 0 ? { id: h.id, x: v.x2, largo } : null;
  }
  const largo = r(v.x - h.x);
  return largo > 0 ? { id: h.id, largo } : null;
}

// Dibujo SVG autónomo (estilos en línea, para poder exportarlo a PNG).
function svgPlano(pl, colorFn, titulo) {
  const { A, Hh, el, hs, vs, ts, luces } = pl;
  const s = Math.min(520 / A, 480 / Hh);
  const W = A * s, H = Hh * s;
  const carriles = [];
  luces.slice().sort((a, b) => a.y1 - b.y1).forEach(l => {
    let c = carriles.findIndex(fin => fin <= l.y1 + 0.01);
    if (c < 0) { c = carriles.length; carriles.push(0); }
    carriles[c] = l.y2; l.carril = c;
  });
  const ML = 110, MT = 76, MR = 40 + Math.max(1, carriles.length) * 18, MB = 78;
  const ox = ML, oy = MT, X = x => ox + x * s, Y = y => oy + y * s;
  const tw = Math.max(Math.round(ML + W + MR), 480), th = Math.round(MT + H + MB);
  const F = 'font-family="Arial, sans-serif"';
  let g = `<rect x="0" y="0" width="${tw}" height="${th}" fill="#fff"/>`;
  g += `<text x="12" y="20" font-size="14" font-weight="bold" ${F}>${escH(titulo)}</text>`;
  g += `<text x="12" y="36" font-size="10" fill="#555" ${F}>Medidas en cm. Alturas desde el piso hasta la cara superior de cada tabla.</text>`;

  // ancho total (arriba)
  const ya = oy - 14;
  g += `<line x1="${X(0)}" y1="${ya}" x2="${X(A)}" y2="${ya}" stroke="#222"/><line x1="${X(0)}" y1="${ya - 4}" x2="${X(0)}" y2="${ya + 4}" stroke="#222"/><line x1="${X(A)}" y1="${ya - 4}" x2="${X(A)}" y2="${ya + 4}" stroke="#222"/>`;
  g += `<text x="${X(A / 2)}" y="${ya - 7}" text-anchor="middle" font-size="11" font-weight="bold" ${F}>ancho ${fN(A)} cm · fondo ${fN(pl.prof)} cm</text>`;

  // recuadro del mueble
  g += `<rect x="${X(0)}" y="${Y(0)}" width="${W}" height="${H}" fill="#fff" stroke="#999" stroke-dasharray="4 3"/>`;

  // marcas de altura (izquierda)
  const marcas = [];
  hs.forEach(h => marcas.push({ y: h.y, t: fN(Hh - h.y) }));
  ts.forEach(t => { const cy = t.y + t.h / 2; marcas.push({ y: cy, t: 'Ø ' + fN(Hh - cy), tubo: true }); });
  marcas.sort((a, b) => a.y - b.y);
  const uniq = marcas.filter((m, i, arr) => i === 0 || !(Math.abs(m.y - arr[i - 1].y) < 0.01 && m.t === arr[i - 1].t));
  uniq.push({ y: Hh, t: 'piso = 0', piso: true });
  let ultimo = -1e9;
  uniq.forEach(m => { m.py = Y(m.y); m.ly = Math.max(m.py, ultimo + 13); ultimo = m.ly; });
  uniq.forEach(m => {
    if (!m.piso) g += `<line x1="${ox - 8}" y1="${m.py}" x2="${ox + W}" y2="${m.py}" stroke="${m.tubo ? '#4a6' : '#bbb'}" stroke-dasharray="2 3"/>`;
    g += `<line x1="${ox - 8}" y1="${m.py}" x2="${ox - 14}" y2="${m.ly}" stroke="#222"/>`;
    g += `<text x="${ox - 17}" y="${m.ly + 4}" text-anchor="end" font-size="11" font-weight="bold" ${m.tubo ? 'fill="#2a6a3a"' : ''} ${F}>${escH(m.t)}</text>`;
  });
  g += `<text transform="translate(14,${oy + H / 2}) rotate(-90)" text-anchor="middle" font-size="10" fill="#555" ${F}>ALTURA DESDE EL PISO (cm)</text>`;
  g += `<line x1="${ox - 10}" y1="${Y(Hh)}" x2="${ox + W + 10}" y2="${Y(Hh)}" stroke="#222" stroke-width="2.5"/>`;

  // piezas
  el.forEach(e => {
    const px = X(e.x), py = Y(e.y), pw = e.w * s, ph = e.h * s;
    const mal = pl.idsChoque && pl.idsChoque.has(e.n);
    g += `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" ${e.tubo ? `rx="${Math.min(pw, ph) / 2}"` : ''} fill="${colorFn(e.nombre)}" stroke="${mal ? '#e00000' : '#222'}" stroke-width="${mal ? 3 : 1}"/>`;
    const vert = ph > pw;
    let largoPx = Math.max(pw, ph), cxTxt = px + pw / 2;
    if (e.tubo) { // el nombre va en el tramo más largo, sin tapar los aros de los agujeros
      const pts = [e.x].concat(pasaPor(e, vs, A).map(v => v.x + v.w / 2), [e.x2]).sort((p, q) => p - q);
      let mejor = 0;
      for (let k = 0; k < pts.length - 1; k++) if (pts[k + 1] - pts[k] > pts[mejor + 1] - pts[mejor]) mejor = k;
      largoPx = (pts[mejor + 1] - pts[mejor]) * s - 22;
      cxTxt = X((pts[mejor] + pts[mejor + 1]) / 2);
    }
    const full = `${e.n}. ${e.nombre}`;
    const txt = full.length * 5.6 <= largoPx - 6 ? full : String(e.n);
    const attrs = `font-size="10" font-weight="bold" text-anchor="middle" dominant-baseline="middle" stroke="#fff" stroke-width="2.5" paint-order="stroke" ${F}`;
    const cx = e.tubo ? cxTxt : px + pw / 2, cy = py + ph / 2;
    g += vert ? `<text transform="translate(${cx},${cy}) rotate(-90)" ${attrs}>${escH(txt)}</text>` : `<text x="${cx}" y="${cy}" ${attrs}>${escH(txt)}</text>`;
  });

  // agujeros en las tablas verticales que el tubo atraviesa
  ts.forEach(t => pasaPor(t, vs, A).forEach(v => {
    const cx = X(v.x + v.w / 2), cy = Y(t.y + t.h / 2), rp = Math.max(((t.esp + 0.2) / 2) * s + 3, 8);
    const txt = `agujero Ø ${fN(t.esp + 0.2)}`;
    g += `<circle cx="${cx}" cy="${cy}" r="${rp}" fill="none" stroke="#fff" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="${rp}" fill="none" stroke="#222" stroke-width="1.6" stroke-dasharray="3 2"/>`;
    g += `<line x1="${cx + rp * 0.7}" y1="${cy - rp * 0.7}" x2="${cx + rp + 8}" y2="${cy - rp - 8}" stroke="#222" stroke-width="1"/>`;
    g += `<text x="${cx + rp + 10}" y="${cy - rp - 8}" font-size="10" font-weight="bold" stroke="#fff" stroke-width="3" paint-order="stroke" ${F}>${txt}</text>`;
  }));

  // zonas donde las piezas se superponen
  (pl.choques || []).forEach(c => {
    const x1 = Math.max(c.a.x, c.b.x), x2 = Math.min(c.a.x2, c.b.x2), y1 = Math.max(c.a.y, c.b.y), y2 = Math.min(c.a.y2, c.b.y2);
    const cx = X((x1 + x2) / 2), cy = Y((y1 + y2) / 2), rr = Math.max(7, Math.max((x2 - x1) * s, (y2 - y1) * s) / 2 + 4);
    g += `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="#e00000" stroke-width="2"/><text x="${cx + rr + 3}" y="${cy - rr}" font-size="16" font-weight="bold" fill="#e00000" ${F}>!</text>`;
  });

  // espacios libres verticales (derecha)
  luces.forEach(l => {
    const x = ox + W + 16 + l.carril * 18, y1 = Y(l.y1), y2 = Y(l.y2);
    g += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#b00"/><line x1="${x - 4}" y1="${y1}" x2="${x + 4}" y2="${y1}" stroke="#b00"/><line x1="${x - 4}" y1="${y2}" x2="${x + 4}" y2="${y2}" stroke="#b00"/>`;
    if (y2 - y1 >= 30) g += `<text transform="translate(${x - 4},${(y1 + y2) / 2}) rotate(-90)" text-anchor="middle" font-size="10" fill="#b00" ${F}>libre ${fN(l.luz)}</text>`;
  });

  // medidas horizontales (abajo)
  const yb = Y(Hh) + 28;
  const pts = [...new Set([0, r(A)].concat(vs.flatMap(v => [r(v.x), r(v.x2)])))].sort((a, b) => a - b);
  g += `<line x1="${X(0)}" y1="${yb}" x2="${X(A)}" y2="${yb}" stroke="#222"/>`;
  pts.forEach(p => { g += `<line x1="${X(p)}" y1="${yb - 4}" x2="${X(p)}" y2="${yb + 4}" stroke="#222"/>`; });
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = pts[i + 1] - pts[i];
    if (seg * s >= 26) g += `<text x="${X(pts[i] + seg / 2)}" y="${yb + 16}" text-anchor="middle" font-size="11" font-weight="bold" ${F}>${fN(seg)}</text>`;
  }
  g += `<text x="${X(A / 2)}" y="${yb + 32}" text-anchor="middle" font-size="10" fill="#555" ${F}>DISTANCIAS HORIZONTALES (cm), de izquierda a derecha</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tw} ${th}" data-w="${tw}" data-h="${th}" style="width:100%;max-width:${tw}px;height:auto;background:#fff;border:1px solid #ccc">${g}</svg>`;
}

/* ====== REVISIÓN DE MEDIDAS (¿calzan las piezas?) ====== */
// Revisa un diseño como se haría a mano: cada pieza contra sus vecinas.
// Devuelve {pl, problemas:[{nivel:'error'|'aviso', tipo, texto, piezas:[...], fix?}], okPiezas:[...]}
function revisarDiseno(d) {
  const pl = calcularPlano(d);
  const A = pl.A, Hh = pl.Hh, E = 0.05;
  const nom = e => `${e.n}. ${e.nombre}`;
  const probs = [];
  const notas = [];
  const invol = new Set();
  const malPos = new Set();
  const add = (nivel, tipo, texto, piezas, fix) => {
    probs.push({ nivel, tipo, texto, piezas, fix });
    piezas.forEach(p => invol.add(p.n));
  };

  // 0) Techo, piso y costados deben ir pegados al borde del mueble (si no, todo lo demás se mide mal)
  const norm = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const borde = [];
  pl.hs.forEach(h => {
    const nn = norm(h.nombre);
    if (/piso|inferior/.test(nn)) {
      const gap = Hh - h.y2;
      if (gap > E && gap <= 5) borde.push({ e: h, texto: `${nom(h)} no está pegado al borde de abajo del mueble: queda un hueco de ${fN(gap)} cm bajo esta pieza. Debe ir pegado abajo (su cara superior a ${fN(h.h)} cm del piso).`, fix: { id: h.id, y: r(Hh - h.h) } });
    } else if (/techo|superior/.test(nn)) {
      if (h.y > E && h.y <= 5) borde.push({ e: h, texto: `${nom(h)} no está pegado al borde de arriba del mueble: queda un hueco de ${fN(h.y)} cm sobre esta pieza. Debe ir pegado arriba.`, fix: { id: h.id, y: 0 } });
    }
  });
  pl.vs.forEach(v => {
    if (!/costado|lateral/.test(norm(v.nombre))) return;
    const izq = v.x < A / 2, gap = izq ? v.x : A - v.x2;
    if (gap > E && gap <= 5) borde.push({ e: v, texto: `${nom(v)} no está pegado al borde ${izq ? 'izquierdo' : 'derecho'} del mueble: queda un hueco de ${fN(gap)} cm. Debe ir pegado a ese lado.`, fix: izq ? { id: v.id, x: 0 } : { id: v.id, x: r(A - v.w) } });
  });
  if (borde.length) {
    borde.forEach(b => add('error', 'borde', b.texto, [b.e], b.fix));
    probs.push({ nivel: 'aviso', tipo: 'orden', texto: 'Corregí primero lo anterior y volvé a revisar: las demás medidas (divisiones, repisas) se comparan contra el techo, el piso y los costados, así que el resultado puede cambiar.', piezas: [] });
    return { pl, problemas: probs, notas, okPiezas: pl.el.filter(x => !invol.has(x.n)) };
  }

  // 1) Superposiciones
  pl.choques.forEach(c => {
    const fx = fixExtremo(c), vv = c.a.orient === 'V' ? c.a : c.b;
    if (fx && fx.id === vv.id) return; // la vertical entra en la horizontal por el medio: se explica en la revisión de la vertical (paso 4)
    add('error', 'choque', `${nom(c.a)} y ${nom(c.b)} se montan ${fN(c.ox)} × ${fN(c.oy)} cm. ${c.sugerencia}`, [c.a, c.b], fx);
  });

  // 2) Piezas fuera del mueble
  pl.el.forEach(e => {
    const f = [];
    if (e.x < -E) f.push(`${fN(-e.x)} cm a la izquierda`);
    if (e.x2 > A + E) f.push(`${fN(e.x2 - A)} cm a la derecha`);
    if (e.y < -E) f.push(`${fN(-e.y)} cm por arriba`);
    if (e.y2 > Hh + E) f.push(`${fN(e.y2 - Hh)} cm por abajo`);
    if (f.length) malPos.add(e.n);
    if (f.length) add('error', 'fuera', `${nom(e)} se sale del mueble (${f.join(', ')}). El mueble mide ${fN(A)} × ${fN(Hh)} cm.`, [e]);
  });

  // 2b) Tubos que se meten dentro de una tabla vertical
  pl.ts.forEach(t => {
    if (t.x < -E || t.x2 > A + E) return; // ya se informa como “se sale del mueble”
    const pasa = pasaPor(t, pl.vs, A);
    pasa.forEach(v => {
      const cy = t.y + t.h / 2;
      notas.push({ tipo: 'agujero', piezas: [t, v],
        texto: `${nom(t)} atraviesa ${nom(v)}: es normal, pero hay que hacerle un agujero de Ø ${fN(t.esp)} cm (un poco más grande para que el tubo pase), con el centro a ${fN(Hh - cy)} cm del piso (${fN(cy - v.y)} cm desde el borde superior de esa pieza).` });
    });
    pl.vs.forEach(v => {
      if (pasa.includes(v)) return;
      const ox = Math.min(t.x2, v.x2) - Math.max(t.x, v.x), oy = Math.min(t.y2, v.y2) - Math.max(t.y, v.y);
      if (ox > E && oy > E) {
        let fix = null; // acorta el tubo hasta el borde de la tabla en la que termina
        if (t.x < v.x - E && t.x2 > v.x + E && t.x2 <= v.x2 + E) fix = { id: t.id, largo: r(v.x - t.x) };
        else if (t.x2 > v.x2 + E && t.x < v.x2 - E && t.x >= v.x - E) fix = { id: t.id, x: r(v.x2), largo: r(t.x2 - v.x2) };
        add('error', 'choque', `${nom(t)} se mete ${fN(ox)} cm dentro de ${nom(v)} (el tubo termina dentro de la tabla). El tubo debe ir de una tabla vertical a la otra: acortalo o movelo.`, [t, v], fix);
      }
    });
  });

  // 3) Horizontales (y tubos): ¿calzan entre las verticales vecinas?
  pl.hs.concat(pl.ts).forEach(h => {
    if (invol.has(h.n)) return;
    let L = null, R = null;
    pl.vs.forEach(v => {
      const ov = Math.min(v.y2, h.y2) - Math.max(v.y, h.y);
      if (ov <= E) return;
      if (v.x2 <= h.x + E && (!L || v.x2 > L.x2)) L = v;
      if (v.x >= h.x2 - E && (!R || v.x < R.x)) R = v;
    });
    const lb = L ? L.x2 : 0, rb = R ? R.x : A;
    const gl = h.x - lb, gr = rb - h.x2;
    if (gl > E || gr > E) {
      const nuevo = r(rb - lb);
      const ln = L ? nom(L) : 'el borde izquierdo del mueble', rn = R ? nom(R) : 'el borde derecho del mueble';
      const hueco = gl > E && gr > E ? `Queda un hueco de ${fN(gl)} cm a la izquierda y ${fN(gr)} cm a la derecha.`
        : gl > E ? `Queda un hueco de ${fN(gl)} cm a la izquierda.` : `Queda un hueco de ${fN(gr)} cm a la derecha.`;
      add(L || R ? 'error' : 'aviso', 'hueco',
        `${nom(h)} mide ${fN(h.w)} cm, pero el espacio entre ${ln} y ${rn} mide ${fN(nuevo)} cm. ${hueco} Para que calce debe medir ${fN(nuevo)} cm.`,
        [h], L || R ? { id: h.id, x: lb, largo: nuevo } : null);
    }
  });

  // 4) Verticales: ¿llegan de tabla a tabla? (y ¿están bien ubicadas?)
  pl.vs.forEach(v => {
    if (malPos.has(v.n)) return;
    let T = null, B = null;
    pl.hs.forEach(h => {
      if (Math.min(h.x2, v.x2) - Math.max(h.x, v.x) <= E) return;
      const dentro = v.x > h.x + E && v.x2 < h.x2 - E; // la vertical está en medio de la horizontal (no en su extremo)
      const sobre = h.y2 <= v.y + E || (dentro && v.y >= h.y - E && v.y < h.y2 - E && v.y2 > h.y2 + E);
      const bajo = h.y >= v.y2 - E || (dentro && v.y2 <= h.y2 + E && v.y2 > h.y + E && v.y < h.y - E);
      if (sobre && (!T || h.y2 > T.y2)) T = h;
      if (bajo && (!B || h.y < B.y)) B = h;
    });
    const tb = T ? T.y2 : 0, bb = B ? B.y : Hh;
    const gt = v.y - tb, gb = bb - v.y2;
    if (Math.abs(gt) > E || Math.abs(gb) > E) {
      const nuevo = r(bb - tb);
      const tn = T ? nom(T) : 'el borde superior del mueble', bn = B ? nom(B) : 'el piso (borde inferior del mueble)';
      const desc = [];
      if (gt > E) desc.push(`queda un hueco de ${fN(gt)} cm arriba`); else if (gt < -E) desc.push(`se mete ${fN(-gt)} cm dentro de ${tn}`);
      if (gb > E) desc.push(`queda un hueco de ${fN(gb)} cm abajo`); else if (gb < -E) desc.push(`se mete ${fN(-gb)} cm dentro de ${bn}`);
      const nivel = T || B ? 'error' : 'aviso';
      if (Math.abs(v.h - nuevo) <= E) {
        add(nivel, 'ubicacion', `${nom(v)} tiene la medida correcta (${fN(v.h)} cm, justo el espacio entre ${tn} y ${bn}), pero está mal ubicada: ${desc.join(' y ')}. Colocala a ${fN(tb)} cm desde arriba.`, [v], { id: v.id, y: tb });
      } else {
        const txt = desc.join(' y '), cap = txt.charAt(0).toUpperCase() + txt.slice(1);
        add(nivel, 'hueco', `${nom(v)} mide ${fN(v.h)} cm de alto, pero el espacio entre ${tn} y ${bn} mide ${fN(nuevo)} cm. ${cap}. Para que calce debe medir ${fN(nuevo)} cm${Math.abs(v.y - tb) > E ? ` y empezar a ${fN(tb)} cm desde arriba` : ''}.`,
          [v], T || B ? { id: v.id, y: tb, largo: nuevo } : null);
      }
    }
  });

  // 5) Medidas totales del mueble
  if (pl.el.length) {
    const minX = Math.min(...pl.el.map(e => e.x)), maxX = Math.max(...pl.el.map(e => e.x2));
    const minY = Math.min(...pl.el.map(e => e.y)), maxY = Math.max(...pl.el.map(e => e.y2));
    const w = r(maxX - minX), h = r(maxY - minY);
    if (Math.abs(w - A) > E || Math.abs(h - Hh) > E) {
      add('aviso', 'total', `Las piezas ocupan ${fN(w)} cm de ancho × ${fN(h)} cm de alto, pero el mueble está configurado en ${fN(A)} × ${fN(Hh)} cm. Revisá las piezas de las orillas (costados, techo, piso) o el ancho/alto del mueble.`, []);
    }
  }

  // 6) Fondo y espesor consistentes
  const duras = pl.el.filter(e => !e.tubo);
  const porFondo = new Map();
  duras.forEach(e => { const k = r(e.prof); if (!porFondo.has(k)) porFondo.set(k, []); porFondo.get(k).push(e); });
  if (porFondo.size > 1) {
    const partes = [...porFondo].map(([k, l]) => `${fN(k)} cm (${l.map(x => x.n).join(', ')})`).join(' · ');
    add('aviso', 'fondo', `Las piezas no tienen el mismo fondo: ${partes}. Si todo el mueble tiene un solo fondo, usá “Aplicar profundidad a TODAS las tablas”.`, []);
  }
  const okPiezas = pl.el.filter(e => !invol.has(e.n));
  return { pl, problemas: probs, notas, okPiezas };
}

/* ====== HABITACIÓN (distribución de muebles, vista desde arriba) ====== */
// [nombre, ancho, fondo, color]  — medidas en cm
const PRESETS_HAB = [
  ['Cama individual', 90, 190, '#9ec5e8'], ['Cama matrimonial', 135, 190, '#9ec5e8'], ['Cama queen', 150, 200, '#9ec5e8'],
  ['Cama king', 190, 200, '#9ec5e8'], ['Cuna', 60, 120, '#9ec5e8'],
  ['Mesa de noche', 45, 40, '#d9b585'], ['Cómoda', 100, 45, '#d9b585'], ['Clóset', 120, 60, '#d9b585'],
  ['Librero / estante', 80, 30, '#d9b585'], ['Escritorio', 120, 60, '#d9b585'], ['Escritorio en L', 160, 140, '#d9b585', { forma: 'L', da: 60, db: 50 }], ['Silla', 45, 45, '#c9c9c9'],
  ['Sofá 2 puestos', 150, 90, '#a6d5a0'], ['Sofá 3 puestos', 200, 90, '#a6d5a0'],
  ['Mesa de comedor (4)', 120, 80, '#d9b585'], ['Mesa de comedor (6)', 160, 90, '#d9b585'],
  ['Mueble de TV', 150, 40, '#d9b585'], ['Refrigeradora', 70, 70, '#cfd8dc'], ['Cocina', 60, 60, '#cfd8dc'], ['Lavadora', 60, 60, '#cfd8dc'],
];

function nuevaHab(n) { return { nombre: 'Habitación ' + n, ancho: 400, largo: 300, items: [] }; }

// ---- Forma de la habitación: paredes en ángulos de 90°, recorridas en sentido horario ----
// paredes = [{len, giro:'D'|'I'}]  — se empieza arriba a la izquierda yendo a la derecha;
// "giro" es hacia dónde dobla la esquina al final de la pared (D = derecha, esquina normal; I = izquierda, esquina entrante).
const DIRS_HAB = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const NOMBRE_DIR = ['→ hacia la derecha', '↓ hacia abajo', '← hacia la izquierda', '↑ hacia arriba'];
const FLECHA_DIR = ['→', '↓', '←', '↑'];
function paredesRect(W, H) { return [{ len: W, giro: 'D' }, { len: H, giro: 'D' }, { len: W, giro: 'D' }, { len: H, giro: 'D' }]; }
function anguloDir(dx, dy) { return ((Math.round(Math.atan2(dy, dx) * 180 / Math.PI) % 360) + 360) % 360; }
function esRectangular(hb) {
  const p = hb.paredes;
  return !p || (p.length === 4 && p.every(q => q.giro !== 'I') && Math.abs(p[0].len - p[2].len) < 0.01 && Math.abs(p[1].len - p[3].len) < 0.01);
}

function geomHab(hb) {
  const pr = hb.paredes && hb.paredes.length >= 3 ? hb.paredes : paredesRect(hb.ancho, hb.largo);
  let x = 0, y = 0, dir = 0;
  const raw = [{ x, y }], ws = [];
  pr.forEach((p, i) => {
    const d = DIRS_HAB[dir], len = Math.max(0, +p.len || 0);
    const a = { x, y }; x += d[0] * len; y += d[1] * len;
    ws.push({ i, a, b: { x, y }, dx: d[0], dy: d[1], len, nx: -d[1], ny: d[0], dir });
    raw.push({ x, y });
    dir = (dir + (p.giro === 'I' ? 3 : 1)) % 4;
  });
  const cierra = Math.abs(x) < 0.5 && Math.abs(y) < 0.5 && dir === 0;
  const minX = Math.min(...raw.map(p => p.x)), minY = Math.min(...raw.map(p => p.y));
  const maxX = Math.max(...raw.map(p => p.x)), maxY = Math.max(...raw.map(p => p.y));
  const sh = p => ({ x: r(p.x - minX), y: r(p.y - minY) });
  const walls = ws.map(w => Object.assign({}, w, { a: sh(w.a), b: sh(w.b) }));
  const pts = raw.slice(0, cierra ? raw.length - 1 : raw.length).map(sh);
  let a2 = 0; pts.forEach((p, k) => { const q = pts[(k + 1) % pts.length]; a2 += p.x * q.y - q.x * p.y; });
  return { pts, walls, cierra, dirFinal: dir, falta: { x: r(-x), y: r(-y) }, w: r(maxX - minX), h: r(maxY - minY), sx: minX, sy: minY, area: Math.abs(a2) / 2 / 10000, horario: a2 > 0 };
}
function puntoEnPoligono(pts, px, py) {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > py) !== (b.y > py) && px < (b.x - a.x) * (py - a.y) / (b.y - a.y) + a.x) dentro = !dentro;
  }
  return dentro;
}
// ¿El rectángulo q cabe completo dentro de la forma de la habitación? (tolerancia e cm)
function rectDentro(g, q, e) {
  e = e === undefined ? 0.5 : e;
  if (g.pts.length < 3) return true;
  const xs = [q.x + e, q.x2 - e], ys = [q.y + e, q.y2 - e];
  for (const px of xs) for (const py of ys) if (!puntoEnPoligono(g.pts, px, py)) return false;
  for (const w of g.walls) {
    if (w.dx === 0) { // pared vertical
      const c = w.a.x, y1 = Math.min(w.a.y, w.b.y), y2 = Math.max(w.a.y, w.b.y);
      if (c > q.x + e && c < q.x2 - e && Math.min(y2, q.y2 - e) - Math.max(y1, q.y + e) > 0.01) return false;
    } else {
      const c = w.a.y, x1 = Math.min(w.a.x, w.b.x), x2 = Math.max(w.a.x, w.b.x);
      if (c > q.y + e && c < q.y2 - e && Math.min(x2, q.x2 - e) - Math.max(x1, q.x + e) > 0.01) return false;
    }
  }
  return true;
}
// Distancia desde el rectángulo q hasta la pared más cercana en cada dirección (null si no hay).
function distParedes(g, q) {
  const cx = (q.x + q.x2) / 2, cy = (q.y + q.y2) / 2;
  const d = { L: Infinity, R: Infinity, T: Infinity, B: Infinity };
  g.walls.forEach(w => {
    if (w.dx === 0) {
      const c = w.a.x, y1 = Math.min(w.a.y, w.b.y), y2 = Math.max(w.a.y, w.b.y);
      if (cy >= y1 && cy <= y2) { if (c <= q.x + 0.5) d.L = Math.min(d.L, q.x - c); if (c >= q.x2 - 0.5) d.R = Math.min(d.R, c - q.x2); }
    } else {
      const c = w.a.y, x1 = Math.min(w.a.x, w.b.x), x2 = Math.max(w.a.x, w.b.x);
      if (cx >= x1 && cx <= x2) { if (c <= q.y + 0.5) d.T = Math.min(d.T, q.y - c); if (c >= q.y2 - 0.5) d.B = Math.min(d.B, c - q.y2); }
    }
  });
  Object.keys(d).forEach(k => { d[k] = isFinite(d[k]) ? r(Math.max(0, d[k])) : null; });
  return d;
}

// ---- Frente de un mueble: lado donde va la raya negra (arriba | der | abajo | izq | ninguno) ----
// it.frente se guarda respecto al mueble SIN girar; el lado que se ve en el plano depende del giro.
const LADOS = ['arriba', 'der', 'abajo', 'izq'];
function frenteVisual(it) {
  if (it.frente === 'ninguno') return 'ninguno';
  return LADOS[(LADOS.indexOf(it.frente || 'abajo') + Math.round((it.rot || 0) / 90)) % 4];
}
function frenteLocalDesdeVisual(v, rot) {
  if (v === 'ninguno') return 'ninguno';
  return LADOS[(((LADOS.indexOf(v) - Math.round((rot || 0) / 90)) % 4) + 4) % 4];
}

// ---- Espacios entre muebles y espacios libres ----
// Obstáculos para medir espacios: muebles, divisiones y el giro de las puertas que abren hacia adentro.
function obstaculosHab(hb, ignorarId) { return partesObst(hb, ignorarId); }
// Distancia desde el rectángulo q al obstáculo (o pared) más cercano en cada dirección: {L,R,T,B} = {d, con} | null
function distLibres(hb, g, q, ignorarId) {
  const E = 0.5, dp = distParedes(g, q), res = {};
  ['L', 'R', 'T', 'B'].forEach(k => { res[k] = dp[k] === null ? null : { d: dp[k], con: 'pared', de: q }; });
  const cand = (k, d, it, par) => { d = r(Math.max(0, d)); if (!res[k] || d < res[k].d - 0.001) res[k] = { d, con: it, de: q, par }; };
  obstaculosHab(hb, ignorarId).forEach(o => {
    const ox = Math.min(o.x2, q.x2) - Math.max(o.x, q.x), oy = Math.min(o.y2, q.y2) - Math.max(o.y, q.y);
    if (oy > E) { if (o.x2 <= q.x + E) cand('L', q.x - o.x2, o.it, o); if (o.x >= q.x2 - E) cand('R', o.x - q.x2, o.it, o); }
    if (ox > E) { if (o.y2 <= q.y + E) cand('T', q.y - o.y2, o.it, o); if (o.y >= q.y2 - E) cand('B', o.y - q.y2, o.it, o); }
  });
  return res;
}
// Igual que distLibres pero para un elemento completo (una L se mide desde cada una de sus partes y se queda lo más cercano).
function distLibresItem(hb, g, it) {
  const res = { L: null, R: null, T: null, B: null };
  partesHab(it).forEach(p => {
    const d = distLibres(hb, g, p, it.id);
    ['L', 'R', 'T', 'B'].forEach(k => { if (d[k] && (!res[k] || d[k].d < res[k].d - 0.001)) res[k] = d[k]; });
  });
  return res;
}
// Separación entre cada par de obstáculos que se miran de frente (sin otro en el medio).
function espaciosEntre(hb) {
  const E = 0.5, ob = obstaculosHab(hb), out = [];
  for (let i = 0; i < ob.length; i++) for (let j = i + 1; j < ob.length; j++) {
    const a = ob[i], b = ob[j];
    if (a.it === b.it) continue;
    const ox = Math.min(a.x2, b.x2) - Math.max(a.x, b.x), oy = Math.min(a.y2, b.y2) - Math.max(a.y, b.y);
    if (ox > E && oy <= E) { // uno arriba del otro
      const [u, v] = a.y2 <= b.y + E ? [a, b] : (b.y2 <= a.y + E ? [b, a] : [null, null]);
      if (!u) continue;
      const x1 = Math.max(a.x, b.x), x2 = Math.min(a.x2, b.x2);
      if (ob.some(c => c.it !== a.it && c.it !== b.it && c.y >= u.y2 - E && c.y2 <= v.y + E && Math.min(c.x2, x2) - Math.max(c.x, x1) > E)) continue;
      out.push({ a: u.it, b: v.it, eje: 'v', d: r(Math.max(0, v.y - u.y2)), solape: r(ox) });
    } else if (oy > E && ox <= E) { // uno al lado del otro
      const [u, v] = a.x2 <= b.x + E ? [a, b] : (b.x2 <= a.x + E ? [b, a] : [null, null]);
      if (!u) continue;
      const y1 = Math.max(a.y, b.y), y2 = Math.min(a.y2, b.y2);
      if (ob.some(c => c.it !== a.it && c.it !== b.it && c.x >= u.x2 - E && c.x2 <= v.x + E && Math.min(c.y2, y2) - Math.max(c.y, y1) > E)) continue;
      out.push({ a: u.it, b: v.it, eje: 'h', d: r(Math.max(0, v.x - u.x2)), solape: r(oy) });
    }
  }
  // si un mismo par aparece por varias partes (L), se queda con la separación más chica
  const mejorPar = new Map();
  out.forEach(e => { const k = `${e.a.id}|${e.b.id}|${e.eje}`; if (!mejorPar.has(k) || e.d < mejorPar.get(k).d) mejorPar.set(k, e); });
  return [...mejorPar.values()].sort((p, q) => p.d - q.d);
}
// Rejilla de celdas libres del piso (centro dentro del cuarto y fuera de muebles / giro de puertas).
function rejillaLibre(hb) {
  const g = geomHab(hb), s = Math.max(2.5, Math.max(g.w, g.h) / 200), nx = Math.ceil(g.w / s), ny = Math.ceil(g.h / s);
  const obs = partesObst(hb);
  const libre = [];
  for (let j = 0; j < ny; j++) {
    const fila = [];
    for (let i = 0; i < nx; i++) {
      const cx = i * s + s / 2, cy = j * s + s / 2;
      fila.push(puntoEnPoligono(g.pts, cx, cy) && !obs.some(o => cx > o.x && cx < o.x2 && cy > o.y && cy < o.y2));
    }
    libre.push(fila);
  }
  return { g, s, nx, ny, libre };
}
function mayorRectLibre(libre, nx, ny) {
  const alt = new Array(nx).fill(0); let best = null;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) alt[i] = libre[j][i] ? alt[i] + 1 : 0;
    const st = [];
    for (let i = 0; i <= nx; i++) {
      const hh = i === nx ? 0 : alt[i]; let start = i;
      while (st.length && st[st.length - 1].h >= hh) {
        const t = st.pop(), area = t.h * (i - t.i);
        if (!best || area > best.area) best = { area, i0: t.i, j0: j - t.h + 1, w: i - t.i, h: t.h };
        start = t.i;
      }
      st.push({ i: start, h: hh });
    }
  }
  return best;
}
// Los n espacios libres rectangulares más grandes (que no se pisan entre sí), de al menos 30 × 30 cm.
function espaciosLibres(hb, n) {
  const { g, s, nx, ny, libre } = rejillaLibre(hb), out = [];
  for (let k = 0; k < (n || 3); k++) {
    const b = mayorRectLibre(libre, nx, ny);
    if (!b) break;
    const x = r(b.i0 * s), y = r(b.j0 * s), w = r(Math.min(g.w - x, b.w * s)), h = r(Math.min(g.h - y, b.h * s));
    if (w < 30 || h < 30) break;
    out.push({ x, y, w, h, area: r(w * h / 10000) });
    for (let j = b.j0; j < b.j0 + b.h; j++) for (let i = b.i0; i < b.i0 + b.w; i++) libre[j][i] = false;
  }
  return out;
}
// ¿Cabe un mueble de w × h (en cualquiera de sus dos orientaciones) en el piso libre? Devuelve dónde.
function cabeEnLibre(hb, w, h) {
  const { s, nx, ny, libre } = rejillaLibre(hb);
  const pre = Array.from({ length: ny + 1 }, () => new Array(nx + 1).fill(0));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pre[j + 1][i + 1] = pre[j][i + 1] + pre[j + 1][i] - pre[j][i] + (libre[j][i] ? 0 : 1);
  const probar = (ww, hh, rot) => {
    const cw = Math.ceil(ww / s - 1e-9), ch = Math.ceil(hh / s - 1e-9);
    for (let j = 0; j + ch <= ny; j++) for (let i = 0; i + cw <= nx; i++)
      if (pre[j + ch][i + cw] - pre[j][i + cw] - pre[j + ch][i] + pre[j][i] === 0) return { x: r(i * s), y: r(j * s), w: ww, h: hh, rot };
    return null;
  };
  return probar(w, h, 0) || (w !== h ? probar(h, w, 90) : null);
}

// Coloca una puerta sobre una pared. it = {pared, pos, w, bisagra:'ini'|'fin', afuera}. Calcula x, y, rot, flip y los extremos de la abertura.
function ubicarPuerta(g, it) {
  const w = g.walls[Math.max(0, Math.min(it.pared | 0, g.walls.length - 1))];
  if (!w) return;
  it.pared = w.i;
  const wd = Math.max(1, +it.w || 80);
  it.w = wd; it.h = wd;
  it.pos = r(Math.max(0, Math.min(Math.max(0, w.len - wd), +it.pos || 0)));
  const sg = it.afuera ? -1 : 1, nx = w.nx * sg, ny = w.ny * sg;
  const S = { x: w.a.x + w.dx * it.pos, y: w.a.y + w.dy * it.pos };
  const E2 = { x: S.x + w.dx * wd, y: S.y + w.dy * wd };
  const xs = [S.x, E2.x, E2.x + nx * wd, S.x + nx * wd], ys = [S.y, E2.y, E2.y + ny * wd, S.y + ny * wd];
  it.x = r(Math.min(...xs)); it.y = r(Math.min(...ys));
  it.ax = S.x; it.ay = S.y; it.bx = E2.x; it.by = E2.y;
  const ini = it.bisagra !== 'fin';
  const ux = ini ? w.dx : -w.dx, uy = ini ? w.dy : -w.dy;
  const det = ux * ny - uy * nx;
  if (det > 0) { it.rot = anguloDir(ux, uy); it.flip = false; } else { it.rot = anguloDir(-ux, -uy); it.flip = true; }
}
// Largo que debería tener la última pared para cerrar el contorno.
function cerrarParedes(p) {
  if (!p || p.length < 4) return { ok: false, msg: 'Hacen falta al menos 4 paredes.' };
  let x = 0, y = 0, dir = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const d = DIRS_HAB[dir]; x += d[0] * (+p[i].len || 0); y += d[1] * (+p[i].len || 0);
    dir = (dir + (p[i].giro === 'I' ? 3 : 1)) % 4;
  }
  const d = DIRS_HAB[dir], horiz = d[0] !== 0;
  const desalinea = horiz ? y : x, largo = horiz ? -x * d[0] : -y * d[1];
  if (Math.abs(desalinea) > 0.5) return { ok: false, msg: `La última pared va ${horiz ? 'en horizontal' : 'en vertical'}, pero las anteriores terminan ${fN(Math.abs(desalinea))} cm ${horiz ? 'más arriba o más abajo' : 'más a la izquierda o a la derecha'} del punto de partida. El error está en otra pared: revisá que las paredes opuestas midan lo mismo.` };
  if (largo <= 0.5) return { ok: false, msg: 'Con esas medidas la última pared no puede cerrar el contorno: revisá los giros de las esquinas o las medidas anteriores.' };
  return { ok: true, len: r(largo) };
}

// Rectángulo que ocupa un elemento ya girado (rot en pasos de 90°). x,y = esquina superior izquierda.
function rectHab(it) {
  const sw = (it.rot || 0) % 180 !== 0;
  const w = sw ? it.h : it.w, h = sw ? it.w : it.h;
  return { x: it.x, y: it.y, w, h, x2: it.x + w, y2: it.y + h };
}
const ES_OBSTACULO = t => t === 'mueble' || t === 'tabique';

// ---- Mueble en L ----
// Mueble SIN girar (w = ancho total, h = fondo total): un brazo recorre todo el ancho arriba (fondo da)
// y el otro recorre todo el fondo a la izquierda (ancho db). El hueco queda abajo a la derecha.
// it.espejo invierte izquierda/derecha; it.rot gira el conjunto. Las partes se calculan con la MISMA transformación
// que usa el dibujo: translate(centro) rotate(rot) [espejo] translate(-w/2, -h/2).
const esL = it => !!it && it.forma === 'L';
function ajustarL(it) {
  if (!esL(it)) return;
  const w = +it.w || 0, h = +it.h || 0;
  it.da = Math.max(Math.min(5, h / 2), Math.min(h - 5, +it.da > 0 ? +it.da : r(h * 0.4)));
  it.db = Math.max(Math.min(5, w / 2), Math.min(w - 5, +it.db > 0 ? +it.db : r(w * 0.35)));
  it.da = r(it.da); it.db = r(it.db);
}
function areaItem(it) { return esL(it) ? it.w * it.da + (it.h - it.da) * it.db : it.w * it.h; }
function puntosL(it) { // contorno del mueble en L, en coordenadas locales (sin girar)
  return [[0, 0], [it.w, 0], [it.w, it.da], [it.db, it.da], [it.db, it.h], [0, it.h]];
}
// Rectángulos (en coordenadas de la habitación) que ocupa realmente un elemento: 1 si es rectangular, 2 si es una L.
function partesHab(it) {
  const q = rectHab(it);
  if (!esL(it)) return [q];
  const k = (((Math.round((it.rot || 0) / 90)) % 4) + 4) % 4, c = [1, 0, -1, 0][k], sn = [0, 1, 0, -1][k];
  const cx = q.x + q.w / 2, cy = q.y + q.h / 2;
  return [{ x: 0, y: 0, w: it.w, h: it.da }, { x: 0, y: it.da, w: it.db, h: it.h - it.da }].map(p => {
    const xs = [], ys = [];
    [[p.x, p.y], [p.x + p.w, p.y], [p.x + p.w, p.y + p.h], [p.x, p.y + p.h]].forEach(([lx, ly]) => {
      let X = lx - it.w / 2; const Y = ly - it.h / 2;
      if (it.espejo) X = -X;
      xs.push(cx + c * X - sn * Y); ys.push(cy + sn * X + c * Y);
    });
    const x = r(Math.min(...xs)), y = r(Math.min(...ys)), x2 = r(Math.max(...xs)), y2 = r(Math.max(...ys));
    return { x, y, x2, y2, w: r(x2 - x), h: r(y2 - y) };
  });
}
const hayCruce = (a, b, E) => Math.min(a.x2, b.x2) - Math.max(a.x, b.x) > E && Math.min(a.y2, b.y2) - Math.max(a.y, b.y) > E;
// Obstáculos para medir espacios: partes de muebles, divisiones y el giro de las puertas que abren hacia adentro.
function partesObst(hb, ignorarId) {
  const out = [];
  hb.items.forEach(o => {
    if (o.id === ignorarId) return;
    if (ES_OBSTACULO(o.tipo) || (o.tipo === 'puerta' && !o.afuera)) partesHab(o).forEach(p => out.push(Object.assign({}, p, { it: o })));
  });
  return out;
}

function revisarHabitacion(hb, opts) {
  const E = 0.5, probs = [], ids = new Set();
  const g = geomHab(hb);
  const nm = it => `“${it.nombre}”`;
  const add = (nivel, texto, items) => { probs.push({ nivel, texto, ids: items.map(i => i.id) }); items.forEach(i => ids.add(i.id)); };
  const ov = (a, b) => ({ ox: Math.min(a.x2, b.x2) - Math.max(a.x, b.x), oy: Math.min(a.y2, b.y2) - Math.max(a.y, b.y) });
  const its = hb.items;
  if (!g.cierra) {
    add('error', g.dirFinal !== 0
      ? 'Las paredes no cierran la habitación: los giros de las esquinas no vuelven al punto de partida (revisá cuáles esquinas son entrantes ↺).'
      : `Las paredes no cierran la habitación: faltan ${fN(Math.abs(g.falta.x))} cm en horizontal y ${fN(Math.abs(g.falta.y))} cm en vertical. Revisá que las paredes opuestas midan lo mismo.`, []);
  } else if (!g.horario) {
    add('error', 'Las paredes están dibujadas en sentido contrario: recorré el cuarto en el sentido de las agujas del reloj.', []);
  }
  its.forEach(it => {
    if (it.tipo === 'puerta') return;
    const q = rectHab(it), f = [], partes = partesHab(it);
    if (q.x < -E) f.push(`${fN(-q.x)} cm por la izquierda`);
    if (q.x2 > g.w + E) f.push(`${fN(q.x2 - g.w)} cm por la derecha`);
    if (q.y < -E) f.push(`${fN(-q.y)} cm por arriba`);
    if (q.y2 > g.h + E) f.push(`${fN(q.y2 - g.h)} cm por abajo`);
    if (f.length) add('error', `${nm(it)} se sale de la habitación (${f.join(', ')}).`, [it]);
    else if (g.cierra && !partes.every(p => rectDentro(g, p, E))) add('error', `${nm(it)} choca con una pared o queda fuera de la forma de la habitación.`, [it]);
  });
  const obst = its.filter(i => ES_OBSTACULO(i.tipo)), puertas = its.filter(i => i.tipo === 'puerta' && !i.afuera);
  for (let i = 0; i < obst.length; i++) for (let j = i + 1; j < obst.length; j++) {
    let mejor = null;
    partesHab(obst[i]).forEach(a => partesHab(obst[j]).forEach(b => { const o = ov(a, b); if (o.ox > E && o.oy > E && (!mejor || o.ox * o.oy > mejor.ox * mejor.oy)) mejor = o; }));
    if (mejor) add('error', `${nm(obst[i])} y ${nm(obst[j])} se montan ${fN(mejor.ox)} × ${fN(mejor.oy)} cm.`, [obst[i], obst[j]]);
  }
  puertas.forEach(p => {
    const rp = rectHab(p);
    obst.forEach(m => {
      let mejor = null;
      partesHab(m).forEach(b => { const o = ov(rp, b); if (o.ox > E && o.oy > E && (!mejor || o.ox * o.oy > mejor.ox * mejor.oy)) mejor = o; });
      const { ox, oy } = mejor || { ox: 0, oy: 0 };
      if (ox > E && oy > E) add('aviso', `${nm(m)} estorba el giro de la puerta ${nm(p)}: la puerta no podrá abrir completa (se montan ${fN(ox)} × ${fN(oy)} cm).`, [m, p]);
    });
  });
  for (let i = 0; i < puertas.length; i++) for (let j = i + 1; j < puertas.length; j++) {
    const { ox, oy } = ov(rectHab(puertas[i]), rectHab(puertas[j]));
    if (ox > E && oy > E) add('aviso', `El giro de ${nm(puertas[i])} y de ${nm(puertas[j])} se cruzan.`, [puertas[i], puertas[j]]);
  }
  if (opts && opts.paso > 0) { // pasillos angostos (opcional)
    espaciosEntre(hb).forEach(e => {
      if (e.d >= 10 && e.d < opts.paso && e.solape >= 20) add('aviso', `Entre ${nm(e.a)} y ${nm(e.b)} quedan solo ${fN(e.d)} cm: es un paso angosto (para circular conviene al menos ${fN(opts.paso)} cm).`, [e.a, e.b]);
    });
    const lado = { L: 'izquierda', R: 'derecha', T: 'de arriba', B: 'de abajo' };
    its.filter(i => ES_OBSTACULO(i.tipo)).forEach(it => {
      const q = rectHab(it), dl = distLibresItem(hb, g, it);
      ['L', 'R', 'T', 'B'].forEach(k => {
        const x = dl[k], frente = (k === 'L' || k === 'R') ? q.h : q.w;
        if (x && x.con === 'pared' && x.d >= 10 && x.d < opts.paso && frente >= 40) add('aviso', `Entre ${nm(it)} y la pared ${lado[k]} quedan solo ${fN(x.d)} cm: es un paso angosto (para circular conviene al menos ${fN(opts.paso)} cm).`, [it]);
      });
    });
  }
  const muebles = its.filter(i => i.tipo === 'mueble');
  const areaMuebles = muebles.reduce((t, m) => t + areaItem(m), 0) / 10000;
  return { problemas: probs, ids, areaHab: g.area, areaMuebles, pct: g.area > 0 ? 100 * areaMuebles / g.area : 0 };
}

// Primer lugar libre (recorriendo de 10 en 10 cm) donde cabe el elemento sin montarse en otros ni salirse.
function posicionLibre(hb, it) {
  const g = geomHab(hb);
  const b = rectHab(Object.assign({}, it, { x: 0, y: 0 }));
  const ocup = partesObst(hb, it.id);
  for (let y = 0; y <= g.h - b.h + 0.01; y += 10) for (let x = 0; x <= g.w - b.w + 0.01; x += 10) {
    const partes = partesHab(Object.assign({}, it, { x, y }));
    if (g.cierra && !partes.every(p => rectDentro(g, p, 0.5))) continue;
    if (partes.every(p => ocup.every(o => !hayCruce(p, o, 0.5)))) return { x, y };
  }
  return { x: 0, y: 0 };
}

// Al arrastrar: se pega a paredes, esquinas, centro y bordes de otros muebles (si está cerca) o a la cuadrícula.
function snapMove(it, x, y, hb, o) {
  const op = Object.assign({ snap: true, grid: 5, thr: 4 }, o || {});
  const g = geomHab(hb);
  const b = rectHab(Object.assign({}, it, { x: 0, y: 0 }));
  const otros = partesObst(hb, it.id);
  const guias = [];
  const elegir = (val, cands, grid) => {
    let mejor = null;
    if (op.snap) cands.forEach(c => { const d = Math.abs(c.v - val); if (d <= op.thr && (!mejor || d < mejor.d)) mejor = { d, c }; });
    if (mejor) return { v: mejor.c.v, g: mejor.c.g };
    return { v: grid > 0 && op.snap ? Math.round(val / grid) * grid : val, g: null };
  };
  const cx = [{ v: 0, g: 0 }, { v: g.w - b.w, g: g.w }, { v: (g.w - b.w) / 2, g: g.w / 2 }];
  const cy = [{ v: 0, g: 0 }, { v: g.h - b.h, g: g.h }, { v: (g.h - b.h) / 2, g: g.h / 2 }];
  g.pts.forEach(p => { cx.push({ v: p.x, g: p.x }, { v: p.x - b.w, g: p.x }); cy.push({ v: p.y, g: p.y }, { v: p.y - b.h, g: p.y }); });
  otros.forEach(q => {
    cx.push({ v: q.x2, g: q.x2 }, { v: q.x - b.w, g: q.x }, { v: q.x, g: q.x }, { v: q.x2 - b.w, g: q.x2 }, { v: q.x + q.w / 2 - b.w / 2, g: q.x + q.w / 2 });
    cy.push({ v: q.y2, g: q.y2 }, { v: q.y - b.h, g: q.y }, { v: q.y, g: q.y }, { v: q.y2 - b.h, g: q.y2 }, { v: q.y + q.h / 2 - b.h / 2, g: q.y + q.h / 2 });
  });
  const sx = elegir(x, cx, op.grid), sy = elegir(y, cy, op.grid);
  if (sx.g !== null) guias.push({ eje: 'x', pos: sx.g });
  if (sy.g !== null) guias.push({ eje: 'y', pos: sy.g });
  return {
    x: r(Math.max(0, Math.min(g.w - b.w, sx.v))),
    y: r(Math.max(0, Math.min(g.h - b.h, sy.v))),
    guias,
  };
}

/* ====== PUERTAS Y CAJONES ====== */
// diseno.puertas = [{x, y, w, h, esp, bisagra:'izq'|'der'}]  (x = desde la izquierda, y = desde ARRIBA; medidas de la puerta ya cerrada, por delante del mueble)
// diseno.cajones = [{x, y, w, h, prof}]  (x, y, w, h = la abertura del cajón; prof = largo de la corredera)
// diseno.holgura = espacio (cm) que ocupa cada corredera metálica por lado (1,3 por defecto)
const HOLG_DEF = 1.3;
const DESCUENTO_FRENTE = 0.4;   // el frente del cajón y la puerta dejan 0,2 cm por lado
const BAJA_CAJA = 3.5;          // la caja del cajón queda 3,5 cm más baja que su frente
const LEVANTA_CAJA = 1;         // y 1 cm separada del piso de la abertura
const etq = n => typeof n === 'number' ? '#' + n : String(n);
// Ordena códigos de pieza: números primero (1, 2, 10), luego códigos con letra (C1, C2, P1, P10); quita repetidos.
function ordNums(a) {
  return [...new Set(a)].sort((x, y) => {
    const nx = typeof x === 'number', ny = typeof y === 'number';
    if (nx && ny) return x - y;
    if (nx) return -1;
    if (ny) return 1;
    return String(x).localeCompare(String(y), 'es', { numeric: true });
  });
}
// Las puertas de arriba y las de abajo llevan nombre y color distintos (las de abajo, café más oscuro).
// Se comparan entre sí: la mitad de las puertas que quedan más arriba y la mitad que quedan más abajo (por su centro).
// Si todas están a la misma altura, todas se llaman “Puerta”.
function nombresPuertas(puertas) {
  const c = (puertas || []).map(p => +p.y + +p.h / 2);
  if (!c.length) return [];
  const lo = Math.min(...c), hi = Math.max(...c);
  if (hi - lo < 1) return c.map(() => 'Puerta');
  const t = (lo + hi) / 2;
  return c.map(v => v < t ? 'Puerta (arriba)' : 'Puerta (abajo)');
}
function holguraDe(d) { const h = parseFloat(d && d.holgura); return h >= 0 ? h : HOLG_DEF; }
// Medidas de las 5 piezas de un cajón (largo × ancho, en cm) y de su caja.
function geomCajon(c, e, holg) {
  const W = +c.w, Ho = +c.h, prof = +c.prof;
  const hFrente = r(Ho - DESCUENTO_FRENTE), anchoCaja = r(W - 2 * holg), hCaja = r(Math.max(4, hFrente - BAJA_CAJA));
  return {
    anchoCaja, hCaja, hFrente,
    frente: { largo: r(W - DESCUENTO_FRENTE), ancho: hFrente },
    lado: { largo: r(prof), ancho: hCaja },
    trasera: { largo: r(anchoCaja - 2 * e), ancho: hCaja },
    fondo: { largo: r(anchoCaja - 2 * e), ancho: r(prof - e) },
  };
}
// Piezas de madera de puertas y cajones, con códigos P1, P2… y C1, C2… (el mismo código sale en el plano y en la lista de cortes).
function piezasPuertasCajones(d) {
  const e = +d.esp || 2, holg = holguraDe(d), m = new Map();
  const put = (nombre, largo, ancho, espesor, cant, code) => {
    const k = [nombre, largo, ancho, espesor].join('|');
    if (!m.has(k)) m.set(k, { nombre, largo, ancho, espesor, cant: 0, nums: [] });
    const q = m.get(k); q.cant += cant; for (let i = 0; i < cant; i++) q.nums.push(code);
  };
  const nps = nombresPuertas(d.puertas);
  (d.puertas || []).forEach((p, i) => put(nps[i], r(p.h), r(p.w), r(p.esp > 0 ? p.esp : e), 1, 'P' + (i + 1)));
  (d.fondos || []).forEach((g, i) => put('Fondo (respaldo)', r(g.h), r(g.w), r(g.esp > 0 ? g.esp : 0.3), 1, 'F' + (i + 1)));
  (d.reglas || []).forEach((g, i) => put('Regla', r(g.w), r(g.h), r(g.esp > 0 ? g.esp : e), 1, 'R' + (i + 1)));
  (d.cajones || []).forEach((c, i) => {
    const g = geomCajon(c, e, holg), code = 'C' + (i + 1);
    put('Cajón frente', g.frente.largo, g.frente.ancho, r(e), 1, code);
    put('Cajón lado', g.lado.largo, g.lado.ancho, r(e), 2, code);
    put('Cajón trasera', g.trasera.largo, g.trasera.ancho, r(e), 1, code);
    put('Cajón fondo', g.fondo.largo, g.fondo.ancho, r(e), 1, code);
  });
  return [...m.values()];
}
// Bisagras por puerta (según su alto) y correderas por cajón.
function bisagrasDe(h) { return h <= 100 ? 2 : h <= 150 ? 3 : h <= 200 ? 4 : 5; }
function herrajesPuertasCajones(d) {
  const out = [], pu = d.puertas || [], ca = d.cajones || [];
  if (pu.length) out.push({ nombre: 'Bisagras', cant: pu.reduce((t, p) => t + bisagrasDe(+p.h), 0), detalle: pu.map((p, i) => `P${i + 1}: ${bisagrasDe(+p.h)}`).join(', ') });
  if (ca.length) {
    const g = new Map();
    ca.forEach(c => { const k = r(c.prof); g.set(k, (g.get(k) || 0) + 1); });
    [...g].sort((a, b) => a[0] - b[0]).forEach(([prof, n]) => out.push({ nombre: `Correderas metálicas de ${fN(prof)} cm (pares)`, cant: n, detalle: `${n} cajón(es)` }));
  }
  return out;
}
// Puertas que cubren todo el frente (por delante, con 0,2 cm de luz alrededor y entre ellas). 1 puerta: bisagra izquierda.
function puertasPorDelante(A, H, n, e) {
  const w = r((A - 0.2 * (n + 1)) / n), out = [];
  for (let i = 0; i < n; i++) out.push({ x: r(0.2 + i * (w + 0.2)), y: 0.2, w, h: r(H - 0.4), esp: e, bisagra: n === 1 || i < n / 2 ? 'izq' : 'der' });
  if (n > 1) out.forEach((p, i) => { p.bisagra = i < n / 2 ? 'izq' : 'der'; });
  // las puertas de los extremos llevan la bisagra en el lado exterior
  if (n > 1) { out[0].bisagra = 'izq'; out[n - 1].bisagra = 'der'; }
  return out;
}
// Largo de corredera por defecto: lo más largo (de 5 en 5) que cabe en el fondo del mueble.
function profCorredera(P, e) { return Math.max(10, Math.min(60, Math.floor((P - e - 1) / 5) * 5)); }
// Espacios (entre divisiones) donde se pueden poner cajones: x0, x1 y hasta dónde llega el piso y el techo.
function espaciosDiseno(d) {
  const A = +d.ancho, Hh = +d.alto, nn = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const vs = (d.el || []).filter(x => !x.tubo && x.orient === 'V' && +x.largo >= Hh * 0.6).map(x => ({ x0: +x.x, x1: +x.x + +x.esp })).sort((a, b) => a.x0 - b.x0);
  const cortes = []; let cur = 0;
  vs.forEach(v => { if (v.x0 - cur > 1) cortes.push({ x0: r(cur), x1: r(v.x0) }); cur = Math.max(cur, v.x1); });
  if (A - cur > 1) cortes.push({ x0: r(cur), x1: r(A) });
  let yTop = 0, yBot = Hh;
  (d.el || []).filter(x => !x.tubo && x.orient !== 'V').forEach(x => {
    const n = nn(x.nombre);
    if (/piso|inferior|base/.test(n) && +x.y + +x.esp >= Hh - 5) yBot = Math.min(yBot, +x.y);
    if (/techo|superior|tapa/.test(n) && +x.y <= 5) yTop = Math.max(yTop, +x.y + +x.esp);
  });
  return cortes.map(c => Object.assign(c, { yTop: r(yTop), yBot: r(yBot) }));
}
// Regla (zócalo): solo tiene ancho y alto (no fondo). Tapa el hueco entre la parte de abajo del piso del mueble y el piso de la casa.
function reglaPorDefecto(d) {
  const e = +d.esp || 2, A = +d.ancho, Hh = +d.alto, esps = espaciosDiseno(d);
  const x0 = esps.length ? Math.min(...esps.map(s => s.x0)) : 0, x1 = esps.length ? Math.max(...esps.map(s => s.x1)) : A;
  const piso = (d.el || []).filter(x => !x.tubo && x.orient !== 'V' && /piso|inferior|base/.test(String(x.nombre).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')) && +x.y + +x.esp >= Hh * 0.5).sort((p, q) => q.y - p.y)[0];
  const base = piso ? +piso.y + +piso.esp : Hh;
  return { x: r(x0), y: r(base), w: r(x1 - x0), h: r(Hh - base), esp: e, hueco: Hh - base > 0.5 };
}
// Revisa puertas y cajones. Devuelve [{nivel:'error'|'aviso', texto}]
function revisarPuertasCajones(d) {
  const out = [], E = 0.05, A = +d.ancho, Hh = +d.alto, P = +d.prof, e = +d.esp || 2, holg = holguraDe(d);
  const pu = d.puertas || [], ca = d.cajones || [], rg = d.reglas || [], fd = d.fondos || [];
  if (!pu.length && !ca.length && !rg.length && !fd.length) return out;
  const pl = d.el && d.el.length ? calcularPlano(d) : { el: [] };
  const ov = (a, b) => ({ ox: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });
  const rc = x => ({ x: +x.x, y: +x.y, w: +x.w, h: +x.h });
  ca.forEach((c, i) => {
    const cod = `C${i + 1}`, R = rc(c);
    if (R.w < 20) out.push({ nivel: 'error', texto: `Cajón ${cod}: la abertura mide ${fN(R.w)} cm de ancho; con correderas de ${fN(holg)} cm por lado queda una caja de ${fN(R.w - 2 * holg)} cm. Hacelo más ancho (mínimo 20 cm).` });
    if (R.h < 8) out.push({ nivel: 'error', texto: `Cajón ${cod}: la abertura mide solo ${fN(R.h)} cm de alto; necesita al menos 8 cm.` });
    if (+c.prof > P - e - 1 + E) out.push({ nivel: 'error', texto: `Cajón ${cod}: la corredera de ${fN(+c.prof)} cm es más larga que el fondo útil del mueble (${fN(P - e - 1)} cm: fondo menos el frente y 1 cm de aire atrás). Usá una corredera más corta.` });
    if (+c.prof < 10) out.push({ nivel: 'aviso', texto: `Cajón ${cod}: la corredera de ${fN(+c.prof)} cm es muy corta.` });
    if (R.x < -E || R.y < -E || R.x + R.w > A + E || R.y + R.h > Hh + E) out.push({ nivel: 'error', texto: `Cajón ${cod} se sale del mueble.` });
    pl.el.forEach(x => {
      const o = ov(R, { x: x.x, y: x.y, w: x.x2 - x.x, h: x.y2 - x.y });
      if (o.ox > E && o.oy > E) out.push({ nivel: 'error', texto: `Cajón ${cod} choca con la pieza ${x.n}. ${x.nombre} (se montan ${fN(o.ox)} × ${fN(o.oy)} cm). El cajón tiene que ir en un espacio libre, entre dos tablas.` });
    });
    ca.forEach((c2, j) => {
      if (j <= i) return;
      const o = ov(R, rc(c2));
      if (o.ox > E && o.oy > E) out.push({ nivel: 'error', texto: `Los cajones ${cod} y C${j + 1} se montan ${fN(o.ox)} × ${fN(o.oy)} cm.` });
    });
    if (R.w >= 20 && geomCajon(c, e, holg).anchoCaja - 2 * e < 5) out.push({ nivel: 'aviso', texto: `Cajón ${cod}: queda muy angosto por dentro.` });
  });
  fd.forEach((g, i) => {
    const cod = `F${i + 1}`, R = rc(g);
    if (R.w < 1 || R.h < 1) out.push({ nivel: 'error', texto: `Fondo ${cod}: tiene medidas en cero. Ponele ancho y alto.` });
    if (R.x < -E || R.y < -E || R.x + R.w > A + E || R.y + R.h > Hh + E) out.push({ nivel: 'error', texto: `Fondo ${cod} se sale del mueble (${fN(A)} × ${fN(Hh)} cm).` });
    if (!(+g.esp > 0)) out.push({ nivel: 'aviso', texto: `Fondo ${cod}: no tiene espesor; se usó 0,3 cm.` });
  });
  rg.forEach((g, i) => {
    const cod = `R${i + 1}`, R = rc(g);
    if (R.w < 1 || R.h < 1) out.push({ nivel: 'error', texto: `Regla ${cod}: tiene medidas en cero. Ponele ancho y alto.` });
    if (R.x < -E || R.y < -E || R.x + R.w > A + E || R.y + R.h > Hh + E) out.push({ nivel: 'error', texto: `Regla ${cod} se sale del mueble (${fN(A)} × ${fN(Hh)} cm).` });
    pl.el.forEach(x => {
      const o = ov(R, { x: x.x, y: x.y, w: x.x2 - x.x, h: x.y2 - x.y });
      if (o.ox > E && o.oy > E) out.push({ nivel: 'error', texto: `Regla ${cod} choca con la pieza ${x.n}. ${x.nombre} (se montan ${fN(o.ox)} × ${fN(o.oy)} cm). La regla va en el hueco libre bajo el piso, entre los costados.` });
    });
  });
  pu.forEach((p, i) => {
    const cod = `P${i + 1}`, R = rc(p);
    if (R.x < -0.5 || R.y < -0.5 || R.x + R.w > A + 0.5 || R.y + R.h > Hh + 0.5) out.push({ nivel: 'aviso', texto: `Puerta ${cod} se sale del frente del mueble (${fN(A)} × ${fN(Hh)} cm).` });
    if (R.w > 60) out.push({ nivel: 'aviso', texto: `Puerta ${cod}: mide ${fN(R.w)} cm de ancho. Las puertas de más de 60 cm tienden a pandearse; conviene dividirlas en dos.` });
    pu.forEach((p2, j) => {
      if (j <= i) return;
      const o = ov(R, rc(p2));
      if (o.ox > E && o.oy > E) out.push({ nivel: 'error', texto: `Las puertas ${cod} y P${j + 1} se montan ${fN(o.ox)} × ${fN(o.oy)} cm.` });
    });
    const tapados = [];
    ca.forEach((c, j) => { const o = ov(R, rc(c)); if (o.ox > E && o.oy > E) tapados.push('C' + (j + 1)); });
    if (tapados.length) out.push({ nivel: 'aviso', texto: `La puerta ${cod} tapa ${tapados.length > 1 ? 'los cajones' : 'el cajón'} ${tapados.join(', ')}: para abrir ${tapados.length > 1 ? 'los cajones' : 'el cajón'} primero hay que abrir la puerta.` });
  });
  return out;
}

/* ====== VISTA 3D (modelo y mallas; el visor WebGL está más abajo, dentro de la interfaz) ====== */
// Convierte el diseño de frente en cajas 3D. Ejes: X = izquierda→derecha, Y = hacia arriba (0 = piso), Z = hacia el frente (0 = atrás).
// Cada pieza ocupa desde z = 0 (atrás) hasta z = su fondo (prof). El tubo para ropa es un cilindro centrado en el fondo del mueble.
function modelo3D(d, ab) {
  ab = ab || {};
  const A = +d.ancho || 0, Hh = +d.alto || 0, P = +d.prof || 0, esp0 = +d.esp || 2;
  const cajas = [], tubos = [], puertas = [], cajones = [], reglas = [], fondos = [];
  (d.el || []).forEach(e => {
    const x0 = +e.x, esp = +e.esp, largo = +e.largo;
    if (e.tubo) {
      tubos.push({ id: e.id, nombre: e.nombre, x0, x1: x0 + largo, cy: Hh - (+e.y + esp / 2), cz: P / 2, r: esp / 2 });
      return;
    }
    const horiz = e.orient !== 'V';
    const w = horiz ? largo : esp, h = horiz ? esp : largo, prof = +e.prof > 0 ? +e.prof : P;
    cajas.push({ id: e.id, nombre: e.nombre, x0, x1: x0 + w, y0: Hh - (+e.y + h), y1: Hh - +e.y, z0: 0, z1: prof });
  });
  // puertas: delante del mueble (z de P a P + espesor); el tirador queda en el borde contrario a la bisagra
  const nps3 = nombresPuertas(d.puertas);
  (d.puertas || []).forEach((p, i) => {
    const x0 = +p.x, x1 = +p.x + +p.w, y0 = Hh - (+p.y + +p.h), y1 = Hh - +p.y, e = +p.esp > 0 ? +p.esp : esp0, izq = p.bisagra !== 'der';
    const ty = Math.min(y1 - 10, Math.max(y0 + 10, Hh * 0.55)), tx = izq ? x1 - 4 : x0 + 2;
    puertas.push({ i, nombre: nps3[i], x0, x1, y0, y1, z0: P, z1: P + e, izq, px: izq ? x0 : x1,
      tirador: { x0: tx, x1: tx + 2, y0: Math.max(y0 + 1, ty - 7), y1: Math.min(y1 - 1, ty + 7), z0: P + e, z1: P + e + 1.5 } });
  });
  // fondos (respaldo): detrás del mueble, con su propio espesor (más delgado)
  (d.fondos || []).forEach((g, i) => { const e = +g.esp > 0 ? +g.esp : 0.3; fondos.push({ i, nombre: 'Fondo (respaldo)', x0: +g.x, x1: +g.x + +g.w, y0: Hh - (+g.y + +g.h), y1: Hh - +g.y, z0: -e, z1: 0 }); });
  // reglas (zócalo): a ras del frente, entre el piso del mueble y el piso de la casa
  (d.reglas || []).forEach((g, i) => { const e = +g.esp > 0 ? +g.esp : esp0; reglas.push({ i, nombre: 'Regla', x0: +g.x, x1: +g.x + +g.w, y0: Hh - (+g.y + +g.h), y1: Hh - +g.y, z0: P - e, z1: P }); });
  // cajones: frente a ras del frente del mueble, caja hacia atrás sobre las correderas
  const holg = holguraDe(d);
  (d.cajones || []).forEach((c, i) => {
    const g = geomCajon(c, esp0, holg), e = esp0, W = +c.w, prof = +c.prof;
    const xc = +c.x + W / 2, xa = xc - g.anchoCaja / 2, xb = xc + g.anchoCaja / 2;
    const yAb = Hh - (+c.y + +c.h), yb = yAb + LEVANTA_CAJA, zf0 = P - e, zb1 = P - e, zb0 = zb1 - prof;
    const bx = (nombre, x0, x1, y0, y1, z0, z1) => ({ nombre, x0, x1, y0, y1, z0, z1 });
    const yfr = yAb + DESCUENTO_FRENTE / 2;
    const cy = yfr + g.hFrente / 2;
    cajones.push({ i, prof, dz: 0, partes: [
      bx('Cajón frente', +c.x + DESCUENTO_FRENTE / 2, +c.x + W - DESCUENTO_FRENTE / 2, yfr, yfr + g.hFrente, zf0, P),
      bx('Cajón lado', xa, xa + e, yb, yb + g.hCaja, zb0, zb1),
      bx('Cajón lado', xb - e, xb, yb, yb + g.hCaja, zb0, zb1),
      bx('Cajón trasera', xa + e, xb - e, yb, yb + g.hCaja, zb0, zb0 + e),
      bx('Cajón fondo', xa + e, xb - e, yb, yb + e, zb0 + e, zb1),
    ], tirador: bx('Tirador', xc - Math.min(6, W / 4), xc + Math.min(6, W / 4), cy - 0.5, cy + 0.5, P, P + 1.5) });
  });
  const xs = [0, A], ys = [0, Hh], zs = [0, P];
  cajas.forEach(c => { xs.push(c.x0, c.x1); ys.push(c.y0, c.y1); zs.push(c.z0, c.z1); });
  tubos.forEach(t => { xs.push(t.x0, t.x1); ys.push(t.cy - t.r, t.cy + t.r); zs.push(t.cz - t.r, t.cz + t.r); });
  puertas.forEach(p => { xs.push(p.x0, p.x1); ys.push(p.y0, p.y1); zs.push(p.z0, p.z1 + 1.5); });
  cajones.forEach(c => c.partes.forEach(q => { xs.push(q.x0, q.x1); ys.push(q.y0, q.y1); zs.push(q.z0, q.z1); }));
  reglas.forEach(g => { xs.push(g.x0, g.x1); ys.push(g.y0, g.y1); zs.push(g.z0, g.z1); });
  fondos.forEach(g => { xs.push(g.x0, g.x1); ys.push(g.y0, g.y1); zs.push(g.z0, g.z1); });
  const pT = ab.p || 0, cT = ab.c || 0;
  if (puertas.length && pT > 0) zs.push(P + pT * Math.max(...puertas.map(p => p.x1 - p.x0)));
  if (cajones.length && cT > 0) zs.push(P + cT * 0.65 * Math.max(...cajones.map(c => c.prof)));
  const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z0: Math.min(...zs), z1: Math.max(...zs) };
  return { A, Hh, P, cajas, tubos, puertas, cajones, reglas, fondos, pT, cT, b };
}
function rgbHex(h) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(h || ''));
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0.8, 0.7, 0.5];
}
// Arma los vértices (pos 3 + normal 3 + color 3) de los triángulos y de las líneas (aristas, piso, rejilla).
function mallas3D(m, selId, colorFn, opts) {
  opts = opts || {};
  const tri = [], lin = [];
  const v = (arr, p, n, c) => arr.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]);
  const N0 = [0, 0, 0], tinta = [0.17, 0.13, 0.09], rojo = [0.88, 0, 0];
  const quad = (arr, p, n, c) => { [0, 1, 2, 0, 2, 3].forEach(i => v(arr, p[i], n, c)); };
  const linea = (p, q, c) => { v(lin, p, N0, c); v(lin, q, N0, c); };

  // piso y rejilla (cada 10 cm, más marcada cada 50)
  const mg = 30, gx0 = Math.floor((m.b.x0 - mg) / 10) * 10, gx1 = Math.ceil((m.b.x1 + mg) / 10) * 10;
  const gz0 = Math.floor((m.b.z0 - mg) / 10) * 10, gz1 = Math.ceil((m.b.z1 + mg) / 10) * 10;
  quad(tri, [[gx0, -0.05, gz1], [gx1, -0.05, gz1], [gx1, -0.05, gz0], [gx0, -0.05, gz0]], [0, 1, 0], [0.93, 0.89, 0.83]);
  if ((gx1 - gx0) / 10 <= 80 && (gz1 - gz0) / 10 <= 80) {
    for (let x = gx0; x <= gx1; x += 10) linea([x, 0, gz0], [x, 0, gz1], x % 50 === 0 ? [0.72, 0.65, 0.55] : [0.85, 0.79, 0.7]);
    for (let z = gz0; z <= gz1; z += 10) linea([gx0, 0, z], [gx1, 0, z], z % 50 === 0 ? [0.72, 0.65, 0.55] : [0.85, 0.79, 0.7]);
  }
  const fc = colorFn ? colorFn : () => '#d9b585';
  const idf = q => q;
  const caja = (c, col, ec, T, Tn) => {
    T = T || idf; Tn = Tn || idf;
    const { x0, x1, y0, y1, z0, z1 } = c;
    const f = (n, p) => quad(tri, p.map(T), Tn(n), col);
    f([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
    f([0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
    f([1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
    f([-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
    f([0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
    f([0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]].map(T);
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => linea(P[a], P[b], ec));
  };
  m.cajas.forEach(c => caja(c, rgbHex(fc(c.nombre)), c.id === selId ? rojo : tinta));
  (m.reglas || []).forEach(g => caja(g, rgbHex(fc('Regla')), tinta));
  (m.fondos || []).forEach(g => caja(g, rgbHex(fc('Fondo (respaldo)')), tinta));
  // cajones (se deslizan hacia el frente) y puertas (giran sobre su bisagra)
  const gris = [0.25, 0.25, 0.27];
  (m.cajones || []).forEach(c => {
    const dz = (m.cT || 0) * 0.65 * c.prof, T = q => [q[0], q[1], q[2] + dz];
    c.partes.forEach(q => caja(q, rgbHex(fc(q.nombre)), tinta, T));
    caja(c.tirador, gris, tinta, T);
  });
  (m.puertas || []).forEach(p => {
    const phi = (p.izq ? -1 : 1) * (100 * Math.PI / 180) * (m.pT || 0), cs = Math.cos(phi), sn = Math.sin(phi), px = p.px, pz = p.z0;
    const T = q => [px + (q[0] - px) * cs + (q[2] - pz) * sn, q[1], pz - (q[0] - px) * sn + (q[2] - pz) * cs];
    const Tn = n => [n[0] * cs + n[2] * sn, n[1], -n[0] * sn + n[2] * cs];
    caja(p, rgbHex(fc(p.nombre)), tinta, T, Tn);
    caja(p.tirador, gris, tinta, T, Tn);
  });
  const NS = 20;
  m.tubos.forEach(t => {
    const col = rgbHex(fc(t.nombre)), sel = t.id === selId, ec = sel ? rojo : tinta;
    for (let i = 0; i < NS; i++) {
      const a0 = i / NS * 2 * Math.PI, a1 = (i + 1) / NS * 2 * Math.PI;
      const p = a => [t.cy + t.r * Math.cos(a), t.cz + t.r * Math.sin(a)], n = a => [0, Math.cos(a), Math.sin(a)];
      const q0 = p(a0), q1 = p(a1);
      [[t.x0, q0, a0], [t.x1, q0, a0], [t.x1, q1, a1], [t.x0, q0, a0], [t.x1, q1, a1], [t.x0, q1, a1]].forEach(([x, q, a]) => v(tri, [x, q[0], q[1]], n(a), col));
      [[t.x0, -1], [t.x1, 1]].forEach(([x, sg]) => { v(tri, [x, t.cy, t.cz], [sg, 0, 0], col); v(tri, [x, q0[0], q0[1]], [sg, 0, 0], col); v(tri, [x, q1[0], q1[1]], [sg, 0, 0], col); });
      linea([t.x0, q0[0], q0[1]], [t.x0, q1[0], q1[1]], ec); linea([t.x1, q0[0], q0[1]], [t.x1, q1[0], q1[1]], ec);
    }
    [[0, 6], [5, 11], [10, 16], [15, 1]].forEach(([k]) => { const a = k / 20 * 2 * Math.PI; const y = t.cy + t.r * Math.cos(a), z = t.cz + t.r * Math.sin(a); linea([t.x0, y, z], [t.x1, y, z], ec); });
  });
  if (opts.caja) { // caja del mueble (ancho × alto × fondo) como referencia
    const { A, Hh, P } = m, g = [0.55, 0.5, 0.42];
    const Q = [[0, 0, 0], [A, 0, 0], [A, Hh, 0], [0, Hh, 0], [0, 0, P], [A, 0, P], [A, Hh, P], [0, Hh, P]];
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => linea(Q[a], Q[b], g));
  }
  return { tri: new Float32Array(tri), lin: new Float32Array(lin), nTri: tri.length / 9, nLin: lin.length / 9 };
}
// Matrices 4×4 (columna mayor) para el visor
function m4mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function m4persp(f, asp, n, fa) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (fa + n) / (n - fa); o[11] = -1; o[14] = 2 * fa * n / (n - fa); return o; }
function m4look(e, c, u) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
}
const VISTAS_3D = { iso: [35, 22], frente: [0, 0], lado: [90, 0], atras: [180, 0], arriba: [0, 88] };

/* ====== IDEA (texto) → DISEÑO ====== */
// Interpreta una descripción en español ("closet de 120 de ancho, 200 de alto y 55 de fondo con 4 repisas...") con reglas
// (no usa inteligencia artificial ni internet) y arma el diseño de frente con las mismas convenciones del diseñador.
const PAL_NUM = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
const IDEA_TIPOS = [
  { id: 'mesa_noche', re: /mesa\s*(de\s*)?noche|mesita|velador|nochero/, nombre: 'Mesa de noche', A: 45, H: 55, P: 40, rep: 1, cajones: 1 },
  { id: 'zapatera', re: /zapater/, nombre: 'Zapatera', A: 80, H: 110, P: 30, rep: 5 },
  { id: 'perchero', re: /perchero/, nombre: 'Perchero', A: 100, H: 180, P: 40, tubo: 1, rep: 1 },
  { id: 'closet', re: /closet|armario|ropero|guardarropa|placard/, nombre: 'Closet', A: 120, H: 200, P: 55, div: 1, tubo: 1, tuboLado: 'izq', rep: 4, repLado: 'der' },
  { id: 'librero', re: /librero|biblioteca|libreria|estanteria|estante/, nombre: 'Librero', A: 80, H: 180, P: 30, rep: 4 },
  { id: 'comoda', re: /comoda|cajonera/, nombre: 'Cómoda', A: 100, H: 80, P: 45, rep: 0, cajones: 3 },
  { id: 'tv', re: /\btv\b|television|televisor|\brack\b/, nombre: 'Mueble de TV', A: 150, H: 50, P: 40, div: 2, rep: 1 },
  { id: 'gabinete', re: /gabinete|alacena|aparador/, nombre: 'Gabinete', A: 80, H: 90, P: 40, rep: 1, puertas: 2 },
  { id: 'escritorio', re: /escritorio|mesa de trabajo/, nombre: 'Escritorio', A: 120, H: 75, P: 60, escritorio: true },
  { id: 'mesa', re: /\bmesa\b/, nombre: 'Mesa', A: 120, H: 75, P: 70, escritorio: true, aviso: 'Una mesa se dibuja como un tablero con dos laterales (vista de frente). Si tiene patas, usá la plantilla “Mesa / Escritorio”.' },
];
const IDEA_EJEMPLOS = [
  'Closet de 120 de ancho, 200 de alto y 55 de fondo con tubo para ropa a la izquierda y 4 repisas a la derecha',
  'Perchero de 94 de ancho, 180 de alto y 40 de fondo con una división y un tubo',
  'Librero de 1.20 m de ancho por 2 m de alto y 30 de fondo con 5 repisas',
  'Mueble de TV de 150 x 50 x 40 con 2 divisiones y 1 repisa',
  'Escritorio de 140 de largo, 75 de alto y 60 de fondo',
  'Zapatera con 5 repisas',
  'Cómoda de 100 de ancho, 80 de alto y 45 de fondo con 3 cajones',
  'Closet de 120 de ancho, 200 de alto y 55 de fondo con 2 puertas, tubo para ropa a la izquierda y 3 cajones a la derecha',
];

function interpretarIdea(texto, defs) {
  defs = defs || {};
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/(\d),(\d)/g, '$1.$2').replace(/×/g, ' x ').replace(/\s+/g, ' ').trim();
  if (!t) return { ok: false, motivo: 'vacio' };
  const avisos = [], supuestos = [];
  let tipo = null, mejor = Infinity;
  IDEA_TIPOS.forEach(ti => { const m = ti.re.exec(t); if (m && m.index < mejor) { mejor = m.index; tipo = ti; } });

  // ---- medidas ----
  const UN = '(mm|milimetros?|centimetros?|metros?|mts?|cm|m)';
  const aCm = (v, u, esDim) => { v = parseFloat(v); if (!u) return esDim && v <= 4.5 ? v * 100 : v; if (/^(metros?|mts?|m)$/.test(u)) return v * 100; if (/^(mm|milimetros?)$/.test(u)) return v / 10; return v; };
  const KW = { A: 'ancho|anchura|largo|longitud', H: 'alto|altura|alta', P: 'fondo|profundidad|profundo' };
  const dim = {};
  Object.keys(KW).forEach(k => {
    const m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UN}?\\s*(?:de\\s+)?(?:${KW[k]})\\b`).exec(t)
      || new RegExp(`\\b(?:${KW[k]})\\s*(?:de|:|=|es de|son|mide)?\\s*(\\d+(?:\\.\\d+)?)\\s*${UN}?`).exec(t);
    if (m) dim[k] = aCm(m[1], m[2], true);
  });
  const n3 = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UN}?\\s*(?:x|por)\\s*(\\d+(?:\\.\\d+)?)\\s*${UN}?\\s*(?:x|por)\\s*(\\d+(?:\\.\\d+)?)\\s*${UN}?`).exec(t);
  const n2 = n3 ? null : new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UN}?\\s*(?:x|por)\\s*(\\d+(?:\\.\\d+)?)\\s*${UN}?`).exec(t);
  let dedujo = false;
  if (n3) { [['A', 1, 2], ['H', 3, 4], ['P', 5, 6]].forEach(([k, i, j]) => { if (dim[k] === undefined) { dim[k] = aCm(n3[i], n3[j], true); dedujo = true; } }); }
  else if (n2) { [['A', 1, 2], ['H', 3, 4]].forEach(([k, i, j]) => { if (dim[k] === undefined) { dim[k] = aCm(n2[i], n2[j], true); dedujo = true; } }); }
  if (dedujo) supuestos.push('Medidas escritas con “x” o “por”: las leí en el orden ancho × alto × fondo.');
  let esp = null;
  const me = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UN}?\\s*(?:de\\s+)?(?:espesor|grosor|grueso)`).exec(t)
    || new RegExp(`(?:espesor|grosor|grueso|tablas?|laminas?|melamina|madera|material)\\s*(?:de|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*${UN}?`).exec(t);
  if (me) { const v = aCm(me[1], me[2], false); if (v >= 0.5 && v <= 6) esp = v; }

  // ---- elementos: repisas, divisiones, tubos, puertas ----
  const NUM = '(\\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)';
  const cant = x => /^\d+$/.test(x) ? parseInt(x, 10) : PAL_NUM[x];
  const clausulas = t.split(/[,;.]| y | e | con | ademas | tambien | mas /).map(c => c.trim()).filter(Boolean);
  const buscar = (sin, con, pluralDef) => {
    const todo = [sin, con].filter(Boolean).join('|'), out = [];
    const numRe = new RegExp(`\\b${NUM}\\s+(?:[a-z]+\\s+)?(?:${todo})\\b`), sinRe = new RegExp(`\\b(?:${sin})\\b`), negRe = new RegExp(`\\bsin\\s+(?:[a-z]+\\s+)?(?:${todo})\\b`);
    clausulas.forEach(c => {
      const lado = /izquierd/.test(c) ? 'izq' : /derech/.test(c) ? 'der' : /\b(cada|ambos|ambas|todos los|todas las|por lado|en los dos)\b/.test(c) ? 'cada' : undefined;
      if (negRe.test(c)) { out.push({ n: 0, lado }); return; }
      const nm = numRe.exec(c);
      if (nm) { out.push({ n: cant(nm[1]), lado }); return; }
      const sm = sinRe.exec(c);
      if (sm) out.push({ n: /s$/.test(sm[0]) ? pluralDef : 1, lado });
    });
    return out;
  };
  let reps = buscar('repisas?|entrepanos?|baldas?', 'estantes?|nivel(?:es)?', 3);
  let divs = buscar('divisi(?:on|ones)|divisor(?:es)?|particion(?:es)?|parantes?|separador(?:es)?', '', 2);
  let tubos = buscar('tubos?|barras? para ropa|barras? colgadoras?|colgador(?:es)?|barra', '', 2);
  let puertasE = buscar('puertas?', '', 2);
  let cajonesE = buscar('cajon(?:es)?|gavetas?|gaveteros?', '', 3);
  const mEsp = new RegExp(`\\b${NUM}\\s+(?:partes|espacios|secciones|compartimientos?|compartimentos?|columnas|cuerpos|modulos)\\b`).exec(t);
  let div = divs.reduce((a, d0) => a + d0.n, 0), mencionado = reps.length + divs.length + tubos.length + puertasE.length + cajonesE.length > 0;
  if (mEsp && cant(mEsp[1]) >= 2) { div = cant(mEsp[1]) - 1; mencionado = true; }
  const otros = /respaldo|espejo|ruedas|luz led/.test(t);
  if (otros) avisos.push('Los respaldos, espejos y otros accesorios no se dibujan.');

  if (!tipo && !mencionado && dim.A === undefined && dim.H === undefined && dim.P === undefined) {
    return { ok: false, motivo: 'no-entendi' };
  }
  const base = tipo || { id: 'mueble', nombre: 'Mueble', A: 80, H: 180, P: 35 };
  if (!tipo) supuestos.push('No dijiste qué mueble es: lo dibujé como un mueble con caja, techo, piso y lo que describiste.');
  if (tipo && tipo.aviso) avisos.push(tipo.aviso);
  const sp = { nombre: base.nombre, escritorio: !!base.escritorio, tipo: base.id };
  const dimen = (k, nom) => { if (dim[k] !== undefined) return dim[k]; supuestos.push(`No indicaste ${nom}: usé ${base[k]} cm.`); return base[k]; };
  sp.A = dimen('A', 'el ancho'); sp.H = dimen('H', 'el alto'); sp.P = dimen('P', 'el fondo');
  sp.e = esp !== null ? esp : (defs.esp > 0 ? defs.esp : 1.8);
  if (esp === null) supuestos.push(`Espesor de las tablas: ${fN(sp.e)} cm (el del diseñador). Podés decir, por ejemplo, “tablas de 1.6”.`);
  if (sp.A < 20 || sp.A > 400) { avisos.push(`El ancho de ${fN(sp.A)} cm es raro: lo dejé en ${sp.A < 20 ? 20 : 400} cm.`); sp.A = Math.max(20, Math.min(400, sp.A)); }
  if (sp.H < 20 || sp.H > 300) { avisos.push(`El alto de ${fN(sp.H)} cm es raro: lo dejé en ${sp.H < 20 ? 20 : 300} cm.`); sp.H = Math.max(20, Math.min(300, sp.H)); }
  if (sp.P < 10 || sp.P > 100) { avisos.push(`El fondo de ${fN(sp.P)} cm es raro: lo dejé en ${sp.P < 10 ? 10 : 100} cm.`); sp.P = Math.max(10, Math.min(100, sp.P)); }

  if (mencionado || !tipo) {
    sp.div = div; sp.reps = reps.filter(x => x.n > 0); sp.tubos = tubos.filter(x => x.n > 0); sp.puertas = puertasE.reduce((a, x) => a + x.n, 0);
    sp.cajones = cajonesE.filter(x => x.n > 0);
  } else { // solo dijo qué mueble es: se usan los elementos típicos
    sp.div = base.div || 0; sp.reps = base.rep ? [{ n: base.rep, lado: base.repLado }] : []; sp.tubos = base.tubo ? [{ n: base.tubo, lado: base.tuboLado }] : []; sp.puertas = base.puertas || 0;
    sp.cajones = base.cajones ? [{ n: base.cajones, lado: undefined }] : [];
    if (sp.div || sp.reps.length || sp.tubos.length || sp.puertas || sp.cajones.length) supuestos.push(`No dijiste qué lleva: usé lo típico de ${base.nombre.toLowerCase()} (${[sp.div ? sp.div + ' división' : '', sp.tubos.length ? 'tubo para ropa' : '', sp.reps.length ? sp.reps[0].n + ' repisa(s)' : '', sp.puertas ? sp.puertas + ' puertas' : '', sp.cajones.length ? sp.cajones[0].n + ' cajón(es)' : ''].filter(Boolean).join(', ')}).`);
  }
  if (sp.div === 0 && !sp.escritorio && [...sp.reps, ...sp.tubos, ...sp.cajones].some(x => x.lado === 'izq' || x.lado === 'der')) {
    sp.div = 1; supuestos.push('Hablaste del lado izquierdo y del derecho: agregué 1 división en el centro.');
  }
  const maxDiv = Math.max(0, Math.floor((sp.A - 2 * sp.e) / (20 + sp.e)) - 1);
  if (sp.div > maxDiv) { avisos.push(`Con ${fN(sp.A)} cm de ancho caben como máximo ${maxDiv} división(es) (espacios de al menos 20 cm): puse ${maxDiv}.`); sp.div = maxDiv; }
  return { ok: true, spec: sp, supuestos, avisos };
}

// A partir de la especificación arma el diseño de frente ({ancho, alto, prof, esp, el[]}) y las piezas adicionales (puertas).
function construirIdea(sp) {
  const e = sp.e, A = sp.A, H = sp.H, P = sp.P, avisos = [], resumen = [], supuestos0 = [];
  const id = () => Date.now() + Math.random();
  const el = [];
  const pieza = (tipo, nombre, orient, largo, x, y, extra) => el.push(Object.assign({ id: id(), tipo, nombre, orient, largo: r(largo), esp: e, prof: P, x: r(x), y: r(y) }, extra || {}));
  const titulo = `${sp.nombre}: ${fN(A)} de ancho × ${fN(H)} de alto × ${fN(P)} de fondo (cm), tablas de ${fN(e)} cm`;
  resumen.push(titulo);

  // ---- espacios (compartimientos) ----
  let k, cw, comp;
  if (sp.escritorio) {
    pieza('h', 'Tablero', 'H', A, 0, 0);
    pieza('costado', 'Costado', 'V', H - e, 0, e); pieza('costado', 'Costado', 'V', H - e, A - e, e);
    k = 1; cw = A - 2 * e; comp = [{ x0: e, w: cw }];
    if (sp.div) avisos.push('En un escritorio no se dibujan divisiones.');
    if (sp.tubos.length) avisos.push('En un escritorio no se dibuja el tubo para ropa.');
    resumen.push('Un tablero con dos laterales (vista de frente).');
  } else {
    pieza('costado', 'Costado', 'V', H, 0, 0); pieza('costado', 'Costado', 'V', H, A - e, 0);
    pieza('techo', 'Techo / superior', 'H', A - 2 * e, e, 0); pieza('piso', 'Piso / inferior', 'H', A - 2 * e, e, H - e);
    const n = sp.div; k = n + 1; cw = (A - 2 * e - n * e) / k; comp = [];
    for (let j = 0; j < k; j++) comp.push({ x0: e + j * (cw + e), w: cw });
    for (let j = 1; j <= n; j++) pieza('division', 'División', 'V', H - 2 * e, comp[j].x0 - e, e);
    if (n) resumen.push(`${n} ${n > 1 ? 'divisiones' : 'división'}: ${k} espacios de ${fN(cw)} cm de ancho`);
  }
  const nombreEsp = j => k === 1 ? 'el espacio' : (j === 0 ? 'el espacio izquierdo' : j === k - 1 ? 'el espacio derecho' : `el espacio ${j + 1}`);
  const en = j => k === 1 ? '' : ` en ${nombreEsp(j)}`;
  const lista = (lado) => lado === 'izq' ? [0] : lado === 'der' ? [k - 1] : comp.map((_, j) => j);

  // ---- tubos ----
  const diam = 3, yTubo = e + 5;
  if (!sp.escritorio) sp.tubos.forEach(tu => {
    if (tu.lado === 'izq' || tu.lado === 'der' || tu.lado === 'cada' || (tu.n > 1 && tu.n === k && k > 1)) {
      const js = tu.lado === 'izq' || tu.lado === 'der' ? lista(tu.lado) : comp.map((_, j) => j);
      js.forEach(j => { for (let q = 0; q < (tu.lado === 'izq' || tu.lado === 'der' ? tu.n : 1); q++) { pieza('tubo', 'Tubo para ropa', 'H', comp[j].w, comp[j].x0, yTubo + q * 105, { esp: diam, prof: 0, tubo: true }); } comp[j].tubo = true; });
      resumen.push(`Tubo para ropa en ${js.length > 1 ? 'cada espacio' : nombreEsp(js[0])}`);
    } else {
      for (let q = 0; q < tu.n; q++) pieza('tubo', 'Tubo para ropa', 'H', A - 2 * e, e, yTubo + q * 105, { esp: diam, prof: 0, tubo: true });
      comp.forEach(c => { c.tubo = true; });
      resumen.push(`${tu.n > 1 ? tu.n + ' tubos' : 'Tubo para ropa'}${k > 1 ? ' en todo el ancho (cruza la división: hay que hacerle un agujero; el plano de armado te dice dónde)' : ''}`);
    }
  });

  // ---- cajones (se apilan desde el piso; encima quedan las repisas) ----
  const bajoPiso = sp.escritorio ? H : H - e;
  const cajones = [];
  comp.forEach(c => { c.nRep = 0; c.nCaj = 0; });
  sp.reps.forEach(rp => { lista(rp.lado).forEach(j => { comp[j].nRep += rp.n; }); });
  if (sp.cajones && sp.cajones.length && sp.escritorio) avisos.push('En un escritorio no se dibujan cajones.');
  else if (sp.cajones && sp.cajones.length) {
    sp.cajones.forEach(cj => {
      let js;
      if (cj.lado === 'izq' || cj.lado === 'der' || cj.lado === 'cada') js = lista(cj.lado);
      else if (k === 1) js = [0];
      else { js = [k - 1]; supuestos0.push(`No dijiste en qué espacio van los cajones: los puse en ${nombreEsp(k - 1)}. Podés decir “a la izquierda” o “en cada espacio”.`); }
      js.forEach(j => { comp[j].nCaj += cj.n; });
    });
  }
  const profC = profCorredera(P, e);
  comp.forEach((c, j) => {
    if (!c.nCaj) return;
    const libre = bajoPiso - e;
    let n = c.nCaj;
    if (c.w < 20) { avisos.push(`${nombreEsp(j)[0].toUpperCase() + nombreEsp(j).slice(1)} mide ${fN(c.w)} cm de ancho: es muy angosto para cajones con correderas (mínimo 20 cm). No puse cajones ahí.`); c.nCaj = 0; return; }
    const maxN = Math.max(1, Math.floor(libre / 8));
    if (n > maxN) { avisos.push(`En ${nombreEsp(j)} caben como máximo ${maxN} cajones de 8 cm de alto o más: puse ${maxN}.`); n = maxN; }
    let hC = r(c.nRep > 0 ? Math.min(20, libre * 0.6 / n) : libre / n);
    if (hC > 30) hC = 25; // cajones muy altos no son prácticos: quedan 25 cm y encima va el resto
    c.nCaj = n; c.cajTop = r(bajoPiso - n * hC);
    for (let q = 0; q < n; q++) cajones.push({ x: r(c.x0), y: r(bajoPiso - (n - q) * hC), w: r(c.w), h: hC, prof: profC });
    resumen.push(`${n > 1 ? n + ' cajones' : '1 cajón'}${en(j)}: abertura de ${fN(c.w)} × ${fN(hC)} cm cada uno, correderas de ${fN(profC)} cm`);
  });

  // ---- repisas ----
  comp.forEach((c, j) => {
    const bajoPiso = c.cajTop !== undefined ? c.cajTop : (sp.escritorio ? H : H - e);
    const colgar = !!c.tubo;
    let top = sp.escritorio ? e : e;
    if (colgar) top = (H - 2 * e) >= 150 ? e + 105 : e + 20;
    if (colgar && bajoPiso - top < 30) top = e + 20;
    const libre = bajoPiso - top;
    let m = c.nRep;
    const maxM = Math.max(0, Math.floor((libre - 10) / (10 + e)));
    if (m > maxM) { if (m > 0) avisos.push(`En ${nombreEsp(j)} no caben ${m} repisas con una separación de al menos 10 cm: puse ${maxM}.`); m = maxM; }
    if (m > 15) m = 15;
    const gap = m ? (libre - m * e) / (m + 1) : 0;
    for (let i = 1; i <= m; i++) pieza('repisa', 'Repisa', 'H', c.w, c.x0, top + i * gap + (i - 1) * e);
    if (colgar) {
      const finColgar = m ? top + gap : bajoPiso, libreColgar = finColgar - (yTubo + diam);
      if (libreColgar < 90) avisos.push(`Bajo el tubo de ${nombreEsp(j)} quedan solo ${fN(libreColgar)} cm libres para colgar (para ropa larga conviene 120 cm o más). Probá con menos repisas o más alto.`);
      else resumen.push(`Para colgar${en(j)}: ${fN(libreColgar)} cm libres bajo el tubo`);
    }
    if (m) resumen.push(`${m} repisa${m > 1 ? 's' : ''}${en(j)}, ${m === 1 ? 'centrada' : `separadas ${fN(gap)} cm entre sí`}`);
  });

  // ---- puertas (por delante, con bisagras en los extremos) ----
  const piezas = [];
  let puertas = [];
  if (sp.puertas > 0 && !sp.escritorio) {
    const n = Math.min(sp.puertas, 6);
    if (sp.puertas > n) avisos.push(`Puse ${n} puertas como máximo.`);
    puertas = puertasPorDelante(A, H, n, e);
    resumen.push(`${n} puerta${n > 1 ? 's' : ''} por delante de ${fN(puertas[0].w)} × ${fN(puertas[0].h)} cm, con bisagras ${n > 1 ? 'en los extremos' : 'a la izquierda'}`);
  } else if (sp.puertas > 0) avisos.push('En un escritorio no se agregan puertas.');
  return { diseno: { ancho: A, alto: H, prof: P, esp: e, el, puertas, cajones, holgura: HOLG_DEF }, piezas, resumen, avisos, supuestos: supuestos0 };
}

/* ====== INTERFAZ ====== */
if (typeof document !== 'undefined') {
  // Proyectos independientes: cada uno guarda su propio estado (muebles, habitaciones, tablas que venden). El primero usa la clave de siempre.
  const CLAVE_PROY = 'calcMuebles_proyectos_v1';
  function leerProyectos() {
    try {
      const p = JSON.parse(localStorage.getItem(CLAVE_PROY));
      if (p && Array.isArray(p.lista) && p.lista.length && p.lista.some(x => x.id === p.activo)) return p;
    } catch (e) {}
    return { activo: 'p1', lista: [{ id: 'p1', nombre: 'Proyecto 1' }] };
  }
  const proyectos = leerProyectos();
  const claveDe = id => id === 'p1' ? 'calcMuebles_v1' : 'calcMuebles_v1_' + id;
  const CLAVE = claveDe(proyectos.activo);
  function guardarProyectos() { localStorage.setItem(CLAVE_PROY, JSON.stringify(proyectos)); }
  let estado = cargar();
  let vistaActual = 'cortes';
  let subActual = 'necesito', ideaNueva = false;
  // Cada mueble es del Diseñador ('manual', lo dibuja ella) o de Contame tu idea ('idea', lo dibuja la app con su texto).
  function origenDe(m) { return m && m.origen === 'idea' ? 'idea' : 'manual'; }

  function porDefecto() {
    return {
      plantilla: 'mesa',
      valores: {},
      piezas: [], v2: true,
      stock: [
        { nombre: 'Tabla 2×30×300', largo: 300, ancho: 30, espesor: 2, precio: 0 },
        { nombre: 'Tabla 2.5×20×300', largo: 300, ancho: 20, espesor: 2.5, precio: 0 },
        { nombre: 'Tabla 3×30×300', largo: 300, ancho: 30, espesor: 3, precio: 0 },
        { nombre: 'Tabla 7×7×300', largo: 300, ancho: 7, espesor: 7, precio: 0 },
      ],
      kerf: 0.3, rotar: false, unir: true, notas: '',
      diseno: nuevoDiseno(),
    };
  }
  function nuevoDiseno() { return { ancho: 80, alto: 180, prof: 30, esp: 2, el: [], puertas: [], cajones: [], reglas: [], fondos: [], holgura: HOLG_DEF }; }
  function migrar(s) {
    if (!Array.isArray(s.muebles) || !s.muebles.length) {
      s.muebles = [{ nombre: 'Mueble 1', diseno: s.diseno || nuevoDiseno(), piezas: s.piezas || [] }];
      s.activo = 0;
    }
    s.muebles.forEach((m, i) => {
      if (!m.nombre) m.nombre = 'Mueble ' + (i + 1);
      if (!m.diseno) m.diseno = nuevoDiseno();
      if (!m.diseno.el) m.diseno.el = [];
      if (!Array.isArray(m.diseno.puertas)) m.diseno.puertas = [];
      if (!Array.isArray(m.diseno.cajones)) m.diseno.cajones = [];
      if (!Array.isArray(m.diseno.reglas)) m.diseno.reglas = [];
      if (!Array.isArray(m.diseno.fondos)) m.diseno.fondos = [];
      if (!(m.diseno.holgura >= 0)) m.diseno.holgura = HOLG_DEF;
      if (!m.diseno.prof) m.diseno.prof = 30;
      if (!m.diseno.esp) m.diseno.esp = 2;
      if (!Array.isArray(m.piezas)) m.piezas = [];
      if (m.incluir === undefined) m.incluir = true;
      if (!m.uid) m.uid = Date.now() + Math.random();
      if (m.origen !== 'idea') m.origen = (s.ideaUid && m.uid === s.ideaUid) ? 'idea' : 'manual';
    });
    if (!s.muebles.some(m => m.origen === 'manual')) s.muebles.push({ nombre: 'Mueble ' + (s.muebles.length + 1), diseno: nuevoDiseno(), piezas: [], incluir: true, uid: Date.now() + Math.random(), origen: 'manual' });
    if (!Array.isArray(s.habs) || !s.habs.length) s.habs = [nuevaHab(1)];
    s.habs.forEach((hb, i) => {
      if (!hb.nombre) hb.nombre = 'Habitación ' + (i + 1);
      if (!(hb.ancho > 0)) hb.ancho = 400;
      if (!(hb.largo > 0)) hb.largo = 300;
      if (!Array.isArray(hb.items)) hb.items = [];
      hb.items.forEach(it => { if (!it.tipo) it.tipo = 'mueble'; if (!it.rot) it.rot = 0; if (esL(it)) ajustarL(it); });
      const g0 = geomHab(hb);
      if (hb.paredes) { hb.ancho = g0.w; hb.largo = g0.h; }
      hb.items.filter(it => it.tipo === 'puerta').forEach(p => {
        if (p.pared === undefined) { p.pared = 0; p.pos = Math.max(0, Math.min(g0.walls[0].len - p.w, p.x || 0)); p.bisagra = 'ini'; p.afuera = false; }
        ubicarPuerta(g0, p);
      });
    });
    if (!(s.habActiva >= 0 && s.habActiva < s.habs.length)) s.habActiva = 0;
    if (!s.presetsHab || typeof s.presetsHab !== 'object') s.presetsHab = {};
    if (!Array.isArray(s.misPresets)) s.misPresets = [];
    if (typeof s.ideaTexto !== 'string') s.ideaTexto = '';
    if (!s.habPaso || typeof s.habPaso !== 'object') s.habPaso = { on: false, cm: 60 };
    if (!(s.activo >= 0 && s.activo < s.muebles.length)) s.activo = 0;
    s.diseno = s.muebles[s.activo].diseno;
    s.piezas = s.muebles[s.activo].piezas;
    return s;
  }
  function serializar() {
    sincronizar();
    return JSON.stringify(Object.assign({}, estado, { diseno: undefined, piezas: undefined }));
  }
  function sincronizar() {
    const m = estado.muebles[estado.activo];
    m.diseno = estado.diseno; m.piezas = estado.piezas;
  }
  function valoresIniciales(k) {
    const o = {};
    PLANTILLAS[k].campos.forEach(c => o[c[0]] = c[2]);
    return o;
  }
  function cargar() {
    try {
      const s = JSON.parse(localStorage.getItem(CLAVE));
      if (s && s.stock && (s.piezas || s.muebles)) {
        // Migración: antes el diseño se copiaba a la lista; ahora el diseño se calcula solo.
        if (!s.v2) { s.v2 = true; if (s.diseno && s.diseno.el && s.diseno.el.length) s.piezas = []; }
        return migrar(s);
      }
    } catch (e) {}
    return migrar(porDefecto());
  }
  // Historial para deshacer/rehacer (por mueble, solo mientras la página está abierta): guarda el diseño y las piezas adicionales.
  const historiales = new Map();
  let restaurando = false, ultimaEntrada = 0;
  document.addEventListener('input', () => { ultimaEntrada = Date.now(); }, true);
  function registrarHistorial() {
    if (restaurando) return;
    const m = estado.muebles[estado.activo]; if (!m) return;
    const h = historiales.get(m.uid) || { atras: [], adelante: [], ultimo: null, t: 0 };
    historiales.set(m.uid, h);
    const s = JSON.stringify({ d: estado.diseno, p: estado.piezas });
    if (h.ultimo === null) { h.ultimo = s; return; }
    if (s === h.ultimo) return;
    const ahora = Date.now(), esTecla = ahora - ultimaEntrada < 100, tecleo = esTecla && h.tipo === 't' && ahora - h.t < 1500; // varias teclas seguidas = un solo paso
    ultimaEntrada = 0; h.tipo = esTecla ? 't' : 'o';
    if (!tecleo || !h.atras.length) h.atras.push(h.ultimo);
    if (h.atras.length > 60) h.atras.shift();
    h.ultimo = s; h.t = ahora; h.adelante = [];
    if (typeof actualizarUndo === 'function') actualizarUndo();
  }
  function guardar() { registrarHistorial(); localStorage.setItem(CLAVE, serializar()); }
  const $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => '₡' + Math.round(n).toLocaleString('es-CR');
  const num = n => (Math.round(n * 100) / 100).toString().replace('.', ',');

  function pintarPlantilla() {
    const sel = $('plantilla');
    sel.innerHTML = Object.entries(PLANTILLAS).map(([k, p]) => `<option value="${k}">${p.nombre}</option>`).join('');
    sel.value = estado.plantilla;
    const t = PLANTILLAS[estado.plantilla];
    const vals = Object.assign(valoresIniciales(estado.plantilla), estado.valores[estado.plantilla] || {});
    const custom = estado.plantilla === 'otro';
    $('btn-generar').hidden = custom;
    $('plantilla-campos').innerHTML = custom ? '<p class="hint">Sin plantilla: digitá tus piezas (nombre, medidas, espesor y cantidad) en la sección 2 con “+ Agregar pieza”. Las piezas que ya tengas se conservan.</p>' : t.campos.map(c =>
      `<label>${c[1]} (cm)<input type="number" step="0.1" min="0" data-campo="${c[0]}" value="${vals[c[0]]}"></label>`).join('');
    pintarVista();
  }
  function leerValores() {
    const v = {};
    document.querySelectorAll('[data-campo]').forEach(i => v[i.dataset.campo] = parseFloat(i.value) || 0);
    estado.valores[estado.plantilla] = v;
    return v;
  }
  function pintarVista() {
    const v = leerValores();
    $('vista-mueble').innerHTML = PLANTILLAS[estado.plantilla].dibujo(v);
  }

  function pintarPiezas() {
    $('p-todas').checked = false;
    $('tabla-piezas').tBodies[0].innerHTML = estado.piezas.map((p, i) => `<tr>
      <td><input type="checkbox" data-selp="${i}"></td>
      <td><input data-t="piezas" data-i="${i}" data-k="nombre" value="${esc(p.nombre)}"></td>
      <td><input type="number" step="0.1" min="0" data-t="piezas" data-i="${i}" data-k="largo" value="${p.largo}"></td>
      <td><input type="number" step="0.1" min="0" data-t="piezas" data-i="${i}" data-k="ancho" value="${p.ancho}"></td>
      <td><input type="number" step="0.1" min="0" data-t="piezas" data-i="${i}" data-k="espesor" value="${p.espesor}"></td>
      <td><input type="number" step="1" min="1" data-t="piezas" data-i="${i}" data-k="cant" value="${p.cant}"></td>
      <td><button class="danger" data-del="piezas" data-i="${i}" title="Eliminar esta pieza">🗑</button></td></tr>`).join('');
  }
  function pintarStock() {
    $('tabla-stock').tBodies[0].innerHTML = estado.stock.map((p, i) => `<tr>
      <td><input data-t="stock" data-i="${i}" data-k="nombre" value="${esc(p.nombre)}"></td>
      <td><input type="number" step="0.1" min="0" data-t="stock" data-i="${i}" data-k="largo" value="${p.largo}"></td>
      <td><input type="number" step="0.1" min="0" data-t="stock" data-i="${i}" data-k="ancho" value="${p.ancho}"></td>
      <td><input type="number" step="0.1" min="0" data-t="stock" data-i="${i}" data-k="espesor" value="${p.espesor}"></td>
      <td><input type="number" step="1" min="0" data-t="stock" data-i="${i}" data-k="precio" value="${p.precio || 0}"></td>
      <td><button class="danger" data-del="stock" data-i="${i}" title="Eliminar esta tabla">🗑</button></td></tr>`).join('');
  }

  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset && t.dataset.t) {
      const v = t.dataset.k === 'nombre' ? t.value : parseFloat(t.value) || 0;
      estado[t.dataset.t][+t.dataset.i][t.dataset.k] = v;
      guardar();
    } else if (t.dataset && t.dataset.campo) { pintarVista(); guardar(); }
    else if (t.id === 'kerf') { estado.kerf = parseFloat(t.value) || 0; guardar(); }
    else if (t.id === 'rotar') { estado.rotar = t.checked; guardar(); }
    else if (t.id === 'unir') { estado.unir = t.checked; guardar(); }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.del) { estado[b.dataset.del].splice(+b.dataset.i, 1); guardar(); b.dataset.del === 'piezas' ? pintarPiezas() : pintarStock(); }
  });
  $('plantilla').addEventListener('change', e => { estado.plantilla = e.target.value; pintarPlantilla(); guardar(); });
  $('btn-generar').addEventListener('click', () => {
    const v = leerValores();
    const nuevas = PLANTILLAS[estado.plantilla].piezas(v);
    if (estado.piezas.length && !confirm('Esto reemplaza las piezas adicionales actuales (las del diseño no cambian). ¿Continuar?')) return;
    estado.piezas = nuevas; guardar(); pintarPiezas();
  });
  $('btn-add-pieza').addEventListener('click', () => {
    estado.piezas.push({ nombre: 'Pieza', largo: 50, ancho: 10, espesor: 2.5, cant: 1 }); guardar(); pintarPiezas();
  });
  $('p-todas').addEventListener('change', e => {
    document.querySelectorAll('[data-selp]').forEach(c => c.checked = e.target.checked);
  });
  $('btn-borrar-sel').addEventListener('click', () => {
    const idx = [...document.querySelectorAll('[data-selp]')].filter(c => c.checked).map(c => +c.dataset.selp);
    if (!idx.length) { alert('Marcá primero las piezas que querés borrar (casilla a la izquierda).'); return; }
    if (!confirm(`¿Borrar ${idx.length} pieza(s)?`)) return;
    estado.piezas = estado.piezas.filter((_, i) => !idx.includes(i)); guardar(); pintarPiezas();
  });
  $('btn-limpiar-piezas').addEventListener('click', () => {
    if (confirm('¿Borrar todas las piezas?')) { estado.piezas = []; guardar(); pintarPiezas(); }
  });
  $('btn-add-stock').addEventListener('click', () => {
    estado.stock.push({ nombre: 'Tabla nueva', largo: 240, ancho: 20, espesor: 2.5, precio: 0 }); guardar(); pintarStock();
  });
  $('btn-imprimir').addEventListener('click', () => window.print());

  $('btn-export').addEventListener('click', () => {
    sincronizar();
    const blob = new Blob([JSON.stringify(Object.assign({}, estado, { diseno: undefined, piezas: undefined }), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mueble-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
  });
  $('btn-import').addEventListener('click', () => $('file-import').click());
  $('file-import').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result);
        if ((!Array.isArray(d.piezas) && !Array.isArray(d.muebles)) || !Array.isArray(d.stock)) throw 0;
        if (!confirm('Esto reemplaza el proyecto actual. ¿Continuar?')) return;
        estado = migrar(Object.assign(porDefecto(), d)); guardar(); iniciar();
      } catch (err) { alert('Archivo no válido.'); }
    };
    rd.readAsText(f);
  });

  const dibujosAbiertos = ab => { document.querySelectorAll('#esquemas details.tabla-sch').forEach(dt => { dt.open = ab; }); $('esq-det').open = true; };
  $('esq-contraer').addEventListener('click', () => dibujosAbiertos(false));
  $('esq-expandir').addEventListener('click', () => dibujosAbiertos(true));
  // al imprimir, todo desplegable se abre (si no, los dibujos contraídos salen vacíos) y después vuelve a como estaba
  let abiertosAntes = null;
  window.addEventListener('beforeprint', () => { abiertosAntes = [...document.querySelectorAll('details')].map(dt => [dt, dt.open]); abiertosAntes.forEach(([dt]) => { dt.open = true; }); });
  window.addEventListener('afterprint', () => { if (abiertosAntes) abiertosAntes.forEach(([dt, o]) => { dt.open = o; }); abiertosAntes = null; });
  $('btn-calcular').addEventListener('click', () => {
    if (!incluidos().length) { alert('Marcá con ✔ al menos una pestaña (mueble) para incluir en el cálculo.'); return; }
    const plan = calcularPlan(todasLasPiezas(), estado.stock, estado.kerf, true, estado.unir);
    pintarResultado(plan);
  });

  function pintarResultado(plan) {
    $('resultado').hidden = false;
    expandir($('resultado'));
    const multi = incluidos().length > 1;
    const nomM = i => estado.muebles[i] ? estado.muebles[i].nombre : '';
    const hayPrecio = plan.costoTotal > 0;
    $('resumen').innerHTML = `<div class="kpis">
      <div class="kpi"><b>${plan.totalTablas}</b><span>tablas en total a comprar</span></div>
      ${plan.grupos.map(g => `<div class="kpi"><b>${g.n}</b><span>${esc(g.stock.nombre)}<br>${g.stock.largo}×${g.stock.ancho}×${g.stock.espesor} cm · desperdicio ${Math.round(g.desperdicio * 100)}%</span></div>`).join('')}
      ${hayPrecio ? `<div class="kpi"><b>${fmt(plan.costoTotal)}</b><span>costo estimado</span></div>` : ''}
    </div>`;
    const malos = incluidos().filter(i => estado.muebles[i].diseno.el.length && (revisarDiseno(estado.muebles[i].diseno).problemas.some(p => p.nivel === 'error') || revisarPuertasCajones(estado.muebles[i].diseno).some(p => p.nivel === 'error'))).map(i => estado.muebles[i].nombre);
    $('rev-aviso').innerHTML = malos.length ? `<div class="aviso">⚠ Las piezas de ${malos.map(esc).join(', ')} tienen medidas que no calzan entre sí. Revisalas en “✅ Revisar medidas” antes de cortar.</div>` : '';
    const noInc = estado.muebles.filter(m => m.incluir === false).map(m => m.nombre);
    $('incluidos-res').innerHTML = estado.muebles.length > 1
      ? `<p class="hint">Calculado con: <b>${incluidos().map(i => esc(estado.muebles[i].nombre)).join(', ')}</b>${noInc.length ? ` · No incluidos: ${noInc.map(esc).join(', ')}` : ''}</p>` : '';
    $('notas-print').textContent = estado.notas ? '📝 ' + estado.notas : '';
    $('avisos').innerHTML = plan.errores.map(m => `<div class="aviso">⚠️ ${esc(m)}</div>`).join('') +
      plan.grupos.filter(g => g.tiras).map(g => `<div class="aviso nota">ℹ️ En ${g.espesor} cm, ${g.tiras} tiras se deben unir con cola para armar piezas más anchas que la tabla (las tiras ya incluyen su corte).</div>`).join('');

    $('lista-cortes').innerHTML = plan.grupos.map(g => {
      const filas = new Map();
      g.tablas.forEach((t, ti) => t.piezas.forEach(p => {
        const k = `${p.m}|${p.nombre}|${p.lw}|${p.lh}`;
        if (!filas.has(k)) filas.set(k, { nombre: p.nombre, m: p.m, w: p.lw, h: p.lh, cant: 0, tablas: new Map(), nums: [], giradas: 0 });
        const f = filas.get(k); f.cant++; if (p.n !== undefined) f.nums.push(p.n);
        const tk = f.tablas.get(ti + 1) || { n: 0, rot: 0 }; tk.n++; if (p.rot) { tk.rot++; f.giradas++; } f.tablas.set(ti + 1, tk);
      }));
      return `<div class="grupo"><b>Espesor ${g.espesor} cm — ${esc(g.stock.nombre)}</b>
      <table class="cortes"><thead><tr><th>Pieza</th>${multi ? '<th>Mueble</th>' : ''}<th title="Número de la pieza en el Plano de armado"># pieza</th><th>Largo</th><th>Ancho</th><th>Cant.</th><th>En tabla #</th></tr></thead><tbody>
      ${[...filas.values()].map(f => `<tr><td><i class="sw" style="background:${colorDe(f.nombre)}"></i>${esc(f.nombre)}</td>${multi ? `<td>${esc(nomM(f.m))}</td>` : ''}<td><b>${f.nums.length ? ordNums(f.nums).map(etq).join(', ') : '—'}</b></td><td>${num(f.w)}</td><td>${num(f.h)}</td><td>${f.cant}</td><td>${[...f.tablas].sort((a, b) => a[0] - b[0]).map(([tn, v]) => tn + (v.rot ? (v.rot === v.n ? ' ↻' : ` (${v.rot} ↻)`) : '')).join(', ')}</td></tr>`).join('')}
      </tbody></table>
      ${[...filas.values()].some(f => f.giradas) ? '<p class="hint">↻ = esa pieza va <b>girada</b> en la tabla (su largo queda a lo ancho de la tabla). La medida sigue siendo <b>largo × ancho</b>, como la escribiste.</p>' : ''}</div>`;
    }).join('');

    const mats = todosLosMateriales();
    if (mats.length) $('lista-cortes').innerHTML += `<div class="grupo"><b>Otros materiales (no se cortan de tabla)</b><ul>${mats.map(m => `<li>${m.cant} × ${esc(m.nombre)}${multi ? ' (' + esc(m.mueble) + ')' : ''}: ${num(m.largo)} cm de largo, Ø ${num(m.diametro)} cm</li>`).join('')}</ul></div>`;
    const hers = incluidos().flatMap(i => herrajesPuertasCajones(estado.muebles[i].diseno).map(h => Object.assign({}, h, { mueble: estado.muebles[i].nombre })));
    if (hers.length) $('lista-cortes').innerHTML += `<div class="grupo"><b>Herrajes (se compran aparte)</b><ul>${hers.map(h => `<li>${h.cant} × ${esc(h.nombre)}${multi ? ' (' + esc(h.mueble) + ')' : ''} <span class="hint">${esc(h.detalle)}</span></li>`).join('')}</ul></div>`;
    const nombresRes = [];
    plan.grupos.forEach(g => g.tablas.forEach(t => t.piezas.forEach(p => nombresRes.push(p.nombre))));
    $('leyenda-res').innerHTML = leyendaHTML(nombresRes);
    let extra = '';
    if (multi) {
      extra += `<p class="hint"><b>Muebles:</b> ${incluidos().map(i => `<b>M${i + 1}</b> = ${esc(estado.muebles[i].nombre)}`).join(' · ')}</p>`;
      if (!plan.errores.length) {
        const separado = incluidos().reduce((t, i) => t + calcularPlan(piezasDeMueble(i), estado.stock, estado.kerf, true, estado.unir).totalTablas, 0);
        const ahorro = separado - plan.totalTablas;
        extra += ahorro > 0
          ? `<div class="aviso nota">♻ Cortando todos los muebles juntos y aprovechando los sobrantes comprás <b>${plan.totalTablas}</b> tablas en vez de ${separado} (cada mueble por separado). ¡Ahorrás ${ahorro}!</div>`
          : `<div class="aviso nota">ℹ Cortando por separado necesitarías ${separado} tablas; juntos ${plan.totalTablas}.</div>`;
      }
      extra += '<p class="hint">Los recuadros rojos punteados son sobrantes (retazos) que aún podés aprovechar. El <b>#número</b> de cada pieza es el mismo del Plano de armado.</p>';
    } else extra = '<p class="hint">Los recuadros rojos punteados son sobrantes (retazos) que aún podés aprovechar. El <b>#número</b> de cada pieza es el mismo del Plano de armado.</p>';
    $('leyenda-res').innerHTML += extra;
    $('esquemas').innerHTML = plan.grupos.map(g => g.tablas.map((t, ti) => {
      const W = g.stock.largo, H = g.stock.ancho, sc = 800 / W, fs = Math.max(Math.min(H * sc * 0.28, 14), 7);
      const rects = t.piezas.map(p => {
        const pre = [multi ? `M${p.m + 1}` : '', p.n !== undefined ? etq(p.n) : ''].filter(Boolean).join(' '), dim = `${num(p.lw)}×${num(p.lh)}${p.rot ? ' ↻' : ''}`;
        const corto = String(p.nombre).split(/[ /(]/)[0], ancho = p.w * sc * 0.96, cw = fs * 0.64;
        const opciones = [[pre, p.nombre, dim], [pre, corto, dim], [pre, dim], [pre], [p.n !== undefined ? etq(p.n) : '']].map(a => a.filter(Boolean).join(' '));
        const txt = opciones.find(o => o && o.length * cw <= ancho) || '';
        const rotulo = esc(txt);
        return `<g><rect x="${p.x * sc}" y="${p.y * sc}" width="${p.w * sc}" height="${p.h * sc}" fill="${colorDe(p.nombre)}" stroke="#333" stroke-width="1"/>
        ${txt ? `<text x="${(p.x + p.w / 2) * sc}" y="${(p.y + p.h / 2) * sc}" font-size="${fs}" font-weight="bold" fill="#000" stroke="none" text-anchor="middle" dominant-baseline="middle">${rotulo}</text>` : ''}</g>`;
      }).join('');
      const retazos = retazosDe(t, W, H, estado.kerf, 5).map(z => {
        const dimz = `${num(z.w)}×${num(z.h)}`, cwz = fs * 0.9 * 0.64, anchoz = z.w * sc * 0.96;
        const txtz = [`sobra ${dimz}`, dimz].find(o => o.length * cwz <= anchoz) || '';
        return `<g><rect x="${z.x * sc}" y="${z.y * sc}" width="${z.w * sc}" height="${z.h * sc}" fill="none" stroke="#c33" stroke-width="1.5" stroke-dasharray="6 4"/>
        ${txtz ? `<text x="${(z.x + z.w / 2) * sc}" y="${(z.y + z.h / 2) * sc}" font-size="${fs * 0.9}" font-weight="bold" fill="#000" stroke="none" text-anchor="middle" dominant-baseline="middle">${txtz}</text>` : ''}</g>`;
      }).join('');
      return `<details class="tabla-sch" open><summary><small>Tabla #${ti + 1} · ${esc(g.stock.nombre)} (${W}×${H}×${g.stock.espesor} cm)${t.piezas.some(p => p.rot) ? ' · incluye piezas giradas' : ''}</small></summary>
      <svg viewBox="0 0 800 ${H * sc}">${rects}${retazos}</svg></details>`;
    }).join('')).join('');
    $('resultado').scrollIntoView({ behavior: 'smooth' });
  }


  /* ---- Muebles ---- */
  function pintarTabs() {
    $('m-tabs').innerHTML = estado.muebles.map((m, i) => origenDe(m) !== 'manual' ? '' : `<span class="tabw${m.incluir === false ? ' off' : ''}"><input type="checkbox" data-inc="${i}" title="Incluir en el cálculo de tablas"${m.incluir !== false ? ' checked' : ''}><button class="tab${i === estado.activo ? ' act' : ''}" data-mi="${i}">${esc(m.nombre)}</button></span>`).join('');
    $('ia-tabs').innerHTML = estado.muebles.map((m, i) => origenDe(m) !== 'idea' ? '' : `<span class="tabw${m.incluir === false ? ' off' : ''}"><button class="tab${i === estado.activo ? ' act' : ''}" data-iami="${i}">💡 ${esc(m.nombre)}</button></span>`).join('')
      || '<p class="hint">Todavía no hay ideas dibujadas. Escribí tu idea y tocá “Dibujar mi idea”.</p>';
    pintarFiltro();
  }
  function cuentaPiezas(mu) { return piezasDesdeDiseno(mu.diseno.el).concat(piezasPuertasCajones(mu.diseno), mu.piezas || []).reduce((t, p) => t + (+p.cant || 0), 0); }
  function pintarFiltro() {
    const n = estado.muebles.filter(m => m.incluir !== false).length;
    $('inc-resumen').textContent = `🪑 Muebles que voy a hacer: ${n} de ${estado.muebles.length} ▾`;
    $('inc-lista').innerHTML = estado.muebles.map((m, i) => `<label class="${m.incluir === false ? 'off' : ''}"><input type="checkbox" data-incf="${i}"${m.incluir !== false ? ' checked' : ''}> <b>${origenDe(m) === 'idea' ? '💡 ' : ''}${esc(m.nombre)}</b> <span class="hint">${cuentaPiezas(m)} piezas</span></label>`).join('');
  }
  function cambiaInclusion() { guardar(); pintarTabs(); $('m-total').textContent = textoTotal(); }
  $('inc-lista').addEventListener('change', ev => {
    const c = ev.target.closest('input[data-incf]'); if (!c) return;
    estado.muebles[+c.dataset.incf].incluir = c.checked; cambiaInclusion();
  });
  $('inc-todos').addEventListener('click', () => { estado.muebles.forEach(m => { m.incluir = true; }); cambiaInclusion(); });
  $('inc-ninguno').addEventListener('click', () => { estado.muebles.forEach(m => { m.incluir = false; }); cambiaInclusion(); });
  function pintarMuebles() {
    pintarTabs();
    $('m-nombre').value = estado.muebles[estado.activo].nombre;
    $('m-del').disabled = estado.muebles.filter(m => origenDe(m) === 'manual').length < 2 || origenDe(estado.muebles[estado.activo]) !== 'manual';
    $('m-total').textContent = textoTotal();
  }
  function irAMueble(i) {
    sincronizar();
    estado.activo = i;
    estado.diseno = estado.muebles[i].diseno; estado.piezas = estado.muebles[i].piezas;
    (estado.ultimoUid = estado.ultimoUid || {})[origenDe(estado.muebles[i])] = estado.muebles[i].uid;
    ideaNueva = false;
    selId = null; guardar(); iniciar();
  }
  // Quita un mueble y deja activo otro del mismo tipo (sin mezclar los diseños).
  function quitarMueble(idx) {
    sincronizar();
    const origen = origenDe(estado.muebles[idx]);
    estado.muebles.splice(idx, 1);
    let j = -1;
    estado.muebles.forEach((m, k) => { if (origenDe(m) === origen && (j < 0 || k <= idx)) j = k; });
    if (j < 0) j = Math.max(0, Math.min(idx, estado.muebles.length - 1));
    estado.activo = j; estado.diseno = estado.muebles[j].diseno; estado.piezas = estado.muebles[j].piezas;
    irAMueble(j);
  }
  $('m-tabs').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (b) irAMueble(+b.dataset.mi);
  });
  $('m-tabs').addEventListener('change', ev => {
    const c = ev.target.closest('input[data-inc]'); if (!c) return;
    estado.muebles[+c.dataset.inc].incluir = c.checked; guardar(); pintarTabs(); $('m-total').textContent = textoTotal();
  });
  $('m-nombre').addEventListener('input', ev => {
    estado.muebles[estado.activo].nombre = ev.target.value || ('Mueble ' + (estado.activo + 1)); guardar(); pintarTabs();
  });
  $('m-add').addEventListener('click', () => {
    sincronizar();
    estado.muebles.push({ nombre: 'Mueble ' + (estado.muebles.length + 1), diseno: nuevoDiseno(), piezas: [], uid: Date.now() + Math.random(), origen: 'manual' });
    irAMueble(estado.muebles.length - 1);
  });
  $('m-dup').addEventListener('click', () => {
    sincronizar();
    const o = estado.muebles[estado.activo], c = JSON.parse(JSON.stringify(o));
    c.nombre = o.nombre + ' (opción 2)';
    c.incluir = true; c.origen = 'manual';
    c.uid = Date.now() + Math.random();
    c.diseno.el.forEach(e => e.id = Date.now() + Math.random());
    estado.muebles.push(c);
    irAMueble(estado.muebles.length - 1);
  });
  $('m-del').addEventListener('click', () => {
    if (estado.muebles.filter(m => origenDe(m) === 'manual').length < 2 || origenDe(estado.muebles[estado.activo]) !== 'manual') return;
    if (!confirm(`¿Eliminar "${estado.muebles[estado.activo].nombre}" con todo su diseño?`)) return;
    quitarMueble(estado.activo);
  });

  /* ---- Proyectos ---- */
  function pintarProyectos() {
    $('proy-sel').innerHTML = proyectos.lista.map(p => `<option value="${esc(p.id)}"${p.id === proyectos.activo ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('');
    $('proy-del').disabled = proyectos.lista.length < 2;
  }
  function irAProyecto(id) { guardar(); proyectos.activo = id; guardarProyectos(); location.reload(); }
  const proyActual = () => proyectos.lista.find(p => p.id === proyectos.activo);
  $('proy-sel').addEventListener('change', ev => irAProyecto(ev.target.value));
  $('proy-nuevo').addEventListener('click', () => {
    const n = (prompt('Nombre del proyecto nuevo (empieza vacío, con sus propias tablas que venden):', 'Proyecto ' + (proyectos.lista.length + 1)) || '').trim();
    if (!n) return;
    const id = 'p' + Date.now();
    proyectos.lista.push({ id, nombre: n });
    irAProyecto(id);
  });
  $('proy-dup').addEventListener('click', () => {
    const n = (prompt('Nombre de la copia:', proyActual().nombre + ' (copia)') || '').trim();
    if (!n) return;
    guardar();
    const id = 'p' + Date.now();
    localStorage.setItem(claveDe(id), localStorage.getItem(CLAVE) || serializar());
    proyectos.lista.push({ id, nombre: n });
    irAProyecto(id);
  });
  $('proy-ren').addEventListener('click', () => {
    const n = (prompt('Nuevo nombre del proyecto:', proyActual().nombre) || '').trim();
    if (!n) return;
    proyActual().nombre = n; guardarProyectos(); pintarProyectos();
  });
  $('proy-del').addEventListener('click', () => {
    if (proyectos.lista.length < 2) return;
    const p = proyActual();
    if (!confirm(`¿Eliminar el proyecto “${p.nombre}” con todos sus muebles, habitaciones y tablas? No se puede deshacer. (Si no estás segura, primero usá “Exportar proyecto”.)`)) return;
    localStorage.removeItem(CLAVE);
    proyectos.lista = proyectos.lista.filter(x => x.id !== p.id);
    proyectos.activo = proyectos.lista[0].id; guardarProyectos(); location.reload();
  });
  pintarProyectos();

  /* ---- Notas ---- */
  $('notas').addEventListener('input', e => { estado.notas = e.target.value; guardar(); });

  /* ---- Diseñador ---- */
  const NS = 'http://www.w3.org/2000/svg';
  let selId = null, arrastre = null;
  function dis() { if (!estado.diseno) estado.diseno = nuevoDiseno(); if (!estado.diseno.puertas) estado.diseno.puertas = []; if (!estado.diseno.cajones) estado.diseno.cajones = []; if (!estado.diseno.reglas) estado.diseno.reglas = []; if (!estado.diseno.fondos) estado.diseno.fondos = []; if (!(estado.diseno.holgura >= 0)) estado.diseno.holgura = HOLG_DEF; if (!estado.diseno.prof) estado.diseno.prof = 30; if (!estado.diseno.esp) estado.diseno.esp = 2; return estado.diseno; }
  function rectDe(e) { return e.orient === 'V' ? { w: e.esp, h: e.largo } : { w: e.largo, h: e.esp }; }

  function pintarCanvas() {
    const d = dis(), cv = $('d-canvas'), pad = Math.max(d.ancho, d.alto) * 0.05 + 2;
    cv.setAttribute('viewBox', `${-pad} ${-pad} ${d.ancho + 2 * pad} ${d.alto + 2 * pad}`);
    const fs = Math.max(d.ancho, d.alto) / 45;
    let g = `<rect x="0" y="0" width="${d.ancho}" height="${d.alto}" fill="#fff" stroke="#999" stroke-dasharray="2 2" stroke-width=".3"/>`;
    for (let x = 10; x < d.ancho; x += 10) g += `<line x1="${x}" y1="0" x2="${x}" y2="${d.alto}" stroke="#eee" stroke-width=".2"/>`;
    for (let y = 10; y < d.alto; y += 10) g += `<line x1="0" y1="${y}" x2="${d.ancho}" y2="${y}" stroke="#eee" stroke-width=".2"/>`;
    g += `<text x="${d.ancho / 2}" y="${d.alto + pad - 1}" font-size="${fs}" text-anchor="middle">${d.ancho} cm · fondo ${d.prof} cm</text>`;
    g += `<text transform="translate(${-pad + fs},${d.alto / 2}) rotate(-90)" font-size="${fs}" text-anchor="middle">${d.alto} cm</text>`;
    d.el.forEach(e => {
      const q = rectDe(e);
      g += `<rect class="el${e.id === selId ? ' sel' : ''}${e.tubo ? ' tubo' : ''}" ${e.tubo ? `rx="${q.h / 2}"` : ''} data-id="${e.id}" style="fill:${colorDe(e.nombre)}" x="${e.x}" y="${e.y}" width="${q.w}" height="${q.h}"/>`;
      const medidas = e.tubo ? `${num(e.largo)} cm · Ø${num(e.esp)}` : `${num(e.largo)}×${num(e.prof)}×${num(e.esp)}`;
      const largoVisible = Math.max(q.w, q.h), fz = fs * 0.8, anchoCh = fz * 0.55;
      let txt = `${e.nombre} ${medidas}`;
      if (txt.length * anchoCh > largoVisible * 0.95) txt = medidas;
      if (txt.length * anchoCh <= largoVisible * 0.98) {
        const cx = e.x + q.w / 2, cy = e.y + q.h / 2, vert = q.h > q.w;
        const attrs = `font-size="${fz}" text-anchor="middle" dominant-baseline="middle" stroke="#fff" stroke-width="${fz * 0.22}" paint-order="stroke" stroke-linejoin="round"`;
        g += vert
          ? `<text transform="translate(${cx},${cy}) rotate(-90)" ${attrs}>${esc(txt)}</text>`
          : `<text x="${cx}" y="${cy}" ${attrs}>${esc(txt)}</text>`;
      }
    });
    if ($('pc-ver') && $('pc-ver').checked) {
      (d.fondos || []).forEach((q, i) => {
        g += `<g pointer-events="none"><rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="#cdb891" fill-opacity=".22" stroke="#8a7a55" stroke-width=".4" stroke-dasharray="3 1.5"/>
          <text x="${+q.x + +q.w - 1}" y="${+q.y + +q.h - 1}" font-size="${fs * 0.7}" text-anchor="end" fill="#5c4d2a" stroke="#fff" stroke-width="${fs * 0.12}" paint-order="stroke">F${i + 1} fondo ${fN(q.w)}×${fN(q.h)}×${fN(q.esp)}</text></g>`;
      });
      (d.reglas || []).forEach((q, i) => {
        g += `<g pointer-events="none"><rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="#d9a066" fill-opacity=".6" stroke="#8a5a1a" stroke-width=".35"/>
          <text x="${+q.x + +q.w / 2}" y="${+q.y + +q.h / 2}" font-size="${Math.min(fs * 0.7, Math.max(1, q.h * 0.8))}" text-anchor="middle" dominant-baseline="middle" fill="#4a2f0a" stroke="#fff" stroke-width="${fs * 0.12}" paint-order="stroke">R${i + 1} ${fN(q.w)}×${fN(q.h)}</text></g>`;
      });
      (d.cajones || []).forEach((c, i) => {
        const hy = +c.y + +c.h / 2;
        g += `<g pointer-events="none"><rect x="${c.x + 0.2}" y="${c.y + 0.2}" width="${Math.max(0, c.w - 0.4)}" height="${Math.max(0, c.h - 0.4)}" fill="#7fd1a8" fill-opacity=".5" stroke="#2a7d57" stroke-width=".35"/>
          <line x1="${c.x + c.w / 2 - Math.min(6, c.w / 4)}" y1="${hy}" x2="${c.x + c.w / 2 + Math.min(6, c.w / 4)}" y2="${hy}" stroke="#1d5c40" stroke-width="${fs * 0.18}" stroke-linecap="round"/>
          <text x="${c.x + c.w / 2}" y="${Math.min(+c.y + +c.h - 1, hy + fs * 1.1)}" font-size="${fs * 0.7}" text-anchor="middle" fill="#1d5c40" stroke="#fff" stroke-width="${fs * 0.15}" paint-order="stroke">C${i + 1}</text></g>`;
      });
      (d.puertas || []).forEach((p, i) => {
        const hx = p.bisagra === 'der' ? +p.x + +p.w : +p.x, tx = p.bisagra === 'der' ? +p.x + 3 : +p.x + +p.w - 3;
        const nomP = nombresPuertas(d.puertas)[i], abajo = /abajo/.test(nomP);
        g += `<g pointer-events="none"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${colorDe(nomP)}" fill-opacity="${abajo ? .55 : .28}" stroke="${abajo ? '#5c3a17' : '#a87b1a'}" stroke-width=".4" stroke-dasharray="1.5 1"/>
          <line x1="${hx}" y1="${+p.y + 2}" x2="${hx}" y2="${+p.y + +p.h - 2}" stroke="#a87b1a" stroke-width="${fs * 0.3}"/>
          <line x1="${tx}" y1="${+p.y + +p.h / 2 - 6}" x2="${tx}" y2="${+p.y + +p.h / 2 + 6}" stroke="#6b4c0c" stroke-width="${fs * 0.18}" stroke-linecap="round"/>
          <text x="${+p.x + +p.w / 2}" y="${+p.y + fs * 1.4}" font-size="${fs * 0.7}" text-anchor="middle" fill="${abajo ? '#3b2410' : '#6b4c0c'}" stroke="#fff" stroke-width="${fs * 0.15}" paint-order="stroke">P${i + 1}</text></g>`;
      });
    }
    const plc = calcularPlano(d);
    plc.ts.forEach(t => pasaPor(t, plc.vs, plc.A).forEach(v => {
      const rr = Math.max((t.esp + 0.2) / 2 + 0.8, 1.6);
      g += `<circle pointer-events="none" cx="${v.x + v.w / 2}" cy="${t.y + t.h / 2}" r="${rr}" fill="none" stroke="#fff" stroke-width="${fs * 0.3}"/><circle pointer-events="none" cx="${v.x + v.w / 2}" cy="${t.y + t.h / 2}" r="${rr}" fill="none" stroke="#222" stroke-width="${fs * 0.12}" stroke-dasharray="${fs * 0.3} ${fs * 0.2}"/>`;
    }));
    cv.innerHTML = g;
    const iv = $('ia-canvas');
    if (iv) { iv.setAttribute('viewBox', cv.getAttribute('viewBox')); iv.innerHTML = g; $('ia-vista-nombre').textContent = estado.muebles[estado.activo].nombre; $('ia-vista').hidden = origenDe(estado.muebles[estado.activo]) !== 'idea' || !(d.el.length || d.puertas.length || d.cajones.length); }
    pintarResumenDiseno();
    pedir3D();
  }
  function piezasDeMueble(i) {
    sincronizar();
    const mu = estado.muebles[i];
    return piezasDesdeDiseno(mu.diseno.el, numerosDeDiseno(mu.diseno)).concat(piezasPuertasCajones(mu.diseno), mu.piezas).map(p => Object.assign({}, p, { m: i }));
  }
  function incluidos() { return estado.muebles.map((m, i) => i).filter(i => estado.muebles[i].incluir !== false); }
  function todasLasPiezas() { return incluidos().flatMap(i => piezasDeMueble(i)); }
  function textoTotal() {
    const inc = incluidos(), act = estado.muebles[estado.activo];
    const tot = todasLasPiezas().reduce((t, p) => t + p.cant, 0);
    if (estado.muebles.length < 2) return 'Si agregás otro mueble, sus piezas se cortan junto con las de este y se aprovechan los pedazos que sobran. También sirve para guardar otra opción de diseño.';
    let t = `Marcá con ✔ las pestañas que querés incluir en el cálculo de tablas. Ahora: ${inc.length} de ${estado.muebles.length} (${tot} piezas en total).`;
    if (act.incluir === false) t += ` ⚠ “${act.nombre}” NO está incluido en el cálculo.`;
    return t;
  }
  function todosLosMateriales() {
    sincronizar();
    return estado.muebles.flatMap((mu, i) => mu.incluir === false ? [] : materialesDesdeDiseno(mu.diseno.el).map(x => Object.assign({}, x, { mueble: mu.nombre })));
  }
  function pintarLeyenda() {
    const nombres = dis().el.map(e => e.nombre);
    $('d-leyenda').innerHTML = nombres.length ? leyendaHTML(nombres) : '';
  }
  function pintarAuto() {
    pintarLeyenda();
    $('pa-nombre').textContent = estado.muebles[estado.activo].nombre + (estado.muebles.length > 1 ? ' (para cambiar de mueble, usá las pestañas del Diseñador o de Contame tu idea)' : '');
    const ps = piezasDesdeDiseno(dis().el, numerosDeDiseno(dis())).concat(piezasPuertasCajones(dis())), mats = materialesDesdeDiseno(dis().el), her = herrajesPuertasCajones(dis());
    const total = ps.reduce((t, p) => t + p.cant, 0);
    $('piezas-auto').innerHTML = ps.length
      ? `<b>Del diseño: ${total} piezas</b><div class="table-wrap"><table class="cortes"><thead><tr><th>Pieza</th><th title="Número en el Plano de armado"># pieza</th><th>Largo</th><th>Ancho</th><th>Espesor</th><th>Cant.</th></tr></thead><tbody>${
        ps.map(p => `<tr><td><i class="sw" style="background:${colorDe(p.nombre)}"></i>${esc(p.nombre)}</td><td><b>${p.nums && p.nums.length ? ordNums(p.nums).join(', ') : '—'}</b></td><td>${num(p.largo)}</td><td>${num(p.ancho)}</td><td>${num(p.espesor)}</td><td><b>${p.cant}</b></td></tr>`).join('')
      }</tbody></table></div>` + (mats.length ? `<p class="hint">Aparte (no es madera): ${mats.map(m => `${m.cant} × ${esc(m.nombre)} de ${num(m.largo)} cm`).join(', ')}</p>` : '') + (her.length ? `<p class="hint">Herrajes que hay que comprar: ${her.map(h => `${h.cant} × ${esc(h.nombre)}`).join(', ')}</p>` : '')
      : '<p class="hint">Todavía no hay piezas: agregá techo, piso, costados, repisas, etc. en el Diseñador (arriba) y aparecerán aquí solas.</p>';
  }
  function pintarTotalTablas() {
    const d = dis(), ps = piezasDesdeDiseno(d.el).concat(piezasPuertasCajones(d), estado.piezas || []);
    const total = ps.reduce((t, p) => t + (+p.cant || 0), 0);
    const por = new Map();
    ps.forEach(p => { const k = String(p.nombre).replace(/\s*\(tira.*$/, ''); por.set(k, (por.get(k) || 0) + (+p.cant || 0)); });
    const nombre = estado.muebles[estado.activo].nombre;
    let h = `<div class="kpis"><div class="kpi"><b>${total}</b><span>tablas (piezas) de “${esc(nombre)}”</span></div>`;
    const inc = incluidos();
    if (estado.muebles.length > 1) h += `<div class="kpi"><b>${todasLasPiezas().reduce((t, p) => t + (+p.cant || 0), 0)}</b><span>en total, ${inc.length} mueble(s) marcados para el cálculo</span></div>`;
    h += '</div>';
    h += total ? `<p class="hint">${[...por].map(([n, c]) => `${c} × ${esc(n)}`).join(' · ')}</p>` : '<p class="hint">Todavía no hay tablas en el diseño.</p>';
    h += '<p class="hint">Son las piezas que hay que cortar (incluye puertas y cajones). Cuántas tablas grandes hay que comprar lo calcula el botón “Calcular” en “Piezas y resultado”.</p>';
    $('tot-out').innerHTML = h;
  }
  function pintarResumenDiseno() {
    pintarAuto();
    pintarTotalTablas();
    $('m-total').textContent = textoTotal();
    const d = dis(), ps = piezasDesdeDiseno(d.el);
    $('d-resumen').innerHTML = d.el.length
      ? `<b>Mueble ${d.ancho} × ${d.alto} × ${d.prof} cm (ancho × alto × fondo) — ${ps.reduce((t, p) => t + p.cant, 0)} piezas de madera:</b> ` + ps.map(p => `${p.cant} × ${esc(p.nombre)} (${num(p.largo)}×${num(p.ancho)}×${num(p.espesor)})`).join(' · ')
        + (materialesDesdeDiseno(d.el).length ? '<br><b>Otros materiales:</b> ' + materialesDesdeDiseno(d.el).map(m => `${m.cant} × ${esc(m.nombre)} de ${num(m.largo)} cm (Ø ${num(m.diametro)} cm)`).join(' · ') : '')
      : 'Todavía no hay tablas en el diseño.';
  }
  function pintarTablaDiseno() {
    pintarPC();
    $('d-tabla').tBodies[0].innerHTML = dis().el.map((e, i) => `<tr${e.id === selId ? ' style="background:#fbeede"' : ''}>
      <td><input data-d="${i}" data-k="nombre" value="${esc(e.nombre)}"></td>
      <td><select data-d="${i}" data-k="orient"><option value="H"${e.orient === 'H' ? ' selected' : ''}>Horizontal</option><option value="V"${e.orient === 'V' ? ' selected' : ''}>Vertical</option></select></td>
      ${['largo', 'esp', 'prof', 'x', 'y'].map(k => `<td><input type="number" step="0.5" min="0" data-d="${i}" data-k="${k}" value="${e[k]}"></td>`).join('')}
      <td><button data-dup="${i}" title="Duplicar">⧉</button><button class="danger" data-deld="${i}" title="Eliminar esta tabla">🗑</button></td></tr>`).join('');
  }
  function pintarPC() {
    const d = dis(), esps = espaciosDiseno(d), sel = $('ca-esp'), prev = sel.value;
    sel.innerHTML = esps.length ? esps.map((c, i) => `<option value="${i}">Espacio ${i + 1} (de ${fN(c.x0)} a ${fN(c.x1)} cm · ${fN(c.x1 - c.x0)} de ancho)</option>`).join('') : '<option value="">(dibujá primero costados y piso)</option>';
    if (prev && +prev < esps.length) sel.value = prev;
    $('ca-holg').value = holguraDe(d);
    $('pu-n').value = d.puertas.length ? String(Math.min(6, d.puertas.length)) : $('pu-n').value;
    $('pu-tabla').tBodies[0].innerHTML = d.puertas.map((q, i) => `<tr><td><b>P${i + 1}</b></td>${['w', 'h', 'x', 'y'].map(k => `<td><input type="number" step="0.5" min="0" data-pu="${i}" data-k="${k}" value="${q[k]}"></td>`).join('')}<td><select data-pu="${i}" data-k="bisagra"><option value="izq"${q.bisagra !== 'der' ? ' selected' : ''}>Izquierda</option><option value="der"${q.bisagra === 'der' ? ' selected' : ''}>Derecha</option></select></td><td><button data-pudup="${i}" title="Duplicar esta puerta">⧉</button><button class="danger" data-pudel="${i}" title="Quitar esta puerta">🗑</button></td></tr>`).join('');
    $('ca-tabla').tBodies[0].innerHTML = d.cajones.map((q, i) => `<tr><td><b>C${i + 1}</b></td>${['w', 'h', 'x', 'y'].map(k => `<td><input type="number" step="0.5" min="0" data-ca="${i}" data-k="${k}" value="${q[k]}"></td>`).join('')}<td><input type="number" step="5" min="10" data-ca="${i}" data-k="prof" value="${q.prof}"></td><td><button class="danger" data-cadel="${i}" title="Quitar este cajón">🗑</button></td></tr>`).join('');
    $('rg-tabla').tBodies[0].innerHTML = d.reglas.map((q, i) => `<tr><td><b>R${i + 1}</b></td>${['w', 'h', 'esp', 'x', 'y'].map(k => `<td><input type="number" step="0.5" min="0" data-rg="${i}" data-k="${k}" value="${q[k]}"></td>`).join('')}<td><button class="danger" data-rgdel="${i}" title="Quitar esta regla">🗑</button></td></tr>`).join('');
    $('fd-tabla').tBodies[0].innerHTML = d.fondos.map((q, i) => `<tr><td><b>F${i + 1}</b></td>${['w', 'h', 'esp', 'x', 'y'].map(k => `<td><input type="number" step="${k === 'esp' ? 0.1 : 0.5}" min="0" data-fd="${i}" data-k="${k}" value="${q[k]}"></td>`).join('')}<td><button class="danger" data-fddel="${i}" title="Quitar este fondo">🗑</button></td></tr>`).join('');
    $('fd-tabla-wrap').hidden = !d.fondos.length;
    $('rg-tabla-wrap').hidden = !d.reglas.length;
    $('pu-tabla-wrap').hidden = !d.puertas.length; $('ca-tabla-wrap').hidden = !d.cajones.length;
    $('pc-resumen').innerHTML = (d.puertas.length || d.cajones.length || d.reglas.length || d.fondos.length)
      ? `<b>${d.puertas.length} puerta(s), ${d.cajones.length} cajón(es), ${d.reglas.length} regla(s) y ${d.fondos.length} fondo(s).</b> ` + herrajesPuertasCajones(d).map(h => `${h.cant} × ${esc(h.nombre)}`).join(' · ') : 'Todavía no hay puertas, cajones ni reglas.';
    $('v3d-puertas').hidden = !d.puertas.length; $('v3d-cajones').hidden = !d.cajones.length;
  }
  function nuevoEl(tipo) {
    const d = dis(), e = d.esp, n = d.el.filter(x => x.tipo === tipo).length;
    const base = { id: Date.now() + Math.random(), tipo, esp: e, prof: d.prof };
    const interior = Math.max(1, r(d.ancho - 2 * e));
    const defs = {
      techo:    { nombre: 'Techo / superior', orient: 'H', largo: interior, x: e, y: 0 },
      piso:     { nombre: 'Piso / inferior', orient: 'H', largo: interior, x: e, y: d.alto - e },
      costado:  { nombre: 'Costado', orient: 'V', largo: d.alto, x: n % 2 === 0 ? 0 : d.ancho - e, y: 0 },
      division: { nombre: 'División', orient: 'V', largo: Math.max(1, r(d.alto - 2 * e)), x: r(d.ancho / 2 - e / 2), y: e },
      repisa:   { nombre: 'Repisa', orient: 'H', largo: interior, x: e, y: Math.min(d.alto - 2 * e, r(d.alto * (n + 1) / 5)) },
      tubo:     { nombre: 'Tubo para ropa', orient: 'H', largo: interior, x: e, y: 12, esp: 3, prof: 0, tubo: true },
      h:        { nombre: 'Tabla horizontal', orient: 'H', largo: d.ancho, x: 0, y: Math.min(d.alto - e, d.el.length * 10) },
      v:        { nombre: 'Tabla vertical', orient: 'V', largo: d.alto, x: 0, y: 0 },
    };
    const el = Object.assign(base, defs[tipo]);
    clampEl(el);
    selId = el.id; d.el.push(el); guardar(); pintarTablaDiseno(); pintarCanvas();
  }
  function clampEl(e) {
    const d = dis(), q = rectDe(e);
    e.x = Math.max(0, Math.min(d.ancho - q.w, e.x));
    e.y = Math.max(0, Math.min(d.alto - q.h, e.y));
  }
  $('d-botones').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    nuevoEl(b.dataset.tipo || (b.id === 'd-add-h' ? 'h' : 'v'));
  });
  $('d-esp').addEventListener('input', ev => { dis().esp = Math.max(0.5, parseFloat(ev.target.value) || 0.5); guardar(); });
  // Cambia el espesor de TODAS las tablas y recalcula medidas: pega techo/piso/costados a los bordes, mantiene el centro de
  // divisiones y repisas, y deja que cada tabla vuelva a calzar entre sus vecinas (a lo ancho se resta el espesor de cada costado/división).
  function aplicarEspesorTodas(preguntar) {
    const d = dis(), e = r(d.esp), tablas = d.el.filter(x => !x.tubo);
    if (!tablas.length) { alert('Todavía no hay tablas en el diseño.'); return; }
    if (!tablas.some(x => Math.abs(x.esp - e) > 0.001)) { if (preguntar) return; alert(`Todas las tablas ya tienen ${fN(e)} cm de espesor.`); return; }
    if (!confirm(`¿Poner ${fN(e)} cm de espesor en las ${tablas.length} tablas y recalcular sus medidas (largos y posiciones) para que sigan calzando?`)) return;
    const esp0 = espaciosDiseno(d), cajonIdx = (d.cajones || []).map(c => esp0.findIndex(s => +c.x + +c.w / 2 >= s.x0 && +c.x + +c.w / 2 <= s.x1));
    tablas.forEach(x => {
      const o = +x.esp, V = x.orient === 'V';
      // las tablas pegadas a un borde siguen pegadas; las demás conservan su centro
      if (V) { x.x = Math.abs(x.x + o - d.ancho) <= 0.05 ? r(d.ancho - e) : x.x <= 0.05 ? 0 : r(x.x + o / 2 - e / 2); }
      else { x.y = Math.abs(x.y + o - d.alto) <= 0.05 ? r(d.alto - e) : x.y <= 0.05 ? 0 : r(x.y + o / 2 - e / 2); }
      x.esp = e;
    });
    d.el.forEach(clampEl);
    corregirTodo(estado.activo);
    (d.puertas || []).forEach(p => { p.esp = e; });
    (d.reglas || []).forEach(p => { p.esp = e; });
    const esp1 = espaciosDiseno(d);   // los cajones siguen pegados a su espacio y apoyados en el piso
    if (esp1.length === esp0.length) (d.cajones || []).forEach((c, k) => {
      const i = cajonIdx[k]; if (i < 0) return;
      c.y = r(+c.y + esp1[i].yBot - esp0[i].yBot); c.x = esp1[i].x0; c.w = r(esp1[i].x1 - esp1[i].x0);
    });
    guardar(); pintarTablaDiseno(); pintarCanvas();
    const rv = revisarDiseno(d), malos = rv.problemas.filter(p => p.nivel === 'error').length;
    alert(malos ? `Listo: espesor ${fN(e)} cm aplicado y medidas recalculadas. Quedan ${malos} problema(s) que hay que revisar a mano en “Revisar medidas”.` : `Listo: espesor ${fN(e)} cm aplicado a ${tablas.length} tablas y las medidas se recalcularon. Revisá el dibujo y la lista de piezas.`);
  }
  $('d-esp').addEventListener('change', () => aplicarEspesorTodas(true));
  $('d-aplicar-esp').addEventListener('click', () => aplicarEspesorTodas(false));
  $('d-ancho').addEventListener('input', e => { dis().ancho = Math.max(10, parseFloat(e.target.value) || 10); guardar(); pintarCanvas(); });
  $('d-alto').addEventListener('input', e => { dis().alto = Math.max(10, parseFloat(e.target.value) || 10); guardar(); pintarCanvas(); });
  $('d-prof').addEventListener('change', e => {
    const d = dis(); d.prof = Math.max(1, parseFloat(e.target.value) || 1); e.target.value = d.prof;
    const tablas = d.el.filter(x => !x.tubo);
    if (tablas.length && tablas.some(x => x.prof !== d.prof)) {
      if (confirm(`¿Poner la profundidad ${d.prof} cm en las ${tablas.length} tablas del diseño?`)) tablas.forEach(x => x.prof = d.prof);
    }
    guardar(); pintarTablaDiseno(); pintarCanvas();
  });
  $('d-prof').addEventListener('input', e => { dis().prof = Math.max(1, parseFloat(e.target.value) || 1); guardar(); });
  $('d-aplicar-prof').addEventListener('click', () => {
    const d = dis(), tablas = d.el.filter(x => !x.tubo);
    if (!tablas.length) { alert('Todavía no hay tablas en el diseño.'); return; }
    tablas.forEach(x => x.prof = d.prof); guardar(); pintarTablaDiseno(); pintarCanvas();
    alert(`Listo: profundidad ${d.prof} cm aplicada a ${tablas.length} tablas.`);
  });
  function borrarSelDiseno() {
    const d = dis(), i = d.el.findIndex(x => x.id === selId);
    if (i < 0) { alert('Tocá primero una tabla en el dibujo (o en la lista) para seleccionarla.'); return; }
    d.el.splice(i, 1); selId = null; guardar(); pintarTablaDiseno(); pintarCanvas();
  }
  $('d-borrar-sel').addEventListener('click', borrarSelDiseno);
  function histActual() { const m = estado.muebles[estado.activo]; return m ? historiales.get(m.uid) : null; }
  function actualizarUndo() {
    const h = histActual();
    $('d-undo').disabled = !h || !h.atras.length; $('d-redo').disabled = !h || !h.adelante.length;
  }
  function moverHistorial(sentido) {
    const h = histActual(); if (!h) return;
    const pila = sentido < 0 ? h.atras : h.adelante, otra = sentido < 0 ? h.adelante : h.atras;
    if (!pila.length) return;
    otra.push(h.ultimo);
    const s = pila.pop(), o = JSON.parse(s);
    restaurando = true;
    estado.diseno = o.d; estado.piezas = o.p;
    const m = estado.muebles[estado.activo]; m.diseno = o.d; m.piezas = o.p;
    h.ultimo = s; selId = null;
    guardar(); restaurando = false;
    pintarTablaDiseno(); pintarCanvas(); pintarPiezas(); pintarMuebles(); refrescarVistas(); actualizarUndo();
  }
  $('d-undo').addEventListener('click', () => moverHistorial(-1));
  $('d-redo').addEventListener('click', () => moverHistorial(1));
  document.addEventListener('keydown', ev => {
    if (vistaActual !== 'cortes' || !(ev.ctrlKey || ev.metaKey) || /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
    const k = ev.key.toLowerCase();
    if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); moverHistorial(-1); }
    else if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); moverHistorial(1); }
  });
  document.addEventListener('keydown', ev => {
    if (vistaActual === 'cortes' && (ev.key === 'Delete' || ev.key === 'Backspace') && selId && !/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) borrarSelDiseno();
  });
  $('d-limpiar').addEventListener('click', () => {
    if (confirm('¿Borrar todo el diseño (tablas, puertas y cajones)?')) { dis().el = []; dis().puertas = []; dis().cajones = []; dis().reglas = []; dis().fondos = []; selId = null; guardar(); pintarTablaDiseno(); pintarCanvas(); }
  });
  /* ---- Puertas y cajones ---- */
  $('pu-poner').addEventListener('click', () => {
    const d = dis(), n = Math.max(1, Math.min(6, parseInt($('pu-n').value, 10) || 1));
    if (d.puertas.length && !confirm('Ya hay puertas: se reemplazan por las nuevas. ¿Continuar?')) return;
    d.puertas = puertasPorDelante(d.ancho, d.alto, n, d.esp); guardar(); pintarTablaDiseno(); pintarCanvas();
  });
  // Agrega UNA puerta más (sin tocar las que ya hay), para puertas de distintos tamaños. Parte de la medida de la última.
  function nuevaPuerta(d, base) {
    const e = +d.esp || 2, A = +d.ancho;
    if (!base) base = d.puertas[d.puertas.length - 1] || puertasPorDelante(A, d.alto, 1, e)[0];
    const p = { x: r(+base.x + +base.w + 0.2), y: +base.y, w: +base.w, h: +base.h, esp: +base.esp > 0 ? +base.esp : e, bisagra: 'izq' };
    if (p.x + p.w > A + 0.05) p.x = r(Math.max(0.2, A - p.w - 0.2));
    return p;
  }
  $('pu-add').addEventListener('click', () => {
    const d = dis(); d.puertas.push(nuevaPuerta(d)); guardar(); pintarTablaDiseno(); pintarCanvas();
  });
  $('pu-quitar').addEventListener('click', () => { dis().puertas = []; guardar(); pintarTablaDiseno(); pintarCanvas(); });
  $('ca-quitar').addEventListener('click', () => {
    if (dis().cajones.length && !confirm('¿Quitar todos los cajones?')) return;
    dis().cajones = []; guardar(); pintarTablaDiseno(); pintarCanvas();
  });
  $('ca-holg').addEventListener('input', ev => { const v = parseFloat(ev.target.value); dis().holgura = v >= 0 ? v : HOLG_DEF; guardar(); pintarCanvas(); });
  $('ca-poner').addEventListener('click', () => {
    const d = dis(), esps = espaciosDiseno(d), c = esps[+$('ca-esp').value];
    if (!c) { alert('Primero dibujá los costados y el piso para que haya un espacio donde poner cajones.'); return; }
    const n = Math.max(1, Math.min(10, parseInt($('ca-n').value, 10) || 1)), h = Math.max(8, parseFloat($('ca-h').value) || 20);
    if (c.x1 - c.x0 < 20) { alert('Ese espacio mide menos de 20 cm de ancho: es muy angosto para cajones con correderas.'); return; }
    let cursor = c.yBot;
    d.cajones.forEach(q => { if (+q.x < c.x1 - 0.5 && +q.x + +q.w > c.x0 + 0.5) cursor = Math.min(cursor, +q.y); });
    let puestos = 0;
    for (let i = 0; i < n; i++) {
      if (cursor - h < c.yTop - 0.05) break;
      cursor = r(cursor - h);
      d.cajones.push({ x: c.x0, y: cursor, w: r(c.x1 - c.x0), h, prof: profCorredera(d.prof, d.esp) }); puestos++;
    }
    if (puestos < n) alert(`En ese espacio solo caben ${puestos} cajón(es) de ${h} cm de alto (puse ${puestos}).`);
    d.cajones.sort((a, b) => a.x - b.x || a.y - b.y);
    guardar(); pintarTablaDiseno(); pintarCanvas();
  });
  $('rg-poner').addEventListener('click', () => {
    const d = dis(), g = reglaPorDefecto(d);
    if (!g.hueco) { alert('El piso del mueble está pegado abajo, así que no queda espacio para una regla debajo. Primero subí el piso (columna “Arriba” de la lista de tablas) el alto que querés dejar, por ejemplo 8 cm, y volvé a tocar “Agregar regla”. También podés agregarla y escribir sus medidas a mano.'); }
    const { hueco, ...reg } = g;
    if (!hueco) { reg.h = 8; reg.y = r(d.alto - 8); }
    d.reglas.push(reg); guardar(); pintarTablaDiseno(); pintarCanvas();
  });
  // Fondo (respaldo): cubre la parte de atrás del mueble, con su propio espesor (más delgado) y su propia tabla en “Tablas que venden”.
  $('fd-poner').addEventListener('click', () => {
    const d = dis();
    const esp = 0.3;
    d.fondos.push({ x: 0, y: 0, w: r(d.ancho), h: r(d.alto), esp });
    let aviso = '';
    if (!estado.stock.some(s => Math.abs(+s.espesor - esp) < 0.001)) {
      estado.stock.push({ nombre: `Fondo ${esp} × 244 × 122`, largo: 244, ancho: 122, espesor: esp, precio: 0 });
      pintarStock();
      aviso = `\n\nComo no tenías una tabla de ${fN(esp)} cm, agregué en “3. Tablas que venden” una de ejemplo (244 × 122 × ${fN(esp)} cm). Cambiale el tamaño real y el precio.`;
    }
    guardar(); pintarTablaDiseno(); pintarCanvas();
    alert(`Agregué el fondo F${d.fondos.length} (${fN(d.ancho)} × ${fN(d.alto)} cm, espesor ${fN(esp)} cm). Cambiale las medidas y el espesor en la tabla de fondos.${aviso}`);
  });
  $('fd-quitar').addEventListener('click', () => { dis().fondos = []; guardar(); pintarTablaDiseno(); pintarCanvas(); });
  $('rg-quitar').addEventListener('click', () => { dis().reglas = []; guardar(); pintarTablaDiseno(); pintarCanvas(); });
  $('pc-ver').addEventListener('change', pintarCanvas);
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset && (t.dataset.pu !== undefined || t.dataset.ca !== undefined || t.dataset.rg !== undefined || t.dataset.fd !== undefined)) {
      const arr = t.dataset.pu !== undefined ? dis().puertas : t.dataset.rg !== undefined ? dis().reglas : t.dataset.fd !== undefined ? dis().fondos : dis().cajones, q = arr[+(t.dataset.pu !== undefined ? t.dataset.pu : t.dataset.rg !== undefined ? t.dataset.rg : t.dataset.fd !== undefined ? t.dataset.fd : t.dataset.ca)], k = t.dataset.k;
      if (!q) return;
      q[k] = k === 'bisagra' ? t.value : (parseFloat(t.value) || 0);
      guardar(); pintarCanvas();
    }
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pudup !== undefined) { const d = dis(); d.puertas.push(nuevaPuerta(d, d.puertas[+b.dataset.pudup])); guardar(); pintarTablaDiseno(); pintarCanvas(); }
    if (b.dataset.pudel !== undefined) { dis().puertas.splice(+b.dataset.pudel, 1); guardar(); pintarTablaDiseno(); pintarCanvas(); }
    if (b.dataset.fddel !== undefined) { dis().fondos.splice(+b.dataset.fddel, 1); guardar(); pintarTablaDiseno(); pintarCanvas(); }
    if (b.dataset.rgdel !== undefined) { dis().reglas.splice(+b.dataset.rgdel, 1); guardar(); pintarTablaDiseno(); pintarCanvas(); }
    if (b.dataset.cadel !== undefined) { dis().cajones.splice(+b.dataset.cadel, 1); guardar(); pintarTablaDiseno(); pintarCanvas(); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset && t.dataset.d !== undefined) {
      const el = dis().el[+t.dataset.d], k = t.dataset.k;
      const dd = dis(), q0 = rectDe(el);
      const pegAbajo = k === 'esp' && !el.tubo && el.orient !== 'V' && Math.abs(el.y + q0.h - dd.alto) <= 0.05;
      const pegDer = k === 'esp' && !el.tubo && el.orient === 'V' && Math.abs(el.x + q0.w - dd.ancho) <= 0.05;
      el[k] = (k === 'nombre' || k === 'orient') ? t.value : parseFloat(t.value) || 0;
      if (pegAbajo) el.y = r(dd.alto - el.esp);   // el piso sigue pegado abajo aunque cambie su grosor
      if (pegDer) el.x = r(dd.ancho - el.esp);    // el costado derecho sigue pegado a su lado
      if (k !== 'nombre') clampEl(el);
      guardar(); pintarCanvas();
    }
  });
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (t.dataset && t.dataset.d !== undefined) {
      const el = dis().el[+t.dataset.d];
      if (el && el.id !== selId) { selId = el.id; pintarCanvas(); }
    }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.d !== undefined) pintarTablaDiseno();
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.deld !== undefined) { dis().el.splice(+b.dataset.deld, 1); guardar(); pintarTablaDiseno(); pintarCanvas(); }
    if (b.dataset.dup !== undefined) {
      const o = dis().el[+b.dataset.dup], c = { ...o, id: Date.now() + Math.random(), x: o.x + 3, y: o.y + 3 };
      clampEl(c); dis().el.push(c); selId = c.id; guardar(); pintarTablaDiseno(); pintarCanvas();
    }
  });
  function ptSvg(ev) {
    const cv = $('d-canvas'), pt = cv.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    return pt.matrixTransform(cv.getScreenCTM().inverse());
  }
  $('d-canvas').addEventListener('pointerdown', ev => {
    const r0 = ev.target.closest('rect.el');
    if (!r0) { selId = null; pintarCanvas(); pintarTablaDiseno(); return; }
    const id = +r0.dataset.id, el = dis().el.find(x => x.id === id);
    selId = id;
    const p = ptSvg(ev);
    arrastre = { el, dx: p.x - el.x, dy: p.y - el.y };
    $('d-canvas').setPointerCapture(ev.pointerId);
    pintarCanvas(); pintarTablaDiseno();
  });
  $('d-canvas').addEventListener('pointermove', ev => {
    if (!arrastre) return;
    const p = ptSvg(ev), e = arrastre.el;
    e.x = Math.round((p.x - arrastre.dx) * 2) / 2;
    e.y = Math.round((p.y - arrastre.dy) * 2) / 2;
    clampEl(e); pintarCanvas();
  });
  const finArrastre = () => { if (arrastre) { arrastre = null; guardar(); pintarTablaDiseno(); } };
  $('d-canvas').addEventListener('pointerup', finArrastre);
  $('d-canvas').addEventListener('pointercancel', finArrastre);

  /* ---- Qué muebles mostrar en Plano / Revisión ---- */
  function indicesVista(selId_) {
    sincronizar();
    return $(selId_).value === 'todos' ? incluidos() : [estado.activo];
  }
  function refrescarVistas() {
    if ($('rev-out').innerHTML.trim() && $('rev-modo').value === 'activo') generarRevision();
    if ($('plano-out').innerHTML.trim() && $('plano-modo').value === 'activo') generarPlano();
  }

  /* ---- Revisar medidas ---- */
  let revFixes = [];
  function irAPieza(mi, id) {
    verMueble(mi);
    selId = id; pintarTablaDiseno(); pintarCanvas();
    $('d-leyenda').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function aplicarFix(d, f) {
    const e = d.el.find(x => x.id === f.id);
    if (!e) return;
    if (f.x !== undefined) e.x = r(f.x);
    if (f.y !== undefined) e.y = r(f.y);
    if (f.largo !== undefined) e.largo = r(f.largo);
  }
  function refrescarDiseno(mi) {
    guardar();
    if (mi === estado.activo) { pintarTablaDiseno(); pintarCanvas(); }
  }
  function corregirTodo(mi) {
    const d = estado.muebles[mi].diseno;
    for (let it = 0; it < 20; it++) {
      const fx = revisarDiseno(d).problemas.filter(p => p.fix).map(p => p.fix);
      if (!fx.length) break;
      const hecho = new Set();
      fx.forEach(f => { if (!hecho.has(f.id)) { hecho.add(f.id); aplicarFix(d, f); } });
    }
    refrescarDiseno(mi);
  }
  function generarRevision() {
    const idx = indicesVista('rev-modo');
    if (!idx.length) { alert('Marcá con ✔ al menos un mueble para revisar.'); return; }
    revFixes = [];
    $('rev-out').innerHTML = idx.map(i => {
      const mu = estado.muebles[i], d = mu.diseno;
      if (!d.el.length) return `<div class="plano-mueble"><h3>${esc(mu.nombre)}</h3><p class="hint">Este mueble no tiene piezas en el diseño. Agregalas en el Diseñador.</p></div>`;
      const rv = revisarDiseno(d), pcp = revisarPuertasCajones(d);
      const errores = rv.problemas.filter(p => p.nivel === 'error').length + pcp.filter(p => p.nivel === 'error').length;
      const avisos = rv.problemas.length + pcp.length - errores;
      const hayFix = rv.problemas.some(p => p.fix);
      const cab = !rv.problemas.length && !pcp.length
        ? `<div class="ok-box">✔ <b>Todo calza.</b> Las ${rv.pl.el.length} piezas encajan entre sí y con las medidas del mueble (${fN(rv.pl.A)} × ${fN(rv.pl.Hh)} × ${fN(rv.pl.prof)} cm).</div>`
        : `<div class="aviso${errores ? '' : ' warn'}"><b>${errores ? '⚠' : 'ℹ'} ${errores} problema(s) de medidas${avisos ? ` y ${avisos} aviso(s)` : ''}.</b> ${rv.okPiezas.length} de ${rv.pl.el.length} piezas están bien.</div>`;
      const items = rv.problemas.map(p => {
        const k = p.fix ? (revFixes.push({ mi: i, fix: p.fix }) - 1) : -1;
        const ver = p.piezas.slice(0, 3).map(e => `<button data-rir="${e.id}" data-mi="${i}">Ver ${e.n}. ${esc(e.nombre)}</button>`).join(' ');
        return `<div class="aviso${p.nivel === 'aviso' ? ' warn' : ''}">${p.nivel === 'error' ? '⚠' : 'ℹ'} ${esc(p.texto)}
          <div class="no-print" style="margin-top:6px">${k >= 0 ? `<button class="primary" data-fixi="${k}">✔ Corregir esta pieza</button> ` : ''}${ver}</div></div>`;
      }).join('');
      const itemsPC = pcp.map(p => `<div class="aviso${p.nivel === 'aviso' ? ' warn' : ''}">${p.nivel === 'error' ? '⚠' : 'ℹ'} ${esc(p.texto)}</div>`).join('');
      const notasHtml = rv.notas.map(n => `<div class="aviso nota">ℹ ${esc(n.texto)}
          <div class="no-print" style="margin-top:6px">${n.piezas.map(e => `<button data-rir="${e.id}" data-mi="${i}">Ver ${e.n}. ${esc(e.nombre)}</button>`).join(' ')}</div></div>`).join('');
      const oks = rv.okPiezas.length && rv.problemas.length
        ? `<p class="hint">✔ Calzan bien: ${rv.okPiezas.map(e => `${e.n}. ${esc(e.nombre)}`).join(' · ')}</p>` : '';
      const adic = mu.piezas.length
        ? `<p class="hint">Nota: las “piezas adicionales” (${mu.piezas.map(p => esc(p.nombre)).join(', ')}) no tienen posición en el diseño, así que su medida no se puede comparar con las vecinas.</p>` : '';
      return `<div class="plano-mueble"><h3>${esc(mu.nombre)}</h3>${cab}
        ${hayFix ? `<div class="no-print"><button class="primary" data-fixall="${i}">✔ Corregir todo lo que se pueda</button></div>` : ''}
        ${items}${itemsPC}${notasHtml}${oks}${adic}</div>`;
    }).join('');
  }
  $('btn-revisar').addEventListener('click', generarRevision);
  $('rev-modo').addEventListener('change', () => { estado.revModo = $('rev-modo').value; guardar(); if ($('rev-out').innerHTML.trim()) generarRevision(); });
  $('rev-out').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.rir) { irAPieza(+b.dataset.mi, Number(b.dataset.rir)); return; }
    if (b.dataset.fixi !== undefined) {
      const x = revFixes[+b.dataset.fixi]; if (!x) return;
      aplicarFix(estado.muebles[x.mi].diseno, x.fix); refrescarDiseno(x.mi); generarRevision(); return;
    }
    if (b.dataset.fixall !== undefined) {
      if (!confirm('Se van a ajustar el largo y la posición de las piezas que no calzan, según las vecinas. ¿Continuar?')) return;
      corregirTodo(+b.dataset.fixall); generarRevision();
    }
  });

  /* ---- Plano de armado ---- */
  function tablaPuertasCajones(d) {
    if (!(d.puertas || []).length && !(d.cajones || []).length && !(d.reglas || []).length && !(d.fondos || []).length) return '';
    const e = +d.esp || 2, holg = holguraDe(d);
    const nps2 = nombresPuertas(d.puertas);
    const fp = (d.puertas || []).map((p, i) => `<tr><td><b>P${i + 1}</b></td><td><i class="sw" style="background:${colorDe(nps2[i])}"></i>${nps2[i]}</td><td>${fN(p.h)} × ${fN(p.w)} × ${fN(+p.esp > 0 ? +p.esp : e)}</td><td>Por delante, a ${fN(p.x)} cm del lado izquierdo y ${fN(p.y)} cm desde arriba. Bisagras a la ${p.bisagra === 'der' ? 'derecha' : 'izquierda'} (${bisagrasDe(+p.h)} bisagras).</td></tr>`).join('');
    const ff = (d.fondos || []).map((g, i) => `<tr><td><b>F${i + 1}</b></td><td><i class="sw" style="background:${colorDe('Fondo (respaldo)')}"></i>Fondo (respaldo)</td><td>${fN(g.h)} × ${fN(g.w)} × ${fN(+g.esp > 0 ? +g.esp : 0.3)}</td><td>Por detrás del mueble, a ${fN(g.x)} cm del lado izquierdo y ${fN(g.y)} cm desde arriba. Es más delgado que las tablas: sale de otra tabla.</td></tr>`).join('');
    const fr = (d.reglas || []).map((g, i) => `<tr><td><b>R${i + 1}</b></td><td><i class="sw" style="background:${colorDe('Regla')}"></i>Regla (zócalo)</td><td>${fN(g.w)} × ${fN(g.h)} × ${fN(+g.esp > 0 ? +g.esp : e)}</td><td>Por delante, a ${fN(g.x)} cm del lado izquierdo y ${fN(g.y)} cm desde arriba (tapa de la parte de abajo del piso del mueble hasta el piso de la casa).</td></tr>`).join('');
    const fc = (d.cajones || []).map((c, i) => {
      const g = geomCajon(c, e, holg);
      return `<tr><td><b>C${i + 1}</b></td><td><i class="sw" style="background:${colorDe('Cajón')}"></i>Cajón</td><td>Abertura ${fN(c.w)} × ${fN(c.h)} cm, corredera de ${fN(c.prof)} cm</td><td>A ${fN(c.x)} cm del lado izquierdo y ${fN(c.y)} cm desde arriba. Piezas: frente ${fN(g.frente.largo)}×${fN(g.frente.ancho)} · 2 lados ${fN(g.lado.largo)}×${fN(g.lado.ancho)} · trasera ${fN(g.trasera.largo)}×${fN(g.trasera.ancho)} · fondo ${fN(g.fondo.largo)}×${fN(g.fondo.ancho)} (todas de ${fN(e)} cm de espesor). Cada corredera ocupa ${fN(holg)} cm por lado: la caja mide ${fN(g.anchoCaja)} cm de ancho por fuera.</td></tr>`;
    }).join('');
    return `<p><b>Puertas, reglas, fondos y cajones</b> (los códigos P, R, F y C son los mismos de la lista de cortes):</p><div class="table-wrap"><table class="cortes"><thead><tr><th>#</th><th>Pieza</th><th>Medidas (largo × ancho × espesor, cm)</th><th>Dónde va</th></tr></thead><tbody>${fp}${fr}${ff}${fc}</tbody></table></div>`;
  }
  function generarPlano() {
    const idx = indicesVista('plano-modo');
    if (!idx.length) { alert('Marcá con ✔ al menos un mueble para generar su plano.'); return; }
    $('plano-out').innerHTML = '<div class="no-print" style="margin:8px 0"><button class="primary" data-pl="print">🖨 Imprimir / guardar PDF</button></div>' + idx.map(i => {
      const mu = estado.muebles[i], d = mu.diseno;
      if (!d.el.length) return `<div class="plano-mueble"><h3>${esc(mu.nombre)}</h3><p class="hint">Este mueble no tiene piezas en el diseño. Agregalas en el Diseñador.</p></div>`;
      const pl = calcularPlano(d);
      const tit = `${mu.nombre} — ${fN(pl.A)} × ${fN(pl.Hh)} × ${fN(pl.prof)} cm (ancho × alto × fondo)`;
      const nom = e => `“${esc(e.nombre)}” (${e.n})`;
      const resumenMal = pl.choques.length
        ? `<div class="aviso"><b>⚠ ${pl.idsChoque.size} piezas tienen problema (marcadas en rojo en el dibujo):</b> ${pl.filas.filter(f => f.choque).map(f => `<b>${f.n}.</b> ${esc(f.nombre)}`).join(' · ')}</div>` : '';
      const avisos = resumenMal + pl.choques.map(c => `<div class="aviso">⚠ ${nom(c.a)} y ${nom(c.b)} se superponen ${fN(c.ox)} × ${fN(c.oy)} cm.<br><b>Qué hacer:</b> ${esc(c.sugerencia)}<br>
        <span class="no-print"><button data-ir="${c.a.id}" data-mi="${i}">Ver “${esc(c.a.nombre)}” (${c.a.n}) en el diseñador</button> <button data-ir="${c.b.id}" data-mi="${i}">Ver “${esc(c.b.nombre)}” (${c.b.n}) en el diseñador</button></span></div>`).join('');
      const libres = pl.luces.map(l => `<li>Entre ${nom(l.de)} y ${nom(l.a)}: <b>${fN(l.luz)} cm</b> de alto libre</li>`)
        .concat(pl.anchosLibres.map(l => `<li>Entre ${nom(l.de)} y ${nom(l.a)}: <b>${fN(l.luz)} cm</b> de ancho libre</li>`)).join('');
      return `<div class="plano-mueble">
        <h3>${esc(mu.nombre)}</h3>
        ${avisos}
        ${svgPlano(pl, colorDe, tit).replace('<svg ', `<svg data-mi="${i}" `)}
        <div class="no-print"><button data-pl="png" data-mi="${i}">⬇ Descargar imagen (PNG)</button></div>
        ${libres ? `<p><b>Espacios libres:</b></p><ul>${libres}</ul>` : ''}
        <div class="table-wrap"><table class="cortes"><thead><tr><th>#</th><th>Pieza</th><th>Medidas (largo × fondo × espesor, cm)</th><th>Dónde va</th></tr></thead><tbody>
        ${pl.filas.map(f => `<tr><td><b>${f.n}</b></td><td><i class="sw" style="background:${colorDe(f.nombre)}"></i>${esc(f.nombre)}${f.choque ? ' <span class="malo">⚠ revisar</span>' : ''}</td><td>${esc(f.medidas)}</td><td>${esc(f.pos)}</td></tr>`).join('')}
        </tbody></table></div>
        ${tablaPuertasCajones(d)}
        <p class="hint">Cómo usarlo: marcá en el piso o en el costado la altura indicada y apoyá la tabla de modo que su cara superior quede en esa marca. Los números del dibujo coinciden con la tabla.</p>
      </div>`;
    }).join('');
  }
  function descargarPng(i) {
    const svg = document.querySelector(`#plano-out svg[data-mi="${i}"]`);
    if (!svg) return;
    const w = +svg.dataset.w, h = +svg.dataset.h;
    let src = new XMLSerializer().serializeToString(svg).replace('<svg ', `<svg width="${w}" height="${h}" `);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2;
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = 'plano-' + estado.muebles[i].nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_') + '.png';
        a.click();
      });
    };
    img.onerror = () => alert('No se pudo crear la imagen. Usá “Imprimir / guardar PDF”.');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  }
  function imprimirPlano() {
    document.body.classList.add('print-plano');
    const quitar = () => { document.body.classList.remove('print-plano'); window.removeEventListener('afterprint', quitar); };
    window.addEventListener('afterprint', quitar);
    window.print();
  }
  $('btn-plano').addEventListener('click', generarPlano);
  $('plano-modo').addEventListener('change', () => { estado.planoModo = $('plano-modo').value; guardar(); if ($('plano-out').innerHTML.trim()) generarPlano(); });
  $('plano-out').addEventListener('click', ev => {
    const ir = ev.target.closest('button[data-ir]');
    if (ir) {
      const id = Number(ir.dataset.ir);
      verMueble(+ir.dataset.mi);
      selId = id; pintarTablaDiseno(); pintarCanvas();
      $('d-leyenda').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const b = ev.target.closest('button[data-pl]'); if (!b) return;
    if (b.dataset.pl === 'png') descargarPng(+b.dataset.mi); else imprimirPlano();
  });


  /* ================= HABITACIÓN ================= */
  let habSel = null, habDrag = null, habGuias = [], habRv = null, habProbe = null;
  const hab = () => estado.habs[estado.habActiva];
  const habIt = id => hab().items.find(i => i.id === id);
  const geo = () => geomHab(hab());
  const TIPO_TXT = { mueble: 'Mueble', alfombra: 'Alfombra', puerta: 'Puerta', ventana: 'Ventana', tabique: 'División' };

  function mostrarVista(v) {
    vistaActual = v;
    $('vista-cortes').hidden = v !== 'cortes';
    if (v === 'cortes') pedir3D();
    $('vista-hab').hidden = v !== 'hab';
    document.querySelectorAll('#nav-vistas button').forEach(b => b.classList.toggle('act', b.dataset.vista === v));
    const u = cargarUI(); u.vista = v; guardarUI(u);
    if (v === 'hab') pintarHab();
  }
  const SUBS = ['necesito', 'diseno', 'idea', 'calculo'];
  // En el Diseñador solo se ven los muebles que ella dibuja; en Contame tu idea, solo los que dibuja la app.
  function asegurarMueble() {
    const quiere = subActual === 'idea' ? 'idea' : subActual === 'diseno' ? 'manual' : null;
    if (!quiere || origenDe(estado.muebles[estado.activo]) === quiere) return;
    const uid = (estado.ultimoUid || {})[quiere];
    let i = estado.muebles.findIndex(m => m.uid === uid && origenDe(m) === quiere);
    if (i < 0) i = estado.muebles.findIndex(m => origenDe(m) === quiere);
    if (i >= 0) irAMueble(i);
  }
  function refrescarSub() {
    const sub = subActual, hayIdea = origenDe(estado.muebles[estado.activo]) === 'idea';
    document.querySelectorAll('#vista-cortes > section[data-sub]').forEach(sec => {
      let oc = !sec.dataset.sub.split(' ').includes(sub);
      if (sec.id === 'v3d-sec' && sub === 'idea' && !hayIdea) oc = true;
      sec.classList.toggle('sub-oculta', oc);
    });
    document.querySelectorAll('#sub-nav button').forEach(b => b.classList.toggle('act', b.dataset.sub === sub));
  }
  function mostrarSub(sub) {
    if (!SUBS.includes(sub)) sub = 'necesito';
    subActual = sub;
    asegurarMueble(); refrescarSub();
    const u = cargarUI(); u.sub = sub; guardarUI(u);
    pedir3D();
  }
  function verMueble(mi) { irAMueble(mi); mostrarSub(origenDe(estado.muebles[mi]) === 'idea' ? 'idea' : 'diseno'); }
  $('sub-nav').addEventListener('click', ev => { const b = ev.target.closest('button[data-sub]'); if (b) mostrarSub(b.dataset.sub); });
  $('nav-vistas').addEventListener('click', ev => { const b = ev.target.closest('button[data-vista]'); if (b) mostrarVista(b.dataset.vista); });

  function opcionesHab() { return { snap: $('hab-snap').checked, grid: +$('hab-grid').value, thr: 4 }; }
  function clampHab(it) {
    const g = geo(), q = rectHab(it);
    it.x = r(Math.max(0, Math.min(g.w - q.w, it.x)));
    it.y = r(Math.max(0, Math.min(g.h - q.h, it.y)));
  }
  // Gira alrededor del centro, para que el mueble no "salte".
  function fijarRot(it, rot) {
    const q = rectHab(it), cx = q.x + q.w / 2, cy = q.y + q.h / 2;
    it.rot = ((rot % 360) + 360) % 360;
    const n = rectHab(it);
    it.x = cx - n.w / 2; it.y = cy - n.h / 2;
    clampHab(it);
  }
  // Después de tocar las paredes: ajusta el tamaño de la caja, mueve lo que haga falta y recoloca las puertas.
  function aplicarParedes(hb) {
    const g = geomHab(hb);
    const dx = (hb.sx || 0) - g.sx, dy = (hb.sy || 0) - g.sy;
    if (dx || dy) hb.items.forEach(it => { if (it.tipo !== 'puerta') { it.x = r(it.x + dx); it.y = r(it.y + dy); } });
    hb.sx = g.sx; hb.sy = g.sy;
    if (hb.paredes) { hb.ancho = g.w; hb.largo = g.h; }
    hb.items.filter(it => it.tipo === 'puerta').forEach(p => ubicarPuerta(g, p));
    return g;
  }

  /* ---- pestañas de habitaciones ---- */
  function pintarHabTabs() {
    $('hab-tabs').innerHTML = estado.habs.map((h, i) => `<button class="tab${i === estado.habActiva ? ' act' : ''}" data-hi="${i}">${esc(h.nombre)}</button>`).join('');
    $('hab-nombre').value = hab().nombre;
    $('hab-del').disabled = estado.habs.length < 2;
    pintarHabDims();
  }
  function pintarHabDims() {
    const hb = hab(), rect = esRectangular(hb);
    $('hab-ancho').value = hb.ancho; $('hab-largo').value = hb.largo;
    $('hab-ancho').readOnly = !rect; $('hab-largo').readOnly = !rect;
    $('hab-dims-nota').textContent = rect ? '' : 'La forma está definida pared por pared (abajo). Estas medidas son las de la caja que contiene al cuarto.';
  }
  function irAHab(i) { estado.habActiva = i; habSel = null; guardar(); pintarHab(); }
  $('hab-tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-hi]'); if (b) irAHab(+b.dataset.hi); });
  $('hab-nombre').addEventListener('input', ev => { const v = ev.target.value; hab().nombre = v || ('Habitación ' + (estado.habActiva + 1)); guardar(); pintarHabTabs(); $('hab-nombre').value = v; });
  $('hab-add').addEventListener('click', () => { estado.habs.push(nuevaHab(estado.habs.length + 1)); irAHab(estado.habs.length - 1); });
  $('hab-dup').addEventListener('click', () => {
    const o = hab(), c = JSON.parse(JSON.stringify(o));
    c.nombre = o.nombre + ' (opción 2)';
    c.items.forEach(it => it.id = Date.now() + Math.random());
    estado.habs.push(c); irAHab(estado.habs.length - 1);
  });
  $('hab-del').addEventListener('click', () => {
    if (estado.habs.length < 2 || !confirm(`¿Eliminar “${hab().nombre}” con todos sus muebles?`)) return;
    estado.habs.splice(estado.habActiva, 1);
    irAHab(Math.min(estado.habActiva, estado.habs.length - 1));
  });
  ['hab-ancho', 'hab-largo'].forEach(id => $(id).addEventListener('input', () => {
    const hb = hab(); if (!esRectangular(hb)) return;
    hb.ancho = Math.max(50, parseFloat($('hab-ancho').value) || 50);
    hb.largo = Math.max(50, parseFloat($('hab-largo').value) || 50);
    if (hb.paredes) hb.paredes = paredesRect(hb.ancho, hb.largo);
    aplicarParedes(hb); guardar(); pintarHabParedes(); pintarHabPuertaForm(); pintarHabCanvas(); pintarHabMedidas(); pintarHabTabla();
  }));
  ['hab-snap', 'hab-grid', 'hab-dist'].forEach(id => $(id).addEventListener('change', pintarHabCanvas));

  /* ---- paredes, una por una ---- */
  function pintarHabParedes() {
    const hb = hab(), g = geo(), pr = hb.paredes || paredesRect(hb.ancho, hb.largo);
    $('hab-paredes').tBodies[0].innerHTML = g.walls.map((w, i) => `<tr>
      <td><b>${i + 1}</b></td><td>${NOMBRE_DIR[w.dir]}</td>
      <td><input type="number" min="1" step="1" data-wi="${i}" data-k="len" value="${pr[i].len}"></td>
      <td><select data-wi="${i}" data-k="giro"><option value="D"${pr[i].giro !== 'I' ? ' selected' : ''}>↻ Derecha (esquina normal)</option><option value="I"${pr[i].giro === 'I' ? ' selected' : ''}>↺ Izquierda (esquina que entra)</option></select></td>
      <td><button data-wins="${i}" title="Agregar una pared después de ésta">＋</button><button class="danger" data-wdel="${i}" title="Quitar esta pared">🗑</button></td></tr>`).join('');
    let est;
    if (!g.cierra) est = g.dirFinal !== 0
      ? '⚠ Los giros de las esquinas no vuelven al punto de partida: revisá cuáles esquinas son ↺ (las que entran hacia adentro).'
      : `⚠ Las paredes no cierran: faltan ${fN(Math.abs(g.falta.x))} cm en horizontal y ${fN(Math.abs(g.falta.y))} cm en vertical. Revisá que las paredes opuestas midan lo mismo, o tocá “Cerrar automáticamente”.`;
    else if (!g.horario) est = '⚠ Las paredes van en sentido contrario: recorré el cuarto en el sentido de las agujas del reloj.';
    else est = `✔ Las paredes cierran. Área: ${fN(g.area)} m² · caja que contiene al cuarto: ${fN(g.w)} × ${fN(g.h)} cm.`;
    $('hab-paredes-estado').textContent = est;
    $('hab-paredes-estado').className = 'hint ' + (g.cierra && g.horario ? 'ok-txt' : 'mal-txt');
  }
  function tocoParedes() { aplicarParedes(hab()); guardar(); pintarHabDims(); pintarHabPuertaForm(); refrescarHab(); }
  $('hab-paredes').addEventListener('input', ev => {
    const t = ev.target; if (t.dataset.wi === undefined) return;
    const hb = hab(); if (!hb.paredes) hb.paredes = paredesRect(hb.ancho, hb.largo);
    const p = hb.paredes[+t.dataset.wi];
    if (t.dataset.k === 'len') p.len = Math.max(1, parseFloat(t.value) || 1); else p.giro = t.value;
    aplicarParedes(hb); guardar(); pintarHabDims(); pintarHabPuertaForm();
    const g = geo(); pintarHabEstadoParedes(); pintarHabCanvas(); pintarHabMedidas(); pintarHabTabla();
  });
  function pintarHabEstadoParedes() { const keep = document.activeElement; pintarHabParedes(); if (keep && keep.dataset && keep.dataset.wi !== undefined) { const n = document.querySelector(`#hab-paredes [data-wi="${keep.dataset.wi}"][data-k="${keep.dataset.k}"]`); if (n) { n.focus(); } } }
  $('hab-paredes').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    const hb = hab(); if (!hb.paredes) hb.paredes = paredesRect(hb.ancho, hb.largo);
    if (b.dataset.wins !== undefined) hb.paredes.splice(+b.dataset.wins + 1, 0, { len: 100, giro: 'D' });
    else if (b.dataset.wdel !== undefined) { if (hb.paredes.length <= 4) { alert('Un cuarto necesita al menos 4 paredes.'); return; } hb.paredes.splice(+b.dataset.wdel, 1); }
    else return;
    tocoParedes(); pintarHabParedes();
  });
  $('hab-w-add').addEventListener('click', () => { const hb = hab(); if (!hb.paredes) hb.paredes = paredesRect(hb.ancho, hb.largo); hb.paredes.push({ len: 100, giro: 'D' }); tocoParedes(); pintarHabParedes(); });
  $('hab-w-cerrar').addEventListener('click', () => {
    const hb = hab(); if (!hb.paredes) hb.paredes = paredesRect(hb.ancho, hb.largo);
    const c = cerrarParedes(hb.paredes);
    if (!c.ok) { alert(c.msg); return; }
    hb.paredes[hb.paredes.length - 1].len = c.len; tocoParedes(); pintarHabParedes();
  });
  $('hab-w-L').addEventListener('click', () => {
    const hb = hab(), g = geo(), W = g.w, H = g.h, nw = r(W * 0.4), nh = r(H * 0.4);
    if (hb.items.length && !confirm('Se cambia la forma del cuarto a una “L” de ejemplo (después podés ajustar cada pared). ¿Continuar?')) return;
    hb.paredes = [{ len: r(W - nw), giro: 'D' }, { len: nh, giro: 'I' }, { len: nw, giro: 'D' }, { len: r(H - nh), giro: 'D' }, { len: W, giro: 'D' }, { len: H, giro: 'D' }];
    tocoParedes(); pintarHabParedes();
  });
  $('hab-w-rect').addEventListener('click', () => {
    const hb = hab(), g = geo();
    if (hb.paredes && !esRectangular(hb) && !confirm('Se vuelve a un rectángulo con la caja actual. ¿Continuar?')) return;
    hb.paredes = paredesRect(g.w, g.h); tocoParedes(); pintarHabParedes();
  });

  /* ---- agregar elementos ---- */
  // Lista de muebles predeterminados + los guardados por la usuaria; las medidas se pueden cambiar y guardar.
  function presetsHab() {
    const ov = estado.presetsHab || {};
    return PRESETS_HAB.map(p => { const o = ov[p[0]]; return { nombre: p[0], w: o ? o.w : p[1], h: o ? o.h : p[2], color: p[3], custom: false, mod: !!o, w0: p[1], h0: p[2], extra: p[4] || null }; })
      .concat((estado.misPresets || []).map((p, i) => ({ nombre: p.nombre, w: p.w, h: p.h, color: p.color || '#d9b585', custom: true, mod: false, ci: i })));
  }
  function pintarPresetsHab(sel) {
    const lista = presetsHab();
    $('hab-preset').innerHTML = lista.map((p, i) => `<option value="${i}">${p.custom ? '★ ' : ''}${esc(p.nombre)} (${fN(p.w)} × ${fN(p.h)})${p.mod ? ' ✎' : ''}</option>`).join('');
    $('hab-preset').value = String(Math.max(0, Math.min(lista.length - 1, sel || 0)));
    cargarPresetEnCampos();
  }
  function cargarPresetEnCampos() {
    const p = presetsHab()[+$('hab-preset').value]; if (!p) return;
    $('hab-pr-w').value = p.w; $('hab-pr-h').value = p.h;
    $('hab-pr-quitar').hidden = !p.custom; $('hab-pr-reset').hidden = p.custom || !p.mod;
    $('hab-pr-nota').textContent = (p.mod ? `Medida original: ${fN(p.w0)} × ${fN(p.h0)} cm. La que ves es la que guardaste. ` : '') + (p.extra && p.extra.forma === 'L' ? `Se dibuja en forma de L (brazos de ${fN(p.extra.da)} y ${fN(p.extra.db)} cm): al agregarlo podés cambiar el grosor de cada brazo y el lado de la L.` : '');
  }
  $('hab-preset').addEventListener('change', cargarPresetEnCampos);
  function medidasPreset() {
    const w = parseFloat($('hab-pr-w').value), h = parseFloat($('hab-pr-h').value);
    return w > 0 && h > 0 ? { w, h } : null;
  }
  $('hab-pr-guardar').addEventListener('click', () => {
    const i = +$('hab-preset').value, p = presetsHab()[i], m = medidasPreset();
    if (!p || !m) { alert('Escribí el ancho y el fondo del mueble.'); return; }
    if (p.custom) estado.misPresets[p.ci] = Object.assign({}, estado.misPresets[p.ci], m);
    else if (m.w === p.w0 && m.h === p.h0) delete estado.presetsHab[p.nombre];
    else estado.presetsHab[p.nombre] = m;
    guardar(); pintarPresetsHab(i);
  });
  $('hab-pr-reset').addEventListener('click', () => {
    const i = +$('hab-preset').value, p = presetsHab()[i];
    if (p && !p.custom) { delete estado.presetsHab[p.nombre]; guardar(); pintarPresetsHab(i); }
  });
  $('hab-pr-quitar').addEventListener('click', () => {
    const i = +$('hab-preset').value, p = presetsHab()[i];
    if (!p || !p.custom || !confirm(`¿Quitar “${p.nombre}” de tu lista? (Los que ya pusiste en la habitación no se borran.)`)) return;
    estado.misPresets.splice(p.ci, 1); guardar(); pintarPresetsHab(0);
  });
  $('hab-save-custom').addEventListener('click', () => {
    const nombre = $('hab-c-nombre').value.trim(), w = parseFloat($('hab-c-w').value), h = parseFloat($('hab-c-h').value);
    if (!nombre) { alert('Escribí el nombre del mueble para guardarlo en tu lista.'); return; }
    if (!(w > 0 && h > 0)) { alert('Escribí el ancho y el fondo del mueble.'); return; }
    const ya = estado.misPresets.findIndex(p => p.nombre.toLowerCase() === nombre.toLowerCase());
    if (ya >= 0) estado.misPresets[ya] = { nombre, w, h, color: '#d9b585' }; else estado.misPresets.push({ nombre, w, h, color: '#d9b585' });
    guardar();
    pintarPresetsHab(PRESETS_HAB.length + (ya >= 0 ? ya : estado.misPresets.length - 1));
    $('hab-c-nombre').value = '';
  });
  function agregarItemHab(base) {
    const hb = hab();
    const it = Object.assign({ id: Date.now() + Math.random(), nombre: 'Mueble', tipo: 'mueble', w: 100, h: 50, x: 0, y: 0, rot: 0, color: '#d9b585' }, base);
    if (esL(it)) ajustarL(it);
    const p = posicionLibre(hb, it); it.x = p.x; it.y = p.y;
    hb.items.push(it); habSel = it.id; guardar(); refrescarHab();
    return it;
  }
  $('hab-add-preset').addEventListener('click', () => {
    const p = presetsHab()[+$('hab-preset').value], m = medidasPreset();
    if (!p || !m) { alert('Escribí el ancho y el fondo del mueble.'); return; }
    agregarItemHab(Object.assign({ nombre: p.nombre, w: m.w, h: m.h, color: p.color }, p.extra || {}));
  });
  $('hab-add-custom').addEventListener('click', () => {
    const w = parseFloat($('hab-c-w').value), h = parseFloat($('hab-c-h').value);
    if (!(w > 0 && h > 0)) { alert('Escribí el ancho y el fondo del mueble.'); return; }
    agregarItemHab({ nombre: $('hab-c-nombre').value.trim() || 'Mueble', w, h });
    $('hab-c-nombre').value = '';
  });
  $('hab-add-ventana').addEventListener('click', () => agregarItemHab({ nombre: 'Ventana', tipo: 'ventana', w: 100, h: 12, color: '#bfe6ff' }));
  $('hab-add-alfombra').addEventListener('click', () => agregarItemHab({ nombre: 'Alfombra', tipo: 'alfombra', w: 200, h: 150, color: '#e3d3f0' }));
  $('hab-add-tabique').addEventListener('click', () => {
    const l = parseFloat($('hab-t-l').value), gr = parseFloat($('hab-t-g').value);
    if (!(l > 0 && gr > 0)) { alert('Escribí el largo y el grosor de la división.'); return; }
    agregarItemHab({ nombre: 'División', tipo: 'tabique', w: l, h: gr, color: '#8a8a8a' });
  });
  // Elegir cuáles muebles de madera traer a la habitación
  function pintarListaMadera() {
    sincronizar();
    const ms = estado.muebles, dim = m => `${r(m.diseno.ancho)}|${r(m.diseno.prof)}`;
    $('hab-madera-lista').innerHTML = ms.map((m, i) => {
      const ya = hab().items.find(x => x.origen === m.uid);
      const copias = ms.map((o, k) => ({ o, k })).filter(({ o, k }) => k !== i && dim(o) === dim(m));
      const piezas = m.diseno.el.length;
      return `<label class="fila"><input type="checkbox" data-mi="${i}"><span><b>${esc(m.nombre)}</b> — ${fN(m.diseno.ancho)} de ancho × ${fN(m.diseno.prof)} de fondo × ${fN(m.diseno.alto)} de alto (cm)
        <small>${piezas ? piezas + ' pieza(s) de madera en su diseño' : 'sin piezas dibujadas todavía'}</small>
        ${ya ? '<small class="ya">✔ Ya está en esta habitación: si lo marcás, se actualizan sus medidas.</small>' : ''}
        ${copias.length ? `<small class="dup">⚠ Tiene las mismas medidas de afuera que ${copias.map(c => '“' + esc(c.o.nombre) + '”').join(' y ')}: ¿es una copia con otra distribución interna? Traé solo la que uses.</small>` : ''}</span></label>`;
    }).join('') || '<p class="hint">Todavía no tenés muebles en la pestaña de cortes.</p>';
  }
  $('hab-sync-madera').addEventListener('click', () => {
    const p = $('hab-madera-panel'); p.hidden = !p.hidden;
    $('hab-madera-msg').textContent = '';
    if (!p.hidden) pintarListaMadera();
  });
  $('hab-madera-cerrar').addEventListener('click', () => { $('hab-madera-panel').hidden = true; });
  $('hab-madera-todos').addEventListener('click', () => document.querySelectorAll('#hab-madera-lista input').forEach(c => c.checked = true));
  $('hab-madera-ninguno').addEventListener('click', () => document.querySelectorAll('#hab-madera-lista input').forEach(c => c.checked = false));
  $('hab-madera-traer').addEventListener('click', () => {
    const marcados = [...document.querySelectorAll('#hab-madera-lista input:checked')].map(c => +c.dataset.mi);
    if (!marcados.length) { $('hab-madera-msg').textContent = 'Marcá al menos un mueble de la lista.'; return; }
    sincronizar();
    let nuevos = 0, actualizados = 0;
    marcados.forEach(i => {
      const m = estado.muebles[i], w = r(m.diseno.ancho), h = r(m.diseno.prof);
      const it = hab().items.find(x => x.origen === m.uid);
      if (it) { it.nombre = m.nombre; it.w = w; it.h = h; clampHab(it); actualizados++; }
      else { agregarItemHab({ nombre: m.nombre, w, h, color: '#d9b585', origen: m.uid }); nuevos++; }
    });
    guardar(); refrescarHab();
    $('hab-madera-panel').hidden = true;
    $('hab-madera-msg').textContent = `Listo: ${nuevos} mueble(s) nuevo(s)${actualizados ? ` y ${actualizados} actualizado(s)` : ''} en “${hab().nombre}”.`;
  });

  /* ---- puertas (siempre sobre una pared) ---- */
  function opcionesParedes() {
    return geo().walls.map((w, i) => `<option value="${i}">Pared ${i + 1} (${FLECHA_DIR[w.dir]} ${fN(w.len)} cm)</option>`).join('');
  }
  function pintarHabPuertaForm() {
    const keep = $('hab-p-pared').value, keep2 = $('hab-pe-pared').value;
    $('hab-p-pared').innerHTML = opcionesParedes(); $('hab-pe-pared').innerHTML = opcionesParedes();
    if (keep !== '' && +keep < geo().walls.length) $('hab-p-pared').value = keep;
    if (keep2 !== '' && +keep2 < geo().walls.length) $('hab-pe-pared').value = keep2;
    pintarHabPuertaEd();
  }
  $('hab-add-puerta').addEventListener('click', () => {
    const hb = hab(), g = geo();
    const i = Math.min(Math.max(0, +$('hab-p-pared').value || 0), g.walls.length - 1), wd = Math.max(30, parseFloat($('hab-p-w').value) || 80);
    const raw = $('hab-p-pos').value;
    const it = { id: Date.now() + Math.random(), nombre: 'Puerta', tipo: 'puerta', w: wd, h: wd, rot: 0, x: 0, y: 0, color: '#fff4cc', pared: i,
      pos: raw === '' ? (g.walls[i].len - wd) / 2 : parseFloat(raw) || 0, bisagra: $('hab-p-bis').value, afuera: $('hab-p-lado').value === 'afuera' };
    ubicarPuerta(g, it); hb.items.push(it); habSel = it.id; guardar(); refrescarHab();
  });
  function pintarHabFormaEd() {
    const it = habSel != null ? habIt(habSel) : null, ed = $('hab-forma-ed');
    const es = !!(it && it.tipo === 'mueble'); ed.hidden = !es; if (!es) return;
    const L = esL(it);
    $('hab-fo-forma').value = L ? 'L' : 'rect';
    document.querySelectorAll('#hab-forma-ed .solo-L').forEach(x => x.hidden = !L);
    if (L) { $('hab-fo-da').value = it.da; $('hab-fo-db').value = it.db; $('hab-fo-esp').checked = !!it.espejo; }
  }
  function editarForma(cambioForma) {
    const it = habSel != null ? habIt(habSel) : null; if (!it || it.tipo !== 'mueble') return;
    if (cambioForma) {
      if ($('hab-fo-forma').value === 'L') { it.forma = 'L'; if (!(it.da > 0)) delete it.da; if (!(it.db > 0)) delete it.db; ajustarL(it); }
      else it.forma = 'rect';
    } else if (esL(it)) {
      const da = parseFloat($('hab-fo-da').value), db = parseFloat($('hab-fo-db').value);
      if (da > 0) it.da = da; if (db > 0) it.db = db;
      it.espejo = $('hab-fo-esp').checked; ajustarL(it);
    }
    guardar(); pintarHabCanvas(); pintarHabTabla(); pintarHabMedidas(); pintarHabEspacios();
    if (cambioForma) pintarHabFormaEd();
  }
  $('hab-fo-forma').addEventListener('change', () => editarForma(true));
  ['hab-fo-da', 'hab-fo-db', 'hab-fo-esp'].forEach(id => { $(id).addEventListener('input', () => editarForma(false)); $(id).addEventListener('change', () => { editarForma(false); pintarHabFormaEd(); }); });
  function pintarHabPuertaEd() {
    pintarHabFormaEd();
    const it = habSel != null ? habIt(habSel) : null, ed = $('hab-puerta-ed');
    const es = !!(it && it.tipo === 'puerta');
    ed.hidden = !es; if (!es) return;
    $('hab-pe-pared').value = it.pared; $('hab-pe-pos').value = it.pos; $('hab-pe-w').value = it.w;
    $('hab-pe-bis').value = it.bisagra === 'fin' ? 'fin' : 'ini'; $('hab-pe-lado').value = it.afuera ? 'afuera' : 'adentro';
  }
  function editarPuerta() {
    const it = habSel != null ? habIt(habSel) : null; if (!it || it.tipo !== 'puerta') return;
    it.pared = +$('hab-pe-pared').value; it.pos = parseFloat($('hab-pe-pos').value) || 0;
    it.w = Math.max(30, parseFloat($('hab-pe-w').value) || 80); it.bisagra = $('hab-pe-bis').value; it.afuera = $('hab-pe-lado').value === 'afuera';
    ubicarPuerta(geo(), it); guardar(); pintarHabCanvas(); pintarHabMedidas(); pintarHabTabla();
  }
  ['hab-pe-pared', 'hab-pe-pos', 'hab-pe-w', 'hab-pe-bis', 'hab-pe-lado'].forEach(id => $(id).addEventListener('input', editarPuerta));
  // Arrastrar una puerta: se pega a la pared más cercana y se desliza por ella.
  function moverPuertaA(it, p) {
    const g = geo(); let mejor = null;
    g.walls.forEach(w => {
      const t = Math.max(0, Math.min(w.len, (p.x - w.a.x) * w.dx + (p.y - w.a.y) * w.dy));
      const qx = w.a.x + w.dx * t, qy = w.a.y + w.dy * t, d = Math.hypot(p.x - qx, p.y - qy);
      if (!mejor || d < mejor.d) mejor = { d, i: w.i, t };
    });
    if (!mejor) return;
    it.pared = mejor.i;
    const grid = opcionesHab(); let pos = mejor.t - it.w / 2;
    if (grid.snap && grid.grid > 0) pos = Math.round(pos / grid.grid) * grid.grid;
    it.pos = pos; ubicarPuerta(g, it);
  }

  /* ---- dibujo ---- */
  function dibujarItemHab(it, n, fs, esSel, mal) {
    const q = rectHab(it), cx = q.x + q.w / 2, cy = q.y + q.h / 2, w = it.w, h = it.h;
    const stroke = mal ? '#e00000' : '#333', sw = mal ? fs * 0.3 : fs * 0.14;
    const espejado = it.tipo === 'puerta' ? !!it.flip : (esL(it) && !!it.espejo);
    const tr = `translate(${cx} ${cy}) rotate(${it.rot || 0}) ${espejado ? 'scale(-1 1) ' : ''}translate(${-w / 2} ${-h / 2})`;
    let loc;
    if (it.tipo === 'puerta') {
      loc = `<rect x="0" y="0" width="${w}" height="${h}" fill="#fff4cc" fill-opacity="${it.afuera ? '.3' : '.6'}" stroke="${mal ? '#e00000' : '#c90'}" stroke-width="${sw}" stroke-dasharray="${fs * 0.5} ${fs * 0.3}"/>
        <path d="M ${w} 0 A ${w} ${w} 0 0 1 0 ${w}" fill="none" stroke="#c90" stroke-width="${fs * 0.12}"/>
        <line x1="0" y1="0" x2="0" y2="${w}" stroke="#7a5200" stroke-width="${fs * 0.45}"/>`;
    } else if (it.tipo === 'ventana') {
      loc = `<rect x="0" y="0" width="${w}" height="${h}" fill="${it.color || '#bfe6ff'}" stroke="#3a7bc8" stroke-width="${sw}"/><line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#3a7bc8" stroke-width="${fs * 0.08}"/>`;
    } else if (it.tipo === 'alfombra') {
      loc = `<rect x="0" y="0" width="${w}" height="${h}" fill="${it.color || '#e3d3f0'}" fill-opacity=".7" stroke="#8a6fa0" stroke-width="${fs * 0.1}" stroke-dasharray="${fs * 0.4} ${fs * 0.3}"/>`;
    } else if (it.tipo === 'tabique') {
      loc = `<rect x="0" y="0" width="${w}" height="${h}" fill="${it.color || '#8a8a8a'}" stroke="${mal ? '#e00000' : '#2b2b2b'}" stroke-width="${mal ? fs * 0.3 : fs * 0.18}"/>`;
    } else if (esL(it)) {
      const d = 'M ' + puntosL(it).map(p => p.join(' ')).join(' L ') + ' Z', m = fs * 0.2;
      loc = `<path d="${d}" fill="${it.color || '#d9b585'}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="miter"/>`;
      if ((it.frente || 'abajo') !== 'ninguno' && $('hab-frente').checked) { // la raya va en los lados interiores: donde te sentás
        const anchoLibre = w - it.db, altoLibre = h - it.da;
        if (anchoLibre >= fs * 1.5) loc += `<line x1="${it.db + anchoLibre * 0.12}" y1="${it.da - m}" x2="${w - anchoLibre * 0.12}" y2="${it.da - m}" stroke="#222" stroke-width="${fs * 0.35}" stroke-linecap="round"/>`;
        if (altoLibre >= fs * 1.5) loc += `<line x1="${it.db - m}" y1="${it.da + altoLibre * 0.12}" x2="${it.db - m}" y2="${h - altoLibre * 0.12}" stroke="#222" stroke-width="${fs * 0.35}" stroke-linecap="round"/>`;
      }
      if (esSel) loc += `<path d="${d}" fill="none" stroke="#e00000" stroke-width="${fs * 0.22}" stroke-dasharray="${fs * 0.6} ${fs * 0.35}" pointer-events="none"/>`;
    } else {
      loc = `<rect x="0" y="0" width="${w}" height="${h}" fill="${it.color || '#d9b585'}" stroke="${stroke}" stroke-width="${sw}"/>`;
      const fr = it.frente || 'abajo', m = fs * 0.2;
      if (fr !== 'ninguno' && $('hab-frente').checked) {
        const L = { abajo: [w * 0.15, h - m, w * 0.85, h - m, h], arriba: [w * 0.15, m, w * 0.85, m, h], izq: [m, h * 0.15, m, h * 0.85, w], der: [w - m, h * 0.15, w - m, h * 0.85, w] }[fr];
        if (L && L[4] >= fs * 1.5) loc += `<line x1="${L[0]}" y1="${L[1]}" x2="${L[2]}" y2="${L[3]}" stroke="#222" stroke-width="${fs * 0.35}" stroke-linecap="round"/>`;
      }
    }
    let out = `<g data-id="${it.id}" style="cursor:grab" transform="${tr}">${loc}</g>`;
    if (it.tipo !== 'ventana') {
      const lq = esL(it) ? partesHab(it).sort((a, b) => b.w * b.h - a.w * a.h)[0] : q, lcx = lq.x + lq.w / 2, lcy = lq.y + lq.h / 2;
      const fz = fs * 0.85, cw = fz * 0.55, maxW = Math.max(lq.w, lq.h) * 0.94;
      const delgado = Math.min(lq.w, lq.h) < fz * 1.3;
      const nombre = `${n}. ${it.nombre}`;
      const dims = it.tipo === 'puerta' ? `${fN(it.w)} cm` : `${fN(it.w)}×${fN(it.h)}`;
      let l1 = '', l2 = '';
      if (!delgado) {
        if (lq.h >= fz * 1.3) l1 = nombre.length * cw <= lq.w * 0.94 ? nombre : (String(n).length * cw <= lq.w * 0.94 ? String(n) : '');
        l2 = l1 && dims.length * cw <= lq.w * 0.94 && lq.h >= fz * 2.8 ? dims : '';
      } else if (it.tipo === 'tabique') {
        const lado = q.w >= q.h; // división larga y fina: etiqueta al costado
        out += `<text x="${lado ? cx : q.x2 + fz * 0.6}" y="${lado ? q.y2 + fz * 1.1 : cy}" font-size="${fz * 0.9}" text-anchor="${lado ? 'middle' : 'start'}" dominant-baseline="middle" stroke="#fff" stroke-width="${fz * 0.3}" paint-order="stroke" pointer-events="none">${esc(nombre)} · ${dims}</text>`;
      }
      const at = `font-size="${fz}" text-anchor="middle" dominant-baseline="middle" stroke="#fff" stroke-width="${fz * 0.3}" paint-order="stroke" pointer-events="none"`;
      if (l1) out += `<text x="${lcx}" y="${l2 ? lcy - fz * 0.6 : lcy}" ${at}>${esc(l1)}</text>`;
      if (l2) out += `<text x="${lcx}" y="${lcy + fz * 0.7}" ${at} font-weight="normal">${esc(l2)}</text>`;
    }
    if (esSel && !esL(it)) out += `<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="none" stroke="#e00000" stroke-width="${fs * 0.22}" stroke-dasharray="${fs * 0.6} ${fs * 0.35}" pointer-events="none"/>`;
    return out;
  }
  function construirHabSvg(sel, exportar) {
    const hb = hab(), rv = habRv, g = geo(), W = g.w, H = g.h;
    const pad = Math.max(W, H) * 0.12 + 14, fs = Math.max(W, H) / 50;
    const vb = [-pad, -pad, W + 2 * pad, H + 2 * pad];
    const d = 'M ' + g.pts.map(p => `${p.x} ${p.y}`).join(' L ') + ' Z';
    let o = `<defs><clipPath id="hab-clip"><path d="${d}"/></clipPath></defs><path d="${d}" fill="#fff"/><g clip-path="url(#hab-clip)">`;
    for (let x = 50; x < W; x += 50) o += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="#ececec" stroke-width="${fs * 0.06}"/>`;
    for (let y = 50; y < H; y += 50) o += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#ececec" stroke-width="${fs * 0.06}"/>`;
    o += `</g><path d="${d}" fill="none" stroke="#444" stroke-width="${fs * 0.4}" stroke-linejoin="miter"/>`;
    if ($('hab-libres').checked) espaciosLibres(hb, 3).forEach(e => {
      o += `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" fill="#5cc27a" fill-opacity=".2" stroke="#2e9e5b" stroke-width="${fs * 0.1}" stroke-dasharray="${fs * 0.5} ${fs * 0.3}" pointer-events="none"/>`
        + `<text x="${e.x + e.w / 2}" y="${e.y + e.h / 2}" text-anchor="middle" dominant-baseline="middle" font-size="${fs * 0.9}" font-weight="bold" fill="#1d6b32" stroke="#fff" stroke-width="${fs * 0.25}" paint-order="stroke" pointer-events="none">libre ≈ ${fN(e.w)} × ${fN(e.h)}</text>`;
    });
    // aberturas de las puertas en la pared
    hb.items.filter(i => i.tipo === 'puerta' && i.ax !== undefined).forEach(p => {
      o += `<line x1="${p.ax}" y1="${p.ay}" x2="${p.bx}" y2="${p.by}" stroke="#fff" stroke-width="${fs * 0.62}"/>`;
    });
    // medida de cada pared
    g.walls.forEach(w => {
      const mx = (w.a.x + w.b.x) / 2, my = (w.a.y + w.b.y) / 2, off = w.dx !== 0 ? fs * 1.5 : fs * 3.6;
      o += `<text x="${mx - w.nx * off}" y="${my - w.ny * off}" text-anchor="middle" dominant-baseline="middle" font-size="${fs * 0.9}" font-weight="bold" fill="#333">${w.i + 1} ${FLECHA_DIR[w.dir]} ${fN(w.len)} cm</text>`;
    });
    if (exportar) o += `<text x="0" y="${-pad * 0.8}" font-size="${fs * 1.2}" font-weight="bold">${esc(hb.nombre)}</text>`;
    const orden = { alfombra: 0, ventana: 1, tabique: 2, mueble: 3, puerta: 4 };
    hb.items.map((it, i) => ({ it, n: i + 1 })).sort((a, b) => orden[a.it.tipo] - orden[b.it.tipo])
      .forEach(({ it, n }) => { o += dibujarItemHab(it, n, fs, it.id === sel, !!(rv && rv.ids.has(it.id))); });
    const it = sel != null ? habIt(sel) : null;
    if (it && !exportar && $('hab-dist').checked && it.tipo !== 'puerta') {
      const fz = fs * 0.8, dl = distLibresItem(hb, g, it);
      const medio = (a1, a2, b1, b2) => (Math.max(a1, b1) + Math.min(a2, b2)) / 2;
      const seg = (x1, y1, x2, y2, v, tx, ty) => v === null || v < 0.5 ? '' :
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#0a7" stroke-width="${fs * 0.12}" stroke-dasharray="${fs * 0.4} ${fs * 0.3}"/>` +
        `<text x="${tx}" y="${ty}" font-size="${fz}" font-weight="bold" fill="#066" text-anchor="middle" stroke="#fff" stroke-width="${fz * 0.3}" paint-order="stroke" pointer-events="none">${fN(v)}</text>`;
      ['L', 'R', 'T', 'B'].forEach(k => {
        const x = dl[k]; if (!x) return;
        const de = x.de, par = x.par;
        if (k === 'L' || k === 'R') {
          const yy = par ? medio(de.y, de.y2, par.y, par.y2) : (de.y + de.y2) / 2, x1 = k === 'L' ? de.x - x.d : de.x2, x2 = k === 'L' ? de.x : de.x2 + x.d;
          o += seg(x1, yy, x2, yy, x.d, (x1 + x2) / 2, yy - fz * 0.4);
        } else {
          const xx = par ? medio(de.x, de.x2, par.x, par.x2) : (de.x + de.x2) / 2, y1 = k === 'T' ? de.y - x.d : de.y2, y2 = k === 'T' ? de.y : de.y2 + x.d;
          o += seg(xx, y1, xx, y2, x.d, xx + fz * 0.9, (y1 + y2) / 2);
        }
      });
    }
    if (habProbe && !exportar) o += `<rect x="${habProbe.x}" y="${habProbe.y}" width="${habProbe.w}" height="${habProbe.h}" fill="#1565c0" fill-opacity=".15" stroke="#1565c0" stroke-width="${fs * 0.2}" stroke-dasharray="${fs * 0.6} ${fs * 0.3}" pointer-events="none"/>`
      + `<text x="${habProbe.x + habProbe.w / 2}" y="${habProbe.y + habProbe.h / 2}" text-anchor="middle" dominant-baseline="middle" font-size="${fs * 0.9}" font-weight="bold" fill="#0d47a1" stroke="#fff" stroke-width="${fs * 0.25}" paint-order="stroke" pointer-events="none">cabe aquí</text>`;
    if (!exportar) habGuias.forEach(gd => {
      o += gd.eje === 'x'
        ? `<line x1="${gd.pos}" y1="0" x2="${gd.pos}" y2="${H}" stroke="#d0d" stroke-width="${fs * 0.1}" stroke-dasharray="${fs * 0.4} ${fs * 0.3}" pointer-events="none"/>`
        : `<line x1="0" y1="${gd.pos}" x2="${W}" y2="${gd.pos}" stroke="#d0d" stroke-width="${fs * 0.1}" stroke-dasharray="${fs * 0.4} ${fs * 0.3}" pointer-events="none"/>`;
    });
    return { vb, inner: o };
  }
  function pintarHabCanvas() {
    habRv = revisarHabitacion(hab(), estado.habPaso && estado.habPaso.on ? { paso: estado.habPaso.cm } : null);
    const sv = construirHabSvg(habSel, false);
    $('hab-canvas').setAttribute('viewBox', sv.vb.join(' '));
    $('hab-canvas').innerHTML = sv.inner;
    document.querySelectorAll('#hab-tabla tbody tr').forEach(tr => tr.classList.toggle('sel', Number(tr.dataset.rid) === habSel));
    pintarHabRevision(); pintarHabSelInfo();
  }
  function pintarHabRevision() {
    const rv = habRv, hb = hab();
    const nMue = hb.items.filter(i => i.tipo === 'mueble').length;
    $('hab-resumen').innerHTML = `<b>${fN(rv.areaHab)} m²</b> de cuarto · ${nMue} mueble(s) ocupan ${fN(rv.areaMuebles)} m² (${Math.round(rv.pct)}% del piso)`;
    $('hab-rev').innerHTML = rv.problemas.length
      ? rv.problemas.map(p => `<div class="aviso${p.nivel === 'aviso' ? ' warn' : ''}">${p.nivel === 'error' ? '⚠' : 'ℹ'} ${esc(p.texto)} <span class="no-print">${p.ids.slice(0, 2).map(id => `<button data-hver="${id}">Ver</button>`).join(' ')}</span></div>`).join('')
      : '<div class="ok-box">✔ Todo cabe: nada se sale de la habitación ni se monta con otro mueble, con una división ni con el giro de una puerta.</div>';
  }
  $('hab-rev').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-hver]'); if (!b) return;
    habSel = Number(b.dataset.hver); pintarHabCanvas(); pintarHabPuertaEd();
  });

  /* ---- tablas ---- */
  function pintarHabTabla() {
    const num_ = (i, k, v, extra = '') => `<input type="number" step="1" ${extra} data-hr="${i}" data-k="${k}" value="${v}">`;
    $('hab-tabla').tBodies[0].innerHTML = hab().items.map((it, i) => {
      const pu = it.tipo === 'puerta';
      return `<tr data-rid="${it.id}"${it.id === habSel ? ' class="sel"' : ''}>
      <td>${i + 1}</td>
      <td><input type="color" data-hr="${i}" data-k="color" value="${/^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '#d9b585'}"></td>
      <td><input data-hr="${i}" data-k="nombre" value="${esc(it.nombre)}"></td>
      <td class="tt">${(TIPO_TXT[it.tipo] || it.tipo) + (it.tipo === 'mueble' && esL(it) ? ' en L' : '')}</td>
      <td>${num_(i, 'w', it.w, 'min="1"')}</td>
      <td>${pu ? '—' : num_(i, 'h', it.h, 'min="1"')}</td>
      <td>${pu ? '—' : `<select data-hr="${i}" data-k="rot">${[0, 90, 180, 270].map(g => `<option value="${g}"${(it.rot || 0) === g ? ' selected' : ''}>${g}°</option>`).join('')}</select>`}</td>
      <td>${it.tipo === 'mueble' && esL(it) ? `<select data-hr="${i}" data-k="frente"><option value="abajo"${it.frente !== 'ninguno' ? ' selected' : ''}>Lado interior</option><option value="ninguno"${it.frente === 'ninguno' ? ' selected' : ''}>Sin marca</option></select>` : it.tipo === 'mueble' ? `<select data-hr="${i}" data-k="frente">${[['abajo', 'Abajo'], ['arriba', 'Arriba'], ['izq', 'Izquierda'], ['der', 'Derecha'], ['ninguno', 'Sin marca']].map(([v, t]) => `<option value="${v}"${frenteVisual(it) === v ? ' selected' : ''}>${t}</option>`).join('')}</select>` : '—'}</td>
      <td>${pu ? `<small>Pared ${it.pared + 1}</small>` : num_(i, 'x', it.x)}</td><td>${pu ? `<small>a ${fN(it.pos)} cm</small>` : num_(i, 'y', it.y)}</td>
      <td>${pu ? '' : `<button data-hrot="${i}" title="Girar 90°">↻</button>`}<button data-hdup="${i}" title="Duplicar">⧉</button><button class="danger" data-hdel="${i}" title="Eliminar">🗑</button></td></tr>`;
    }).join('');
  }
  function pintarHabMedidas() {
    const hb = hab(), g = geo();
    const c = v => v === null ? '—' : `<b>${fN(v)}</b>`;
    $('hab-medidas').tBodies[0].innerHTML = hb.items.map((it, i) => {
      if (it.tipo === 'puerta') return `<tr><td>${i + 1}</td><td>${esc(it.nombre)} <small>(Puerta, abre hacia ${it.afuera ? 'afuera' : 'adentro'})</small></td><td>${fN(it.w)} cm de ancho</td><td colspan="4">En la pared ${it.pared + 1}: empieza a <b>${fN(it.pos)}</b> cm del inicio de la pared y termina a <b>${fN(g.walls[it.pared] ? g.walls[it.pared].len - it.pos - it.w : 0)}</b> cm del final · bisagra al ${it.bisagra === 'fin' ? 'final' : 'inicio'}</td></tr>`;
      const q = rectHab(it), dd = distParedes(g, q);
      return `<tr><td>${i + 1}</td><td>${esc(it.nombre)} <small>(${TIPO_TXT[it.tipo]}${esL(it) ? ' en L' : ''})</small></td><td>${fN(it.w)} × ${fN(it.h)}${esL(it) ? ` <small>(brazos de ${fN(it.da)} y ${fN(it.db)})</small>` : ''}</td><td>${it.rot || 0}°</td><td>${c(dd.L)}</td><td>${c(dd.T)}</td><td>${c(dd.R)}</td><td>${c(dd.B)}</td></tr>`;
    }).join('') || '<tr><td colspan="8" class="hint">Todavía no hay muebles en la habitación.</td></tr>';
  }
  function actualizarFilaXY(it) {
    const i = hab().items.indexOf(it);
    ['x', 'y'].forEach(k => { const inp = document.querySelector(`#hab-tabla input[data-hr="${i}"][data-k="${k}"]`); if (inp) inp.value = it[k]; });
  }
  $('hab-tabla').addEventListener('input', ev => {
    const t = ev.target, i = t.dataset.hr; if (i === undefined) return;
    const it = hab().items[+i], k = t.dataset.k;
    if (k === 'nombre') it.nombre = t.value;
    else if (k === 'color') it.color = t.value;
    else if (k === 'rot') fijarRot(it, +t.value);
    else if (k === 'frente') it.frente = esL(it) ? (t.value === 'ninguno' ? 'ninguno' : 'abajo') : frenteLocalDesdeVisual(t.value, it.rot || 0);
    else { it[k] = parseFloat(t.value) || 0; if (it.tipo === 'puerta' && k === 'w') { it.w = Math.max(30, it.w); ubicarPuerta(geo(), it); } if (esL(it)) ajustarL(it); }
    if (k !== 'nombre' && k !== 'color' && k !== 'rot' && k !== 'frente' && it.tipo !== 'puerta') clampHab(it);
    habSel = it.id; guardar(); pintarHabCanvas(); pintarHabMedidas();
  });
  $('hab-tabla').addEventListener('change', ev => { if (ev.target.dataset.hr !== undefined) { pintarHabTabla(); pintarHabCanvas(); pintarHabPuertaEd(); pintarHabEspacios(); } });
  $('hab-tabla').addEventListener('focusin', ev => {
    const i = ev.target.dataset && ev.target.dataset.hr; if (i === undefined) return;
    const it = hab().items[+i]; if (it && it.id !== habSel) { habSel = it.id; pintarHabCanvas(); pintarHabPuertaEd(); }
  });
  $('hab-tabla').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    const hb = hab();
    if (b.dataset.hrot !== undefined) { const it = hb.items[+b.dataset.hrot]; fijarRot(it, (it.rot || 0) + 90); habSel = it.id; }
    else if (b.dataset.hdup !== undefined) duplicarHab(hb.items[+b.dataset.hdup]);
    else if (b.dataset.hdel !== undefined) { const it = hb.items[+b.dataset.hdel]; hb.items.splice(+b.dataset.hdel, 1); if (habSel === it.id) habSel = null; }
    else return;
    guardar(); refrescarHab();
  });
  function duplicarHab(it) {
    const c = Object.assign({}, it, { id: Date.now() + Math.random() });
    delete c.origen;
    if (it.tipo === 'puerta') { c.pos = it.pos + it.w + 10; ubicarPuerta(geo(), c); }
    else { c.x = it.x + 10; c.y = it.y + 10; clampHab(c); }
    hab().items.push(c); habSel = c.id;
  }

  /* ---- barra de acciones sobre el mueble seleccionado ---- */
  $('hab-barra').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    const it = habSel != null ? habIt(habSel) : null;
    if (!it) { alert('Tocá primero un mueble en el plano (o en la lista) para seleccionarlo.'); return; }
    const hb = hab(), g = geo(), q = rectHab(it), a = b.dataset.act;
    if (it.tipo === 'puerta') {
      if (a === 'flip') { it.bisagra = it.bisagra === 'fin' ? 'ini' : 'fin'; ubicarPuerta(g, it); }
      else if (a === 'dup') duplicarHab(it);
      else if (a === 'del') { hb.items.splice(hb.items.indexOf(it), 1); habSel = null; }
      else { alert('Una puerta va siempre sobre una pared: arrastrala por las paredes o usá el panel “Puerta seleccionada” para cambiar la pared, la posición, la bisagra y hacia dónde abre.'); return; }
    } else {
      switch (a) {
        case 'rotd': fijarRot(it, (it.rot || 0) + 90); break;
        case 'rotl': fijarRot(it, (it.rot || 0) - 90); break;
        case 'frente': {
          if (it.tipo !== 'mueble') { alert('El frente solo se marca en los muebles.'); return; }
          if (esL(it)) { it.frente = it.frente === 'ninguno' ? 'abajo' : 'ninguno'; break; }
          const v = frenteVisual(it), sig = v === 'ninguno' ? 'abajo' : LADOS[(LADOS.indexOf(v) + 1) % 4];
          it.frente = frenteLocalDesdeVisual(sig, it.rot || 0); break;
        }
        case 'flip': alert('Voltear sirve para puertas (cambia el lado de la bisagra). Para un mueble usá Girar.'); return;
        case 'izq': it.x = 0; break;
        case 'der': it.x = g.w - q.w; break;
        case 'arr': it.y = 0; break;
        case 'aba': it.y = g.h - q.h; break;
        case 'ch': it.x = (g.w - q.w) / 2; break;
        case 'cv': it.y = (g.h - q.h) / 2; break;
        case 'dup': duplicarHab(it); break;
        case 'del': hb.items.splice(hb.items.indexOf(it), 1); habSel = null; break;
      }
      if (hb.items.includes(it)) clampHab(it);
    }
    guardar(); refrescarHab();
  });
  document.addEventListener('keydown', ev => {
    if (vistaActual !== 'hab' || habSel == null || /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
    const it = habIt(habSel); if (!it) return;
    const p = ev.shiftKey ? 10 : 1;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { hab().items.splice(hab().items.indexOf(it), 1); habSel = null; }
    else if (it.tipo === 'puerta') {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') { it.pos += p; ubicarPuerta(geo(), it); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') { it.pos -= p; ubicarPuerta(geo(), it); }
      else return;
    }
    else if (ev.key === 'r' || ev.key === 'R') fijarRot(it, (it.rot || 0) + 90);
    else if (ev.key === 'ArrowLeft') { it.x -= p; clampHab(it); }
    else if (ev.key === 'ArrowRight') { it.x += p; clampHab(it); }
    else if (ev.key === 'ArrowUp') { it.y -= p; clampHab(it); }
    else if (ev.key === 'ArrowDown') { it.y += p; clampHab(it); }
    else return;
    ev.preventDefault(); guardar(); refrescarHab();
  });

  /* ---- arrastrar en el plano ---- */
  function ptHab(ev) {
    const cv = $('hab-canvas'), pt = cv.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    return pt.matrixTransform(cv.getScreenCTM().inverse());
  }
  $('hab-canvas').addEventListener('pointerdown', ev => {
    const g = ev.target.closest('[data-id]');
    if (!g) { habSel = null; habGuias = []; pintarHabCanvas(); pintarHabPuertaEd(); return; }
    const it = habIt(Number(g.dataset.id)); if (!it) return;
    habSel = it.id;
    const p = ptHab(ev);
    habDrag = { it, dx: p.x - it.x, dy: p.y - it.y };
    $('hab-canvas').setPointerCapture(ev.pointerId);
    pintarHabCanvas(); pintarHabPuertaEd();
  });
  $('hab-canvas').addEventListener('pointermove', ev => {
    if (!habDrag) return;
    const p = ptHab(ev), it = habDrag.it;
    if (it.tipo === 'puerta') { moverPuertaA(it, p); habGuias = []; pintarHabCanvas(); pintarHabMedidas(); pintarHabPuertaEd(); return; }
    const s2 = snapMove(it, p.x - habDrag.dx, p.y - habDrag.dy, hab(), opcionesHab());
    it.x = s2.x; it.y = s2.y; habGuias = s2.guias;
    pintarHabCanvas(); actualizarFilaXY(it); pintarHabMedidas();
  });
  const finHabDrag = () => { if (!habDrag) return; habDrag = null; habGuias = []; habProbe = null; guardar(); pintarHabCanvas(); pintarHabTabla(); pintarHabEspacios(); };
  $('hab-canvas').addEventListener('pointerup', finHabDrag);
  $('hab-canvas').addEventListener('pointercancel', finHabDrag);

  /* ---- exportar ---- */
  $('hab-png').addEventListener('click', () => {
    const sv = construirHabSvg(null, true), vb = sv.vb, W = 1100, H = Math.round(W * vb[3] / vb[2]);
    const src = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${vb.join(' ')}" font-family="Arial, sans-serif"><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>${sv.inner}</svg>`;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(bl => {
        const a = document.createElement('a'); a.href = URL.createObjectURL(bl);
        a.download = 'habitacion-' + hab().nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_') + '.png'; a.click();
      });
    };
    img.onerror = () => alert('No se pudo crear la imagen. Usá “Imprimir / guardar PDF”.');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  });
  $('hab-print').addEventListener('click', () => {
    habSel = null; pintarHabCanvas();
    document.body.classList.add('print-hab');
    const quitar = () => { document.body.classList.remove('print-hab'); window.removeEventListener('afterprint', quitar); };
    window.addEventListener('afterprint', quitar);
    window.print();
  });

  /* ---- espacios entre muebles y espacios libres ---- */
  function pintarHabSelInfo() {
    const it = habSel != null ? habIt(habSel) : null, el = $('hab-sel-info');
    if (!it || it.tipo === 'puerta') { el.innerHTML = ''; return; }
    const dl = distLibresItem(hab(), geo(), it);
    const f = (k, n) => dl[k] ? `${n}: <b>${fN(dl[k].d)} cm</b> ${dl[k].con === 'pared' ? '(pared)' : '(“' + esc(dl[k].con.nombre) + '”)'}` : `${n}: —`;
    el.innerHTML = `<b>${esc(it.nombre)}</b> · espacio libre hasta lo más cercano → ${f('L', 'izquierda')} · ${f('R', 'derecha')} · ${f('T', 'arriba')} · ${f('B', 'abajo')}`;
  }
  function pintarHabEspacios() {
    const hb = hab(), paso = (estado.habPaso && estado.habPaso.cm) || 60, gaps = espaciosEntre(hb);
    $('hab-gaps').tBodies[0].innerHTML = gaps.length ? gaps.map(e => {
      const pegado = e.d < 3, ang = !pegado && e.d >= 10 && e.d < paso && e.solape >= 20;
      return `<tr class="${pegado ? 'gap-pegado' : ang ? 'gap-ang' : ''}"><td>${esc(e.a.nombre)}</td><td>${esc(e.b.nombre)}</td><td>${e.eje === 'h' ? 'lado a lado' : 'uno arriba del otro'}</td><td><b>${fN(e.d)}</b></td><td>${pegado ? 'pegados' : ang ? 'paso angosto' : ''}</td></tr>`;
    }).join('') : '<tr><td colspan="5" class="hint">Todavía no hay dos muebles que se miren de frente.</td></tr>';
    const libres = espaciosLibres(hb, 3);
    $('hab-libres-lista').innerHTML = libres.length
      ? `<p class="hint">Los espacios vacíos rectangulares más grandes (aproximados; el giro de las puertas que abren hacia adentro se cuenta como ocupado):</p><ol>${libres.map(e => `<li><b>≈ ${fN(e.w)} × ${fN(e.h)} cm</b> (${fN(e.area)} m²) — empieza a ${fN(e.x)} cm de la izquierda y ${fN(e.y)} cm de arriba</li>`).join('')}</ol>`
      : '<p class="hint">No hay espacios libres de al menos 30 × 30 cm.</p>';
  }
  function guardarPaso() {
    estado.habPaso = { on: $('hab-paso-on').checked, cm: Math.max(20, parseFloat($('hab-paso').value) || 60) };
    guardar(); pintarHabCanvas(); pintarHabEspacios();
  }
  $('hab-paso-on').addEventListener('change', guardarPaso);
  $('hab-paso').addEventListener('input', guardarPaso);
  ['hab-frente', 'hab-libres'].forEach(id => $(id).addEventListener('change', pintarHabCanvas));
  $('hab-cabe').addEventListener('click', () => {
    const w = parseFloat($('hab-cabe-w').value), h = parseFloat($('hab-cabe-h').value);
    if (!(w > 0 && h > 0)) { alert('Escribí el ancho y el fondo del mueble.'); return; }
    const c = cabeEnLibre(hab(), w, h); habProbe = c;
    $('hab-cabe-res').innerHTML = c
      ? `✔ Sí cabe un mueble de ${fN(w)} × ${fN(h)} cm${c.rot ? ' (girado)' : ''}: por ejemplo, empezando a ${fN(c.x)} cm de la izquierda y ${fN(c.y)} cm de arriba (queda marcado en el plano).`
      : `✘ No cabe un mueble de ${fN(w)} × ${fN(h)} cm en el piso libre de ahora (ni girándolo).`;
    pintarHabCanvas();
  });

  function refrescarHab() { habProbe = null; pintarHabTabla(); pintarHabCanvas(); pintarHabMedidas(); pintarHabEspacios(); pintarHabPuertaEd(); }
  function pintarHab() { $('hab-paso-on').checked = !!(estado.habPaso && estado.habPaso.on); $('hab-paso').value = (estado.habPaso && estado.habPaso.cm) || 60; pintarPresetsHab(+$('hab-preset').value || 0); pintarHabTabs(); pintarHabParedes(); pintarHabPuertaForm(); refrescarHab(); }

  /* ---- Vista 3D del mueble (WebGL) ---- */
  let visor3D = null, visor3DFallo = false, pend3D = false;
  function crearVisor3D(cv) {
    const gl = cv.getContext('webgl', { antialias: true, preserveDrawingBuffer: true }) || cv.getContext('experimental-webgl', { preserveDrawingBuffer: true });
    if (!gl) throw new Error('sin WebGL');
    const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec3 aPos;attribute vec3 aNor;attribute vec3 aCol;uniform mat4 uVP;uniform mat3 uRot;varying vec3 vC;varying vec3 vN;void main(){gl_Position=uVP*vec4(aPos,1.0);vN=uRot*aNor;vC=aCol;}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec3 vC;varying vec3 vN;uniform float uLit;void main(){vec3 n=normalize(vN+vec3(0.0,0.0,0.0001));float a=max(dot(n,normalize(vec3(0.35,0.55,0.75))),0.0);float b=max(dot(n,normalize(vec3(-0.6,0.2,0.3))),0.0)*0.25;float s=0.42+0.58*a+b;gl_FragColor=vec4(uLit>0.5?vC*min(s,1.08):vC,1.0);}'));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const loc = { pos: gl.getAttribLocation(pr, 'aPos'), nor: gl.getAttribLocation(pr, 'aNor'), col: gl.getAttribLocation(pr, 'aCol'), vp: gl.getUniformLocation(pr, 'uVP'), rot: gl.getUniformLocation(pr, 'uRot'), lit: gl.getUniformLocation(pr, 'uLit') };
    const bufT = gl.createBuffer(), bufL = gl.createBuffer();
    const V = { yaw: 35, pitch: 22, zoom: 1 };
    let modelo = null, sel = null, mallas = null;
    function dibujar() {
      if (!modelo) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.max(10, Math.round(cv.clientWidth * dpr)), h = Math.max(10, Math.round(cv.clientHeight * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0.97, 0.95, 0.91, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const b = modelo.b, c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2];
      const rad = Math.max(10, 0.5 * Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0)), fov = 35 * Math.PI / 180;
      const dist = rad / Math.sin(fov / 2) * 1.05 / V.zoom, yw = V.yaw * Math.PI / 180, pt = V.pitch * Math.PI / 180;
      const eye = [c[0] + dist * Math.cos(pt) * Math.sin(yw), c[1] + dist * Math.sin(pt), c[2] + dist * Math.cos(pt) * Math.cos(yw)];
      const view = m4look(eye, c, [0, 1, 0]), vp = m4mul(m4persp(fov, w / h, dist * 0.05, dist * 4), view);
      gl.uniformMatrix4fv(loc.vp, false, vp);
      gl.uniformMatrix3fv(loc.rot, false, new Float32Array([view[0], view[1], view[2], view[4], view[5], view[6], view[8], view[9], view[10]]));
      const pasar = (buf, datos, modo, n, lit) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, datos, gl.DYNAMIC_DRAW);
        [[loc.pos, 0], [loc.nor, 12], [loc.col, 24]].forEach(([l, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 36, o); });
        gl.uniform1f(loc.lit, lit); gl.drawArrays(modo, 0, n);
      };
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
      pasar(bufT, mallas.tri, gl.TRIANGLES, mallas.nTri, 1);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      pasar(bufL, mallas.lin, gl.LINES, mallas.nLin, 0);
    }
    function poner(m, s, colorFn, opts) { modelo = m; sel = s; mallas = mallas3D(m, s, colorFn, opts); dibujar(); }
    // girar con el mouse / el dedo, acercar con la rueda o pellizcando
    const ptrs = new Map(); let pinch = 0;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      const p = ptrs.get(e.pointerId);
      if (ptrs.size === 1) { V.yaw -= (e.clientX - p[0]) * 0.45; V.pitch = Math.max(-10, Math.min(89, V.pitch + (e.clientY - p[1]) * 0.35)); }
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) V.zoom = Math.max(0.3, Math.min(6, V.zoom * d / pinch)); pinch = d; }
      dibujar();
    });
    const suelta = e => { ptrs.delete(e.pointerId); pinch = 0; if (!ptrs.size) cv.style.cursor = 'grab'; };
    cv.addEventListener('pointerup', suelta); cv.addEventListener('pointercancel', suelta);
    cv.addEventListener('wheel', e => { e.preventDefault(); V.zoom = Math.max(0.3, Math.min(6, V.zoom * Math.exp(-e.deltaY * 0.0012))); dibujar(); }, { passive: false });
    cv.addEventListener('dblclick', () => { Object.assign(V, { yaw: 35, pitch: 22, zoom: 1 }); dibujar(); });
    return {
      poner, dibujar,
      vista(n) { const t = VISTAS_3D[n] || VISTAS_3D.iso; V.yaw = t[0]; V.pitch = t[1]; V.zoom = 1; dibujar(); },
      estado: V,
      png() { dibujar(); return cv.toDataURL('image/png'); },
    };
  }
  const anim3D = { p: 0, c: 0, pt: 0, ct: 0, raf: 0 };
  function paso3D() {
    anim3D.raf = 0;
    const mv = (a, b) => Math.abs(a - b) < 0.05 ? b : a + Math.sign(b - a) * 0.05;
    anim3D.p = mv(anim3D.p, anim3D.pt); anim3D.c = mv(anim3D.c, anim3D.ct);
    dibujar3D();
    if (anim3D.p !== anim3D.pt || anim3D.c !== anim3D.ct) anim3D.raf = requestAnimationFrame(paso3D);
  }
  function mover3D() { if (!anim3D.raf) anim3D.raf = requestAnimationFrame(paso3D); }
  $('v3d-puertas').addEventListener('click', () => { anim3D.pt = anim3D.pt ? 0 : 1; mover3D(); });
  $('v3d-cajones').addEventListener('click', () => { anim3D.ct = anim3D.ct ? 0 : 1; mover3D(); });
  function pedir3D() {
    if (pend3D) return; pend3D = true;
    requestAnimationFrame(() => { pend3D = false; dibujar3D(); });
  }
  function dibujar3D() {
    const sec = $('v3d-sec'), cv = $('v3d-canvas');
    if (!sec || !cv || sec.classList.contains('colapsada') || $('vista-cortes').hidden || !cv.clientWidth) return;
    if (!visor3D && !visor3DFallo) { try { visor3D = crearVisor3D(cv); } catch (e) { visor3DFallo = true; } }
    if (visor3DFallo) { $('v3d-msg').innerHTML = '<div class="aviso">⚠ Este navegador no permite gráficos 3D (WebGL). Probá con Chrome, Safari o Firefox actualizados.</div>'; return; }
    const d = dis(), m = modelo3D(d, { p: anim3D.p, c: anim3D.c }), vacio = !m.cajas.length && !m.tubos.length && !m.puertas.length && !m.cajones.length && !m.reglas.length && !m.fondos.length;
    $('v3d-msg').innerHTML = vacio ? '<p class="hint">Todavía no hay piezas en el diseño: agregalas en el Diseñador y aparecen aquí.</p>' : '';
    visor3D.poner(m, selId, colorDe, { caja: $('v3d-caja').checked || vacio });
    $('v3d-info').innerHTML = `<b>${esc(estado.muebles[estado.activo].nombre)}</b> · ${fN(d.ancho)} de ancho × ${fN(d.alto)} de alto × ${fN(d.prof)} de fondo (cm) · ${m.cajas.length} pieza(s) de madera${m.tubos.length ? ' + ' + m.tubos.length + ' tubo(s)' : ''}${m.puertas.length ? ' + ' + m.puertas.length + ' puerta(s)' : ''}${m.cajones.length ? ' + ' + m.cajones.length + ' cajón(es)' : ''}${m.reglas.length ? ' + ' + m.reglas.length + ' regla(s)' : ''}${m.fondos.length ? ' + ' + m.fondos.length + ' fondo(s)' : ''}`;
    $('v3d-leyenda').innerHTML = vacio ? '' : leyendaHTML(d.el.map(e => e.nombre).concat(m.puertas.map(p => p.nombre), m.cajones.length ? ['Cajón frente'] : [], m.reglas.length ? ['Regla'] : [], m.fondos.length ? ['Fondo (respaldo)'] : []));
  }
  $('v3d-botones').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-v]'); if (!b || !visor3D) return;
    visor3D.vista(b.dataset.v);
  });
  $('v3d-caja').addEventListener('change', pedir3D);
  $('v3d-png').addEventListener('click', () => {
    if (!visor3D) { alert('La vista 3D todavía no está lista.'); return; }
    const a = document.createElement('a'); a.href = visor3D.png();
    a.download = 'mueble-3d-' + estado.muebles[estado.activo].nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_') + '.png'; a.click();
  });
  window.addEventListener('resize', pedir3D);

  /* ---- Idea (texto) → diseño ---- */
  let ideaUndo = null;
  $('ia-ejemplos').innerHTML = IDEA_EJEMPLOS.map((x, i) => `<button class="chip" data-ej="${i}">${esc(x)}</button>`).join('');
  function ponerTextoIdea(v) {
    $('ia-texto').value = v; estado.ideaTexto = v;
    if (modoCorregir()) estado.muebles[estado.activo].ideaTexto = v;
    guardar();
  }
  $('ia-ejemplos').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-ej]'); if (!b) return;
    ponerTextoIdea(IDEA_EJEMPLOS[+b.dataset.ej]);
  });
  $('ia-texto').addEventListener('input', () => ponerTextoIdea($('ia-texto').value));
  function modoCorregir() { return origenDe(estado.muebles[estado.activo]) === 'idea' && !ideaNueva; }
  function actualizaBotonIdea() {
    const en = origenDe(estado.muebles[estado.activo]) === 'idea';
    $('ia-dibujar').textContent = modoCorregir() ? '🔁 Corregir y dibujar de nuevo' : '✨ Dibujar mi idea';
    $('ia-acciones').hidden = !en;
    $('ia-modo').textContent = modoCorregir() ? `Estás corrigiendo “${estado.muebles[estado.activo].nombre}”: al dibujar se reemplaza este mismo mueble.` : (ideaNueva ? 'Vas a dibujar un mueble nuevo.' : '');
  }
  $('ia-tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-iami]'); if (b) { irAMueble(+b.dataset.iami); $('ia-res').innerHTML = ''; } });
  $('ia-nueva').addEventListener('click', () => { ideaNueva = true; estado.ideaTexto = ''; $('ia-texto').value = ''; $('ia-res').innerHTML = ''; ideaUndo = null; actualizaBotonIdea(); $('ia-texto').focus(); });
  $('ia-mover').addEventListener('click', () => {
    const m = estado.muebles[estado.activo];
    if (origenDe(m) !== 'idea' || !confirm(`“${m.nombre}” pasa al Diseñador, donde lo podés editar tabla por tabla. Ya no se corrige con texto. ¿Pasarlo?`)) return;
    m.origen = 'manual'; ideaUndo = null; guardar(); iniciar(); mostrarSub('diseno');
  });
  $('ia-del').addEventListener('click', () => {
    const m = estado.muebles[estado.activo];
    if (origenDe(m) !== 'idea' || !confirm(`¿Quitar “${m.nombre}”?`)) return;
    ideaUndo = null; quitarMueble(estado.activo); $('ia-res').innerHTML = '<p class="hint">Quité esa idea.</p>';
  });
  function dibujarIdea() {
    const texto = $('ia-texto').value.trim();
    if (!texto) { alert('Escribí primero cómo querés el mueble.'); return; }
    const it = interpretarIdea(texto, { esp: dis().esp });
    if (!it.ok) {
      $('ia-res').innerHTML = `<div class="aviso">⚠ No pude entender qué mueble querés. Contame <b>qué mueble es</b> (closet, perchero, librero, zapatera, mueble de TV, escritorio, gabinete, cómoda, mesa de noche), <b>sus medidas</b> y <b>qué lleva</b> (repisas, divisiones, tubo para ropa, puertas). Por ejemplo: <i>“${esc(IDEA_EJEMPLOS[0])}”</i>.</div>`;
      return;
    }
    sincronizar();
    const prev = estado.activo, corrige = modoCorregir();
    const g = construirIdea(it.spec);
    if (!corrige) {
      const uid = Date.now() + Math.random();
      estado.muebles.push({ nombre: it.spec.nombre, diseno: g.diseno, piezas: g.piezas, uid, incluir: true, origen: 'idea', ideaTexto: texto });
      ideaUndo = { tipo: 'nuevo', uid, prevUid: estado.muebles[prev].uid };
      irAMueble(estado.muebles.length - 1);
    } else {
      const m = estado.muebles[prev];
      ideaUndo = { tipo: 'reemplazo', uid: m.uid, diseno: JSON.parse(JSON.stringify(estado.diseno)), piezas: JSON.parse(JSON.stringify(estado.piezas)), nombre: m.nombre, texto: m.ideaTexto };
      estado.diseno = g.diseno; estado.piezas = g.piezas; m.nombre = it.spec.nombre; m.ideaTexto = texto;
      irAMueble(prev);
    }
    ideaNueva = false; actualizaBotonIdea(); refrescarSub();
    const li = a => a.map(x => `<li>${esc(x)}</li>`).join('');
    $('ia-res').innerHTML = `<div class="ok-box"><b>✔ Listo, lo dibujé. Esto es lo que entendí:</b><ul>${li(g.resumen)}</ul></div>`
      + it.supuestos.concat(g.supuestos || []).map(x => `<div class="aviso nota">ℹ ${esc(x)}</div>`).join('')
      + it.avisos.concat(g.avisos).map(x => `<div class="aviso warn">⚠ ${esc(x)}</div>`).join('')
      + `<div class="no-print"><button data-ia="undo">↩ Deshacer</button></div>
         <p class="hint"><b>¿No es lo que querías?</b> Cambiá la frase de arriba y tocá <b>“Corregir y dibujar de nuevo”</b>: se reemplaza este mismo mueble (no crea otro). “Deshacer” vuelve a como estaba antes de este dibujo.</p>`;
    pedir3D();
  }
  $('ia-dibujar').addEventListener('click', dibujarIdea);
  $('ia-res').addEventListener('click', ev => {
    const b = ev.target.closest('button[data-ia]'); if (!b) return;
    if (b.dataset.ia === 'ver') { alert('Los muebles de “Contame tu idea” se ven y se corrigen aquí. Si querés ajustar tablas a mano, tocá “✏ Pasar al Diseñador”.'); return; }
    if (false) { expandir($('d-canvas').closest('section')); $('d-leyenda').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (b.dataset.ia === '3d') { expandir($('v3d-sec')); pedir3D(); $('v3d-sec').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (b.dataset.ia === 'undo' && ideaUndo) {
      const u = ideaUndo; ideaUndo = null; sincronizar(); let msg = '';
      const idx = estado.muebles.findIndex(m => m.uid === u.uid);
      if (idx < 0) { $('ia-res').innerHTML = '<p class="hint">Ese mueble ya no está, así que no hay nada que deshacer.</p>'; return; }
      if (u.tipo === 'nuevo') {
        irAMueble(idx === 0 ? 1 : 0); // sale del mueble nuevo antes de borrarlo
        const idx2 = estado.muebles.findIndex(m => m.uid === u.uid);
        estado.muebles.splice(idx2, 1);
        const ideas = estado.muebles.map((m, k) => origenDe(m) === 'idea' ? k : -1).filter(k => k >= 0);
        const pu = estado.muebles.findIndex(m => m.uid === u.prevUid);
        estado.activo = ideas.length ? ideas[ideas.length - 1] : Math.max(0, pu);
        estado.diseno = estado.muebles[estado.activo].diseno; estado.piezas = estado.muebles[estado.activo].piezas;
        msg = '↩ Listo: quité el mueble que acababa de dibujar.';
      } else {
        irAMueble(idx);
        estado.diseno = u.diseno; estado.piezas = u.piezas; estado.muebles[idx].nombre = u.nombre; estado.muebles[idx].ideaTexto = u.texto; sincronizar();
        msg = `↩ Listo: “${u.nombre}” volvió a como estaba antes del último dibujo.`;
      }
      guardar(); iniciar();
      $('ia-res').innerHTML = `<p class="hint">${esc(msg)}</p>`;
    }
  });

  /* ---- Secciones contraíbles ---- */
  const CLAVE_UI = 'calcMuebles_ui';
  function cargarUI() { try { return JSON.parse(localStorage.getItem(CLAVE_UI)) || {}; } catch (e) { return {}; } }
  function guardarUI(u) { localStorage.setItem(CLAVE_UI, JSON.stringify(u)); }
  function seccionesCard() { return [...document.querySelectorAll('main.pagina > section.card')].filter(sec => sec.querySelector(':scope > h2')); }
  function aplicarColapso(sec, colapsar) {
    sec.classList.toggle('colapsada', colapsar);
    if (!colapsar) pedir3D();
    const h = sec.querySelector(':scope > h2');
    if (h) h.setAttribute('aria-expanded', colapsar ? 'false' : 'true');
  }
  function guardarColapsadas() {
    const u = cargarUI();
    u.colapsadas = seccionesCard().map((sec, i) => sec.classList.contains('colapsada') ? i : -1).filter(i => i >= 0);
    guardarUI(u);
  }
  function expandir(sec) {
    if (sec && sec.dataset.sub && sec.classList.contains('sub-oculta')) mostrarSub(sec.dataset.sub.split(' ')[0]);
    if (sec && sec.classList.contains('colapsada')) { aplicarColapso(sec, false); guardarColapsadas(); }
  }
  function iniciarColapsables() {
    const secs = seccionesCard();
    const guardadas = new Set(cargarUI().colapsadas || []);
    secs.forEach((sec, i) => {
      const h = sec.querySelector(':scope > h2');
      const cuerpo = document.createElement('div');
      cuerpo.className = 'card-body';
      while (h.nextSibling) cuerpo.appendChild(h.nextSibling);
      sec.appendChild(cuerpo);
      const chev = document.createElement('span');
      chev.className = 'chev'; chev.textContent = '▾';
      h.insertBefore(chev, h.firstChild);
      h.classList.add('toggle'); h.setAttribute('role', 'button'); h.setAttribute('tabindex', '0');
      h.title = 'Tocá para contraer o expandir';
      const alternar = () => { aplicarColapso(sec, !sec.classList.contains('colapsada')); guardarColapsadas(); };
      h.addEventListener('click', alternar);
      h.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); alternar(); } });
      aplicarColapso(sec, guardadas.has(i));
    });
    const barra = document.createElement('div');
    barra.className = 'barra-secciones no-print';
    barra.innerHTML = '<button id="sec-contraer">▸ Contraer todas</button> <button id="sec-expandir">▾ Expandir todas</button>';
    secs[0].parentNode.insertBefore(barra, secs[0]);
    const visibles = () => seccionesCard().filter(sec => !sec.classList.contains('sub-oculta') && sec.closest('main').id === (vistaActual === 'hab' ? 'vista-hab' : 'vista-cortes'));
    const detalles = ab => visibles().forEach(sec => sec.querySelectorAll('details.sub-det').forEach(dt => { dt.open = ab; }));
    barra.querySelector('#sec-contraer').addEventListener('click', () => { visibles().forEach(sec => aplicarColapso(sec, true)); detalles(false); guardarColapsadas(); });
    barra.querySelector('#sec-expandir').addEventListener('click', () => { visibles().forEach(sec => aplicarColapso(sec, false)); detalles(true); guardarColapsadas(); });
  }

  function iniciar() {
    pintarMuebles();
    $('notas').value = estado.notas || '';
    { const am = estado.muebles[estado.activo]; $('ia-texto').value = origenDe(am) === 'idea' ? (am.ideaTexto || '') : (estado.ideaTexto || ''); }
    actualizaBotonIdea(); refrescarSub();
    $('d-ancho').value = dis().ancho; $('d-alto').value = dis().alto; $('d-prof').value = dis().prof; $('d-esp').value = dis().esp;
    pintarTablaDiseno(); pintarCanvas(); actualizarUndo();
    $('kerf').value = estado.kerf;
    $('rotar').checked = true; // siempre: el cálculo gira las piezas (melamina)
    $('unir').checked = estado.unir !== false;
    pintarPlantilla(); pintarPiezas(); pintarStock();
    $('plano-modo').value = estado.planoModo || 'activo';
    $('rev-modo').value = estado.revModo || 'activo';
    refrescarVistas();
    if (vistaActual === 'hab') pintarHab();
  }
  iniciar();
  pintarPresetsHab(0);
  iniciarColapsables();
  mostrarSub(cargarUI().sub);
  mostrarVista(cargarUI().vista === 'hab' ? 'hab' : 'cortes');
  pedir3D();
}

if (typeof module !== 'undefined') module.exports = { reglaPorDefecto, nombresPuertas, geomCajon, piezasPuertasCajones, herrajesPuertasCajones, puertasPorDelante, espaciosDiseno, revisarPuertasCajones, profCorredera, ordNums, etq, interpretarIdea, construirIdea, IDEA_EJEMPLOS, modelo3D, mallas3D, rgbHex, m4mul, m4persp, m4look, esL, ajustarL, areaItem, puntosL, partesHab, partesObst, distLibresItem, numerosDeDiseno, LADOS, frenteVisual, frenteLocalDesdeVisual, obstaculosHab, distLibres, espaciosEntre, espaciosLibres, cabeEnLibre, geomHab, rectDentro, distParedes, ubicarPuerta, cerrarParedes, paredesRect, esRectangular, PRESETS_HAB, nuevaHab, rectHab, revisarHabitacion, posicionLibre, snapMove, revisarDiseno, calcularPlano, svgPlano, retazosDe, colorDe, calcularPlan, PLANTILLAS, piezasDesdeDiseno, materialesDesdeDiseno };
