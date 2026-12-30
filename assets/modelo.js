/* ¿Dólares o pesos? — datos y cuentas (sin nada de interfaz).
 *
 * Cotizaciones y tasas se piden en vivo a APIs públicas con CORS. Lo que no tiene
 * API (Cuenta Max, IPC de EE.UU., históricos, fondos SBS) llega en
 * data/snapshot.json, que GitHub Actions regenera cada 2 horas y además sirve de
 * respaldo si alguna API no responde.
 */
const AD = 'https://api.argentinadatos.com/v1';
const URLS = {
  usdc: 'https://criptoya.com/api/usdc/ars/1',
  dolares: 'https://dolarapi.com/v1/dolares',
  fciMp: `${AD}/finanzas/fci/fondos/mercado-fondo-clase-a`,
  fciArq: `${AD}/finanzas/fci/fondos/megaqm-pesos-clase-a`,
  fciSbsAhorro: `${AD}/finanzas/fci/fondos/sbs-ahorro-pesos-clase-a`,
  inflacion: `${AD}/finanzas/indices/inflacion`,
  rem: `${AD}/finanzas/rem/ultimo`,
};
export const FUENTES = {
  usdc: ['USDC en ARQ', 'CriptoYa', 'https://criptoya.com/'],
  dolares: ['Mayorista, MEP, CCL, blue', 'DolarApi', 'https://dolarapi.com/'],
  fciMp: ['Mercado Pago (Mercado Fondo)', 'CNV', 'https://argentinadatos.com/'],
  fciArq: ['ARQ Pesos (MegaQM Pesos)', 'CNV', 'https://argentinadatos.com/'],
  brubank: ['Brubank Cuenta Max', 'ComparaTasas', 'https://comparatasas.ar/'],
  fciSbs: ['Fondos de Brubank (SBS)', 'CNV', 'https://argentinadatos.com/'],
  inflacion: ['Inflación argentina', 'INDEC', 'https://argentinadatos.com/'],
  rem: ['Expertos (REM)', 'BCRA', 'https://www.bcra.gob.ar/relevamiento-de-expectativas-de-mercado-rem/'],
  usCpi: ['Inflación de EE.UU.', 'BLS', 'https://www.bls.gov/cpi/'],
  histCripto: ['Historia del dólar cripto', 'ArgentinaDatos', 'https://argentinadatos.com/'],
  histMayorista: ['Historia del mayorista', 'ArgentinaDatos', 'https://argentinadatos.com/'],
  histMp: ['Historia de Mercado Fondo', 'CNV', 'https://argentinadatos.com/'],
};
const DEL_SNAPSHOT = [...Object.keys(FUENTES), 'fciSbsAhorro'];

// Techo de la banda publicado por el BCRA para el 31/12/2026. Cada mes se mueve
// con la inflación de dos meses antes.
const BANDA = { idx: 2026 * 12 + 11, fin: 2032.88, desde: 2026 * 12 };
export const MES = 30.4375;
export const DIA = 864e5;
const CLAVE = 'usdc-o-pesos:v3';

// ------------------------------------------------------------------ parámetros
export const P = {
  usdc: 1000, bofa: 1000, h: 30, lugar: 'mp', esc: 'rem', man: 2, tna: 20,
  yArq: 2, yBofa: 0.01, fee: 3, ach: 5, bid: null, ask: null, maxSel: false,
  vista: 'hoy', donde: 'lugares', carrito: 'pasado',
  receta: [{ slug: 'sbs-ahorro-pesos-clase-a', w: 50 }, { slug: 'sbs-gestion-renta-fija-clase-a', w: 50 }],
};
export function leerParametros() {
  try {
    const v3 = localStorage.getItem(CLAVE);
    if (v3) { Object.assign(P, JSON.parse(v3)); return; }
    // Montos y tasas que ya habías cargado en la versión anterior
    const v2 = JSON.parse(localStorage.getItem('usdc-o-pesos:v2') || 'null');
    if (!v2) return;
    const n = (k) => { const x = parseFloat(v2[k]); return Number.isFinite(x) ? x : undefined; };
    const viejo = { usdc: n('amtUsdc'), bofa: n('amtBofa'), h: n('horizon'), yArq: n('yArq'), yBofa: n('yBofa'), fee: n('achFee'), ach: n('achDays'), bid: n('bidManual'), ask: n('askManual') };
    for (const [k, x] of Object.entries(viejo)) if (x !== undefined) P[k] = x;
  } catch { /* sin storage */ }
}
export function guardarParametros() {
  try { localStorage.setItem(CLAVE, JSON.stringify(P)); } catch { /* sin storage */ }
}

// ------------------------------------------------------------------ carga
export const D = {};
export const ESTADO = {};
const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

async function getJSON(url, ms = 10000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const NORM = {
  rem: (f) => f.filter((r) => (r.muestra === undefined || r.muestra === 'todos') && /^(Precios minoristas \(IPC nivel general|Tipo de cambio nominal)/.test(r.indicador)),
  inflacion: (f) => f.slice(-36),
};
function poner(k, v, tipo, at) {
  if (v === null || v === undefined) return;
  const n = NORM[k] ? NORM[k](v) : v;
  if (Array.isArray(n) && !n.length) return;
  D[k] = n;
  ESTADO[k] = { tipo, at: at || new Date().toISOString() };
  cache.clear();
}
export async function cargarSnapshot() {
  try {
    const s = await getJSON('data/snapshot.json?t=' + Date.now(), 12000);
    for (const k of DEL_SNAPSHOT) if (s[k]) poner(k, s[k], 'snap', s.sources?.[k]?.reused || s.sources?.[k]?.at || s.generatedAt);
    const sa = (s.fciSbs || []).find((f) => f.slug === 'sbs-ahorro-pesos-clase-a');
    if (sa) poner('fciSbsAhorro', sa, 'snap', s.sources?.fciSbs?.at);
  } catch (e) { console.info('Sin snapshot:', e.message); }
}
export async function cargarVivo(keys = Object.keys(URLS)) {
  await Promise.allSettled(keys.map(async (k) => {
    try { poner(k, await getJSON(URLS[k]), 'vivo'); } catch (e) { console.warn('Fuente', k, e.message); }
  }));
}
export const hayDatos = () => !!(cotizaciones().bid > 0 && D.fciMp && D.inflacion);

// ------------------------------------------------------------------ fechas
export const fecha = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const hoy = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
const mesDe = (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
const diasMes = (i) => new Date(Date.UTC(Math.floor(i / 12), (i % 12) + 1, 0)).getUTCDate();
const fin = Number.isFinite;

// ------------------------------------------------------------------ cotizaciones
export function cotizaciones() {
  const dol = {};
  for (const r of D.dolares || []) dol[r.casa] = r;
  const a = D.usdc?.dolarapp;
  let bid = a?.totalBid || a?.bid;
  let ask = a?.totalAsk || a?.ask;
  if (!(bid > 0 && ask > 0) && dol.cripto) { bid = dol.cripto.compra; ask = dol.cripto.venta; }
  return { bid: P.bid > 0 ? P.bid : bid, ask: P.ask > 0 ? P.ask : ask, vivoBid: bid, vivoAsk: ask, mayorista: dol.mayorista?.venta, dol };
}

// ------------------------------------------------------------------ inflación y banda
const filasRem = (tc) => (D.rem || [])
  .filter((r) => (tc ? /^Tipo de cambio nominal/ : /^Precios minoristas/).test(r.indicador) && r.periodoTipo === 'mensual' && r.periodoDesde)
  .sort((a, b) => a.periodoDesde.localeCompare(b.periodoDesde));
const ipc = () => memo('ipc', () => {
  const indec = new Map((D.inflacion || []).map((r) => [mesDe(fecha(r.fecha)), r.valor]));
  const rem = new Map(filasRem(false).map((r) => [mesDe(fecha(r.periodoDesde)), r.mediana]));
  const ult = Math.max(...indec.keys());
  return { indec, rem, ult, val: indec.get(ult) ?? 2 };
});
function ipcMes(i) {
  const { indec, rem, ult, val } = ipc();
  if (indec.has(i)) return indec.get(i);
  if (rem.has(i)) return rem.get(i);
  if (i > ult) {
    const prev = [...rem.keys()].filter((k) => k <= i).sort((a, b) => a - b).at(-1);
    return prev === undefined ? val : rem.get(prev);
  }
  return null;
}
export function preciosAR(t0, dias) {
  let f = 1;
  let t = t0;
  const end = t0 + dias * DIA;
  while (t < end) {
    const i = mesDe(t);
    const tramo = Math.min(end, Date.UTC(Math.floor(i / 12), (i % 12) + 1, 1)) - t;
    f *= (1 + (ipcMes(i) ?? ipc().val) / 100) ** (tramo / DIA / diasMes(i));
    t += tramo;
  }
  return f;
}
const gBanda = (i) => (ipcMes(i - 2) ?? 2) / 100;
const finDeMes = (i) => memo('techo' + i, () => {
  let v = BANDA.fin;
  let c = BANDA.idx;
  while (c < i) { c++; v *= 1 + gBanda(c); }
  while (c > i) { v /= 1 + gBanda(c); c--; }
  return v;
});
export function techo(t) {
  const i = mesDe(t);
  if (i < BANDA.desde) return null;
  return finDeMes(i - 1) * (1 + gBanda(i)) ** (new Date(t).getUTCDate() / diasMes(i));
}

// ------------------------------------------------------------------ dónde poner la plata
export const LUGARES = {
  usdc: { nombre: 'USDC en ARQ', icono: 'wallet', pesos: false },
  mp: { nombre: 'Mercado Pago', icono: 'piggy-bank', pesos: true },
  arq: { nombre: 'ARQ Pesos', icono: 'wallet', pesos: true },
  bru: { nombre: 'Cuenta Max, Brubank', icono: 'landmark', pesos: true },
  sbs: { nombre: 'Fondo Ahorro, Brubank', icono: 'sprout', pesos: true },
  otra: { nombre: 'Otra tasa', icono: 'percent', pesos: true },
  bofa: { nombre: 'Bank of America', icono: 'landmark', pesos: false },
};
const cuentaMax = () => (D.brubank || []).find((b) => !!b.seleccionada === !!P.maxSel);
export const lugarDisponible = (id) => ({ mp: D.fciMp, arq: D.fciArq, bru: cuentaMax(), sbs: D.fciSbsAhorro, otra: true }[id] ? true : false);

/** Tasa de un lugar en pesos. `monto` en pesos, porque Cuenta Max tiene tope. */
export function tasa(id, monto) {
  const mk = (tna) => ({ tna, crece: (d) => (1 + tna / 36500) ** d });
  if (id === 'otra') return mk(P.tna);
  if (id === 'bru') {
    const b = cuentaMax();
    const tope = b.tope || Infinity;
    const parte = monto > tope ? tope / monto : 1; // lo que excede el tope no rinde
    const g = mk(b.tna).crece;
    return { tna: b.tna * parte, tnaPlena: b.tna, tope, recortada: parte < 1, crece: (d) => parte * g(d) + 1 - parte };
  }
  return mk({ mp: D.fciMp, arq: D.fciArq, sbs: D.fciSbsAhorro }[id].rendimientos.tnaEstimada);
}

// ------------------------------------------------------------------ escenarios del dólar
export function ritmoReal(dias) {
  const h = D.histCripto;
  if (!h || h.length < 10) return null;
  const u = h.at(-1);
  const t = fecha(u[0]);
  let b = null;
  for (let i = h.length - 1; i >= 0; i--) if (fecha(h[i][0]) <= t - dias * DIA) { b = h[i]; break; }
  return b ? (u[2] / b[2]) ** (MES / ((t - fecha(b[0])) / DIA)) - 1 : null;
}
export const dolar12 = () => { const m = ritmoReal(365); return fin(m) ? (1 + m) ** (365 / MES) - 1 : null; };
function ritmoRem() {
  const f = filasRem(true).filter((r) => r.mediana > 0);
  if (f.length < 2) return null;
  const n = mesDe(fecha(f.at(-1).periodoDesde)) - mesDe(fecha(f[0].periodoDesde));
  return n > 0 ? (f.at(-1).mediana / f[0].mediana) ** (1 / n) - 1 : null;
}
export const ESCENARIOS = {
  rem: ['Expertos', 'según expertos'],
  cero: ['Quieto', 'sin moverse'],
  m1: ['Último mes', 'como el último mes'],
  m3: ['Últ. 3 meses', 'como los últimos 3 meses'],
  m12: ['Último año', 'como el último año'],
  techo: ['Al techo', 'tocando el techo'],
  manual: ['A mano', 'donde lo pusiste'],
};
function caminos(q, t0) {
  const l = {};
  const ritmo = (id, m) => { if (fin(m)) l[id] = (d) => q.ask * (1 + m) ** (d / MES); };
  ritmo('rem', ritmoRem());
  ritmo('cero', 0);
  ritmo('m1', ritmoReal(30));
  ritmo('m3', ritmoReal(90));
  ritmo('m12', ritmoReal(365));
  if (q.mayorista > 0) l.techo = (d) => techo(t0 + d * DIA) * (q.ask / q.mayorista);
  ritmo('manual', P.man / 100);
  return l;
}

// ------------------------------------------------------------------ la carrera
/** `pesos` y `dolar` son cuánto avanza cada uno en el plazo. Pesos ya descuenta el
 *  costo de ir y volver y lo que habrían rendido los USDC: gana el que llega más lejos. */
export function calcular() {
  const t0 = hoy();
  const q = cotizaciones();
  const h = Math.max(1, Math.round(P.h));
  const Q = P.usdc > 0 ? P.usdc : 1000;
  const lugar = lugarDisponible(P.lugar) ? P.lugar : 'mp';
  const t = tasa(lugar, Q * q.bid);
  const gUsdc = (1 + P.yArq / 100) ** (h / 365);
  const gPesos = t.crece(h);
  const pesos = (q.bid * gPesos) / gUsdc / q.ask - 1;
  const esc = {};
  for (const [id, camino] of Object.entries(caminos(q, t0))) {
    const precio = camino(h);
    const dolar = precio / q.ask - 1;
    esc[id] = { id, precio, dolar, conPesos: (Q * q.bid * gPesos) / precio, conUsdc: Q * gUsdc, dif: (1 + pesos) / (1 + dolar) - 1 };
  }
  const sel = esc[P.esc] || esc.m3 || esc.cero;
  return { t0, q, h, Q, lugar, t, gUsdc, gPesos, pesos, esc, sel, ventaja: sel.conPesos - sel.conUsdc, empate: Math.abs(sel.dif) < 0.0005 };
}
export const aMensual = (r, h) => (1 + r) ** (MES / h) - 1;

export function ranking(m) {
  const { Q, q, h, sel } = m;
  const f = [{ id: 'usdc', gana: Q * m.gUsdc - Q }, { id: 'bofa', gana: Q * (1 + P.yBofa / 100) ** (h / 365) - Q }];
  for (const id of ['mp', 'arq', 'bru', 'sbs', 'otra']) {
    if (!lugarDisponible(id) || (id === 'otra' && P.lugar !== 'otra')) continue;
    const t = tasa(id, Q * q.bid);
    f.push({ id, t, gana: (Q * q.bid * t.crece(h)) / sel.precio - Q });
  }
  return f.sort((a, b) => b.gana - a.gana);
}

/** Día en que traer los dólares de BofA a ARQ recupera el costo del envío. */
export function traerBofa() {
  const B = P.bofa > 0 ? P.bofa : 1000;
  const a = Math.log(1 + P.yArq / 100);
  const b = Math.log(1 + P.yBofa / 100);
  const dia = a > b && B > P.fee ? ((Math.log(B / (B - P.fee)) + (P.ach / 365) * a) / (a - b)) * 365 : Infinity;
  const anual = (B - P.fee) * Math.exp(a * (Math.max(0, 365 - P.ach) / 365)) - B * Math.exp(b);
  return { B, dia, anual };
}

// ------------------------------------------------------------------ fondos de Brubank
const SBS_PRINCIPALES = ['sbs-ahorro-pesos-clase-a', 'sbs-pesos-plus-clase-a', 'sbs-gestion-renta-fija-clase-a', 'sbs-renta-pesos-clase-a', 'sbs-balanceado-clase-a', 'sbs-acciones-argentina-clase-a', 'sbs-liquidez-usd-clase-a', 'sbs-renta-dolar-argentina-clase-a'];
const picante = (tipo) => (/variable/i.test(tipo) ? 3 : /mixta|total|infra|pyme|asg/i.test(tipo) ? 2 : /fija/i.test(tipo) ? 1 : 0);
export function fondos() {
  const d12 = dolar12();
  return (D.fciSbs || []).map((f) => {
    const usd = /d[oó]lar/i.test(f.moneda || '');
    const r = f.rendimientos?.doceMeses;
    const contra = !fin(r) ? null : usd ? r / 100 : fin(d12) ? (1 + r / 100) / (1 + d12) - 1 : null;
    return {
      slug: f.slug, usd, contra, picante: picante(f.tipoRenta || ''), horas: (f.plazoLiquidacionDias || 0) * 24,
      nombre: f.nombre.replace(/ - Clase [A-Z]$/i, '').replace(/^SBS /, '').replace('Gestion', 'Gestión'),
      principal: SBS_PRINCIPALES.indexOf(f.slug),
    };
  }).filter((f) => fin(f.contra));
}

// ------------------------------------------------------------------ el changuito
export function changuito(m, periodo) {
  const d12 = dolar12();
  if (periodo === 'pasado') {
    const inf = (D.inflacion || []).slice(-12);
    if (inf.length < 12 || !fin(d12)) return null;
    const precios = inf.reduce((f, r) => f * (1 + r.valor / 100), 1);
    const id = { arq: 'arq', sbs: 'sbs' }[m.lugar] || 'mp';
    const r12 = { mp: D.fciMp, arq: D.fciArq, sbs: D.fciSbsAhorro }[id].rendimientos.doceMeses;
    return { precios: precios - 1, lugar: id, pesos: (1 + r12 / 100) / precios - 1, usdc: ((1 + d12) * (1 + P.yArq / 100)) / precios - 1 };
  }
  const precios = preciosAR(m.t0, m.h);
  return { precios: precios - 1, lugar: m.lugar, pesos: m.gPesos / precios - 1, usdc: (m.gUsdc * m.sel.precio) / m.q.ask / precios - 1 };
}
export function inflaciones() {
  const u = (D.inflacion || []).at(-1);
  return { mes: u ? u.valor / 100 : null, fecha: u?.fecha, eeuu: fin(D.usCpi?.yoy) ? D.usCpi.yoy / 100 : null };
}

// ------------------------------------------------------------------ historia
/** Una carrera por semana del último año, con el plazo elegido (entre 7 y 180 días). */
export function semanas() {
  const H = Math.min(180, Math.max(7, Math.round(P.h)));
  const cr = D.histCripto;
  const mp = D.histMp;
  if (!cr?.length || !mp?.length) return null;
  const crT = cr.map((r) => [fecha(r[0]), r[1], r[2]]);
  const mpT = mp.map((r) => [fecha(r[0]), r[1]]).sort((a, b) => a[0] - b[0]);
  const en = (arr, t) => {
    let lo = 0, hi = arr.length - 1, r = -1;
    while (lo <= hi) { const k = (lo + hi) >> 1; if (arr[k][0] <= t) { r = k; lo = k + 1; } else hi = k - 1; }
    return r >= 0 ? arr[r] : null;
  };
  const fin_ = Math.min(crT.at(-1)[0], mpT.at(-1)[0]);
  const g = (1 + P.yArq / 100) ** (H / 365);
  const out = [];
  for (let i = 51; i >= 0; i--) {
    const s = fin_ - (H + i * 7) * DIA;
    const e = s + H * DIA;
    const v0 = en(mpT, s), v1 = en(mpT, e), c0 = en(crT, s), c1 = en(crT, e);
    if (!v0 || !v1 || !c0 || !c1 || s - c0[0] > 5 * DIA) continue;
    out.push({ s, e, r: ((v1[1] / v0[1]) * (c0[1] / c1[2])) / g - 1 });
  }
  return { H, lista: out };
}

/** Serie diaria para el gráfico del techo. */
export function serieTecho(m) {
  const cr = new Map((D.histCripto || []).map((r) => [r[0], r[2]]));
  const my = new Map((D.histMayorista || []).map((r) => [r[0], r[2]]));
  const hasta = m.t0 + Math.max(30, Math.min(m.h, 180)) * DIA;
  const out = [];
  for (let t = Math.max(Date.UTC(2026, 0, 1), m.t0 - 365 * DIA); t <= hasta; t += DIA) {
    const k = new Date(t).toISOString().slice(0, 10);
    const esHoy = t === m.t0;
    out.push({
      t, techo: techo(t), futuro: t > m.t0,
      usdc: t > m.t0 ? null : esHoy ? m.q.vivoAsk : cr.get(k) ?? null,
      may: t > m.t0 ? null : esHoy ? m.q.mayorista ?? null : my.get(k) ?? null,
    });
  }
  return out;
}
