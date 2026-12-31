/* trabel · versión para compartir. Parte vacía: cada persona crea sus viajes desde la página.
   En este orden: 1. Datos y cálculos   2. Globo de la portada   3. Entrada a un viaje   4. Página de destino   5. Panel (crear, editar, respaldo)   6. Cuenta (Supabase)
   Antes se cargan los mapas de assets/ (tierra.js, fronteras.js). ciudades.js y los planos se cargan solo cuando hacen falta. */

/* ===================== 1. Datos y cálculos ===================== */
/* Todo lo que escribe la persona queda en su navegador (localStorage "atlas:datos"; las fotos, en IndexedDB "atlas-fotos").
   viaje: { id, titulo, origen, moneda, pendientes, maleta, vuelta, paradas: [{ id, lugar, pais, lat, lon, desde, hasta, ida, alojamiento, dias, objetivos, tareas, lugares, gastos, notas, frase, clima, emergencias }] }
   Lo demás (número, inicio, fin, estado, tramos) se calcula en ordenar(). */
const TRABEL = { viajes: [], sonados: [], ajustes: { casa: null, moneda: { de: "EUR", a: "", cambio: 1 } } };

const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const texto = (x, max = 4000) => typeof x === "string" ? x.slice(0, max) : typeof x === "number" ? String(x) : "";
const idOk = x => typeof x === "string" && /^[a-z0-9]{4,40}$/.test(x) ? x : nuevoId();
const fechaOk = x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : "";
const lista = x => Array.isArray(x) ? x.filter(y => y != null) : [];
const codigoMoneda = (x, si) => typeof x === "string" && /^[A-Z]{3}$/.test(x) ? x : si;

/* Deja cada dato con la forma que espera la página, venga de lo guardado o de un respaldo pegado */
const limpiarLugar = p => {
  const lat = Number(p && p.lat), lon = Number(p && p.lon);
  if (!p || !texto(p.lugar).trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lugar: texto(p.lugar, 80).trim(), pais: texto(p.pais, 80), lat, lon };
};
const limpiarCampos = (o, campos) => {
  if (!o || typeof o !== "object") return null;
  const r = {}; campos.forEach(c => { const t = texto(o[c], 400).trim(); if (t) r[c] = t; });
  return Object.keys(r).length ? r : null;
};
const CAMPOS_TRAMO = ["fecha", "tren", "de", "a", "sale", "llega", "asiento", "codigo", "nota"], CAMPOS_ALOJ = ["nombre", "direccion", "entrada", "salida", "codigo", "telefono", "nota"];
const limpiarTramo = t => { const r = limpiarCampos(t, CAMPOS_TRAMO); if (r && r.fecha && !fechaOk(r.fecha)) delete r.fecha; ["sale", "llega"].forEach(c => { if (r && r[c] && !/^\d{1,2}:\d{2}$/.test(r[c])) delete r[c]; }); return r; };
const limpiarItems = (xs, mas) => lista(xs).map(x => ({ t: texto(x.t), hecho: !!x.hecho, ...(mas ? mas(x) : {}) }));
const limpiarMoneda = m => ({ de: codigoMoneda(m && m.de, "EUR"), a: codigoMoneda(m && m.a, ""), cambio: Number(m && m.cambio) > 0 ? Number(m.cambio) : 1 });
const limpiarViaje = v => {
  if (!v || typeof v !== "object") return null;
  const paradas = lista(v.paradas).map(p => {
    const l = limpiarLugar(p); if (!l) return null;
    const desde = fechaOk(p.desde), hasta = fechaOk(p.hasta);
    return { ...l, id: idOk(p.id), desde, hasta: desde ? (hasta >= desde ? hasta : desde) : "",
      ida: limpiarTramo(p.ida), alojamiento: limpiarCampos(p.alojamiento, CAMPOS_ALOJ), frase: texto(p.frase), ...(texto(p.clima).trim() ? { clima: texto(p.clima) } : {}), ...(texto(p.emergencias).trim() ? { emergencias: texto(p.emergencias) } : {}),
      dias: lista(p.dias).filter(d => fechaOk(d.fecha)).map(d => ({ fecha: d.fecha, titulo: texto(d.titulo), items: lista(d.items).map(x => texto(x)).filter(Boolean) })),
      objetivos: limpiarItems(p.objetivos), tareas: limpiarItems(p.tareas), notas: lista(p.notas).map(x => texto(x)).filter(Boolean),
      lugares: lista(p.lugares).map(x => ({ nombre: texto(x.nombre, 200), tipo: texto(x.tipo, 40), nota: texto(x.nota, 400) })).filter(x => x.nombre),
      gastos: lista(p.gastos).map(x => ({ concepto: texto(x.concepto, 200), eur: Number(x.eur) || 0, estado: ["estimado", "pagado", "real"].includes(x.estado) ? x.estado : "estimado" })) };
  }).filter(Boolean);
  if (!paradas.length) return null;
  return { id: idOk(v.id), titulo: texto(v.titulo, 120).trim(), origen: limpiarLugar(v.origen), moneda: limpiarMoneda(v.moneda), vuelta: limpiarTramo(v.vuelta),
    pendientes: limpiarItems(v.pendientes, x => ({ fecha: fechaOk(x.fecha), lugar: texto(x.lugar, 80) })), maleta: limpiarItems(v.maleta), paradas };
};
const limpiarSonado = s => { const l = limpiarLugar(s); return l && { ...l, id: idOk(s.id), porQue: texto(s.porQue, 600) }; };

/* Fecha local de hoy, sin hora */
const hoy = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const fechaLocal = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const enTexto = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const enumerar = xs => xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1];
const nombreDe = v => v.titulo || enumerar([...new Set(v.paradas.map(p => p.lugar))].slice(0, 4));

/* Orden, número y estado de cada viaje: con fechas por venir está en construcción; al terminar, pasa solo a realizado */
const ordenar = () => {
  const h = enTexto(hoy());
  TRABEL.viajes.forEach(v => {
    const ini = v.paradas.map(p => p.desde).filter(Boolean).sort(), fin = v.paradas.map(p => p.hasta).filter(Boolean).sort();
    v.inicio = ini[0] || ""; v.fin = fin[fin.length - 1] || "";
    v.estado = v.fin && v.fin >= h ? "construccion" : "realizado";
    v.puntos = []; v.bitacora = [];
    v.paradas.forEach((p, i) => { p.llega = i; p.sale = i + 1; p.porElDia = !!p.desde && p.desde === p.hasta && v.paradas.length > 1; });
    v.tramos = [...v.paradas.map(p => p.ida || null), v.vuelta || null];
  });
  TRABEL.viajes.sort((a, b) => a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : 0);
  TRABEL.viajes.forEach((v, i) => { v.numero = i + 1; });
};
/* Sin cuenta se guarda en "atlas:datos"; con cuenta, en una copia aparte por persona */
let CUENTA = (() => { try { return window.TRABEL_NUBE && window.TRABEL_NUBE.url && localStorage.getItem("atlas:cuenta") || ""; } catch (e) { return ""; } })();
let CLAVE = CUENTA ? `atlas:datos:${CUENTA}` : "atlas:datos";
const cambiarCuenta = id => { CUENTA = id; CLAVE = id ? `atlas:datos:${id}` : "atlas:datos"; };
const paraGuardar = () => ({ atlas: 1, ajustes: TRABEL.ajustes, sonados: TRABEL.sonados,
  viajes: TRABEL.viajes.map(({ numero, inicio, fin, estado, puntos, bitacora, tramos, ...v }) => ({ ...v, paradas: v.paradas.map(({ llega, sale, porElDia, ...p }) => p) })) });
const normalizar = d => ({ atlas: 1, viajes: lista(d && d.viajes).map(limpiarViaje).filter(Boolean), sonados: lista(d && d.sonados).map(limpiarSonado).filter(Boolean),
  ajustes: { casa: limpiarLugar(d && d.ajustes && d.ajustes.casa), moneda: limpiarMoneda(d && d.ajustes && d.ajustes.moneda) } });
const recibirDatos = d => {
  if (!d || typeof d !== "object" || !Array.isArray(d.viajes)) return false;
  const n = normalizar(d); TRABEL.viajes = n.viajes; TRABEL.sonados = n.sonados; TRABEL.ajustes = n.ajustes;
  ordenar(); return true;
};
const guardarLocal = () => { try { localStorage.setItem(CLAVE, JSON.stringify(paraGuardar())); return true; } catch (e) { return false; } };
const guardarDatos = () => { const bien = guardarLocal(); if (window.Nube) window.Nube.cambio(); return bien; };
const dondeGuarda = () => window.Nube && window.Nube.activa() ? "Guardado en tu cuenta" : "Guardado en este navegador";
try { recibirDatos(JSON.parse(localStorage.getItem(CLAVE) || "null")); } catch (e) {}

/* ---------- Cálculos ---------- */
const km = (a, b) => {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const kmViaje = v => {
  const ruta = [...(v.origen ? [v.origen] : []), ...v.paradas.filter(p => !p.porElDia), ...(v.origen ? [v.origen] : [])];
  return ruta.reduce((s, p, i, arr) => i ? s + km(arr[i - 1], p) : s, 0);
};
/* El lugar principal de un viaje: el que se abre en el globo. Los demás son puntos chicos. */
const principalDe = v => v.principal || (lugaresDe(v)[0] || {}).lugar;
const noches = v => (v.inicio && v.fin) ? Math.round((Date.parse(v.fin) - Date.parse(v.inicio)) / 864e5) : null;

const lugaresDe = v => v.paradas.length ? v.paradas : v.puntos;

const totales = () => {
  const hechos = TRABEL.viajes.filter(v => v.estado === "realizado");
  const paises = new Set(hechos.flatMap(v => lugaresDe(v).map(p => p.pais)));
  const kms = hechos.reduce((s, v) => s + kmViaje(v), 0);
  const n = hechos.map(noches).filter(x => x != null);
  const destinos = new Set(hechos.flatMap(v => lugaresDe(v).map(p => p.lugar.toLowerCase())));
  return { viajes: hechos.length, paises: paises.size, destinos: destinos.size, km: kms ? Math.round(kms) : null, noches: n.length ? n.reduce((a, b) => a + b, 0) : null };
};

/* Puntos de la portada: cada lugar visitado una vez, sin orden. Un lugar puede pertenecer a varios viajes. */
const puntosPortada = () => {
  const mapa = new Map();
  TRABEL.viajes.forEach(v => lugaresDe(v).forEach(p => {
    const k = `${p.lugar.toLowerCase()} ${p.lat.toFixed(1)} ${p.lon.toFixed(1)}`;
    if (!mapa.has(k)) mapa.set(k, { ...p, viajes: [], principal: false });
    const q = mapa.get(k);
    q.viajes.push({ id: v.id, titulo: nombreDe(v), estado: v.estado });
    if (principalDe(v) === p.lugar) q.principal = true;
  }));
  return [...mapa.values()];
};

/* Curva de todos los movimientos: parte y llega sin tirones */
const suave = t => t * t * t * (t * (t * 6 - 15) + 10);

/* Desplazamiento de la página con la misma curva */
const deslizar = (hasta, dur, fin) => {
  const desde = scrollY, t0 = performance.now();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(hasta - desde) < 2) { scrollTo({ top: hasta, behavior: "instant" }); if (fin) fin(); return; }
  let cortado = false;
  const cortar = () => { cortado = true; };
  if (!fin) ["wheel", "touchstart"].forEach(e => addEventListener(e, cortar, { once: true, passive: true }));   // si la persona mueve la página, manda ella
  const paso = t => {
    if (cortado) return;
    const k = Math.min(1, Math.max(0, (t - t0) / dur));
    scrollTo({ top: desde + (hasta - desde) * suave(k), behavior: "instant" });
    if (k < 1) requestAnimationFrame(paso); else if (fin) fin();
  };
  requestAnimationFrame(paso);
};

/* ---------- Texto seguro ---------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = n => n.toLocaleString("es-ES");

/* ---------- Portada: totales vivos ---------- */
const pintarTotales = () => {
  const t = totales();
  const filas = [
    [t.viajes, "viajes"],
    [t.destinos, "destinos"],
    [t.noches ?? "—", "noches"],
    [t.km != null ? num(t.km) : "—", "km"]
  ];
  document.getElementById("totales").innerHTML =
    filas.map(([v, l]) => `<div><strong>${esc(v)}</strong><span>${esc(l)}</span></div>`).join("");
  const desde = TRABEL.viajes.map(v => v.inicio).filter(Boolean).sort()[0];
  const nada = !TRABEL.viajes.length;
  document.getElementById("bajada").innerHTML = nada ? "Tu atlas está en blanco.<br>Cada viaje que agregues<br>será un punto en el globo."
    : t.viajes ? `${desde ? `Desde ${desde.slice(0, 4)}, ` : ""}${t.paises} ${t.paises === 1 ? "país" : "países"}.<br>Cada punto azul es un lugar<br>donde estuviste.` : "Tu primer viaje está en construcción.";
  document.getElementById("primero").hidden = !nada;
};

pintarTotales();

/* ===================== 2. Globo ===================== */
/* trabel · globo de portada (etapa 2)
   - Mundo hecho de líneas horizontales de guiones que fluyen (referente: video 3).
   - Un punto por lugar visitado, sin orden ni arcos.
   - Se gira arrastrando, con inercia; gira solo cuando nadie lo toca.
   - Al pasar el mouse: nombre del lugar. Al apretar: el globo centra el lugar y muestra a qué viajes pertenece.
   Lee los datos de script.js (TRABEL, puntosPortada) y la máscara de tierra de assets/tierra.js. */
{
  const caja = document.getElementById("globo");
  const cv = document.getElementById("globoCanvas");
  if (caja && cv) {
    const ctx = cv.getContext("2d");
    const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const D = Math.PI / 180;
    const COL = { tinta: "#111110", grafito: "#55554F", niebla: "#A3A29B", papel: "#E7E6E1", cobalto: "#1F3FC3", hondo: "#0F1F66" };
    const ZMAX = 16;

    /* ---------- Fronteras (se ven al acercar) ---------- */
    const fronteras = (window.FRONTERAS || "").split(";").filter(Boolean).map(l => l.split(",").map(p => p.split(" ").map(Number)));

    /* ---------- Máscara de tierra ---------- */
    const T = window.TIERRA || { w: 360, h: 180, r: 1, b64: "" };
    const bits = (() => { try { const s = atob(T.b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; } catch (e) { return new Uint8Array(T.w * T.h / 8); } })();
    const esTierra = (lat, lon) => {
      let i = Math.floor((90 - lat) * T.r); if (i < 0) i = 0; else if (i >= T.h) i = T.h - 1;
      let j = Math.floor((lon + 180) * T.r) % T.w; if (j < 0) j += T.w;
      const k = i * T.w + j;
      return (bits[k >> 3] >> (7 - (k & 7))) & 1;
    };

    /* ---------- Estado ---------- */
    let W = 0, R = 0, dpr = 1;
    let lam = -28, phi = 18;               // centro de la vista: Atlántico, para ver Europa y Sudamérica
    const giro = reducir ? 0 : -3.2;        // grados por segundo cuando gira solo
    let vl = giro, vp = 0, arrastre = null, quieto = 0, foco = null, congelado = false;
    let mouse = null, hover = [], activo = null;
    let oculto = false;                    // dentro de un viaje el globo no se ve: sigue su posición, pero no se dibuja
    let zoom = 1, zoomObj = 1;             // 1 = mundo entero; más = lupa sobre una zona
    let puntos = [];

    const recargar = () => {
      puntos = (typeof puntosPortada === "function" ? puntosPortada() : []).map(p => ({
        ...p,
        tipo: p.viajes.every(v => v.estado === "construccion") ? "construccion" : "visitado"
      }));
      (TRABEL.sonados || []).forEach(s => puntos.push({ ...s, viajes: [], tipo: "sonado" }));
      pintarListaAccesible();
    };

    const medir = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = caja.clientWidth;
      cv.width = Math.round(W * dpr); cv.height = Math.round(W * dpr);
      R = W / 2 - 18;
    };
    const ro = new ResizeObserver(medir); ro.observe(caja); medir();

    /* ---------- Proyección ortográfica ---------- */
    const proyectar = (lat, lon) => {
      const Rz = R * zoom, p = lat * D, l = (lon - lam) * D, p0 = phi * D;
      const v = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
      const x = Rz * Math.cos(p) * Math.sin(l), y = -Rz * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l));
      return { x: W / 2 + x, y: W / 2 + y, v, dentro: Math.hypot(x, y) <= R - 3 };
    };
    const inversa = (sx, sy) => {
      if (Math.hypot(sx - W / 2, sy - W / 2) > R) return null;
      const Rz = R * zoom, x = (sx - W / 2) / Rz, y = -(sy - W / 2) / Rz, rho = Math.hypot(x, y);
      if (rho > 1) return null;
      const c = Math.asin(rho), sc = Math.sin(c), cc = Math.cos(c), p0 = phi * D;
      const lat = Math.asin(cc * Math.sin(p0) + (rho ? y * sc * Math.cos(p0) / rho : 0)) / D;
      const lon = lam + Math.atan2(x * sc, rho * Math.cos(p0) * cc - y * Math.sin(p0) * sc) / D;
      return { lat, lon: ((lon + 540) % 360) - 180 };
    };
    const fmt = (lat, lon) => `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? "W" : "E"}`;

    const pasoFilas = () => Math.max(3.5, Math.round(W / 155));     // distancia entre filas del globo

    /* ---------- Dibujo ---------- */
    const t0 = performance.now();
    let antes = t0;

    const dibujar = ahora => {
      const dt = Math.min(0.05, (ahora - antes) / 1000); antes = ahora;
      const t = (ahora - t0) / 1000;

      // movimiento: foco animado, arrastre o giro con inercia
      if (foco) {
        const k = Math.min(1, (ahora - foco.inicio) / foco.dur), e = suave(k);
        lam = foco.l0 + foco.dl * e; phi = foco.p0 + (foco.p1 - foco.p0) * e;
        if (k >= 1) foco = null;
      } else if (congelado) {
        vl = 0; vp = 0;
      } else if (!arrastre) {
        lam += vl * dt; phi += vp * dt; vp *= Math.exp(-5 * dt);
        if (!activo) { quieto += dt; if (quieto > 2.5) vl += (giro / zoom - vl) * (1 - Math.exp(-0.9 * dt)); } else vl *= Math.exp(-6.3 * dt);
      }
      phi = Math.max(-65, Math.min(65, phi));
      zoom += (zoomObj - zoom) * (reducir ? 1 : 1 - Math.exp(-6.3 * dt));
      if (oculto || R <= 0) { requestAnimationFrame(dibujar); return; }
      const Rz = R * zoom;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, W);
      const cx = W / 2, cy = W / 2, p0 = phi * D, sp0 = Math.sin(p0), cp0 = Math.cos(p0);
      const paso = pasoFilas(), dx = 1.6, alto = Math.max(1, Math.round(1.5 * dpr)) / dpr;   // trama fina: filas juntas y guiones cortos
      const entrada = reducir ? 1 : Math.min(1, t / 1.4);           // las filas aparecen de arriba hacia abajo
      const filas = Math.ceil(2 * R / paso);

      let fila = 0;
      for (let y = -R + paso / 2; y < R; y += paso, fila++) {
        if (fila / filas > entrada * 1.08) break;
        const mitad = Math.sqrt(R * R - y * y);
        const periodo = 8 + (fila % 4);                              // largo del guion + espacio, varía por fila
        const flujo = reducir ? 0 : t * (1.6 + (fila * 7 % 5) * 0.7) * (fila % 2 ? 1 : -1) + fila * 13;
        const corr = Math.floor(flujo), frac = flujo - corr;          // la parte fraccionaria corre los guiones sin saltos
        const yy = -y / Rz;
        let col = 0, desde = null, op = 0;                           // desde: dónde empieza el guion que se está armando
        const cerrar = x => {
          if (desde === null) return;
          ctx.globalAlpha = op; ctx.fillStyle = COL.tinta;
          ctx.fillRect(cx + desde, cy + y - alto / 2, x - desde, alto); desde = null;
        };
        for (let xs = -mitad - frac * dx; xs < mitad; xs += dx, col++) {
          const x = Math.max(-mitad, xs), xx = x / Rz, cc2 = 1 - xx * xx - yy * yy;
          if (cc2 < 0) { cerrar(x); continue; }
          const cc = Math.sqrt(cc2);
          const lat = Math.asin(cc * sp0 + yy * cp0) / D;
          const lon = lam + Math.atan2(xx, cp0 * cc - yy * sp0) / D;
          const k = ((col + corr) % periodo + periodo) % periodo;
          if (esTierra(lat, lon)) {
            if (k >= periodo - 2) { cerrar(x); continue; }
            if (desde === null) {
              const ola = reducir ? 1 : 0.66 + 0.34 * Math.sin(t * 1.4 + fila * 0.34 - col * 0.04);
              op = (0.2 + 0.8 * cc) * ola; desde = x;
            }
          } else {
            cerrar(x);
            if (k === 0 && fila % 2 === 0) {
              ctx.globalAlpha = 0.06 + 0.2 * cc;
              ctx.fillStyle = COL.grafito;
              ctx.fillRect(cx + x, cy + y - 0.5, 1.4, 1);
            }
          }
        }
        cerrar(mitad);
      }

      // meridianos y paralelos cada 30°, en línea fina
      ctx.globalAlpha = 0.2 * entrada; ctx.strokeStyle = COL.grafito; ctx.lineWidth = 0.7;
      ctx.beginPath();
      const reticula = (la, lo, sigue) => { const q = proyectar(la, lo); if (q.v > 0 && q.dentro) { sigue ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); return true; } return false; };
      for (let lo = -180; lo < 180; lo += 30) for (let la = -90, s = false; la <= 90; la += 3) s = reticula(la, lo, s);
      for (let la = -60; la <= 60; la += 30) for (let lo = -180, s = false; lo <= 180; lo += 3) s = reticula(la, lo, s);
      ctx.stroke();

      // fronteras entre países, punteadas: suaves en el mundo entero, más claras al acercar
      if (fronteras.length) {
        ctx.globalAlpha = Math.min(0.6, 0.3 + (zoom - 1) * 0.15) * entrada;
        ctx.strokeStyle = COL.grafito; ctx.lineWidth = 0.8; ctx.setLineDash([2, 3]);
        ctx.beginPath();
        for (const linea of fronteras) {
          let antes = false;
          for (const [lo, la] of linea) {
            const q = proyectar(la, lo);
            if (q.v > 0 && q.dentro) { antes ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); antes = true; } else antes = false;
          }
        }
        ctx.stroke(); ctx.setLineDash([]);
      }

      // contorno
      ctx.globalAlpha = 0.4; ctx.strokeStyle = COL.tinta; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();

      // puntos
      const aparicion = reducir ? 1 : Math.max(0, Math.min(1, (t - 1.1) / 0.8));
      const visibles = [];
      const menores = [];
      puntos.forEach((p, i) => {
        const q = proyectar(p.lat, p.lon);
        if (q.v <= 0.04 || !q.dentro) return;
        const a = Math.min(1, (q.v - 0.04) / 0.25) * aparicion;
        if (p.principal === false) {
          // paradas secundarias: solo un punto chico, sin abrirse
          ctx.globalAlpha = a * 0.75; ctx.fillStyle = COL.cobalto;
          ctx.beginPath(); ctx.arc(q.x, q.y, 2.2, 0, Math.PI * 2); ctx.fill();
          menores.push({ p, x: q.x, y: q.y });
          return;
        }
        const enfocado = activo && activo.includes(p), sobre = hover.includes(p);
        const r = enfocado || sobre ? 5.4 : 4.4;
        ctx.globalAlpha = a;
        if (enfocado || sobre) {
          const pulso = reducir ? 0 : Math.sin(t * 3) * 1.5;
          ctx.strokeStyle = COL.cobalto; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(q.x, q.y, r + 7 + pulso, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = a * 0.12; ctx.fillStyle = COL.cobalto;
          ctx.beginPath(); ctx.arc(q.x, q.y, r + 7 + pulso, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = a;
        }
        if (p.tipo === "visitado") {
          ctx.fillStyle = COL.papel; ctx.beginPath(); ctx.arc(q.x, q.y, r + 2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = enfocado || sobre ? COL.hondo : COL.cobalto; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = COL.papel; ctx.beginPath(); ctx.arc(q.x, q.y, r + 1, 0, Math.PI * 2); ctx.fill();
          ctx.setLineDash(p.tipo === "construccion" ? [2.2, 2.2] : [1, 2.5]);
          ctx.strokeStyle = p.tipo === "sonado" ? (enfocado || sobre ? COL.cobalto : COL.grafito) : (enfocado || sobre ? COL.hondo : COL.cobalto);
          ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }
        visibles.push({ p, x: q.x, y: q.y });
      });
      ctx.globalAlpha = 1;
      caja._visibles = visibles;

      // nombres de los lugares cuando hay zoom (sin encimarse); los secundarios, chicos y solo con más zoom
      if (zoom > 2) {
        const lista = [...visibles.map(v => ({ ...v, menor: false })), ...(zoom > 3.5 ? menores.map(v => ({ ...v, menor: true })) : [])];
        ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
        ctx.textBaseline = "middle";
        const puestos = [];
        lista.sort((a, b) => (a.menor - b.menor) || (a.y - b.y)).forEach(({ p, x, y, menor }) => {
          ctx.font = menor ? '400 9.5px "IBM Plex Mono", ui-monospace, monospace' : '500 11px "IBM Plex Mono", ui-monospace, monospace';
          const txt = menor ? p.lugar : p.lugar.toUpperCase(), w = ctx.measureText(txt).width + 8, h = menor ? 13 : 16;
          const caja1 = { x: x + 9, y: y - h / 2, w, h };
          if (caja1.x + w > W - 4) caja1.x = x - 9 - w;
          if (puestos.some(o => caja1.x < o.x + o.w && caja1.x + caja1.w > o.x && caja1.y < o.y + o.h && caja1.y + caja1.h > o.y)) return;
          puestos.push(caja1);
          ctx.globalAlpha = Math.min(1, (zoom - 2) * 1.5) * 0.92;
          ctx.fillStyle = COL.papel; ctx.fillRect(caja1.x, caja1.y, w, h);
          ctx.fillStyle = menor ? COL.grafito : COL.tinta; ctx.fillText(txt, caja1.x + 4, y + 0.5);
        });
        ctx.globalAlpha = 1;
      }

      // hilo que une el punto activo con su ficha: se traza desde el punto hasta el borde de la ficha
      const q = activo && !ficha.hidden && !ficha.classList.contains("sale") ? proyectar(activo[0].lat, activo[0].lon) : null;
      const bx = ficha.offsetLeft + ficha.offsetWidth, by = ficha.offsetTop + ficha.offsetHeight / 2;
      hilo.hidden = !(q && q.v > 0 && q.dentro && bx < q.x - 10);
      if (!hilo.hidden) {
        const ang = Math.atan2(by - q.y, bx - q.x), largo = Math.hypot(bx - q.x, by - q.y) - 10;
        hilo.style.width = `${largo * (reducir ? 1 : suave(Math.min(1, (ahora - abierta) / 650)))}px`;
        hilo.style.transform = `translate(${q.x + 10 * Math.cos(ang)}px, ${q.y + 10 * Math.sin(ang)}px) rotate(${ang}rad)`;
      }

      // coordenadas en los bordes
      const lonTxt = v => { const n = ((v % 360) + 540) % 360 - 180; return `${Math.abs(n).toFixed(0)}° ${n < 0 ? "W" : "E"}`; };
      const media = Math.asin(Math.min(1, 1 / zoom)) / D;
      oeste.textContent = lonTxt(lam - media); este.textContent = lonTxt(lam + media);
      if (nivel) nivel.textContent = `×${zoom.toFixed(1)}`;
      norte.textContent = zoom > 1.05 ? `${Math.abs(phi + media).toFixed(0)}° ${phi + media < 0 ? "S" : "N"}` : "90° N";
      sur.textContent = zoom > 1.05 ? `${Math.abs(phi - media).toFixed(0)}° ${phi - media < 0 ? "S" : "N"}` : "90° S";

      requestAnimationFrame(dibujar);
    };

    /* ---------- Elementos de apoyo ---------- */
    const oeste = caja.querySelector(".g-o"), este = caja.querySelector(".g-e");
    const norte = caja.querySelector(".g-n"), sur = caja.querySelector(".g-s");
    // Botones de zoom (al pie del globo, a la izquierda) y nivel actual
    const nivel = document.querySelector(".g-nivel");
    const mas = document.querySelector(".g-mas"), menos = document.querySelector(".g-menos");
    mas && mas.addEventListener("click", () => { zoomObj = Math.min(ZMAX, Math.max(2, zoomObj * 2)); });
    menos && menos.addEventListener("click", () => { zoomObj = zoomObj / 2 < 1.5 ? 1 : zoomObj / 2; if (zoomObj === 1 && activo) cerrarFicha(); });
    // Doble clic acerca (hasta ×16). Un clic en un lugar vacío o Escape vuelven al mundo entero.
    let reinicio = null;
    cv.addEventListener("dblclick", e => { e.preventDefault(); clearTimeout(reinicio); zoomObj = Math.min(ZMAX, Math.max(2, zoomObj * 2)); });
    const lectura = document.getElementById("globoCoord");
    const nota = caja.querySelector(".g-nota");
    const ficha = caja.querySelector(".g-ficha"), hilo = caja.querySelector(".g-hilo");

    const cercanos = (mx, my) => {
      const vs = caja._visibles || [];
      const cerca = vs.map(v => ({ ...v, d: Math.hypot(v.x - mx, v.y - my) })).filter(v => v.d < 14).sort((a, b) => a.d - b.d);
      return cerca.map(v => v.p);
    };

    const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const etiquetaTipo = { visitado: "visitado", construccion: "en construcción", sonado: "lugar soñado" };

    const mostrarNota = (lista, mx, my) => {
      if (!lista.length) { nota.hidden = true; return; }
      nota.innerHTML = lista.map(p => `<strong>${esc(p.lugar)}</strong><span>${esc(etiquetaTipo[p.tipo])}${p.viajes.length > 1 ? ` · ${p.viajes.length} viajes` : ""}</span>`).join("") +
        `<em>${lista.length > 1 && zoom < 3 ? "Aprieta para acercar" : "Aprieta para entrar"}</em>`;
      nota.hidden = false;
      const izq = mx > W * 0.62;
      nota.style.left = izq ? "" : `${mx + 18}px`;
      nota.style.right = izq ? `${W - mx + 18}px` : "";
      nota.style.top = `${my + 14}px`;
    };

    /* Girar (y acercar) hasta dejar un lugar en la vista. desplazar: fracción del ancho hacia la izquierda del centro. */
    const irA = (p, zoomFinal, desplazar) => {
      zoomObj = zoomFinal;
      const p1 = Math.max(-55, Math.min(55, p.lat));
      const l = Math.asin(Math.max(-1, Math.min(1, -desplazar * W / (R * zoomFinal * Math.cos(p1 * D)))));
      let dl = (p.lon - l / D) - lam; dl = ((dl + 540) % 360) - 180;
      foco = { inicio: performance.now(), dur: reducir ? 1 : 1050, l0: lam, dl, p0: phi, p1 };
      vl = 0; vp = 0;
    };

    const abrirFicha = lista => {
      const p = lista[0];
      lista = [p]; activo = lista; nota.hidden = true;
      // si hay otros lugares a menos de 6°, acercar como una lupa para separarlos
      const vecinos = puntos.filter(o => o !== p && Math.hypot(o.lat - p.lat, (o.lon - p.lon) * Math.cos(p.lat * D)) < 6).length;
      irA(p, vecinos ? Math.max(zoomObj, 4) : zoomObj, 0.2);
      ficha.innerHTML = `<button class="g-cerrar" aria-label="Cerrar">×</button>` + lista.map(q => `
        <div class="g-lugar">
          <span class="dato">${esc(fmt(q.lat, q.lon))} · ${esc(etiquetaTipo[q.tipo])}</span>
          <h3>${esc(q.lugar)}</h3>
          ${q.viajes.length ? `<span class="dato">${q.viajes.length > 1 ? "Aparece en estos viajes" : "Viaje"}</span>` : ""}
          ${q.viajes.map(v => {
            const n = TRABEL.viajes.find(x => x.id === v.id);
            return `<button class="g-viaje" data-id="${esc(v.id)}"><span class="dato">${String(n ? n.numero : "").padStart(2, "0")}${v.estado === "construccion" ? " · en construcción" : ""}</span>${esc(v.titulo)} <i>→</i></button>`;
          }).join("")}
          ${q.porQue ? `<p>${esc(q.porQue)}</p>` : ""}
          ${q.tipo === "sonado" ? `<button class="g-viaje" data-sonado="${esc(q.id)}">Editar <i>→</i></button>` : ""}
        </div>`).join("");
      clearTimeout(tFicha); ficha.classList.remove("sale");
      ficha.hidden = false; abierta = performance.now();
      ficha.querySelector(".g-cerrar").focus({ preventScroll: true });
    };

    let abierta = 0, tFicha = 0;
    const guardarFicha = () => { if (ficha.hidden) return; ficha.classList.add("sale"); clearTimeout(tFicha); tFicha = setTimeout(() => { ficha.hidden = true; ficha.classList.remove("sale"); }, reducir ? 0 : 200); };
    const cerrarFicha = () => { activo = null; guardarFicha(); quieto = 0; };

    ficha.addEventListener("click", e => {
      if (e.target.closest(".g-cerrar")) { cerrarFicha(); return; }
      const b = e.target.closest(".g-viaje");
      if (!b) return;
      if (b.dataset.sonado) { window.Panel.sonado(b.dataset.sonado); return; }
      entrarAlViaje(b.dataset.id);
    });

    const entrarAlViaje = id => { cerrarFicha(); window.Entrada.iniciar(id, true); };

    /* ---------- Interacción ---------- */
    const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    cv.addEventListener("pointerdown", e => {
      if (congelado) { window.Entrada && window.Entrada.cancelar(); return; }
      const m = pos(e);
      arrastre = { x: m.x, y: m.y, l: lam, p: phi, lx: m.x, ly: m.y, tt: performance.now(), movio: false };
      cv.setPointerCapture(e.pointerId); vl = 0; vp = 0; foco = null; quieto = 0;
      caja.classList.add("arrastrando");
    });
    cv.addEventListener("pointermove", e => {
      const m = pos(e); mouse = m;
      const g = inversa(m.x, m.y);
      lectura.textContent = g ? fmt(g.lat, g.lon) : "Fuera del mundo";
      if (arrastre) {
        const k = 180 / (Math.PI * R * zoom);
        if (Math.hypot(m.x - arrastre.x, m.y - arrastre.y) > 4) arrastre.movio = true;
        lam = arrastre.l - (m.x - arrastre.x) * k;
        phi = arrastre.p + (m.y - arrastre.y) * k;
        const ahora = performance.now(), s = Math.max(16, ahora - arrastre.tt) / 1000;
        vl = -(m.x - arrastre.lx) * k / s; vp = (m.y - arrastre.ly) * k / s;
        arrastre.lx = m.x; arrastre.ly = m.y; arrastre.tt = ahora;
        nota.hidden = true;
        if (activo && arrastre.movio) { activo = null; guardarFicha(); }
        return;
      }
      hover = cercanos(m.x, m.y);
      cv.style.cursor = hover.length ? "pointer" : "grab";
      mostrarNota(hover, m.x, m.y);
    });
    const soltar = e => {
      if (!arrastre) return;
      const clic = !arrastre.movio;
      arrastre = null; caja.classList.remove("arrastrando");
      vl = Math.max(-140, Math.min(140, vl)); vp = Math.max(-70, Math.min(70, vp));
      if (clic) {
        vl = 0; vp = 0;
        const m = pos(e), lista = cercanos(m.x, m.y);
        if (lista.length > 1 && zoom < 3) { if (activo) cerrarFicha(); irA(lista[0], 4, 0); }   // grupo apretado: primero acercar
        else if (lista.length) abrirFicha(lista);
        else if (activo) cerrarFicha();
        else if (zoomObj > 1) { clearTimeout(reinicio); reinicio = setTimeout(() => { if (!activo && !foco) zoomObj = 1; }, 320); }
      }
    };
    cv.addEventListener("pointerup", soltar);
    cv.addEventListener("pointercancel", () => { arrastre = null; caja.classList.remove("arrastrando"); });
    cv.addEventListener("pointerleave", () => { hover = []; nota.hidden = true; mouse = null; lectura.textContent = "Arrastra para girar · doble clic para acercar"; });
    document.addEventListener("keydown", e => { if (e.key === "Escape") { if (activo) cerrarFicha(); else zoomObj = 1; } });

    /* Lista accesible de lugares (para teclado y lectores de pantalla) */
    const listaAcc = document.getElementById("globoLista");
    function pintarListaAccesible() {
      if (!listaAcc) return;
      listaAcc.innerHTML = puntos.map((p, i) => `<li><button data-i="${i}">${esc(p.lugar)}, ${esc(etiquetaTipo[p.tipo])}</button></li>`).join("");
    }
    listaAcc && listaAcc.addEventListener("click", e => { const b = e.target.closest("button"); if (b) abrirFicha([puntos[+b.dataset.i]]); });

    /* API para las etapas siguientes (filtros, edición) */
    window.Globo = {
      recargar,
      enfocar: lugar => { const p = puntos.find(x => x.lugar === lugar); if (p) abrirFicha([p]); },
      // para la transición al viaje: deja el lugar al centro, sin zoom, y detiene el giro
      preparar: (lat, lon) => { cerrarFicha(); congelado = true; zoomObj = 1; irA({ lat, lon }, 1, 0); },
      cerrar: () => cerrarFicha(),
      soltar: () => { congelado = false; quieto = 0; },
      ocultar: si => { oculto = si; },
      estado: () => { const a = cv.getBoundingClientRect(); return { lam, phi, R: R * zoom, Rc: R, x: a.left + W / 2, y: a.top + W / 2, paso: pasoFilas() }; },
      puntos: () => puntos
    };

    recargar();
    requestAnimationFrame(dibujar);
  }
}

/* ===================== 3. Entrada a un viaje ===================== */
/* trabel · transición de la portada a un viaje
   1. Eliges un viaje en la ficha del globo: el globo deja el lugar al centro y se detiene.
   2. Al apretar la flecha, el texto de la portada se va, el círculo desaparece y el mundo se despliega en un mapa plano
      a pantalla completa, con el punto azul del lugar.
   3. Luego el mapa se acerca a la ciudad y queda grande, con su nombre y una frase tuya.
   La secuencia dura unos 9 segundos; "Volver al mundo" la recorre al revés.
   Lee TRABEL, TIERRA y Globo (globo.js). */
{
  const rec = document.getElementById("recorrido");
  const stage = document.getElementById("portada");
  const cv = document.getElementById("evCanvas");
  if (rec && stage && cv) {
    const ctx = cv.getContext("2d");
    const reducir = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const D = Math.PI / 180;
    const COL = { tinta: "#111110", grafito: "#55554F", papel: "#E7E6E1", cobalto: "#1F3FC3" };

    /* ---------- Mapa de tierra ---------- */
    const T = window.TIERRA || { w: 360, h: 180, r: 1, b64: "" };
    const bits = (() => { try { const s = atob(T.b64); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; } catch (e) { return new Uint8Array(T.w * T.h / 8); } })();
    const esTierra = (lat, lon) => {
      let i = Math.floor((90 - lat) * T.r); if (i < 0) i = 0; else if (i >= T.h) i = T.h - 1;
      let j = Math.floor((lon + 180) * T.r) % T.w; if (j < 0) j += T.w;
      const k = i * T.w + j;
      return (bits[k >> 3] >> (7 - (k & 7))) & 1;
    };

    // celdas de tierra para el despliegue (filas de latitud, guiones a lo largo de cada fila)
    const PASO_LAT = 1, PASO_LON = 0.45;
    let celdas = null;                               // guiones de cada fila: [lat, desde, hasta]
    const prepararCeldas = () => {
      if (celdas) return;
      const a = [];
      let fila = 0;
      for (let la = 82; la >= -58; la -= PASO_LAT, fila++) {
        let k = 0, ini = null, ult = 0;
        const cerrar = () => { if (ini !== null) a.push(la, ini, ult); ini = null; };
        for (let lo = -180; lo < 180; lo += PASO_LON, k++) {
          if ((k + fila * 4) % 9 < 6 && esTierra(la, lo)) { if (ini === null) ini = lo; ult = lo; } else cerrar();
        }
        cerrar();
      }
      celdas = Float32Array.from(a);
    };

    const decodificar = b => { const x = atob(b); const a = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) a[i] = x.charCodeAt(i); return a; };

    /* ---------- Plano de la ciudad: calles, parques, agua y relieve (assets/planos/<ciudad>.js, solo se carga al entrar al viaje) ---------- */
    // cuánto se acerca la vista en cada lugar: más en los pueblos, menos en las islas
    const CON_PLANO = { valencia: [39.4699, -0.3763, 1.35], madrid: [40.4168, -3.7038, 1.2], barcelona: [41.3874, 2.1686, 1.3], malaga: [36.7213, -4.4214, 1.5], palma: [39.5696, 2.6502, 1.7], londres: [51.5072, -0.1276, 1], amsterdam: [52.3676, 4.9041, 1.7], berlin: [52.52, 13.405, 1], "buenos aires": [-34.6037, -58.3816, 1] };
    // se busca por coordenadas, no por nombre: hay más de una Valencia
    const cualPlano = q => Object.keys(CON_PLANO).find(k => Math.abs(CON_PLANO[k][0] - q.lat) < 0.07 && Math.abs(CON_PLANO[k][1] - q.lon) < 0.1);
    const SIN_PLANO = 0.026;                         // sin plano de calles la vista se acerca poco: se queda en la región
    const PLANO = {}, KP = 1e4;
    const cerca = q => { const c = (CON_PLANO[cualPlano(q)] || [])[2]; return !c ? SIN_PLANO * (q.bf || 1) : W >= 900 ? c : c * (c < 0.6 ? 1.6 : 1.9); };   // en el celular, más cerca: la pantalla es angosta
    const plano0 = q => {
      const k = cualPlano(q);
      if (!k) return null;
      if (k in PLANO) return PLANO[k];
      PLANO[k] = null;
      if (typeof DecompressionStream === "undefined") return null;
      const el = document.createElement("script");
      el.src = `assets/planos/${k.replace(/[^a-z0-9]+/g, "-")}.js`;
      el.onload = async () => {
        const d = window.PLANOS[k], b = new Uint8Array(await new Response(new Blob([decodificar(d.z)]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
        d.z = "";
        let i = 0, turno = performance.now();
        const pausa = async () => { if (performance.now() - turno > 5) { await new Promise(r => setTimeout(r, 8)); turno = performance.now(); } };   // en trocitos, para no frenar la animación
        const num = () => { let r = 0, m = 1, c; do { c = b[i++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r % 2 ? -(r + 1) / 2 : r / 2; };
        const cos = Math.cos(d.lat * D), U = KP / 1e5, LADO = 160;
        // cada capa se reparte en cuadros, para dibujar solo los que se ven
        const capa = async cerrada => {
          const cuadros = new Map();
          for (let n = num(); n > 0; n--) {
            if (n % 60 === 0) await pausa();
            const m = num(); let x = 0, y = 0, X = 0, Y = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, c = null;
            for (let j = 0; j < m; j++) {
              x += num(); y += num(); X = x * U * cos; Y = -y * U;
              if (!j) { const q = cerrada ? "0" : Math.floor(X / LADO) + "," + Math.floor(Y / LADO); c = cuadros.get(q); if (!c) cuadros.set(q, c = { t: new Path2D(), b: [1e9, 1e9, -1e9, -1e9] }); c.t.moveTo(X, Y); } else c.t.lineTo(X, Y);
              x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y);
            }
            if (cerrada) c.t.closePath();
            c.b = [Math.min(c.b[0], x0), Math.min(c.b[1], y0), Math.max(c.b[2], x1), Math.max(c.b[3], y1)];
          }
          return [...cuadros.values()];
        };
        const P = { ...d, cos };
        for (const c of ["via0", "via1", "via2", "via3", "via4", "tren", "rio"]) P[c] = await capa(false);
        for (const c of ["agua", "verde", "bosque", "arena", "urbano"]) P[c] = await capa(true);
        P.curvas = []; P.alturas = [];
        // dónde escribir la altura de cada curva: hacia la mitad de su recorrido
        const alturas = (h, ini) => { const fin = i; i = ini; for (let n = num(); n > 0; n--) { const m = num(); let x = 0, y = 0; for (let j = 0; j < m; j++) { x += num(); y += num(); if (j % 40 === 20) P.alturas.push([h, d.lat + y / 1e5, d.lon + x / 1e5]); } } i = fin; };
        for (let n = num(); n > 0; n--) { const h = num(), ini = i; P.curvas.push([h, await capa(false)]); alturas(h, ini); }
        PLANO[k] = P;
      };
      document.head.append(el);
      return null;
    };
    /* La vista quieta se guarda en lienzos aparte (corte de calles, tinta y zonas): en cada cuadro solo se pegan */
    const lienzo = lee => { const c = document.createElement("canvas"); return { c, x: c.getContext("2d", { willReadFrequently: lee }) }; };
    let hoja = null, arenaP = null;
    const MARGEN = 0.12;
    const preparaHoja = (P, V, quieta) => {
      // V: escala en px por grado de latitud y dónde queda en pantalla la ciudad del plano
      if (hoja && hoja.P === P && hoja.W === W && hoja.H === H) {
        const r = V.e / hoja.V.e, dx = V.x - hoja.V.x * r, dy = V.y - hoja.V.y * r;
        const igual = Math.abs(r - 1) < 1e-4 && Math.abs(dx) + Math.abs(dy) < 0.3;
        const cubre = dx - MARGEN * W * r <= 0 && dy - MARGEN * H * r <= 0 && dx + W * (1 + MARGEN) * r >= W && dy + H * (1 + MARGEN) * r >= H;
        if (igual ? hoja.fina || !quieta : !quieta && cubre && r > 0.75 && r < 1.4) return hoja;
      }
      if (!hoja) hoja = { corte: lienzo(false), tinta: lienzo(false), zona: lienzo(true) };
      const A = W * (1 + 2 * MARGEN), B = H * (1 + 2 * MARGEN), mx = V.x + W * MARGEN, my = V.y + H * MARGEN, e = V.e / KP, mpp = 111320 / V.e;
      const ve = (c, b) => mx + c.b[2] * e > -b && mx + c.b[0] * e < A + b && my + c.b[3] * e > -b && my + c.b[1] * e < B + b;
      // zonas a media resolución: rojo = construido, verde = parque, los dos = bosque, azul = agua
      const zw = Math.ceil(A / 2), zh = Math.ceil(B / 2), Z = hoja.zona;
      if (Z.c.width !== zw || Z.c.height !== zh) { Z.c.width = zw; Z.c.height = zh; }
      Z.x.setTransform(1, 0, 0, 1, 0, 0); Z.x.globalCompositeOperation = "source-over"; Z.x.fillStyle = "#000"; Z.x.fillRect(0, 0, zw, zh);
      Z.x.setTransform(e / 2, 0, 0, e / 2, mx / 2, my / 2);
      [["urbano", "#f00"], ["bosque", "#ff0"], ["verde", "#0f0"], ["agua", "#00f"]].forEach(([c, color]) => { Z.x.fillStyle = color; P[c].forEach(q => ve(q, 0) && Z.x.fill(q.t, "evenodd")); });
      hoja.z = Z.x.getImageData(0, 0, zw, zh).data; hoja.zw = zw; hoja.zh = zh;
      // calles: un corte en los guiones y, dentro, una línea de tinta
      const dp = quieta ? dpr : Math.min(1, dpr * 0.6), cw = Math.round(A * dp), ch = Math.round(B * dp);
      [hoja.corte, hoja.tinta].forEach(l => { if (l.c.width !== cw || l.c.height !== ch) { l.c.width = cw; l.c.height = ch; } l.x.setTransform(1, 0, 0, 1, 0, 0); l.x.clearRect(0, 0, cw, ch); l.x.setTransform(dp * e, 0, 0, dp * e, dp * mx, dp * my); l.x.lineJoin = l.x.lineCap = "round"; });
      const linea = (l, cs, ancho, color, a, guion) => { l.x.lineWidth = ancho / e; l.x.strokeStyle = color; l.x.globalAlpha = a; l.x.setLineDash((guion || []).map(g => g / e)); cs.forEach(q => ve(q, 4) && l.x.stroke(q.t)); };
      const T2 = hoja.tinta, C2 = hoja.corte;
      P.curvas.forEach(([h, cs]) => quieta ? linea(T2, cs, h % 100 ? 1.1 : 1.7, COL.grafito, 0.85, [0.1, h % 100 ? 3.4 : 2.8]) : linea(T2, cs, 1, COL.grafito, 0.25));
      linea(T2, P.agua, 0.8, COL.cobalto, 0.55 * Math.max(0.3, Math.min(1, 13 / mpp)));
      if (!arenaP) { const q = document.createElement("canvas"); q.width = q.height = 6; const g = q.getContext("2d"); g.fillStyle = COL.grafito; g.fillRect(0, 0, 1.4, 1.4); g.fillRect(3, 3, 1.4, 1.4); arenaP = T2.x.createPattern(q, "repeat"); }
      arenaP.setTransform(new DOMMatrix().scale(1 / e)); T2.x.fillStyle = arenaP; T2.x.globalAlpha = 0.9; P.arena.forEach(q => ve(q, 0) && T2.x.fill(q.t, "evenodd"));
      linea(T2, P.rio, 1, COL.cobalto, 0.5 * Math.max(0.4, Math.min(1, 13 / mpp)));
      const barrio = tramo(Math.log(14 / mpp), 0, 0.9);       // las calles de barrio aparecen al acercarse
      [["via4", 12, 0.55, 0.8, 0.85 * barrio, 0.5 * barrio], ["via3", 16, 0.8, 2.4, 1, 0.62], ["via2", 22, 1.15, 3.6, 1, 0.85], ["via1", 28, 1.6, 4.6, 1, 1], ["via0", 32, 2, 5.4, 1, 1]].forEach(([c, m, min, hueco, a1, a2]) => {
        if (a1 <= 0) return;
        const w = Math.max(min, m * 0.3 / mpp);
        linea(C2, P[c], Math.max(hueco, w + 2.4), "#000", a1); linea(T2, P[c], w, COL.tinta, a2);
      });
      linea(C2, P.tren, 3.4, "#000", 1); linea(T2, P.tren, 1.4, COL.grafito, quieta ? 0.9 : 0.6, quieta ? [5, 3] : null);
      // las líneas también se desvanecen hacia el borde del plano
      const bx = P.dlon * P.cos * KP, by = P.dlat * KP;
      [T2, C2].forEach(l => {
        l.x.globalCompositeOperation = "destination-out"; l.x.globalAlpha = 1;
        [[-bx, 0], [bx, 0], [0, -by], [0, by]].forEach(([x, y]) => {
          const g = l.x.createLinearGradient(x, y, x * 0.78, y * 0.78); g.addColorStop(0, "#000"); g.addColorStop(1, "transparent"); l.x.fillStyle = g;
          const u = 0.22; l.x.fillRect(x ? (x < 0 ? -bx * 1.05 : bx * (1 - u)) : -bx * 1.05, y ? (y < 0 ? -by * 1.05 : by * (1 - u)) : -by * 1.05, x ? bx * (u + 0.05) : bx * 2.1, y ? by * (u + 0.05) : by * 2.1);
        });
        l.x.globalCompositeOperation = "source-over";
      });
      Object.assign(hoja, { P, V, W, H, fina: quieta });
      return hoja;
    };

    /* ---------- Utilidades ---------- */
    const tramo = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));
    const envolver = d => ((d + 540) % 360) - 180;
    const fmtLat = v => `${Math.abs(v).toFixed(2)}° ${v < 0 ? "S" : "N"}`;
    const largo = t => Math.max(...t.split(" ").map(x => x.length)) + 1;
    const fmtLon = v => `${Math.abs(v).toFixed(2)}° ${v < 0 ? "W" : "E"}`;

    /* ---------- Elementos ---------- */
    const globoEl = document.getElementById("globo");
    const salen = [...stage.querySelectorAll(".p-texto, .p-marca, .p-pie, .p-giro, .p-ley, .g-zoom, .totales")];
    const titulo = stage.querySelector(".ev-titulo");
    const tNum = titulo.querySelector(".ev-num"), tLugar = titulo.querySelector(".ev-lugar"), tFrase = titulo.querySelector(".ev-frase");
    const volver = stage.querySelector(".ev-volver");
    const ayuda = document.getElementById("globoCoord");
    const ir = stage.querySelector(".ev-ir"), irTxt = ir.querySelector(".ev-ir-txt");
    const textoAyuda = ayuda ? ayuda.textContent : "";

    let destino = null, W = 0, H = 0, dpr = 1, corriendo = false;
    const medir = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = stage.clientWidth; H = stage.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    };
    new ResizeObserver(medir).observe(stage); medir();

    /* ---------- Tiempo: la secuencia avanza sola al apretar la flecha ---------- */
    const DURACION = 5600, VUELTA = 3200;
    let p = 0, anim = null;
    const animar = (hasta, dur, fin) => { anim = { desde: p, hasta, inicio: performance.now(), dur: reducir ? 1 : Math.max(1, dur), fin }; };
    /* Después de llegar: al bajar, el mapa se sigue acercando a la ciudad (cz de 0 a 1) */
    let cz = 0, hop = null, resaltado = -1, antes = 0, llegada = -1e9, par2 = false, arrastre = null;
    /* Zoom y arrastre del mapa con el mouse (solo al bajar, sobre el mapa) */
    let uz = 1, ulat = 0, ulon = 0, vista = null;
    let meta2 = { uz: 1, ulat: 0, ulon: 0 };          // hacia dónde va el zoom; la vista la sigue de a poco
    const reiniciarVista = () => { uz = 1; ulat = 0; ulon = 0; meta2 = { uz: 1, ulat: 0, ulon: 0 }; };
    const ZC = 58;                                   // cuánto más se acerca al bajar
    const progreso = () => p;

    /* ---------- Frase del lugar (la escribe la persona; se guarda en este navegador) ---------- */
    const conFrase = () => { const v = TRABEL.viajes.find(x => x.id === destino.id); return v && v.paradas[destino.idx]; };
    const leerFrase = () => (conFrase() || {}).frase || "";
    tFrase.addEventListener("input", () => { const q = conFrase(); if (!q) return; q.frase = tFrase.textContent.trim(); document.dispatchEvent(new CustomEvent("trabel:cambio", { detail: destino.id })); });
    tFrase.addEventListener("blur", () => { if (!tFrase.textContent.trim()) tFrase.textContent = ""; });
    tFrase.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); tFrase.blur(); } });

    /* ---------- Dibujo ---------- */
    const t0 = performance.now();
    const cuadro = ahora => {
      if (!destino) { corriendo = false; return; }
      requestAnimationFrame(cuadro);
      const t = (ahora - t0) / 1000, dt = Math.min(0.05, Math.max(0, (ahora - antes) / 1000)); antes = ahora;
      const seguir = v => reducir ? 1 : 1 - Math.exp(-v * dt);
      if (anim) {
        const k = Math.max(0, Math.min(1, (ahora - anim.inicio) / anim.dur));
        p = anim.desde + (anim.hasta - anim.desde) * k;
        if (k >= 1) { const fin = anim.fin; anim = null; if (fin) fin(); }
      }
      if (!destino) return;
      ir.hidden = p > 0;
      // el mapa sigue a la página con una pequeña inercia, para que la rueda del mouse no lo mueva a saltos
      const czM = p >= 0.999 && !hop ? Math.max(0, Math.min(1, window.scrollY / (H * 1.5))) : 0;
      const quietud = Math.abs(czM - cz) + Math.abs(Math.log(meta2.uz / uz)) + Math.abs(meta2.ulat - ulat) + Math.abs(meta2.ulon - ulon);
      cz = p < 0.999 || hop ? 0 : Math.abs(czM - cz) < 0.0006 ? czM : cz + (czM - cz) * seguir(11);
      const su = quietud < 1e-5 ? 1 : seguir(10);
      uz *= Math.pow(meta2.uz / uz, su); ulat += (meta2.ulat - ulat) * su; ulon += (meta2.ulon - ulon) * su;
      // con todo quieto solo titila: basta la mitad de los cuadros
      if (p >= 0.999 && !anim && !hop && quietud < 1e-5 && !arrastre && ahora - llegada > 900 && (par2 = !par2)) return;
      let ke = 0, salto = 0, hk = 0;
      if (hop) {
        const k = Math.max(0, Math.min(1, (ahora - hop.inicio) / hop.dur));
        hk = k; ke = suave(tramo(k, 0.1, 0.97)); salto = Math.pow(Math.sin(Math.PI * k), 2);
        destino.lat = hop.de.lat + (hop.a.lat - hop.de.lat) * ke;
        destino.lon = hop.de.lon + (hop.a.lon - hop.de.lon) * ke;
        if (k >= 1) { const fin = hop.fin; hop = null; llegada = ahora; fin(); }
      }

      // la portada se retira
      const sale = 1 - tramo(p, 0, 0.08);
      salen.forEach(el => { el.style.opacity = sale; el.style.pointerEvents = sale < 0.5 ? "none" : ""; });
      const cruce = tramo(p, 0, 0.03);                 // el globo y su copia se funden antes de empezar a moverse
      globoEl.style.opacity = 1 - tramo(p, 0.012, 0.04);
      if (window.Globo) window.Globo.ocultar(p > 0.045);
      globoEl.style.pointerEvents = p > 0 ? "none" : "";
      cv.style.opacity = cruce;
      volver.hidden = p < 0.1 || cz > 0.04;
      const aT = tramo(p, 0.86, 0.97) * (1 - tramo(cz, 0.02, 0.14)) * (hop ? 1 - suave(tramo(hk, 0, 0.11)) : suave(tramo(ahora - llegada, 60, 620)));
      titulo.hidden = aT <= 0;
      titulo.style.opacity = aT; titulo.style.transform = `translateY(${(1 - aT) * 18}px)`; titulo.style.pointerEvents = hop ? "none" : "";
      if (p <= 0) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); return; }

      const G = window.Globo ? window.Globo.estado() : { lam: destino.lon, phi: destino.lat, R: Math.min(W, H) * 0.35, x: W * 0.64, y: H * 0.5 };
      const sr = stage.getBoundingClientRect();
      const gx = G.x - sr.left, gy = G.y - sr.top, R0 = G.R, Rc = G.Rc || G.R;

      const e = suave(tramo(p, 0.03, 0.47));          // el globo se despliega en plano
      const z = suave(tramo(p, 0.41, 0.93));           // zoom a la ciudad
      const czS = 1 - Math.pow(1 - cz, 2.2);
      const kU = tramo(cz, 0.12, 0.3);                                 // el zoom del mouse entra al bajar
      // bf: en viajes con paradas cercanas (una isla, una región) la vista base se queda más cerca
      const bf = destino.bf || 1;
      const SMAX = 26 * bf, s = Math.exp(Math.log(SMAX) * z * (1 - (bf > 1.5 ? 0.06 : 0.16) * salto)) * Math.exp(Math.log(ZC * (hop ? 1 : cerca(destino)) / bf) * czS) * (1 + (uz - 1) * kU);
      const cLat = destino.lat + ulat * kU, cLon = destino.lon + ulon * kU;

      // mapa plano a pantalla completa, centrado en el lugar en longitud
      const lon0 = cLon, f = W / 360, latC = 14;
      const kx = 1 + (Math.cos(destino.lat * D) - 1) * z, ky = 1.35 + (1 - 1.35) * z;
      const plano = (la, lo) => ({ x: envolver(lo - lon0) * f * kx, y: -(la - latC) * f * ky });
      const pc = plano(cLat, cLon);
      const angosto = W < 900;
      const meta = angosto ? { x: W * 0.5, y: H * (0.36 - 0.06 * czS) } : { x: W * (0.64 + 0.1 * czS), y: H * (0.46 + 0.06 * czS) };   // dónde queda la ciudad (a la derecha del texto al bajar)
      vista = { s, fx: f * kx, fy: f * ky, mx: meta.x, my: meta.y, cLat, cLon, kU };
      zoomUI.hidden = !(kU > 0.5 && !hop);
      if (!zoomUI.hidden) zNivel.textContent = `×${uz.toFixed(1)}`;
      const ox = W / 2 + pc.x + (meta.x - W / 2 - pc.x) * z, oy = H / 2 + pc.y + (meta.y - H / 2 - pc.y) * z;
      const aPantalla = (la, lo) => { const q = plano(la, lo); return { x: ox + (q.x - pc.x) * s, y: oy + (q.y - pc.y) * s }; };

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = COL.tinta;

      // despliegue: la esfera se "desenrolla" hasta el plano (sin saltos ni puntas):
      // se endereza la inclinación, se abre la curvatura y los lados de atrás entran por los bordes
      const X0 = ox - pc.x, Y0 = oy - pc.y + latC * f * ky;          // dónde queda el ecuador del lugar en el plano
      const cur = 1 - e;                                             // curvatura: 1 = esfera, 0 = plano
      const inc = G.phi * D * (1 - suave(tramo(e, 0, 0.65)));        // inclinación que se endereza
      const sI = Math.sin(inc), cI = Math.cos(inc);
      const Rx = R0 + (f * 180 / Math.PI - R0) * e, Ry = R0 + (f * ky * 180 / Math.PI - R0) * e;
      const cxM = gx + (X0 - gx) * e, cyM = gy + (Y0 - gy) * e;
      const morfo = (la, lo, lamRef) => {
        const lr = la * D, dl = envolver(lo - lamRef) * D;
        const x3 = Math.cos(lr) * Math.sin(dl), y3 = cI * Math.sin(lr) - sI * Math.cos(lr) * Math.cos(dl), z3 = sI * Math.sin(lr) + cI * Math.cos(lr) * Math.cos(dl);
        const dlp = Math.atan2(x3, z3), lap = Math.asin(Math.max(-1, Math.min(1, y3)));
        const ang = Math.abs(dlp) * cur;
        const vis = Math.max(0, Math.min(1, (Math.PI / 2 - ang) / 0.35));
        const fx = cur > 1e-4 ? Math.sin(dlp * cur) / cur : dlp, fy = cur > 1e-4 ? Math.sin(lap * cur) / cur : lap;
        return { x: cxM + Rx * fx * Math.pow(Math.cos(lap), cur), y: cyM - Ry * fy, vis, prof: z3 };
      };
      // el despliegue y el mapa de detalle se funden: mientras uno termina de aplanarse, el otro ya aparece encima
      const aMapa = suave(tramo(p, 0.43, 0.5)), aGlobo = 1 - aMapa;
      const mc = aGlobo > 0 ? morfo(cLat, cLon, G.lam) : null;
      const enMorfo = (la, lo) => { const q = morfo(la, lo, G.lam); q.x = mc.x + (q.x - mc.x) * s * kx; q.y = mc.y + (q.y - mc.y) * s; return q; };
      const enVista = (la, lo) => aGlobo > 0 ? enMorfo(la, lo) : aPantalla(la, lo);
      if (aGlobo > 0) {
        prepararCeldas();
        // si el globo estaba acercado, el recorte del círculo se abre hasta llenar la pantalla
        const lupa = R0 > Rc * 1.02 && p < 0.2;
        if (lupa) { ctx.save(); ctx.beginPath(); ctx.arc(gx, gy, Rc + Math.hypot(W, H) * suave(tramo(p, 0.02, 0.2)), 0, Math.PI * 2); ctx.clip(); }
        // al inicio las celdas se alinean a las mismas filas horizontales del globo de la portada (sin salto)
        const paso0 = G.paso || 7, alinear = 1 - suave(tramo(p, 0.01, 0.16)), ancho = 2.4 + 2 * alinear;
        for (let i = 0; i < celdas.length; i += 3) {
          const la = celdas[i], a = enMorfo(la, celdas[i + 1]), b = enMorfo(la, celdas[i + 2]), vis = (a.vis + b.vis) / 2;
          if (vis <= 0.02 || b.x < a.x - 4 || b.x - a.x > 60) continue;
          let y = (a.y + b.y) / 2;
          if (y < -4 || y > H + 4 || b.x < -4 || a.x > W + 4) continue;
          if (alinear > 0) { const yr = gy - R0 + paso0 / 2 + Math.round((y - gy + R0 - paso0 / 2) / paso0) * paso0; y += (yr - y) * alinear; }
          const luz = (0.22 + 0.78 * Math.max(0, (a.prof + b.prof) / 2)) * cur + 0.8 * e;
          ctx.globalAlpha = aGlobo * vis * luz * (reducir ? 1 : 0.8 + 0.2 * Math.sin(t * 1.4 + la * 0.25));
          ctx.fillRect(a.x, y - 1, Math.max(0, b.x - a.x) + ancho, 2);
        }
        if (lupa) ctx.restore();
        // el círculo del globo desaparece
        const aC = 0.4 * (1 - tramo(p, 0.005, 0.08));
        if (aC > 0) { ctx.globalAlpha = aC; ctx.strokeStyle = COL.tinta; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(gx, gy, Math.min(R0, Rc), 0, Math.PI * 2); ctx.stroke(); }
      }
      if (aMapa > 0) {
        // el plano se dibuja por filas, cada vez con más detalle. Filas y guiones se cuentan desde la ciudad: al acercar, se abren desde ella
        const plan = !hop && cz > 0 && plano0(destino), esc = s * f * ky, aPl = plan ? suave(tramo(plan.dlon * plan.cos * esc / W, 0.36, 0.9)) : 0;   // el plano de calles aparece cuando ya casi llena la pantalla
        const hj = aPl > 0 ? preparaHoja(plan, { e: esc, ...aPantalla(plan.lat, plan.lon) }, quietud < 1e-5) : null;
        const hr = hj ? hj.V.e / esc : 1, hx = hj ? (W * MARGEN + hj.V.x - aPantalla(plan.lat, plan.lon).x * hr) / 2 : 0, hy = hj ? (H * MARGEN + hj.V.y - aPantalla(plan.lat, plan.lon).y * hr) / 2 : 0;
        const entre = (a, b) => a + (b - a) * aPl;
        const uE = tramo(cz, 0, 0.35);                 // la ciudad se separa del resto del mundo
        const fila0 = PASO_LAT * f * ky, dx = 2;
        const paso = fila0 + (7 - fila0) * suave(Math.min(1, (s - 1) / 5)) - 2 * uE;
        const limVerde = Math.floor(7 + 3.01 * tramo(uE, 0.08, 0.3)), limUrb = Math.floor(7 + 2.01 * tramo(uE, 0.12, 0.38));   // la ciudad se dibuja más densa
        const aCalle = 1 - tramo(uE, 0.05, 0.25), aUrb = entre(1 - 0.22 * uE, 0.42), aResto = entre(1 - 0.72 * uE, 0.17), aVerde = entre(1, 0.92);                              // el resto queda en otro plano
        const kLo = 1 / (s * f * kx), lo1 = lon0 + (pc.x - ox / s) / (f * kx);   // longitud en x = 0
        const lim = Math.max(limVerde, limUrb);
        for (let n = Math.ceil((paso / 2 - oy) / paso), medio = false; ; n += hj ? 0.5 : 1) {
          const y = oy + n * paso; if (y >= H) break;
          const la = latC - (pc.y + (y - oy) / s) / (f * ky);
          if (la > 82 || la < -58) continue;
          medio = n % 1 !== 0;                         // filas intermedias: solo los parques, que quedan el doble de densos
          const fila = Math.floor(n) + 4000, par = fila % 2;
          const flujo = reducir ? n * 13 : t * (1.3 + (fila % 5) * 0.45) * (par ? 1 : -1) + n * 13, corr = Math.floor(flujo), frac = flujo - corr;
          // la fila de cada fuente se busca una sola vez
          const fT = Math.max(0, Math.min(T.h - 1, Math.floor((90 - la) * T.r))) * T.w;
          let zo = -1; if (hj) { const i = Math.round(y * hr / 2 + hy); if (i >= 0 && i < hj.zh && Math.abs(la - plan.lat) < plan.dlat) zo = i * hj.zw; }
          const bordeP = hj ? (plan.dlat - Math.abs(la - plan.lat)) / (plan.dlat * 0.22) : 1;
          const onda = entre(0.28, 0.12);
          const bordeY = Math.min(1, y / 40, (H - y) / 40), brillo = t * 1.3 + n * 0.5;
          let desde = null, aG = 0, colG = 0, azul = false;
          const cerrar = x => {
            if (desde === null) return;
            const m = (desde + x) / 2;
            ctx.globalAlpha = Math.max(0, aMapa * 0.88 * aG * Math.min(bordeY, m / 60, (W - m) / 60) * (reducir ? 1 : 1 - onda + onda * Math.sin(brillo - colG * 0.05)) * (medio ? aPl : 1));
            if (azul) ctx.fillStyle = COL.cobalto;
            ctx.fillRect(desde, y - 1, x - desde, 2); desde = null;
            if (azul) { ctx.fillStyle = COL.tinta; azul = false; }
          };
          const c0 = Math.floor(-ox / dx);
          for (let col = c0, x = ox + (c0 - frac) * dx; x < W; col++, x += dx) {
            const k = ((col + corr) % 10 + 10) % 10;
            if (k >= lim) { cerrar(x); continue; }
            const lo = lo1 + x * kLo;
            let tierra = -1, nivel = 0, a = aResto;
            if (zo >= 0 && Math.abs(lo - plan.lon) < plan.dlon) {
              const o = zo + Math.round(x * hr / 2 + hx) << 2, zz = hj.z;
              if (zz[o + 2] > 127) nivel = 3; else if (zz[o + 1] > 127) nivel = zz[o] > 127 ? 4 : 2; else if (zz[o] > 127) nivel = 1;
              tierra = 1; a = nivel === 3 ? 0.5 * aPl : nivel === 4 ? 0.62 : nivel === 2 ? aVerde : nivel ? aUrb : aResto;
              const g = Math.min(bordeP, (plan.dlon - Math.abs(lo - plan.lon)) / (plan.dlon * 0.22));   // el borde del plano se pierde de a poco en el mapa
              if (g < 1) { const a0 = nivel === 3 ? 0 : aResto; a = a0 + (a - a0) * Math.ceil(g * 12) / 12; }
            }
            if (medio && nivel !== 2) { cerrar(x); continue; }
            if (tierra < 0) {
              let j = Math.floor((lo + 180) * T.r) % T.w; if (j < 0) j += T.w;
              const o = fT + j; tierra = (bits[o >> 3] >> (7 - (o & 7))) & 1;
            }
            if (!tierra || a <= 0 || k >= (nivel > 2 ? 4 + (nivel === 4) : nivel === 2 ? limVerde : nivel ? limUrb : 7)) { cerrar(x); continue; }
            if (desde !== null && (a !== aG || k === 0)) cerrar(x);
            if (desde === null) { desde = x; aG = a; colG = col; azul = nivel === 3; }
          }
          cerrar(W);
        }
        if (hj) {
          const x0 = -2 * hx / hr, y0 = -2 * hy / hr, w = W * (1 + 2 * MARGEN) / hr, h = H * (1 + 2 * MARGEN) / hr;
          ctx.globalAlpha = aPl; ctx.globalCompositeOperation = "destination-out"; ctx.drawImage(hj.corte.c, x0, y0, w, h);
          ctx.globalCompositeOperation = "source-over"; ctx.drawImage(hj.tinta.c, x0, y0, w, h);
          // nombres de la ciudad y altura de las curvas
          ctx.textBaseline = "middle"; ctx.textAlign = "center";
          const par = destino.parada || {}, ocupado = [...(par.lugares || []), ...(par.estaciones || []), par.alojamiento].filter(l => l && l.lat != null).map(l => aPantalla(l.lat, l.lon));
          (par.estaciones || []).forEach(l => { const q = aPantalla(l.lat, l.lon); ocupado.push({ x: q.x + 55, y: q.y }, { x: q.x + 105, y: q.y }); });
          const puestas = [], escritos = [];
          ctx.font = '500 9.5px "IBM Plex Mono", monospace';
          plan.alturas.forEach(([h, la, lo]) => {
            const q = aPantalla(la, lo); if (q.x < 20 || q.x > W - 20 || q.y < 60 || q.y > H - 60 || puestas.some(o => Math.hypot(o.x - q.x, o.y - q.y) < 170)) return;
            puestas.push(q); ctx.globalAlpha = aPl * 0.85; ctx.fillStyle = COL.papel; ctx.fillRect(q.x - 14, q.y - 6, 28, 12); ctx.globalAlpha = aPl; ctx.fillStyle = COL.grafito; ctx.fillText(h + " m", q.x, q.y + 0.5);
          });
          plan.nombres.forEach(([txt, la, lo, tipo]) => {
            const q = aPantalla(la, lo); if (q.y < 60 || q.y > H - 60 || q.x < 40 || q.x > W - 40) return;
            ctx.font = tipo ? 'italic 400 16px "Newsreader", Georgia, serif' : '600 11.5px "Archivo", sans-serif';
            const w = ctx.measureText(txt).width;
            if (ocupado.some(o => o.x > q.x - w / 2 - 28 && o.x < q.x + w / 2 + 10 && Math.abs(o.y - q.y) < 22)) return;   // los pines mandan
            if (escritos.some(o => Math.abs(o.x - q.x) < (o.w + w) / 2 + 12 && Math.abs(o.y - q.y) < 20)) return;
            escritos.push({ x: q.x, y: q.y, w });
            ctx.globalAlpha = aPl * 0.9; ctx.fillStyle = COL.papel;
            if (tipo !== 2) ctx.fillRect(q.x - w / 2 - 5, q.y - 9, w + 10, 18);
            ctx.globalAlpha = aPl; ctx.fillStyle = tipo === 2 ? COL.cobalto : COL.tinta; ctx.fillText(txt, q.x, q.y + 0.5);
          });
          ctx.textAlign = "left"; ctx.fillStyle = COL.tinta;
          ctx.font = '400 9.5px "Archivo", sans-serif'; ctx.globalAlpha = aPl * 0.8; ctx.textAlign = "right"; ctx.fillStyle = COL.grafito;
          const cred = W < 900 ? "© OpenStreetMap · Overture Maps · Terrain Tiles" : "© colaboradores de OpenStreetMap · Overture Maps · relieve: Terrain Tiles", cw = ctx.measureText(cred).width;
          ctx.save(); ctx.fillStyle = COL.papel; ctx.fillRect(W - cw - 14, H - 17, cw + 14, 17); ctx.restore(); ctx.fillText(cred, W - 7, H - 8); ctx.textAlign = "left"; ctx.fillStyle = COL.tinta;
        }
      }

      // el tramo en tren entre paradas
      let pHop = null;
      if (hop) {
        // la línea del tren aparece primero; el punto la recorre después
        const lerp = u => ({ lat: hop.de.lat + (hop.a.lat - hop.de.lat) * u, lon: hop.de.lon + (hop.a.lon - hop.de.lon) * u });
        const a0 = aPantalla(hop.de.lat, hop.de.lon), fin = lerp(suave(tramo(hk, 0.02, 0.5))), aFin = 1 - suave(tramo(hk, 0.86, 1)), a1 = aPantalla(fin.lat, fin.lon), a2 = aPantalla(hop.a.lat, hop.a.lon);
        const q = lerp(suave(tramo(hk, 0.16, 0.97))); pHop = aPantalla(q.lat, q.lon);
        ctx.globalAlpha = 0.95 * aFin; ctx.strokeStyle = COL.cobalto; ctx.lineWidth = 1.6; ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.stroke(); ctx.setLineDash([]);
        const aIni = suave(tramo(hk, 0.02, 0.16)) * aFin;
        ctx.globalAlpha = aIni; ctx.fillStyle = COL.papel; ctx.fillRect(a0.x - 6, a0.y - 6, 12, 12);
        ctx.strokeStyle = COL.tinta; ctx.lineWidth = 1.2; ctx.strokeRect(a0.x - 5, a0.y - 5, 10, 10);
        ctx.font = '500 11px "IBM Plex Mono", monospace'; ctx.textBaseline = "middle";
        const rot = (txt, x, y, color, a) => { const w = ctx.measureText(txt).width + 10; ctx.globalAlpha = a * 0.92; ctx.fillStyle = COL.papel; ctx.fillRect(x, y - 9, w, 18); ctx.globalAlpha = a; ctx.fillStyle = color; ctx.fillText(txt, x + 5, y + 0.5); };
        rot(hop.deLugar.toUpperCase(), a0.x + 12, a0.y, COL.tinta, aIni);
        const aD = tramo(hk, 0.35, 0.5) * aFin;
        if (aD > 0) { ctx.globalAlpha = aD; ctx.strokeStyle = COL.cobalto; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(a2.x, a2.y, 8, 0, 7); ctx.stroke(); rot(hop.a.lugar.toUpperCase(), a2.x + 14, a2.y, COL.cobalto, aD); }
        if (hop.etiqueta) {
          const w = ctx.measureText(hop.etiqueta).width + 12, mx = (a0.x + a2.x) / 2, my = (a0.y + a2.y) / 2 - 20;
          const aE = tramo(hk, 0.25, 0.4) * (1 - tramo(hk, 0.85, 1));
          ctx.globalAlpha = aE * 0.92; ctx.fillStyle = COL.papel; ctx.fillRect(mx - w / 2, my - 10, w, 20);
          ctx.globalAlpha = aE; ctx.fillStyle = COL.cobalto; ctx.fillText(hop.etiqueta, mx - w / 2 + 6, my + 0.5);
        }
      }

      // pines de la parada: alojamiento, estaciones y lugares (aparecen al bajar)
      const aP = destino.parada && !hop ? tramo(cz, 0.18, 0.42) : 0;
      if (aP > 0) {
        const par = destino.parada;
        ctx.font = '500 10.5px "IBM Plex Mono", monospace'; ctx.textBaseline = "middle";
        const usados = [];
        const etiqueta = (txt, x, y, color, a, forzar) => {
          const w = ctx.measureText(txt).width + 10;
          if (!forzar && usados.some(r => x < r[0] + r[2] && x + w > r[0] && y - 9 < r[1] + 18 && y + 9 > r[1] - 9 + 9)) return;
          usados.push([x, y - 9, w]);
          ctx.globalAlpha = a * 0.92; ctx.fillStyle = COL.papel; ctx.fillRect(x, y - 9, w, 18);
          ctx.globalAlpha = a; ctx.fillStyle = color; ctx.fillText(txt, x + 5, y + 0.5);
        };
        (par.estaciones || []).forEach(e => {
          const q = aPantalla(e.lat, e.lon);
          ctx.globalAlpha = aP; ctx.fillStyle = COL.papel; ctx.fillRect(q.x - 5, q.y - 5, 10, 10);
          ctx.strokeStyle = COL.tinta; ctx.lineWidth = 1.2; ctx.strokeRect(q.x - 5, q.y - 5, 10, 10);
          etiqueta(e.nombre.toUpperCase(), q.x + 10, q.y, COL.grafito, aP * 0.9);
        });
        (par.lugares || []).forEach((l, i) => {
          if (l.lat == null) return;
          const q = aPantalla(l.lat, l.lon), on = i === resaltado;
          ctx.globalAlpha = aP; ctx.fillStyle = on ? COL.cobalto : COL.tinta;
          ctx.fillRect(q.x - (on ? 5 : 3.5), q.y - (on ? 5 : 3.5), on ? 10 : 7, on ? 10 : 7);
          if (on) { ctx.strokeStyle = COL.cobalto; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(q.x, q.y, 14, 0, 7); ctx.stroke(); etiqueta(l.nombre, q.x + 18, q.y, COL.cobalto, aP, true); }
          else etiqueta(String(i + 1), q.x + 7, q.y - 9, COL.tinta, aP * 0.85);
        });
        const al = par.alojamiento;
        if (al && al.lat != null) {
          const q = aPantalla(al.lat, al.lon);
          ctx.globalAlpha = aP; ctx.fillStyle = COL.papel; ctx.beginPath(); ctx.arc(q.x, q.y, 8, 0, 7); ctx.fill();
          ctx.fillStyle = COL.cobalto; ctx.beginPath(); ctx.arc(q.x, q.y, 6, 0, 7); ctx.fill();
          etiqueta(al.nombre.toUpperCase(), q.x + 13, q.y, COL.cobalto, aP);
        }
      }

      // cruz de coordenadas por el lugar (fina, como un mapa de referencia)
      const pd = enVista(destino.lat, destino.lon);
      const aCruz = 0.28 * tramo(p, 0.25, 0.4) * (1 - tramo(cz, 0.1, 0.3)) * (hop ? 1 - suave(tramo(hk, 0, 0.12)) : suave(tramo(ahora - llegada, 0, 700)));
      if (aCruz > 0) {
        ctx.globalAlpha = aCruz; ctx.strokeStyle = COL.tinta; ctx.lineWidth = 0.7; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(0, pd.y); ctx.lineTo(W, pd.y); ctx.moveTo(pd.x, 0); ctx.lineTo(pd.x, H); ctx.stroke(); ctx.setLineDash([]);
        ctx.globalAlpha = Math.min(1, aCruz * 2.4); ctx.fillStyle = COL.grafito; ctx.font = '500 11px "IBM Plex Mono", monospace';
        const etq = (txt, x, y) => { const w = ctx.measureText(txt).width + 10; ctx.save(); ctx.globalAlpha = 0.9; ctx.fillStyle = COL.papel; ctx.fillRect(x - 5, y - 9, w, 18); ctx.restore(); ctx.fillText(txt, x, y); };
        ctx.textBaseline = "middle"; etq(fmtLon(destino.lon), pd.x + 10, 20); etq(fmtLat(destino.lat), W - 120, pd.y - 14);
      }

      // de dónde parte el viaje: aparece cuando el mundo queda plano
      const O = destino.origen;
      if (O && !hop && destino.idx === 0 && Math.hypot(O.lat - destino.lat, O.lon - destino.lon) > 0.5) {
        const aO = tramo(p, 0.28, 0.38) * (1 - tramo(p, 0.62, 0.74));
        if (aO > 0) {
          const qo = enVista(O.lat, O.lon), qd = pd;
          const k = suave(tramo(p, 0.3, 0.44)), fx = qo.x + (qd.x - qo.x) * k, fy = qo.y + (qd.y - qo.y) * k;
          ctx.globalAlpha = aO * (qo.vis == null ? 1 : qo.vis);
          ctx.strokeStyle = COL.cobalto; ctx.lineWidth = 1.4; ctx.setLineDash([5, 5]);
          ctx.beginPath(); ctx.moveTo(qo.x, qo.y); ctx.lineTo(fx, fy); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = COL.papel; ctx.fillRect(qo.x - 6, qo.y - 6, 12, 12);
          ctx.strokeStyle = COL.tinta; ctx.lineWidth = 1.2; ctx.strokeRect(qo.x - 5, qo.y - 5, 10, 10);
          ctx.font = '500 11px "IBM Plex Mono", monospace'; ctx.textBaseline = "middle";
          const txt = `SALE DE ${O.lugar.toUpperCase()}`, w = ctx.measureText(txt).width + 10;
          const cerca = Math.hypot(qd.x - qo.x, qd.y - qo.y) < 90, ly = cerca ? qo.y - 22 : qo.y;
          ctx.fillStyle = COL.papel; ctx.fillRect(qo.x + 12, ly - 9, w, 18);
          ctx.fillStyle = COL.tinta; ctx.fillText(txt, qo.x + 17, ly + 0.5);
        }
      }

      // el punto azul: sigue al lugar durante todo el paso de la esfera al plano
      const punto = pHop || pd;
      const aAn = tramo(p, 0.15, 0.3);
      const pulso = reducir ? 0 : (t * 0.7) % 1;
      ctx.strokeStyle = COL.cobalto; ctx.lineWidth = 1;
      if (aAn > 0 && aP < 1) {
        ctx.globalAlpha = aAn; ctx.beginPath(); ctx.arc(punto.x, punto.y, 11, 0, 7); ctx.stroke();
        ctx.globalAlpha = aAn * (1 - pulso) * 0.8; ctx.beginPath(); ctx.arc(punto.x, punto.y, 11 + pulso * 22, 0, 7); ctx.stroke();
        ctx.globalAlpha = aAn * 0.14; ctx.fillStyle = COL.cobalto; ctx.beginPath(); ctx.arc(punto.x, punto.y, 11, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1 - aP;
      ctx.fillStyle = COL.papel; ctx.beginPath(); ctx.arc(punto.x, punto.y, 7.4, 0, 7); ctx.fill();
      ctx.fillStyle = COL.cobalto; ctx.beginPath(); ctx.arc(punto.x, punto.y, 5.6, 0, 7); ctx.fill();

      // nombre pequeño junto al punto, hasta que llega el título grande
      const aNom = hop ? 0 : tramo(p, 0.25, 0.38) * (1 - tramo(p, 0.84, 0.9));
      if (aNom > 0) {
        ctx.globalAlpha = aNom; ctx.font = '500 11.5px "IBM Plex Mono", monospace'; ctx.textBaseline = "middle";
        const txt = destino.lugar.toUpperCase(), w = ctx.measureText(txt).width + 10;
        ctx.fillStyle = COL.papel; ctx.fillRect(punto.x + 18, punto.y - 9, w, 18);
        ctx.fillStyle = COL.tinta; ctx.fillText(txt, punto.x + 23, punto.y + 0.5);
      }
      ctx.globalAlpha = 1;
    };

    /* Lo pesado se prepara antes de necesitarlo, en ratos libres, para que no frene la animación */
    const enRato = f => (window.requestIdleCallback || (g => setTimeout(g, 60)))(f, { timeout: 1500 });
    setTimeout(() => enRato(prepararCeldas), 1600);

    /* ---------- Entrar y salir ---------- */
    const iniciar = (id, auto) => {
      const v = TRABEL.viajes.find(x => x.id === id);
      if (!v) return;
      const conParadas = v.paradas && v.paradas.length;
      const primera = (conParadas ? v.paradas : v.puntos)[0];   // donde empieza el viaje
      // cuánto abarcan las paradas: si están cerca, la vista se queda más cerca al pasar de una a otra
      let span = 0;
      if (conParadas && v.paradas.length > 1) v.paradas.forEach(a => v.paradas.forEach(b => { span = Math.max(span, Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * D))); }));
      const anchoBase = 360 / (Math.cos(primera.lat * D) * 26);
      const bf = span > 0 ? Math.max(1, Math.min(10, anchoBase / Math.max(3 * span, 2.5))) : 1;
      destino = { ...primera, id: v.id, numero: v.numero, titulo: nombreDe(v), parada: conParadas ? primera : null, idx: 0, total: conParadas ? v.paradas.length : 1, origen: v.origen, bf };
      rotular();
      p = 0; anim = null; llegada = -1e9; antes = performance.now();
      clearTimeout(tSalir); stage.classList.remove("saliendo"); titulo.hidden = true;
      plano0(primera);
      if (window.Globo) window.Globo.preparar(destino.lat, destino.lon);
      irTxt.textContent = `Entrar a ${destino.lugar}`;
      ir.hidden = !!auto;
      if (ayuda) ayuda.textContent = auto ? "Entrando a " + destino.lugar + " · Esc para volver" : "Aprieta la flecha para entrar · clic en el globo para cancelar";
      medir();
      if (!corriendo) { corriendo = true; requestAnimationFrame(cuadro); }
      if (auto) animar(1, DURACION, llegar);
    };

    function rotular() {
      tNum.textContent = `viaje ${String(destino.numero).padStart(2, "0")} · ${destino.titulo}${destino.total > 1 ? ` · parada ${destino.idx + 1} de ${destino.total}` : ""}`;
      tLugar.textContent = destino.lugar; tLugar.style.setProperty("--l", largo(destino.lugar));
      tFrase.dataset.ph = `Escribe una frase que te recuerde ${destino.lugar}`;
      tFrase.textContent = leerFrase();
    }

    /* Pasar a otra parada: vuelve arriba y el punto viaja por el plano (versión simple; se afina después) */
    let partiendo = null;                            // próximo destino mientras la página sube; si se toca otro, gana el último
    const irAParada = (idx, etiqueta) => {
      const v = destino && TRABEL.viajes.find(x => x.id === destino.id);
      if (!v || !v.paradas[idx] || hop) return;
      plano0(v.paradas[idx]);                    // el plano de la próxima ciudad se carga durante el viaje
      if (partiendo) { partiendo.idx = idx; partiendo.etiqueta = etiqueta; return; }
      const yo = partiendo = { idx, etiqueta };
      const partir = () => {
        if (partiendo !== yo) return;                  // se volvió al mundo antes de partir
        partiendo = null;
        const { idx, etiqueta } = yo, par = v.paradas[idx];
        reiniciarVista();
        hop = { de: { lat: destino.lat, lon: destino.lon }, deLugar: destino.lugar, a: par, etiqueta, inicio: performance.now(), dur: reducir ? 1 : 3600, fin: () => {
          destino = { ...destino, ...par, lat: par.lat, lon: par.lon, id: destino.id, parada: par, idx };
          rotular();
          if (window.Destino) window.Destino.mostrar(destino.id, idx);
        } };
        if (window.Destino) window.Destino.ocultar();
      };
      if (window.scrollY > 2) {
        // sube con la misma curva; el punto parte cuando el mapa ya volvió a su vista
        deslizar(0, Math.min(1700, 850 + window.scrollY * 0.16), () => {
          const t1 = performance.now();
          const esperar = () => partiendo !== yo || cz < 0.004 || performance.now() - t1 > 700 ? partir() : requestAnimationFrame(esperar);
          esperar();
        });
      } else partir();
    };

    /* Al salir, el mapa se funde con el globo de la portada */
    let tSalir = 0;
    const cancelar = () => {
      if (!destino) return;
      stage.classList.add("saliendo"); clearTimeout(tSalir);
      tSalir = setTimeout(() => { stage.classList.remove("saliendo"); if (!destino) { titulo.hidden = true; } }, reducir ? 0 : 520);
      if (window.Globo) window.Globo.ocultar(false);
      destino = null; p = 0; anim = null; hop = null; cz = 0; partiendo = null; ir.hidden = true; reiniciarVista(); zoomUI.hidden = true;
      if (window.Destino) window.Destino.ocultar();
      salen.forEach(el => { el.style.opacity = ""; el.style.pointerEvents = ""; });
      globoEl.style.opacity = ""; globoEl.style.pointerEvents = ""; cv.style.opacity = 0; titulo.style.opacity = 0; volver.hidden = true;
      if (ayuda) ayuda.textContent = textoAyuda;
      if (window.Globo) window.Globo.soltar();
    };

    function llegar() { if (destino && window.Destino) window.Destino.mostrar(destino.id, destino.idx); }
    ir.addEventListener("click", () => { if (destino) animar(1, DURACION * (1 - p), llegar); });
    const salir = () => {
      if (!destino) return;
      if (window.Destino) window.Destino.ocultar();
      // volver al mundo es directo: solo un fundido corto
      window.scrollTo({ top: 0, behavior: "instant" });
      cancelar();
    };
    volver.addEventListener("click", salir);
    // "Atlas personal" lleva siempre a la portada: sale del viaje o, si ya se está ahí, cierra la ficha abierta
    document.querySelector(".franja .f-ini").addEventListener("click", e => {
      e.preventDefault();
      if (destino) salir();
      else if (window.Globo) window.Globo.cerrar();
    });
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape" || !destino || document.activeElement?.isContentEditable) return;
      salir();
    });

    /* ---------- Zoom del mapa de la ciudad ---------- */
    const zoomUI = document.createElement("div");
    zoomUI.className = "ev-zoom"; zoomUI.hidden = true;
    zoomUI.innerHTML = `<span class="dato">Arrastra para mover</span><button type="button" class="z-menos" aria-label="Alejar el mapa">−</button><span class="dato z-nivel">×1.0</span><button type="button" class="z-mas" aria-label="Acercar el mapa">+</button><button type="button" class="z-reset dato" aria-label="Volver a la vista de la ciudad">centrar</button>`;
    stage.appendChild(zoomUI);
    const zNivel = zoomUI.querySelector(".z-nivel");
    const activoMapa = () => destino && p >= 0.999 && !hop && vista && vista.kU > 0.5;
    const enMapa = e => {
      const col = document.getElementById("destino");
      const borde = col && !col.hidden ? col.getBoundingClientRect().right : 0;
      return e.clientX > borde + 8 && e.clientY > stage.getBoundingClientRect().top && !e.target.closest(".ev-zoom, .destino, .franja");
    };
    const zoomEn = (factor, mx, my) => {
      if (!vista) return;
      const sr = stage.getBoundingClientRect();
      const x = mx - sr.left, y = my - sr.top;
      const lo = vista.cLon + (x - vista.mx) / (vista.s * vista.fx), la = vista.cLat - (y - vista.my) / (vista.s * vista.fy);
      const uz2 = Math.max(0.4, Math.min(10, meta2.uz * factor)), s2 = vista.s * uz2 / uz;
      meta2 = { uz: uz2, ulon: lo - (x - vista.mx) / (s2 * vista.fx) - destino.lon, ulat: la + (y - vista.my) / (s2 * vista.fy) - destino.lat };
    };
    stage.addEventListener("pointerdown", e => {
      if (!activoMapa() || !enMapa(e) || e.button !== 0) return;
      arrastre = { x: e.clientX, y: e.clientY }; stage.classList.add("arrastrando"); stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", e => {
      stage.classList.toggle("mapa-activo", !!activoMapa() && enMapa(e));
      if (!arrastre || !vista) return;
      meta2.ulon -= (e.clientX - arrastre.x) / (vista.s * vista.fx); meta2.ulat += (e.clientY - arrastre.y) / (vista.s * vista.fy);
      arrastre = { x: e.clientX, y: e.clientY };
    });
    const soltar = () => { arrastre = null; stage.classList.remove("arrastrando"); };
    stage.addEventListener("pointerup", soltar); stage.addEventListener("pointercancel", soltar);
    zoomUI.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      const sr = stage.getBoundingClientRect(), cx = sr.left + (vista ? vista.mx : sr.width * 0.74), cy = sr.top + (vista ? vista.my : sr.height / 2);
      if (b.classList.contains("z-mas")) zoomEn(1.5, cx, cy);
      else if (b.classList.contains("z-menos")) zoomEn(1 / 1.5, cx, cy);
      else meta2 = { uz: 1, ulat: 0, ulon: 0 };
    });

    window.Entrada = { iniciar, cancelar, salir, irAParada, resaltar: i => { resaltado = i; }, actual: () => destino, frase: () => { if (destino && document.activeElement !== tFrase) tFrase.textContent = leerFrase(); } };
  }
}

/* ===================== 4. Página de destino ===================== */
/* trabel · destino: lo que aparece al bajar desde el mapa de la ciudad
   Cabecera, recorrido en tren, boletos (llegas, duermes, te vas), días con objetivos, lugares (con pines en el mapa),
   gastos en euros y pesos chilenos, fotos y objetos. Todo se edita en la página y se guarda en este navegador.
   Lee TRABEL (script.js) y usa window.Entrada (entrada.js) para los pines y el paso entre paradas. */
{
  const raiz = document.getElementById("destino");
  const stage = document.getElementById("portada");
  if (raiz && stage) {
    /* ---------- Guardado: todo queda en este navegador ---------- */
    let tGuardar = 0;
    const yaGuardar = () => { if (!tGuardar) return; clearTimeout(tGuardar); tGuardar = 0; avisar(guardarDatos() ? dondeGuarda() : "Este navegador no deja guardar"); };
    const guardar = () => { clearTimeout(tGuardar); tGuardar = setTimeout(yaGuardar, 600); };
    document.addEventListener("trabel:cambio", guardar);
    addEventListener("pagehide", yaGuardar);
    document.addEventListener("visibilitychange", () => { if (document.hidden) yaGuardar(); });
    // si el atlas está abierto en otra pestaña, lo que se guarda ahí aparece aquí
    addEventListener("storage", e => {
      if (e.key !== CLAVE || !e.newValue || tGuardar || document.querySelector("dialog[open]")) return;
      try { recibirDatos(JSON.parse(e.newValue)); } catch (x) { return; }
      refrescar();
    });
    const escribiendo = () => { const a = document.activeElement; return !!tGuardar || (a && (a.isContentEditable || (raiz.contains(a) && a.matches("input, select")))); };
    const ocupado = () => escribiendo() || !!document.querySelector("dialog[open] form:not([data-cuenta])");
    // los datos cambiaron desde fuera (otra pestaña, otro dispositivo): se vuelve a pintar todo
    const refrescar = () => {
      if (window.Entrada.actual()) { const v = TRABEL.viajes.find(x => x.id === window.Entrada.actual().id); if (!v || !v.paradas[idx]) window.Entrada.salir(); else if (viaje) { viaje = v; const y = scrollY; pintar(); scrollTo({ top: y, behavior: "instant" }); window.Entrada.frase(); } }
      pintarTotales(); window.Globo.recargar();
    };

    /* ---------- Formatos ---------- */
    const dinero = (n, c) => { try { return n.toLocaleString("es-ES", { style: "currency", currency: c }); } catch (e) { return `${Math.round(n * 100) / 100} ${c}`; } };
    const eur = n => dinero(n, viaje.moneda.de);
    const clp = n => viaje.moneda.a ? dinero(n * viaje.moneda.cambio, viaje.moneda.a) : "";
    const dia = s => !s ? "" : fechaLocal(s).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
    const diaCorto = s => !s ? "" : fechaLocal(s).toLocaleDateString("es-ES", { day: "numeric", month: "short" }).replace(/\./g, "");
    const fechas = (a, b) => { const r = []; for (let d = fechaLocal(a), z = fechaLocal(b); d <= z && r.length < 400; d.setDate(d.getDate() + 1)) r.push(enTexto(d)); return r; };
    const nochesEntre = (a, b) => !a || !b ? 0 : Math.round((fechaLocal(b) - fechaLocal(a)) / 864e5);
    const corto = t => (t || "").split(" ")[0];
    const junta = (...xs) => xs.filter(Boolean).join(" · ");
    const horas = t => [t.sale, t.llega].filter(Boolean).join("–");
    /* ---------- Horarios: avisos en los días ---------- */
    const minutos = x => { const [h, m] = x.split(":").map(Number); return h * 60 + (m || 0); };
    const rangos = h => h.split(" ").filter(Boolean).map(r => r.split("-").map(minutos));
    const horarioTexto = h => h.replace(/ /g, " y ").replace(/-/g, "–");
    const avisoDe = (p, fecha, txt) => {
      const hora = (/^(\d{1,2}:\d{2})\s/.exec(txt) || [])[1];
      const dow = fechaLocal(fecha).getDay(), t = txt.toLowerCase();
      for (const l of p.lugares) {
        if (!l.clave || !l.horario || !(dow in l.horario)) continue;
        if (!l.clave.split("|").some(k => t.includes(k.toLowerCase()))) continue;
        const h = l.horario[dow];
        if (h === null) return { tipo: "cerrado", txt: "cerrado este día" };
        if (hora) { const m = minutos(hora); if (!rangos(h).some(([a, b]) => m >= a && m <= b - 30)) return { tipo: "fuera", txt: `abre ${horarioTexto(h)}` }; }
        return { tipo: "ok", txt: horarioTexto(h) };
      }
      return null;
    };
    const venceEn = f => Math.round((fechaLocal(f) - hoy()) / 864e5);

    const TIPOS = { diseño: "Diseño", arte: "Arte", arquitectura: "Arquitectura", comer: "Comer", noche: "Noche", paseo: "Paseo", tiendas: "Tiendas", otro: "Otros" };

    /* ---------- Aviso de guardado ---------- */
    const aviso = document.createElement("p");
    aviso.className = "d-aviso dato"; aviso.setAttribute("role", "status"); document.body.appendChild(aviso);
    let tAviso = 0;
    const avisar = txt => { if (!deshacer.hidden) return; aviso.textContent = txt; aviso.classList.add("on"); clearTimeout(tAviso); tAviso = setTimeout(() => aviso.classList.remove("on"), 1400); };

    /* Al eliminar algo de una lista se puede deshacer por unos segundos */
    const deshacer = document.createElement("div");
    deshacer.className = "d-deshacer dato"; deshacer.hidden = true; deshacer.setAttribute("role", "status");
    deshacer.innerHTML = `<span>Eliminado</span><button type="button">Deshacer</button>`;
    document.body.appendChild(deshacer);
    let tDeshacer = 0, volver = null;
    const ofrecerDeshacer = f => { volver = f; aviso.classList.remove("on"); deshacer.hidden = false; clearTimeout(tDeshacer); tDeshacer = setTimeout(() => { deshacer.hidden = true; volver = null; }, 7000); };
    deshacer.querySelector("button").addEventListener("click", () => { clearTimeout(tDeshacer); deshacer.hidden = true; if (volver) volver(); volver = null; });

    /* ---------- Pista para bajar ---------- */
    const bajar = document.createElement("button");
    bajar.type = "button"; bajar.className = "ev-bajar dato"; bajar.hidden = true;
    stage.appendChild(bajar);
    bajar.addEventListener("click", () => deslizar(innerHeight * 0.9, 1100));
    addEventListener("scroll", () => { bajar.classList.toggle("fuera", scrollY > 40); }, { passive: true });

    let viaje = null, idx = 0;

    /* ---------- Piezas ---------- */
    const cab = (v, p, i) => {
      const n = nochesEntre(p.desde, p.hasta), faltan = p.desde ? Math.round((fechaLocal(p.desde) - hoy()) / 864e5) : null;
      const tramos = v.tramos || [], llega = tramos[p.llega], al = p.alojamiento;
      return `
      <header class="d-bloque d-cab">
        <div class="d-cab-top">
          <div class="d-coord dato"><span class="d-glob" aria-hidden="true"></span><span>Latitud<br>Longitud</span><span>${p.lat.toFixed(4)}<br>${p.lon.toFixed(4)}</span></div>
          <span class="d-raya"></span>
          <span class="d-pais">${esc(p.pais)}.</span>
        </div>
        <p class="dato d-fecha">Parada ${i + 1} de ${v.paradas.length}<br>${!p.desde ? "sin fecha" : p.porElDia || p.desde === p.hasta ? `${esc(dia(p.desde))} · por el día` : `${esc(dia(p.desde))} → ${esc(dia(p.hasta))}`} ${esc((p.hasta || p.desde || "").slice(0, 4))}${(() => {
          const urg = !porVenir(v) || yaLlego(p.desde) ? 0 : (v.pendientes || []).filter(x => (!x.lugar || x.lugar === p.lugar) && !x.hecho && x.fecha && venceEn(x.fecha) <= 7).length;
          return urg ? `<br><a class="d-chip" href="#d-pend">${urg} ${urg === 1 ? "pendiente" : "pendientes"} esta semana</a>` : "";
        })()}</p>
        <button type="button" class="d-editar dato" data-editar>editar viaje</button>
        <h2 class="d-nombre" style="--l:${Math.max(...p.lugar.split(" ").map(x => x.length)) + 1}">${esc(p.lugar)}.</h2>
        <hr>
        ${recorrido(v, i)}
      </header>`;
    };

    const recorrido = (v, i) => {
      const o = v.origen ? 1 : 0, tramos = v.tramos || [];
      const nodos = [...(o ? [v.origen.lugar] : []), ...v.paradas.map(p => p.lugar), ...(o ? [v.origen.lugar] : [])];
      if (nodos.length < 2) return "";
      return `
      <div class="d-rec" aria-label="Recorrido">
        <ol class="d-ruta" style="--n:${nodos.length};min-width:${nodos.length > 6 ? nodos.length * 96 + "px" : "0"}">
          ${nodos.map((n, k) => {
            const t = tramos[k + 1 - o], pi = k - o, par = v.paradas[pi];
            const esParada = pi >= 0 && pi < v.paradas.length;
            return `<li class="${pi === i && esParada ? "on" : ""}">
              ${esParada ? `<button type="button" class="d-nodo" data-ir="${pi}">${esc(n)}</button>` : `<span class="d-nodo">${esc(n)}</span>`}
              ${t ? `<span class="d-tramo dato">${[diaCorto(t.fecha), horas(t), corto(t.tren)].filter(Boolean).map(esc).join("<br>")}</span>` : esParada && par.desde ? `<span class="d-tramo dato">${esc(diaCorto(par.desde))}${par.hasta && par.hasta !== par.desde ? `<br>→ ${esc(diaCorto(par.hasta))}` : "<br>por el día"}</span>` : ""}
            </li>`;
          }).join("")}
        </ol>
      </div>`;
    };

    const item = (txt, k, aviso) => {
      const m = /^(\d{1,2}:\d{2})\s+(.*)$/.exec(txt || "");
      return `<li data-k="${k}"><span class="d-h" contenteditable="true" spellcheck="false" data-ph="--:--">${esc(m ? m[1] : "")}</span><span class="d-x" contenteditable="true" data-ph="Escribe qué harás">${esc(m ? m[2] : txt || "")}</span>${aviso ? `<span class="d-av dato ${aviso.tipo}" contenteditable="false">${esc(aviso.txt)}</span>` : ""}</li>`;
    };

    const cuentas = (v, p) => {
      const suma = (q, est) => q.gastos.filter(g => g.estado === est).reduce((a, g) => a + (+g.eur || 0), 0);
      const diarioDe = q => (q.diario || []).reduce((a, x) => a + (+x.eur || 0), 0) * nochesEntre(q.desde, q.hasta);
      const res = q => ({ pagado: suma(q, "pagado"), estimado: suma(q, "estimado") + diarioDe(q), real: suma(q, "real") });
      const r = res(p), rv = v.paradas.map(res).reduce((a, b) => ({ pagado: a.pagado + b.pagado, estimado: a.estimado + b.estimado, real: a.real + b.real }), { pagado: 0, estimado: 0, real: 0 });
      return { r, tot: r.pagado + r.estimado + r.real, totViaje: rv.pagado + rv.estimado + rv.real, diario: diarioDe(p) };
    };

    const filaGasto = (g, k) => `<tr data-g="${k}">
              <td><span contenteditable="true" class="d-gc" data-ph="Concepto">${esc(g.concepto)}</span></td>
              <td><button type="button" class="d-est-b dato ${g.estado}">${esc(g.estado)}</button></td>
              <td><span contenteditable="true" class="d-ge" inputmode="decimal">${esc(String(g.eur).replace(".", ","))}</span></td>
              ${viaje.moneda.a ? `<td class="dato d-conv">${clp(+g.eur || 0)}</td>` : ""}
              <td><button type="button" class="d-borrar" data-bg="${k}" aria-label="Eliminar gasto" title="Eliminar">×</button></td></tr>`;

    const pie = (v, i) => {
      const sig = v.paradas[i + 1], t = (v.tramos || [])[v.paradas[i].sale];
      return `
      <nav class="d-pie" aria-label="Siguiente">
        ${sig ? `<button type="button" class="d-sig" data-ir="${i + 1}"><span class="dato">${t ? esc(junta(dia(t.fecha), t.sale, t.tren)) : sig.desde ? esc(dia(sig.desde)) : ""}</span><span class="d-sig-n">Siguiente parada → ${esc(sig.lugar)}</span></button>`
              : `<button type="button" class="d-sig" data-fin><span class="dato">${t && v.origen ? esc(junta(dia(t.fecha), t.sale, `vuelta a ${v.origen.lugar}`)) : "Fin del viaje"}</span><span class="d-sig-n">Fin del viaje ↑ volver al mundo</span></button>`}
        ${i > 0 ? `<button type="button" class="d-ant dato" data-ir="${i - 1}">← ${esc(v.paradas[i - 1].lugar)}</button>` : ""}
      </nav>`;
    };

    /* ---------- La página, en el orden del viaje ----------
       Igual en todos los viajes, pasados o por venir: cabecera con recorrido · datos del viaje · antes de viajar · día por día con sus lugares · gastos · recuerdos.
       Cada persona elige qué llenar; lo demás queda en blanco. */
    const porVenir = v => v.estado === "construccion";
    const yaLlego = f => !!f && hoy() >= fechaLocal(f);
    let diaSel = 0;
    const abiertos = new Set(["maleta"]);             // qué detalles están desplegados: lugares, maleta, gastos
    const det = (id, titulo) => `<details class="d-det" data-det="${id}" ${abiertos.has(id) ? "open" : ""}><summary class="dato">${titulo}</summary>`;

    const dias = p => {
      const todas = p.desde ? fechas(p.desde, p.hasta || p.desde) : [];
      const lista = todas.map(f => p.dias.find(d => d.fecha === f) || { fecha: f, titulo: "", items: [] });
      p.dias = [...lista, ...p.dias.filter(d => !todas.includes(d.fecha) && (d.titulo || d.items.length))];   // lo escrito para días que ya no están en el viaje se guarda, sin mostrarse
      diaSel = Math.max(0, Math.min(diaSel, lista.length - 1));
      return `
      <section class="d-sub d-dias" aria-label="Días">
        <h3 class="d-t dato">Día por día</h3>
        ${lista.length ? "" : `<p class="d-sinf">Ponle fechas a este lugar y aquí aparecerá cada día para escribir.</p><button type="button" class="d-mas dato" data-editar>+ fechas</button>`}
        <div class="d-tabs" ${lista.length ? "" : "hidden"} role="tablist" aria-label="Elegir día">
          ${lista.map((d, k) => `<button type="button" role="tab" id="d-tab-${k}" aria-controls="d-dia-${k}" aria-selected="${k === diaSel}" tabindex="${k === diaSel ? 0 : -1}" data-tab="${k}"><strong>Día ${k + 1}</strong><span class="dato">${esc(dia(d.fecha))}</span></button>`).join("")}
        </div>
        ${lista.map((d, k) => `
          <div class="d-dia" data-dia="${k}" id="d-dia-${k}" role="tabpanel" aria-labelledby="d-tab-${k}" ${k === diaSel ? "" : "hidden"}>
            <span class="d-dia-t" contenteditable="true" data-ph="Ponle nombre a este día">${esc(d.titulo)}</span>
            <ol class="d-lista">${(d.items.length ? d.items : [""]).map((t, j) => item(t, j, t ? avisoDe(p, d.fecha, t) : null)).join("")}</ol>
          </div>`).join("")}
      </section>`;
    };

    const lugares = p => {
      const grupos = {};
      p.lugares.forEach((l, k) => (grupos[l.tipo || "otro"] ||= []).push([l, k]));
      return `
      <section class="d-sub d-lug" aria-label="Lugares">
        ${det("lugares", p.lugares.length ? `Lugares en el mapa · ${p.lugares.length}` : "Lugares")}
        <div class="d-lcols">
          ${Object.entries(grupos).map(([tipo, ls]) => `<div class="d-lg"><span class="dato d-tipo">${esc(TIPOS[tipo] || tipo)}</span>
            <ul>${ls.map(([l, k]) => `<li data-l="${k}"><span class="dato d-n">${k + 1}</span><span><span class="d-ln">${esc(l.nombre)}</span>${l.nota ? `<span class="dato d-lnota">${esc(l.nota)}</span>` : ""}</span><button type="button" class="d-borrar" data-bl="${k}" aria-label="Eliminar ${esc(l.nombre)}" title="Eliminar">×</button></li>`).join("")}</ul></div>`).join("")}
        </div>
        <form class="d-nuevo" data-nuevo="lugar">
          <input class="dato" name="nombre" placeholder="Nuevo lugar" aria-label="Nombre del lugar" required>
          <select class="dato" name="tipo" aria-label="Tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>
          <button class="d-mas dato" type="submit">+ lugar</button>
        </form>
        </details>
      </section>`;
    };

    const recuerdos = (v, p) => `
      <section class="d-bloque d-mem" aria-label="Recuerdos">
        <h3 class="d-t dato">Recuerdos</h3>
        <p class="d-frase" contenteditable="true" spellcheck="false" data-ph="Escribe una frase que te recuerde ${esc(p.lugar)}">${esc(p.frase || "")}</p>
        <div class="d-album" data-album="${esc(claveFotos(v, p))}"></div>
        <label class="d-subir dato"><input type="file" accept="image/*" multiple class="sr-only">+ fotos</label>
      </section>`;

    const datos = (v, p) => {
      const al = p.alojamiento, tr = v.tramos || [];
      const falta = (que, rot, t) => `<article class="d-boleto d-falta"><span class="dato d-rot">${rot}</span><button type="button" class="d-mas dato" data-boleto="${que}">${t}</button></article>`;
      const editar = que => `<button type="button" class="d-editar dato" data-boleto="${que}">editar</button>`;
      const lineas = xs => xs.filter(Boolean).join("<br>");
      const viajeEn = (que, rot, t, vacio) => !t ? falta(que, rot, vacio) : `
        <article class="d-boleto">
          <span class="dato d-rot">${rot}</span>
          ${t.fecha ? `<p class="dato d-fch">${esc(dia(t.fecha))}</p>` : ""}
          ${t.sale || t.llega ? `<p class="d-hora"><span>${esc(t.sale || "--:--")}</span><i></i><span>${esc(t.llega || "--:--")}</span></p>` : ""}
          ${t.tren ? `<p class="dato d-dur">${esc(t.tren)}</p>` : ""}
          ${t.de || t.a ? `<p class="d-est"><span>${esc(t.de || "")}</span><span>${esc(t.a || "")}</span></p>` : ""}
          <p class="dato d-asi">${lineas([esc(t.asiento || ""), t.codigo && `Código ${esc(t.codigo)}`])}</p>
          ${t.nota ? `<p class="dato d-nota">${esc(t.nota)}</p>` : ""}
          ${editar(que)}
        </article>`;
      const mapa = al && al.direccion ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([al.nombre, al.direccion, p.lugar].filter(Boolean).join(", "))}` : "";
      return `
      <section class="d-bloque d-dat" aria-label="Datos del viaje">
        <h3 class="d-t dato">Datos del viaje</h3>
        <div class="d-bol">
          ${viajeEn("llegada", "Llegas", tr[p.llega], "+ cómo llegas")}
          ${al ? `
          <article class="d-boleto d-aloj">
            <span class="dato d-rot">Duermes</span>
            <p class="d-al-n">${esc(al.nombre || "Alojamiento")}</p>
            ${mapa ? `<p class="d-est"><span><a href="${esc(mapa)}" target="_blank" rel="noopener">${esc(al.direccion)}</a></span></p>` : ""}
            <p class="dato d-asi">${lineas([al.entrada && `Entrada ${esc(al.entrada)}`, al.salida && `Salida ${esc(al.salida)}`, al.codigo && `Reserva ${esc(al.codigo)}`, al.telefono && esc(al.telefono)])}</p>
            ${al.nota ? `<p class="dato d-nota">${esc(al.nota)}</p>` : ""}
            ${editar("alojamiento")}
          </article>` : falta("alojamiento", "Duermes", "+ dónde duermes")}
          ${viajeEn("salida", "Te vas", tr[p.sale], "+ cómo te vas")}
        </div>
        <div class="d-am"><span class="dato d-amr">Clima</span><p class="d-clima" contenteditable="true" data-campo="clima" data-ph="Temperatura, lluvia, qué ropa llevar">${esc(p.clima || "")}</p></div>
        <div class="d-am"><span class="dato d-amr">Emergencias</span><p contenteditable="true" data-campo="emergencias" data-ph="Número de emergencias del lugar">${esc(p.emergencias || "")}</p></div>
        <div class="d-am"><span class="dato d-amr">Notas</span>
          <ul class="d-check d-nl">${(p.notas && p.notas.length ? p.notas : [""]).map((t, k) => `<li data-n="${k}"><span class="d-x" contenteditable="true" data-ph="Una dirección, un teléfono, una clave…">${esc(t)}</span></li>`).join("")}</ul>
        </div>
      </section>`;
    };

    /* Las cuatro listas de "Antes de viajar". Pendientes y maleta son del viaje; to-do list y propósitos, de cada parada. */
    const LISTAS = {
      pendientes: { de: v => v.pendientes ||= [], nuevo: p => ({ t: "", fecha: "", lugar: p.lugar, hecho: false }), ph: "Algo por hacer, con fecha", mas: "+ pendiente", chk: "Marcar como hecho" },
      tareas: { de: (v, p) => p.tareas ||= [], nuevo: () => ({ t: "", hecho: false }), ph: "Algo por hacer", mas: "+ to-do", chk: "Marcar como hecho" },
      objetivos: { de: (v, p) => p.objetivos ||= [], nuevo: () => ({ t: "", hecho: false }), ph: "Un propósito", mas: "+ propósito", chk: "Marcar como cumplido" },
      maleta: { de: v => v.maleta ||= [], nuevo: () => ({ t: "", hecho: false }), ph: "Algo para la maleta", mas: "+ a la maleta", chk: "Marcar como guardado" }
    };
    let recien = null;                                // lo que se acaba de agregar y todavía está en blanco
    const quitarVacios = (v, p) => Object.values(LISTAS).forEach(L => { const a = L.de(v, p); for (let i = a.length; i--;) if (!a[i].t && a[i] !== recien) a.splice(i, 1); });

    const antesDeViajar = (v, p) => {
      const lista = tipo => {
        const L = LISTAS[tipo], pend = tipo === "pendientes";
        let xs = L.de(v, p).map((x, i) => [x, i]);
        if (pend) xs = xs.filter(([x]) => !x.lugar || x.lugar === p.lugar)
          .sort((a, b) => (a[0].hecho - b[0].hecho) || String(a[0].fecha || "9").localeCompare(String(b[0].fecha || "9")));
        if (tipo === "maleta") xs.sort((a, b) => (b[0].lugar === p.lugar) - (a[0].lugar === p.lugar));    // primero lo de esta ciudad
        const para = x => tipo === "maleta" && x.lugar && !x.t.includes(x.lugar) ? `<span class="d-para dato">${esc(x.lugar)}</span>` : "";
        return `<ul class="d-check d-li-${tipo}" data-lista="${tipo}">${xs.map(([x, i]) => `<li data-i="${i}" class="${x.hecho ? "hecho" : ""}"><button type="button" class="d-chk" aria-pressed="${!!x.hecho}" aria-label="${L.chk}"></button><span class="d-x" contenteditable="true" data-ph="${L.ph}">${esc(x.t)}</span>${pend ? `<input class="d-fp dato" type="date" value="${esc(x.fecha || "")}" aria-label="Fecha límite">` : ""}${para(x)}<button type="button" class="d-borrar" aria-label="Eliminar ${esc(x.t)}" title="Eliminar">×</button></li>`).join("")}</ul>
          <button type="button" class="d-mas dato" data-agregar="${tipo}">${L.mas}</button>`;
      };
      const bloque = (rotulo, dentro) => `<div class="d-am"><span class="dato d-amr">${rotulo}</span><div>${dentro}</div></div>`;
      const mal = v.maleta || [];
      return `
      <section class="d-bloque d-antes" id="d-pend" aria-label="Antes de viajar">
        <h3 class="d-t dato">Antes de viajar</h3>
        ${bloque("Pendientes", lista("pendientes")) + bloque("To-do list", lista("tareas")) + bloque("Propósitos", lista("objetivos"))}
        ${bloque("Maleta", `${det("maleta", `${mal.filter(x => x.hecho).length} de ${mal.length} cosas listas`)}${lista("maleta")}</details>`)}
      </section>`;
    };

    const MONEDAS = { EUR: "euro", USD: "dólar", GBP: "libra", CLP: "peso chileno", ARS: "peso argentino", MXN: "peso mexicano", COP: "peso colombiano", UYU: "peso uruguayo", PEN: "sol", BOB: "boliviano", BRL: "real", CAD: "dólar canadiense", AUD: "dólar australiano", CHF: "franco suizo", SEK: "corona sueca", NOK: "corona noruega", DKK: "corona danesa", ISK: "corona islandesa", CZK: "corona checa", PLN: "esloti", HUF: "forinto", TRY: "lira turca", MAD: "dírham marroquí", EGP: "libra egipcia", ZAR: "rand", JPY: "yen", CNY: "yuan", KRW: "won", INR: "rupia", THB: "baht", IDR: "rupia indonesia", VND: "dong", AED: "dírham de EAU", NZD: "dólar neozelandés" };
    const opcionesMoneda = on => Object.entries(MONEDAS).map(([c, n]) => `<option value="${c}" ${c === on ? "selected" : ""}>${c} · ${n}</option>`).join("");
    const gastos = (v, p) => {
      const { tot, totViaje, diario } = cuentas(v, p);
      return `
      <section class="d-bloque d-gas" aria-label="Gastos">
        <h3 class="d-t dato">Gastos</h3>
        <div class="d-tot">
          <div><span class="dato">En ${esc(p.lugar)}</span><strong>${eur(tot)}</strong><span class="dato">${clp(tot)}</span></div>
          <div><span class="dato">Todo el viaje</span><strong>${eur(totViaje)}</strong><span class="dato">${clp(totViaje)}</span></div>
        </div>
        ${det("gastos", "Ver detalle")}
          <table class="d-tabla">
            <thead><tr><th class="dato">Concepto</th><th class="dato">Estado</th><th class="dato">${v.moneda.de}</th>${v.moneda.a ? `<th class="dato">${v.moneda.a}</th>` : ""}<th></th></tr></thead>
            <tbody>${p.gastos.map(filaGasto).join("")}</tbody>
            ${diario ? `<tfoot><tr><td colspan="2">Presupuesto diario ya anotado</td><td>${eur(diario)}</td></tr></tfoot>` : ""}
          </table>
          <div class="d-gas-pie">
            <button type="button" class="d-mas dato" data-mas="gasto">+ gasto</button>
            <span class="dato d-mons"><label>Anoto en <select class="d-mon" data-mon="de">${opcionesMoneda(v.moneda.de)}</select></label>
              <label>y convierto a <select class="d-mon" data-mon="a"><option value="">ninguna</option>${opcionesMoneda(v.moneda.a)}</select></label>
              ${v.moneda.a ? `<span>1 ${v.moneda.de} ≈ <span contenteditable="true" class="d-cambio" inputmode="decimal">${String(v.moneda.cambio).replace(".", ",")}</span> ${v.moneda.a}</span>` : ""}</span>
          </div>
        </details>
      </section>`;
    };

    /* ---------- Fotos: se achican y quedan en este navegador (IndexedDB) ---------- */
    const claveFotos = (v, p) => `${v.id}:${p.id}`;
    let bdFotos = null;
    const abrirFotos = () => bdFotos ||= new Promise((ok, mal) => {
      const r = indexedDB.open("atlas-fotos", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("fotos", { keyPath: "id", autoIncrement: true }).createIndex("donde", "donde");
      r.onsuccess = () => ok(r.result); r.onerror = () => { bdFotos = null; mal(r.error); };
    });
    const conFotos = async (modo, hacer) => {
      const bd = await abrirFotos();
      return new Promise((ok, mal) => { const tx = bd.transaction("fotos", modo), q = hacer(tx.objectStore("fotos")); tx.oncomplete = () => ok(q && q.result); tx.onerror = tx.onabort = () => mal(tx.error); });
    };
    const achicar = async archivo => {
      const img = await createImageBitmap(archivo, { imageOrientation: "from-image" }), k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const l = document.createElement("canvas"); l.width = Math.round(img.width * k); l.height = Math.round(img.height * k);
      l.getContext("2d").drawImage(img, 0, 0, l.width, l.height); img.close();
      return new Promise((ok, mal) => l.toBlob(b => b ? ok(b) : mal(new Error("foto")), "image/jpeg", 0.85));
    };
    const borrarFotos = async donde => { const ks = await conFotos("readonly", t => t.index("donde").getAllKeys(donde)); if (ks.length) await conFotos("readwrite", t => { ks.forEach(k => t.delete(k)); }); };
    const fotosLocales = {
      lista: donde => conFotos("readonly", t => t.index("donde").getAll(donde)),
      agregar: (donde, foto) => conFotos("readwrite", t => t.add({ donde, foto })),
      quitar: id => conFotos("readwrite", t => t.delete(+id)), borrar: borrarFotos
    };
    const fotos = () => window.Nube && window.Nube.activa() ? window.Nube.fotos : fotosLocales;
    let urls = [];
    const pintarAlbum = async () => {
      const caja = raiz.querySelector(".d-album"); if (!caja) return;
      let fs = [];
      try { fs = await fotos().lista(caja.dataset.album); } catch (e) { avisar("No se pudieron cargar las fotos"); }
      if (!caja.isConnected) return;
      urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
      caja.replaceChildren(...fs.map((f, i) => {
        const fig = document.createElement("figure"), img = new Image(), x = document.createElement("button"), u = URL.createObjectURL(f.foto);
        urls.push(u); img.src = u; img.alt = `Foto ${i + 1} de ${viaje.paradas[idx].lugar}`;
        x.type = "button"; x.className = "d-quitar"; x.dataset.foto = f.id; x.textContent = "×"; x.setAttribute("aria-label", `Quitar foto ${i + 1}`);
        fig.append(img, x); return fig;
      }));
    };

    /* ---------- Pintar ---------- */
    const pintar = () => {
      const v = viaje, p = v.paradas[idx];
      quitarVacios(v, p);
      raiz.innerHTML = cab(v, p, idx)
        + datos(v, p) + antesDeViajar(v, p)
        + `<div class="d-bloque d-plan">${dias(p)}${lugares(p)}</div>`
        + gastos(v, p)
        + recuerdos(v, p) + pie(v, idx);
      pintarAlbum();
    };

    const mostrar = (id, i) => {
      const v = TRABEL.viajes.find(x => x.id === id);
      bajar.hidden = false;
      if (!v || !v.paradas || !v.paradas.length) { viaje = null; raiz.hidden = true; bajar.hidden = true; return; }
      viaje = v; idx = i || 0; abiertos.clear(); abiertos.add("maleta");
      diaSel = Math.max(0, fechas(v.paradas[idx].desde || "2000-01-01", v.paradas[idx].desde ? v.paradas[idx].hasta || v.paradas[idx].desde : "2000-01-01").findIndex(f => +fechaLocal(f) === +hoy()));   // durante el viaje, abre en el día de hoy
      pintar();
      raiz.hidden = false;
      bajar.textContent = `↓ Baja para ver ${v.paradas[idx].lugar}`;
      bajar.classList.toggle("fuera", scrollY > 40);
    };
    const ocultar = () => { raiz.hidden = true; bajar.hidden = true; if (window.Entrada) window.Entrada.resaltar(-1); };

    /* ---------- Edición ---------- */
    const parada = () => viaje.paradas[idx];
    const textoItem = li => { const h = li.querySelector(".d-h").textContent.trim(), x = li.querySelector(".d-x").textContent.trim(); return (h ? h + " " : "") + x; };
    const leerDia = el => { const d = parada().dias[+el.dataset.dia]; d.items = [...el.querySelectorAll(".d-lista li")].map(textoItem).filter(Boolean); d.titulo = el.querySelector(".d-dia-t").textContent.trim(); };
    /* Al repintar, lo que ya estaba se desliza a su nuevo lugar y lo nuevo aparece; así marcar, agregar o eliminar no salta */
    const quietoRM = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const claves = new WeakMap(); let nClave = 0;
    const piezas = () => {
      const m = new Map();
      raiz.querySelectorAll("[data-lista] li").forEach(li => { const { x } = itemDe(li); if (!x) return; if (!claves.has(x)) claves.set(x, ++nClave); m.set(claves.get(x), li); });
      raiz.querySelectorAll(".d-antes .d-amr, .d-antes .d-mas, .d-antes .d-det summary").forEach((e, i) => m.set("a" + i, e));
      raiz.querySelectorAll(".d-bloque, .d-pie").forEach((e, i) => m.set("b" + i, e));
      return m;
    };
    const repintar = () => {
      const y = scrollY, antes = new Map();
      if (!quietoRM) piezas().forEach((e, k) => { const r = e.getBoundingClientRect(); antes.set(k, [r.left, r.top, e.classList.contains("hecho")]); });
      pintar(); scrollTo({ top: y, behavior: "instant" });
      if (quietoRM) return;
      const nuevas = [...piezas()].map(([k, e]) => [k, e, e.getBoundingClientRect()]);   // primero se mide todo, después se anima
      nuevas.forEach(([k, e, r]) => {
        const a = antes.get(k);
        if (!a) { if (typeof k === "number") e.animate([{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "ease-out" }); return; }
        const dx = a[0] - r.left, dy = a[1] - r.top;
        if (Math.abs(dx) + Math.abs(dy) > 0.5) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.22,.8,.3,1)" });
        if (typeof k === "number" && a[2] !== e.classList.contains("hecho")) e.querySelector(".d-chk").animate([{ transform: "scale(.6)" }, { transform: "scale(1)" }], { duration: 260, easing: "cubic-bezier(.3,1.5,.5,1)" });
      });
    };
    const itemDe = el => { const li = el.closest("[data-lista] li"); if (!li) return null; const tipo = li.parentElement.dataset.lista, a = LISTAS[tipo].de(viaje, parada()), i = +li.dataset.i; return { tipo, a, i, x: a[i], li }; };
    const enfocar = (tipo, i) => { const x = raiz.querySelector(`[data-lista="${tipo}"] [data-i="${i}"] .d-x`); if (!x) return; x.focus(); getSelection().selectAllChildren(x); getSelection().collapseToEnd(); };
    const agregar = (tipo, i) => {
      const a = LISTAS[tipo].de(viaje, parada());
      recien = LISTAS[tipo].nuevo(parada()); a.splice(i ?? a.length, 0, recien);
      repintar(); enfocar(tipo, a.indexOf(recien)); recien = null;
    };
    const eliminar = ({ tipo, a, i, x }) => {
      const v = viaje, p = parada();
      a.splice(i, 1); repintar(); guardar(v);
      if (x.t) ofrecerDeshacer(() => { const b = LISTAS[tipo].de(v, p); b.splice(Math.min(i, b.length), 0, x); if (viaje === v) repintar(); guardar(v); });
    };
    const numero = s => parseFloat(String(s).replace(/\./g, "").replace(",", ".")) || 0;

    raiz.addEventListener("input", e => {
      if (!viaje) return;
      const t = e.target;
      if (t.type === "file") return;
      const d = t.closest(".d-dia");
      if (d) leerDia(d);
      else if (t.classList.contains("d-frase")) { parada().frase = t.textContent.trim(); if (window.Entrada) window.Entrada.frase(); }
      else if (t.dataset.mon) { viaje.moneda[t.dataset.mon] = t.value; if (viaje.moneda.a === viaje.moneda.de) viaje.moneda.a = ""; viaje.moneda.cambio = 1; TRABEL.ajustes.moneda = { ...viaje.moneda }; const y = scrollY; pintar(); scrollTo({ top: y, behavior: "instant" }); }
      else if (t.closest(".d-nuevo")) return;
      else if (t.closest("[data-lista]")) { const { x } = itemDe(t); if (t.classList.contains("d-fp")) x.fecha = t.value; else x.t = t.textContent.trim(); }
      else if (t.dataset.campo) { const x = t.textContent.trim(); if (x) parada()[t.dataset.campo] = x; else { delete parada()[t.dataset.campo]; t.textContent = ""; } }
      else if (t.closest(".d-nl")) { parada().notas = [...raiz.querySelectorAll(".d-nl .d-x")].map(x => x.textContent.trim()).filter(Boolean); }
      else if (t.closest(".d-tabla tbody")) {
        const tr = t.closest("tr"), g = parada().gastos[+tr.dataset.g];
        if (t.classList.contains("d-gc")) g.concepto = t.textContent.trim();
        if (t.classList.contains("d-ge")) { g.eur = numero(t.textContent); const c = tr.querySelector(".d-conv"); if (c) c.textContent = clp(g.eur); }
      } else if (t.classList.contains("d-cambio")) { const n = numero(t.textContent); if (n > 0) { viaje.moneda.cambio = n; TRABEL.ajustes.moneda = { ...viaje.moneda }; } }
      guardar(viaje);
    });

    /* Página corta: pestañas de días, detalle de gastos y fotos */
    const abrirDia = k => {
      diaSel = k;
      raiz.querySelectorAll("[data-tab]").forEach(t => { const on = +t.dataset.tab === k; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; });
      raiz.querySelectorAll(".d-dia").forEach(d => { d.hidden = +d.dataset.dia !== k; d.classList.toggle("llega", !d.hidden); });
    };
    raiz.addEventListener("keydown", e => {
      const t = e.target.closest("[data-tab]"), m = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!t || !m) return;
      e.preventDefault();
      const tabs = raiz.querySelectorAll("[data-tab]"), k = (+t.dataset.tab + m + tabs.length) % tabs.length;
      abrirDia(k); tabs[k].focus();
    });
    raiz.addEventListener("toggle", e => { const id = e.target.dataset.det; if (id) abiertos[e.target.open ? "add" : "delete"](id); }, true);
    raiz.addEventListener("change", async e => {
      if (e.target.type !== "file" || !viaje) return;
      const donde = claveFotos(viaje, parada()), archivos = [...e.target.files]; let mal = 0;
      e.target.value = "";
      for (const a of archivos) { try { await fotos().agregar(donde, await achicar(a)); } catch (x) { mal++; } }
      if (archivos.length) avisar(mal ? `${mal} ${mal === 1 ? "foto no se pudo" : "fotos no se pudieron"} agregar` : archivos.length === 1 ? "Foto guardada" : "Fotos guardadas");
      pintarAlbum();
    });

    // los totales y conversiones se rehacen al salir de un campo de dinero
    raiz.addEventListener("focusout", e => {
      if (!viaje) return;
      if (e.target.matches(".d-ge, .d-cambio, .d-fp") || (e.target.closest(".d-lista, [data-lista]") && !raiz.contains(e.relatedTarget))) {
        setTimeout(() => { if (!raiz.contains(document.activeElement) || document.activeElement === document.body) { const y = scrollY; pintar(); scrollTo(0, y); } }, 0);
      }
      if (e.target.matches(".d-x, .d-h") && e.target.closest(".d-lista")) {
        const li = e.target.closest("li"), ol = li.parentElement;
        if (!textoItem(li) && ol.children.length > 1 && !li.contains(e.relatedTarget)) li.remove();
      }
    });

    raiz.addEventListener("keydown", e => {
      const t = e.target;
      if (!t.isContentEditable) return;
      if (t.matches(".d-ge, .d-cambio, .d-gc, .d-dia-t, .d-frase, [data-campo]") && e.key === "Enter") { e.preventDefault(); t.blur(); return; }
      const it = itemDe(t);
      if (it) {
        if (e.key === "Enter") { e.preventDefault(); if (it.x.t) agregar(it.tipo, it.i + 1); else t.blur(); }
        else if (e.key === "Backspace" && !t.textContent) { e.preventDefault(); const antes = it.li.previousElementSibling, k = antes && +antes.dataset.i; eliminar(it); if (antes) enfocar(it.tipo, k > it.i ? k - 1 : k); }
        return;
      }
      const li = t.closest(".d-lista li, .d-nl li");
      if (!li) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const nuevo = document.createElement("li");
        if (li.closest(".d-nl")) nuevo.innerHTML = `<span class="d-x" contenteditable="true" data-ph="Otra nota"></span>`;
        else nuevo.innerHTML = `<span class="d-h" contenteditable="true" spellcheck="false" data-ph="--:--"></span><span class="d-x" contenteditable="true" data-ph="Escribe qué harás"></span>`;
        li.after(nuevo);
        nuevo.querySelector(li.closest(".d-lista") ? ".d-h" : ".d-x").focus();
      } else if (e.key === "Backspace" && !t.textContent && t.classList.contains("d-x") && !(li.querySelector(".d-h")?.textContent)) {
        const prev = li.previousElementSibling;
        if (prev) { e.preventDefault(); li.remove(); const x = prev.querySelector(".d-x"); x.focus(); getSelection().selectAllChildren(x); getSelection().collapseToEnd(); }
        const d = t.closest(".d-dia"); if (d) leerDia(d); else parada().notas = [...raiz.querySelectorAll(".d-nl .d-x")].map(x => x.textContent.trim()).filter(Boolean);
        guardar(viaje);
      }
    });

    raiz.addEventListener("click", e => {
      if (!viaje) return;
      const b = e.target.closest("button");
      if (!b) return;
      const quitar = (de, k) => {
        const v = viaje, p = parada(), a = p[de], [x] = a.splice(k, 1), ver = () => { const y = scrollY; pintar(); scrollTo({ top: y, behavior: "instant" }); };
        ver(); guardar(); ofrecerDeshacer(() => { a.splice(Math.min(k, a.length), 0, x); if (viaje === v) ver(); guardar(); });
      };
      if (b.dataset.editar != null) window.Panel.viaje(viaje.id);
      else if (b.dataset.bl != null) quitar("lugares", +b.dataset.bl);
      else if (b.dataset.bg != null) quitar("gastos", +b.dataset.bg);
      else if (b.dataset.boleto) window.Panel.boleto(viaje.id, idx, b.dataset.boleto);
      else if (b.dataset.tab != null) abrirDia(+b.dataset.tab);
      else if (b.dataset.foto != null) {
        if (b.dataset.seguro) fotos().quitar(b.dataset.foto).then(() => { avisar("Foto quitada"); pintarAlbum(); }, () => avisar("No se pudo quitar la foto"));
        else { b.dataset.seguro = 1; b.textContent = "¿Quitar?"; setTimeout(() => { if (b.isConnected) { delete b.dataset.seguro; b.textContent = "×"; } }, 3000); }
      } else if (b.classList.contains("d-chk")) {
        const { x } = itemDe(b); x.hecho = !x.hecho; repintar(); guardar(viaje);
      } else if (b.classList.contains("d-borrar")) eliminar(itemDe(b));
      else if (b.dataset.agregar) {
        agregar(b.dataset.agregar);
      } else if (b.dataset.mas === "gasto") {
        parada().gastos.push({ concepto: "", eur: 0, estado: "estimado" }); const y = scrollY; pintar(); scrollTo(0, y);
        const cs = raiz.querySelectorAll(".d-gc"); cs[cs.length - 1]?.focus();
      } else if (b.classList.contains("d-est-b")) {
        const g = parada().gastos[+b.closest("tr").dataset.g];
        g.estado = { estimado: "pagado", pagado: "real", real: "estimado" }[g.estado] || "estimado";
        const y = scrollY; pintar(); scrollTo(0, y); guardar(viaje);
      } else if (b.dataset.ir != null) {
        const i = +b.dataset.ir;
        if (i === idx) { deslizar(0, 900); return; }
        const t = i > idx ? (viaje.tramos || [])[viaje.paradas[idx].sale] : null;
        if (window.Entrada) window.Entrada.irAParada(i, t ? junta(t.tren, horas(t)) : "");
      } else if (b.dataset.fin != null) {
        if (window.Entrada) window.Entrada.salir();
      }
    });

    raiz.addEventListener("submit", e => {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.nuevo === "lugar") {
        const nombre = f.nombre.value.trim(); if (!nombre) return;
        parada().lugares.push({ nombre, tipo: f.tipo.value, nota: "" });
        const y = scrollY; pintar(); scrollTo(0, y); guardar(viaje);
      }
    });

    // pasar el mouse por un lugar lo marca en el mapa
    raiz.addEventListener("pointerover", e => { const li = e.target.closest("[data-l]"); if (window.Entrada) window.Entrada.resaltar(li ? +li.dataset.l : -1); });
    raiz.addEventListener("focusin", e => { const li = e.target.closest("[data-l]"); if (li && window.Entrada) window.Entrada.resaltar(+li.dataset.l); });

    window.Destino = { mostrar, ocultar, avisar, refrescar, ocupado, fotosLocales, borrarFotos: d => fotos().borrar(d), repintar: () => { if (viaje) { const y = scrollY; pintar(); scrollTo({ top: y, behavior: "instant" }); } } };
  }
}

/* ===================== 5. Panel ===================== */
/* Un cajón a la derecha para crear y editar: viajes, lugares soñados, transporte, alojamiento y respaldo. */
{
  const panel = document.getElementById("panel");
  const pais = (() => { try { const d = new Intl.DisplayNames(["es"], { type: "region" }); return c => { try { return d.of(c) || c; } catch (e) { return c; } }; } catch (e) { return c => c; } })();
  const llano = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const corta = f => fechaLocal(f).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

  /* ---------- Buscador de ciudades (assets/ciudades.js se carga la primera vez que se abre un formulario) ---------- */
  let ciudades = null, cargando = null;
  const cargarCiudades = () => cargando ||= new Promise((ok, mal) => {
    const el = document.createElement("script"); el.src = "assets/ciudades.js";
    el.onerror = () => { cargando = null; el.remove(); mal(new Error("ciudades")); };
    el.onload = async () => {
      try {
        const b = Uint8Array.from(atob(window.CIUDADES), c => c.charCodeAt(0)); window.CIUDADES = "";
        const t = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
        const crudas = t.split("\n"), llanas = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split("\n");
        ciudades = crudas.map((c, i) => { const [n, , cc, la, lo] = c.split("|"), q = llanas[i].split("|"); return { n, cc, la: +la, lo: +lo, k: `|${q[0]}|${q[1].replace(/,/g, "|")}|` }; });
        ok();
      } catch (e) { cargando = null; mal(e); }
    };
    document.head.append(el);
  });
  const buscar = q => {
    const [a, b] = q.split(",").map(llano); if (a.length < 2 || !ciudades) return [];
    const igual = [], empieza = [], dentro = [];
    for (const c of ciudades) {
      if (b && !llano(pais(c.cc)).startsWith(b)) { if (!c.k.includes(a)) continue; else continue; }
      if (c.k.includes(`|${a}|`)) igual.push(c); else if (empieza.length < 8 && c.k.includes(`|${a}`)) empieza.push(c); else if (dentro.length < 8 && c.k.includes(` ${a}`)) dentro.push(c);
      if (igual.length > 7) break;
    }
    return [...igual, ...empieza, ...dentro].slice(0, 8);
  };

  /* ---------- Vistas ---------- */
  let B = null;                                      // lo que se está editando: { vista, ... }
  const campo = (rot, dentro, mas = "") => `<label class="p-campo ${mas}"><span class="dato">${rot}</span>${dentro}</label>`;
  const caja = (nombre, valor, extra = "") => `<input name="${nombre}" value="${esc(valor || "")}" autocomplete="off" ${extra}>`;
  const cabeza = t => `<header class="p-cab"><h2 id="panelTitulo" tabindex="-1">${t}</h2><button type="button" class="g-cerrar" data-a="cerrar" aria-label="Cerrar">×</button></header>`;
  const elegir = (id, q, ph, rot) => q
    ? `<div class="p-elegida"><input name="nombre-${id}" data-nombre="${id}" value="${esc(q.lugar)}" maxlength="80" aria-label="Nombre del lugar en tu atlas" autocomplete="off"><span class="dato">${esc(q.pais)} · ${q.lat.toFixed(2)}, ${q.lon.toFixed(2)}</span><button type="button" class="p-link dato" data-a="cambiar" data-id="${id}">cambiar</button></div>`
    : `<div class="p-buscar"><input name="buscar-${id}" data-buscar="${id}" placeholder="${ph}" role="combobox" aria-expanded="false" aria-controls="r-${id}" aria-label="${rot}" autocomplete="off" spellcheck="false"><ul id="r-${id}" role="listbox" hidden></ul></div>`;

  const vistas = {
    viajes: () => {
      const fila = (v, tipo) => `<li><button type="button" class="p-abrir" data-a="${tipo === "s" ? "ver-sonado" : "abrir"}" data-id="${esc(v.id)}"><strong>${esc(tipo === "s" ? v.lugar : nombreDe(v))}</strong><span class="dato">${esc(tipo === "s" ? v.pais : !v.inicio ? "sin fecha" : v.inicio === v.fin ? corta(v.inicio) : `${corta(v.inicio)} → ${corta(v.fin)}`)}</span></button>
        <button type="button" class="p-link dato" data-a="${tipo === "s" ? "editar-sonado" : "editar"}" data-id="${esc(v.id)}">editar</button><button type="button" class="p-link dato" data-a="${tipo === "s" ? "quitar-sonado" : "quitar"}" data-id="${esc(v.id)}">eliminar</button></li>`;
      const grupo = (t, xs, tipo) => xs.length ? `<h3 class="dato">${t}</h3><ul class="p-lista">${xs.map(v => fila(v, tipo)).join("")}</ul>` : "";
      const V = TRABEL.viajes, S = TRABEL.sonados;
      return cabeza("Tus viajes") + `<div class="p-cuerpo">
        ${grupo("Por venir", V.filter(v => v.estado === "construccion"), "v")}
        ${grupo("Hechos", V.filter(v => v.estado !== "construccion").reverse(), "v")}
        ${grupo("Lugares soñados", S, "s")}
        ${V.length || S.length ? "" : `<p class="p-guia">Todavía no hay nada. Agrega un viaje que ya hiciste, uno que viene o un lugar con el que sueñas.</p>`}
        <div class="p-botones"><button type="button" class="btn on" data-a="nuevo">+ viaje</button><button type="button" class="btn" data-a="nuevo-sonado">+ lugar soñado</button><button type="button" class="btn" data-a="respaldo">Respaldo</button></div>
      </div>`;
    },
    viaje: () => cabeza(B.id ? "Editar viaje" : "Nuevo viaje") + `<form class="p-cuerpo" novalidate>
      <p class="p-guia">Agrega un viaje que viene o uno que ya hiciste. Todos se abren con las mismas secciones: llena las que quieras y deja el resto en blanco.</p>
      <fieldset><legend class="dato">Dónde vas</legend>
      ${B.paradas.map((p, i) => `<div class="p-parada">
        ${elegir("p" + i, p.donde, "Busca una ciudad, pueblo o isla", `Lugar ${i + 1}`)}
        <div class="p-dos">${campo("Llegas", `<input type="date" name="desde-${i}" data-f="desde" data-i="${i}" value="${esc(p.desde)}">`)}${campo("Te vas", `<input type="date" name="hasta-${i}" data-f="hasta" data-i="${i}" value="${esc(p.hasta)}" min="${esc(p.desde)}">`)}</div>
        ${B.paradas.length > 1 ? `<button type="button" class="p-link dato" data-a="quitar-parada" data-i="${i}">quitar este lugar</button>` : ""}
      </div>`).join("")}
      <button type="button" class="d-mas dato" data-a="otra-parada">+ otro lugar del mismo viaje</button></fieldset>
      <fieldset><legend class="dato">Desde dónde sales (opcional)</legend>${elegir("o", B.origen, "Tu ciudad", "Ciudad de salida")}</fieldset>
      ${campo("Nombre del viaje (opcional)", caja("titulo", B.titulo, `data-t="titulo" maxlength="120" placeholder="Si lo dejas vacío, usa los lugares"`))}
      <p class="p-error" role="alert" hidden></p>
      <div class="p-botones"><button class="btn on" type="submit">${B.id ? "Guardar cambios" : "Agregar al atlas"}</button></div>
      <p class="p-cred dato">Lugares: GeoNames, CC BY 4.0</p>
    </form>`,
    sonado: () => cabeza(B.id ? "Editar lugar soñado" : "Lugar soñado") + `<form class="p-cuerpo" novalidate>
      <fieldset><legend class="dato">Dónde</legend>${elegir("s", B.donde, "Busca una ciudad, pueblo o isla", "Lugar soñado")}</fieldset>
      ${campo("Por qué quieres ir (opcional)", `<textarea name="porQue" data-t="porQue" rows="3" maxlength="600">${esc(B.porQue)}</textarea>`)}
      <p class="p-error" role="alert" hidden></p>
      <div class="p-botones"><button class="btn on" type="submit">${B.id ? "Guardar cambios" : "Agregar al globo"}</button></div>
      <p class="p-cred dato">Lugares: GeoNames, CC BY 4.0</p>
    </form>`,
    boleto: () => {
      const d = B.datos, c = (n, rot, extra = "", mas) => campo(rot, caja(n, d[n], `data-d="${n}" ${extra}`), mas);
      const hay = B.habia ? `<button type="button" class="btn" data-a="quitar-boleto">Eliminar</button>` : "";
      return cabeza({ llegada: "Cómo llegas", salida: "Cómo te vas", alojamiento: "Dónde duermes" }[B.que]) + `<form class="p-cuerpo" novalidate>
      ${B.que === "alojamiento"
        ? c("nombre", "Nombre") + c("direccion", "Dirección") + `<div class="p-dos">${c("entrada", "Entrada", `type="time"`)}${c("salida", "Salida", `type="time"`)}</div>` + c("codigo", "Código de reserva") + c("telefono", "Teléfono", `inputmode="tel"`)
        : c("tren", "Tren, vuelo, bus o auto", `placeholder="Vuelo IB 1234"`) + c("fecha", "Fecha", `type="date"`) + `<div class="p-dos">${c("sale", "Sale", `type="time"`)}${c("llega", "Llega", `type="time"`)}</div><div class="p-dos">${c("de", "Desde (estación o aeropuerto)")}${c("a", "Hasta")}</div><div class="p-dos">${c("asiento", "Asiento")}${c("codigo", "Código")}</div>`}
      ${c("nota", "Nota")}
      <p class="p-error" role="alert" hidden></p>
      <div class="p-botones"><button class="btn on" type="submit">Guardar</button>${hay}</div>
    </form>`;
    },
    cuenta: () => window.Nube.activa() ? cabeza("Mi cuenta") + `<div class="p-cuerpo">
      <p><strong>${esc(window.Nube.correo())}</strong></p>
      <p class="p-guia">Tu atlas y tus fotos se guardan en tu cuenta. Entra con el mismo correo en otro dispositivo para verlos ahí.</p>
      ${window.Nube.estado() ? `<p class="p-error">${esc(window.Nube.estado())}</p>` : ""}
      <div class="p-botones"><button type="button" class="btn on" data-a="salir">Cerrar sesión</button><button type="button" class="btn" data-a="respaldo">Respaldo</button></div>
      <fieldset><legend class="dato">Eliminar la cuenta</legend><p>Borra tu cuenta, tus viajes y tus fotos. No se puede deshacer.</p>
      <button type="button" class="p-link dato" data-a="eliminar-cuenta">eliminar mi cuenta</button></fieldset>
      <p class="p-error p-cta" role="alert" hidden></p>
    </div>` : cabeza(B.crear ? "Crear cuenta" : "Entrar") + `<form class="p-cuerpo" data-cuenta>
      <p class="p-guia">Con una cuenta, tu atlas y tus fotos te siguen a todos tus dispositivos. Los demás usuarios no los ven; quien administra la página podría verlos.${TRABEL.viajes.length ? " Lo que ya escribiste aquí se suma a tu cuenta." : ""}</p>
      ${window.Nube.google ? `<button type="button" class="btn" data-a="google">Continuar con Google</button>` : ""}
      ${campo("Correo", `<input type="email" name="email" value="${esc(B.correo || "")}" data-t="correo" autocomplete="email" required>`)}
      ${campo("Contraseña", `<input type="password" name="password" autocomplete="${B.crear ? "new-password" : "current-password"}" minlength="8" required>`)}
      ${B.crear ? `<p class="p-guia">Usa al menos 8 caracteres y guárdala bien: por ahora no se puede recuperar sola.</p>` : ""}
      <p class="p-error" role="alert" hidden></p>
      <div class="p-botones"><button class="btn on" type="submit">${B.crear ? "Crear cuenta" : "Entrar"}</button></div>
      <button type="button" class="p-link dato" data-a="alternar">${B.crear ? "ya tengo cuenta" : "crear una cuenta"}</button>
    </form>`,
    respaldo: () => cabeza("Respaldo") + `<div class="p-cuerpo">
      <p class="p-guia">${window.Nube.activa() ? "Tu atlas está en tu cuenta. Aquí puedes guardar además una copia tuya." : "Sin cuenta, tu atlas se guarda solo en este navegador: no aparece en tus otros dispositivos y se pierde si borras los datos del navegador."}</p>
      <fieldset><legend class="dato">Guardar una copia</legend>
        <p>Copia este texto y pégalo en una nota o en un correo para ti. Las fotos no van incluidas, así que conserva los originales.</p>
        <textarea id="copia" rows="4" readonly aria-label="Texto del respaldo">${esc(JSON.stringify(paraGuardar()))}</textarea>
        <div class="p-botones"><button type="button" class="btn on" data-a="copiar">Copiar respaldo</button></div></fieldset>
      <fieldset><legend class="dato">Recuperar una copia</legend>
        <p>Pega aquí el texto de un respaldo.${TRABEL.viajes.length ? " Reemplaza lo que hay ahora en tu atlas." : ""}</p>
        <textarea id="traer" rows="4" aria-label="Pegar respaldo" spellcheck="false"></textarea>
        <p class="p-error" role="alert" hidden></p>
        <div class="p-botones"><button type="button" class="btn" data-a="restaurar">Recuperar</button></div></fieldset>
    </div>`
  };
  const pintar = foco => {
    panel.innerHTML = vistas[B.vista]();
    if (!panel.open) panel.showModal();
    const f = foco && panel.querySelector(foco); (f || panel.querySelector("h2")).focus();
  };
  const abrir = (b, foco) => { B = b; if (b.vista === "viaje" || b.vista === "sonado") cargarCiudades().then(() => { const i = panel.querySelector("[data-buscar]:focus"); if (i) mostrar(i); }, () => { const i = panel.querySelector("[data-buscar]"); if (i) error("No se pudo cargar la lista de ciudades. Cierra y vuelve a intentarlo."); }); pintar(foco); panel.scrollTop = 0; };
  const cerrar = () => { B = null; if (panel.open) panel.close(); };
  const error = t => { const e = panel.querySelector(".p-error"); if (!e) return; e.textContent = t; e.hidden = !t; if (t) e.scrollIntoView({ block: "nearest" }); };

  const lugarDe = ({ lugar, pais, lat, lon }) => ({ lugar, pais, lat, lon });
  const formViaje = id => {
    const v = TRABEL.viajes.find(x => x.id === id), casa = TRABEL.ajustes.casa;
    abrir({ vista: "viaje", id: v ? v.id : "", titulo: v ? v.titulo : "", origen: v ? v.origen && { ...v.origen } : casa && { ...casa },
      paradas: v ? v.paradas.map(p => ({ id: p.id, donde: lugarDe(p), desde: p.desde, hasta: p.hasta })) : [{ id: "", donde: null, desde: "", hasta: "" }] }, v ? "" : "[data-buscar=p0]");
  };
  const formSonado = id => { const s = TRABEL.sonados.find(x => x.id === id); abrir({ vista: "sonado", id: s ? s.id : "", donde: s ? lugarDe(s) : null, porQue: s ? s.porQue : "" }, s ? "" : "[data-buscar=s]"); };
  const tramoDe = (v, i, que) => que === "alojamiento" ? [v.paradas[i], "alojamiento"] : que === "llegada" ? [v.paradas[i], "ida"] : v.paradas[i + 1] ? [v.paradas[i + 1], "ida"] : [v, "vuelta"];
  const formBoleto = (id, i, que) => {
    const v = TRABEL.viajes.find(x => x.id === id), p = v.paradas[i], [o, c] = tramoDe(v, i, que);
    const base = que === "alojamiento" ? {} : que === "llegada" ? { fecha: p.desde, de: (v.paradas[i - 1] || v.origen || {}).lugar, a: p.lugar } : { fecha: p.hasta, de: p.lugar, a: (v.paradas[i + 1] || v.origen || {}).lugar };
    abrir({ vista: "boleto", id, i, que, habia: !!o[c], datos: { ...(o[c] || base) } }, "[data-d]");
  };

  /* Después de cualquier cambio: ordenar, guardar y refrescar la portada */
  const listo = aviso => {
    ordenar();
    const ok = guardarDatos();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
    pintarTotales(); window.Globo.cerrar(); window.Globo.recargar();
    window.Destino.avisar(ok ? aviso : "Este navegador no deja guardar");
  };
  const alMundo = () => { if (window.Entrada.actual()) window.Entrada.salir(); };
  const mirar = q => setTimeout(() => window.Globo.enfocar(q), 60);

  const guardarViaje = () => {
    if (B.paradas.some(p => !p.donde)) { error(B.paradas.length > 1 ? "Elige una ciudad de la lista en cada lugar." : "Elige una ciudad de la lista."); panel.querySelector("[data-buscar^=p]").focus(); return; }
    if (B.paradas.some(p => !p.donde.lugar.trim())) { error("Falta el nombre de un lugar."); return; }
    if (B.paradas.some(p => p.hasta && !p.desde)) { error("Falta la fecha de llegada."); return; }
    if (B.paradas.some(p => p.hasta && p.hasta < p.desde)) { error("La fecha en que te vas es anterior a la de llegada."); return; }
    const v0 = TRABEL.viajes.find(x => x.id === B.id), quedan = new Set(B.paradas.map(p => p.id));
    let paradas = B.paradas.map(p => {
      const antes = v0 && v0.paradas.find(x => x.id === p.id), n = { ...(antes || {}), id: p.id || nuevoId(), ...p.donde, desde: p.desde, hasta: p.hasta || p.desde };
      // si el viaje se corre de fecha, lo escrito día por día se corre también
      if (antes && antes.desde && p.desde && antes.desde !== p.desde) {
        const d = Math.round((fechaLocal(p.desde) - fechaLocal(antes.desde)) / 864e5);
        n.dias = antes.dias.map(x => { const f = fechaLocal(x.fecha); f.setDate(f.getDate() + d); return { ...x, fecha: enTexto(f) }; });
      }
      return n;
    });
    if (paradas.every(p => p.desde)) paradas = paradas.map((p, i) => [p, i]).sort(([a, i], [b, j]) => a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : i - j).map(([p]) => p);
    const renombre = new Map((v0 ? v0.paradas : []).map(p => [p.lugar, (paradas.find(x => x.id === p.id) || {}).lugar || ""]));
    const v = limpiarViaje({ ...(v0 || { id: nuevoId(), moneda: TRABEL.ajustes.moneda }), titulo: B.titulo, origen: B.origen, paradas });
    v.pendientes.forEach(x => { if (renombre.has(x.lugar)) x.lugar = renombre.get(x.lugar); });
    if (v0) { v0.paradas.filter(p => !quedan.has(p.id)).forEach(p => window.Destino.borrarFotos(`${v0.id}:${p.id}`).catch(() => {})); TRABEL.viajes[TRABEL.viajes.indexOf(v0)] = v; }
    else TRABEL.viajes.push(v);
    if (B.origen) TRABEL.ajustes.casa = lugarDe(B.origen);
    const nuevo = !v0;
    cerrar(); alMundo(); listo(nuevo ? "Viaje agregado" : "Viaje actualizado"); mirar(v.paradas[0].lugar);
  };
  const guardarSonado = () => {
    if (!B.donde || !B.donde.lugar.trim()) { error("Elige un lugar de la lista."); return; }
    const s = limpiarSonado({ ...B.donde, id: B.id, porQue: B.porQue }), i = TRABEL.sonados.findIndex(x => x.id === B.id);
    if (i < 0) TRABEL.sonados.push(s); else TRABEL.sonados[i] = s;
    cerrar(); alMundo(); listo("Guardado"); mirar(s.lugar);
  };
  const guardarBoleto = quitar => {
    const v = TRABEL.viajes.find(x => x.id === B.id), [o, c] = tramoDe(v, B.i, B.que);
    o[c] = quitar ? null : B.que === "alojamiento" ? limpiarCampos(B.datos, CAMPOS_ALOJ) : limpiarTramo(B.datos);
    cerrar(); listo(dondeGuarda()); window.Destino.repintar();
  };

  const entrarCuenta = async f => {
    const b = f.querySelector("[type=submit]"), t = b.textContent, mio = B; b.disabled = true; b.textContent = "Un momento…"; error("");
    try {
      const r = await window.Nube.entrar(!!B.crear, f.email.value.trim(), f.password.value);
      if (B !== mio) return;
      if (r === "confirmar") { error("Te enviamos un correo. Ábrelo para confirmar la cuenta y después vuelve a entrar."); B.crear = false; b.disabled = false; b.textContent = "Entrar"; } else cerrar();
    } catch (e) { if (B === mio) { error(e.message); b.disabled = false; b.textContent = t; } }
  };

  /* ---------- Interacción ---------- */
  let hallados = [], marcado = 0;
  const mostrar = i => {
    const ul = i.nextElementSibling, q = i.value.trim();
    hallados = buscar(q); marcado = 0;
    const nada = q.length < 2 ? "" : !ciudades ? "Cargando ciudades…" : hallados.length ? "" : "No aparece. Prueba con una ciudad cercana: después puedes cambiarle el nombre.";
    ul.innerHTML = nada ? `<li class="p-nada">${nada}</li>` : hallados.map((c, k) => `<li role="option" id="${ul.id}-${k}" data-k="${k}" aria-selected="${k === 0}"><strong>${esc(c.n)}</strong><span class="dato">${esc(pais(c.cc))}</span></li>`).join("");
    ul.hidden = !ul.innerHTML; i.setAttribute("aria-expanded", !ul.hidden);
    if (hallados.length) i.setAttribute("aria-activedescendant", `${ul.id}-0`); else i.removeAttribute("aria-activedescendant");
  };
  const ponerLugar = (id, q) => { if (id === "o") B.origen = q; else if (id === "s") B.donde = q; else B.paradas[+id.slice(1)].donde = q; };
  const tomar = (id, c) => {
    ponerLugar(id, { lugar: c.n, pais: pais(c.cc), lat: c.la, lon: c.lo });
    const y = panel.scrollTop; pintar(id[0] === "p" ? `[name="desde-${id.slice(1)}"]` : `[data-nombre="${id}"]`); panel.scrollTop = y;
  };
  panel.addEventListener("input", e => {
    const t = e.target, d = t.dataset;
    if (!B) return;
    if (d.buscar) mostrar(t);
    else if (d.nombre) { const id = d.nombre, q = id === "o" ? B.origen : id === "s" ? B.donde : B.paradas[+id.slice(1)].donde; q.lugar = t.value; }
    else if (d.f) { const p = B.paradas[+d.i]; p[d.f] = t.value; if (d.f === "desde") { const h = panel.querySelector(`[name="hasta-${d.i}"]`); h.min = t.value; } }
    else if (d.t) B[d.t] = t.value;
    else if (d.d) B.datos[d.d] = t.value;
    if (t.id !== "copia") error("");
  });
  panel.addEventListener("keydown", e => {
    e.stopPropagation();                             // Escape cierra el panel, no el viaje que está detrás
    const i = e.target.closest("[data-buscar]"); if (!i) return;
    const ul = i.nextElementSibling;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hallados.length && !ul.hidden) {
      e.preventDefault(); marcado = (marcado + (e.key === "ArrowDown" ? 1 : -1) + hallados.length) % hallados.length;
      [...ul.children].forEach((li, k) => li.setAttribute("aria-selected", k === marcado)); i.setAttribute("aria-activedescendant", `${ul.id}-${marcado}`);
      ul.children[marcado].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") { e.preventDefault(); if (!ul.hidden && hallados[marcado]) tomar(i.dataset.buscar, hallados[marcado]); }
    else if (e.key === "Escape" && !ul.hidden) { e.preventDefault(); ul.hidden = true; i.setAttribute("aria-expanded", false); }
  });
  panel.addEventListener("pointerdown", e => { if (e.target.closest("[role=option]")) e.preventDefault(); });   // no quita el foco del buscador
  panel.addEventListener("focusout", e => { if (e.target.dataset.buscar) { const ul = e.target.nextElementSibling; if (ul) ul.hidden = true; } });
  panel.addEventListener("focusin", e => { if (e.target.dataset.buscar && e.target.value) mostrar(e.target); });
  panel.addEventListener("submit", e => { e.preventDefault(); if (B.vista === "viaje") guardarViaje(); else if (B.vista === "sonado") guardarSonado(); else if (B.vista === "boleto") guardarBoleto(); else if (B.vista === "cuenta") entrarCuenta(e.target); });
  panel.addEventListener("close", () => { B = null; });
  const seguro = (b, hacer) => {                     // lo que no se puede deshacer pide un segundo toque
    if (b.dataset.seguro) { hacer(); return; }
    const t = b.textContent; b.dataset.seguro = 1; b.textContent = "¿seguro?";
    setTimeout(() => { if (b.isConnected) { delete b.dataset.seguro; b.textContent = t; } }, 3500);
  };
  panel.addEventListener("click", async e => {
    if (e.target === panel) { const r = panel.getBoundingClientRect(); if (e.clientX && e.clientX < r.left) cerrar(); return; }
    const op = e.target.closest("[role=option]");
    if (op) { tomar(op.parentElement.previousElementSibling.dataset.buscar, hallados[+op.dataset.k]); return; }
    const b = e.target.closest("[data-a]"); if (!b) return;
    const id = b.dataset.id;
    ({
      cerrar,
      nuevo: () => formViaje(), "nuevo-sonado": () => formSonado(), respaldo: () => abrir({ vista: "respaldo" }),
      editar: () => formViaje(id), "editar-sonado": () => formSonado(id),
      abrir: () => { cerrar(); alMundo(); window.Entrada.iniciar(id, true); },
      "ver-sonado": () => { const s = TRABEL.sonados.find(x => x.id === id); cerrar(); alMundo(); mirar(s.lugar); },
      alternar: () => { B.crear = !B.crear; pintar("[name=email]"); },
      google: () => window.Nube.conGoogle().catch(x => error(x.message)),
      salir: () => { b.disabled = true; window.Nube.salir().catch(x => { b.disabled = false; const p = panel.querySelector(".p-cta"); if (p) { p.textContent = x.message; p.hidden = false; } }); },
      "eliminar-cuenta": () => seguro(b, () => { b.disabled = true; window.Nube.eliminar().catch(x => { b.disabled = false; const p = panel.querySelector(".p-cta"); if (p) { p.textContent = x.message; p.hidden = false; } }); }),
      quitar: () => seguro(b, () => {
        const v = TRABEL.viajes.find(x => x.id === id); alMundo();
        v.paradas.forEach(p => window.Destino.borrarFotos(`${v.id}:${p.id}`).catch(() => {}));
        TRABEL.viajes = TRABEL.viajes.filter(x => x !== v); listo("Viaje eliminado"); pintar();
      }),
      "quitar-sonado": () => seguro(b, () => { TRABEL.sonados = TRABEL.sonados.filter(x => x.id !== id); listo("Eliminado"); pintar(); }),
      "quitar-boleto": () => guardarBoleto(true),
      cambiar: () => { ponerLugar(id, null); const y = panel.scrollTop; pintar(`[data-buscar="${id}"]`); panel.scrollTop = y; },
      "otra-parada": () => { const u = B.paradas[B.paradas.length - 1]; B.paradas.push({ id: "", donde: null, desde: u.hasta || u.desde, hasta: "" }); pintar(`[data-buscar="p${B.paradas.length - 1}"]`); },
      "quitar-parada": () => { B.paradas.splice(+b.dataset.i, 1); const y = panel.scrollTop; pintar(); panel.scrollTop = y; },
      copiar: async () => {
        const t = panel.querySelector("#copia");
        try { await navigator.clipboard.writeText(t.value); b.textContent = "Copiado"; } catch (x) { t.focus(); t.select(); b.textContent = "Cópialo con Ctrl+C"; }
        setTimeout(() => { if (b.isConnected) b.textContent = "Copiar respaldo"; }, 2500);
      },
      restaurar: () => {
        let d = null; try { d = JSON.parse(panel.querySelector("#traer").value); } catch (x) {}
        if (!d || d.atlas !== 1 || !Array.isArray(d.viajes)) { error("Ese texto no es un respaldo completo de este atlas."); return; }
        const poner = () => { alMundo(); recibirDatos(d); cerrar(); listo("Atlas recuperado"); };
        if (TRABEL.viajes.length || TRABEL.sonados.length) seguro(b, poner); else poner();
      }
    })[b.dataset.a]?.();
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-panel]"); if (!b) return;
    ({ viajes: () => abrir({ vista: "viajes" }), sonados: () => TRABEL.sonados.length ? abrir({ vista: "viajes" }) : formSonado(), cuenta: () => abrir({ vista: "cuenta", crear: false, correo: "" }, window.Nube.activa() ? "" : "[name=email]"), nuevo: () => formViaje() })[b.dataset.panel]();
  });

  window.Panel = { viaje: formViaje, sonado: formSonado, boleto: formBoleto };
}

/* ===================== 6. Cuenta (Supabase) ===================== */
/* Con sesión iniciada, el atlas se guarda en la cuenta y se ve igual en todos los dispositivos. El navegador conserva una copia para abrir al tiro y sin conexión.
   Cada viaje se junta por separado: gana el lado que cambió desde la última vez que los dos estuvieron iguales. */
{
  const C = window.TRABEL_NUBE || {};
  const cli = C.url && C.clave && window.supabase ? window.supabase.createClient(C.url, C.clave) : null;
  const leer = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const poner = (k, x) => { try { x == null ? localStorage.removeItem(k) : localStorage.setItem(k, typeof x === "string" ? x : JSON.stringify(x)); } catch (e) {} };
  const huella = x => JSON.stringify(x, (k, o) => o && typeof o === "object" && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1)) : o);
  const foto = () => JSON.parse(JSON.stringify(paraGuardar()));
  const boton = document.getElementById("cuenta");
  let uid = CUENTA, email = "", estado = "", corriendo = false, otra = false, tSubir = 0;
  const claveBase = () => `atlas:base:${uid}`;

  const juntar = (base, aqui, alla) => {
    const lado = c => {
      const m = d => new Map(lista(d && d[c]).map(x => [x.id, x])), B = m(base), A = m(aqui), R = m(alla);
      return [...new Set([...R.keys(), ...A.keys()])].map(id => huella(A.get(id)) !== huella(B.get(id)) && !(A.get(id) === undefined && !B.has(id)) ? A.get(id) : R.get(id)).filter(Boolean);
    };
    return { atlas: 1, viajes: lado("viajes"), sonados: lado("sonados"), ajustes: huella(aqui.ajustes) !== huella(base && base.ajustes) && (base || aqui.viajes.length) ? aqui.ajustes : alla.ajustes || aqui.ajustes };
  };
  const igual = (a, b) => { const o = d => huella({ ...d, viajes: [...d.viajes].sort((x, y) => x.id < y.id ? -1 : 1), sonados: [...d.sonados].sort((x, y) => x.id < y.id ? -1 : 1) }); return o(a) === o(b); };

  /* Devuelve true si quedó todo guardado en la cuenta */
  const sincronizar = async () => {
    if (!cli || !uid) return false;
    if (corriendo) { otra = true; return false; }
    corriendo = true; clearTimeout(tSubir); let bien = false;
    try {
      for (let vuelta = 0; vuelta < 4 && !bien; vuelta++) {
        const yo = uid, { data, error } = await cli.from("atlas").select("datos, version").eq("usuario", yo).maybeSingle();
        if (error) throw error; if (yo !== uid) break;
        const aqui = foto(), alla = data ? normalizar(data.datos) : { atlas: 1, viajes: [], sonados: [], ajustes: null };
        const junto = normalizar(juntar(data ? leer(claveBase()) : null, aqui, alla));
        if (!igual(junto, aqui)) {
          if (window.Destino.ocupado()) { tSubir = setTimeout(sincronizar, 3000); break; }   // no se cambia nada mientras alguien escribe
          recibirDatos(junto); guardarLocal(); window.Destino.refrescar();
        }
        if (!data || !igual(junto, alla)) {
          const q = data ? cli.from("atlas").update({ datos: junto, version: data.version + 1, actualizado: new Date().toISOString() }).eq("usuario", yo).eq("version", data.version).select("version")
            : cli.from("atlas").insert({ usuario: yo, datos: junto }).select("version");
          const r = await q; if (r.error && r.error.code !== "23505") throw r.error;
          if (r.error || !r.data.length) continue;       // otro dispositivo guardó justo antes: se vuelve a juntar
        }
        poner(claveBase(), junto); bien = igual(foto(), junto);
      }
      estado = bien ? "" : estado;
    } catch (e) { estado = navigator.onLine === false ? "Sin conexión: los cambios se subirán después." : "No se pudo guardar en la cuenta. Se reintentará."; tSubir = setTimeout(sincronizar, 20000); }
    corriendo = false;
    if (otra) { otra = false; return sincronizar(); }
    return bien;
  };

  /* ---------- Fotos en la cuenta ---------- */
  const F = () => cli.storage.from("fotos"), vistas = new Map();
  const ok = r => { if (r.error) throw r.error; return r.data; };
  const carpeta = donde => `${uid}/${donde.replace(":", "/")}`;
  const listar = async ruta => ok(await F().list(ruta, { limit: 1000, sortBy: { column: "created_at", order: "asc" } }));
  const Fotos = {
    lista: async donde => {
      const d = carpeta(donde), xs = await listar(d);
      return (await Promise.all(xs.filter(x => x.id).map(async x => { const id = `${d}/${x.name}`; if (!vistas.has(id)) { const r = await F().download(id); if (r.error) return null; vistas.set(id, r.data); } return { id, foto: vistas.get(id) }; }))).filter(Boolean);
    },
    agregar: async (donde, foto) => { const id = `${carpeta(donde)}/${nuevoId()}.jpg`; ok(await F().upload(id, foto, { contentType: "image/jpeg" })); vistas.set(id, foto); },
    quitar: async id => { ok(await F().remove([id])); vistas.delete(id); },
    borrar: async donde => { const d = carpeta(donde), xs = await listar(d); if (xs.length) ok(await F().remove(xs.map(x => `${d}/${x.name}`))); }
  };
  const borrarTodasLasFotos = async () => {
    const hojas = async ruta => (await Promise.all((await listar(ruta)).map(x => x.id ? [`${ruta}/${x.name}`] : hojas(`${ruta}/${x.name}`)))).flat();
    const xs = await hojas(uid);
    for (let i = 0; i < xs.length; i += 100) ok(await F().remove(xs.slice(i, i + 100)));
  };

  /* ---------- Entrar y salir ---------- */
  const rotulo = () => { if (boton) { boton.hidden = !cli; boton.textContent = uid ? "Mi cuenta" : "Entrar"; } };
  const conSesion = async s => {
    email = s.user.email || "";
    if (uid === s.user.id) { rotulo(); sincronizar(); return; }
    // recién entra: lo que había escrito sin cuenta se suma a su atlas
    const sinCuenta = foto(), locales = [];
    for (const v of sinCuenta.viajes) for (const p of v.paradas) { const donde = `${v.id}:${p.id}`; try { (await window.Destino.fotosLocales.lista(donde)).forEach(f => locales.push([donde, f])); } catch (e) {} }
    uid = s.user.id; cambiarCuenta(uid); poner("atlas:cuenta", uid);
    const guardado = leer(CLAVE);
    if (guardado) { const n = normalizar(guardado), ids = new Set(n.viajes.map(v => v.id)), sids = new Set(n.sonados.map(v => v.id)); n.viajes.push(...sinCuenta.viajes.filter(v => !ids.has(v.id))); n.sonados.push(...sinCuenta.sonados.filter(v => !sids.has(v.id))); recibirDatos(n); }
    rotulo();
    if (guardarLocal()) poner("atlas:datos", null);
    window.Destino.refrescar();
    let faltan = 0;
    for (const [donde, f] of locales) { try { await Fotos.agregar(donde, f.foto); await window.Destino.fotosLocales.quitar(f.id); } catch (e) { faltan++; } }
    const bien = await sincronizar();
    window.Destino.refrescar();
    window.Destino.avisar(faltan ? `${faltan} ${faltan === 1 ? "foto no se pudo" : "fotos no se pudieron"} subir` : bien ? "Tu atlas está en tu cuenta" : "Entraste. Falta subir los cambios");
  };
  const olvidar = borrar => { if (borrar) { poner(`atlas:datos:${uid}`, null); poner(claveBase(), null); } poner("atlas:cuenta", null); location.reload(); };

  const mensajes = [[/invalid login/i, "El correo o la contraseña no coinciden."], [/already registered|already exists/i, "Ese correo ya tiene cuenta. Prueba con Entrar."], [/not confirmed/i, "Falta confirmar el correo. Busca el mensaje que te llegó."], [/password/i, "La contraseña necesita al menos 8 caracteres."], [/email.*(invalid|valid)|validate email/i, "Revisa el correo."], [/not authorized|sending|smtp/i, "No se pudo enviar el correo de confirmación. Avísale a quien te compartió el link."], [/rate|too many/i, "Demasiados intentos. Espera unos minutos."], [/fetch|network/i, "Sin conexión. Vuelve a intentarlo."]];
  const enPalabras = e => (mensajes.find(([r]) => r.test(e.message || "")) || [0, "No se pudo. Vuelve a intentarlo en un momento."])[1];
  window.Nube = {
    hay: !!cli, activa: () => !!uid, correo: () => email, estado: () => estado, fotos: Fotos,
    cambio: () => { if (!uid) return; clearTimeout(tSubir); tSubir = setTimeout(sincronizar, 900); },
    google: null,
    entrar: async (crear, correo, pase) => {
      const r = crear ? await cli.auth.signUp({ email: correo, password: pase }) : await cli.auth.signInWithPassword({ email: correo, password: pase });
      if (r.error) throw new Error(enPalabras(r.error));
      if (!r.data.session) return "confirmar";
      await conSesion(r.data.session); return "dentro";
    },
    conGoogle: async () => { const r = await cli.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } }); if (r.error) throw new Error(enPalabras(r.error)); },
    salir: async () => { if (!await sincronizar()) throw new Error("Hay cambios que todavía no se suben. Revisa la conexión y vuelve a intentarlo."); await cli.auth.signOut({ scope: "local" }); olvidar(true); },
    eliminar: async () => { try { await borrarTodasLasFotos(); ok(await cli.rpc("borrar_cuenta")); } catch (e) { throw new Error(enPalabras(e)); } try { await cli.auth.signOut({ scope: "local" }); } catch (e) {} olvidar(true); }
  };
  rotulo();
  if (cli) {
    cli.auth.onAuthStateChange((ev, s) => setTimeout(() => {   // fuera del aviso, como pide la librería
      if (ev === "INITIAL_SESSION") { if (s) conSesion(s); else if (uid) olvidar(false); }
      else if (ev === "SIGNED_OUT" && uid && document.visibilityState === "hidden") olvidar(false);
    }, 0));
    addEventListener("online", sincronizar);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) sincronizar(); });
    fetch(`${C.url}/auth/v1/settings`, { headers: { apikey: C.clave } }).then(r => r.json()).then(x => { window.Nube.google = !!(x.external && x.external.google); }).catch(() => {});
  }
}
