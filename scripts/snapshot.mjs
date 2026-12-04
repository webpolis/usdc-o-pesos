// Descarga un "snapshot" de todas las fuentes y lo guarda como JSON.
// Corre en GitHub Actions cada 2 horas. El sitio lo usa como respaldo
// cuando una API no responde desde el navegador, y para las series históricas
// (que son pesadas para bajar en cada visita).
//
// Uso: node scripts/snapshot.mjs <ruta-salida.json>

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const OUT = process.argv[2] || '_site/data/snapshot.json';
const PAGES_ORIGIN = 'https://webpolis.github.io';
const PREV_URL = `${PAGES_ORIGIN}/usdc-o-pesos/data/snapshot.json`;
const AD = 'https://api.argentinadatos.com/v1';
const HIST_DAYS = 800;

const snap = { generatedAt: new Date().toISOString(), sources: {}, cors: {} };

async function get(url, { timeout = 25000, text = false, cors = false, accept = null } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const headers = { 'User-Agent': 'usdc-o-pesos/1.0 (+https://github.com/webpolis/usdc-o-pesos)' };
    if (accept) headers.Accept = accept;
    if (cors) headers.Origin = PAGES_ORIGIN;
    const r = await fetch(url, { signal: ctl.signal, headers });
    if (cors) snap.cors[url] = r.headers.get('access-control-allow-origin');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return text ? await r.text() : await r.json();
  } finally {
    clearTimeout(t);
  }
}

let prev = null;
async function source(key, fn) {
  try {
    snap[key] = await fn();
    snap.sources[key] = { ok: true, at: new Date().toISOString() };
  } catch (e) {
    const p = prev && prev[key];
    if (p !== undefined && p !== null) {
      snap[key] = p;
      snap.sources[key] = { ok: false, error: String(e.message || e), reused: prev.sources?.[key]?.at || prev.generatedAt };
    } else {
      snap[key] = null;
      snap.sources[key] = { ok: false, error: String(e.message || e) };
    }
    console.warn(`[${key}]`, e.message || e);
  }
}

const tail = (arr, n) => (Array.isArray(arr) ? arr.slice(-n) : []);
const slugify = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Brubank Cuenta Max: no hay API pública; se lee la tabla de comparatasas.ar.
async function brubankCuentaMax() {
  const clean = (t) => t.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const parse = (txt) => {
    const out = [];
    const re = /Brubank\s+Cuenta\s+Max(\s*\(cartera seleccionada\))?/g;
    let m;
    while ((m = re.exec(txt))) {
      const win = txt.slice(m.index, m.index + 600);
      const tna = win.match(/(\d{1,2}[.,]\d{1,2})\s?%/);
      if (!tna) continue;
      const t1 = win.match(/hasta \$\s?([\d.]{5,})/i);
      const t2 = win.match(/L[ií]mite:?\s*\$\s?(\d+(?:[.,]\d+)?)\s?M\b/i);
      const tope = t1 ? +t1[1].replace(/\./g, '') : t2 ? parseFloat(t2[1].replace(',', '.')) * 1e6 : null;
      const vig = win.match(/(\d{2}\/\d{2}\/\d{4})/);
      const item = { nombre: m[0].replace(/\s+/g, ' ').trim(), seleccionada: !!m[1], tna: parseFloat(tna[1].replace(',', '.')), tope, vigencia: vig ? vig[1] : null };
      if (!out.some((o) => o.seleccionada === item.seleccionada)) out.push(item);
    }
    return out;
  };
  let out = [];
  try { out = parse(clean(await get('https://comparatasas.ar/', { text: true, accept: 'text/markdown', timeout: 30000 }))); } catch { /* sigue */ }
  if (!out.length) out = parse(clean(await get('https://comparatasas.ar/', { text: true, accept: 'text/html', timeout: 30000 })));
  if (!out.length) throw new Error('no encontré Brubank Cuenta Max en comparatasas.ar');
  return out;
}

function pickFondo(f) {
  return {
    nombre: f.nombre,
    fecha: f.fecha,
    administradora: f.administradora,
    patrimonio: f.patrimonio,
    rendimientos: f.rendimientos,
  };
}

// --- US CPI (CPI-U, sin desestacionalizar) -------------------------------
function cpiFromPairs(pairs) {
  // pairs: [[ 'YYYY-MM', value ]...]
  const map = new Map(pairs.filter(([, v]) => Number.isFinite(v)).map(([k, v]) => [k, v]));
  const keys = [...map.keys()].sort();
  const back12 = (ym) => {
    const [y, m] = ym.split('-').map(Number);
    return `${y - 1}-${String(m).padStart(2, '0')}`;
  };
  for (let i = keys.length - 1; i >= 0; i--) {
    const k = keys[i];
    const b = back12(k);
    if (map.has(b)) {
      return {
        periodo: k,
        yoy: (map.get(k) / map.get(b) - 1) * 100,
        ultimoIndice: keys[keys.length - 1],
        series: keys.slice(-26).map((x) => [x, map.get(x)]),
      };
    }
  }
  throw new Error('sin pares de 12 meses');
}

async function usCpi() {
  try {
    const j = await get('https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0');
    const data = j?.Results?.series?.[0]?.data || [];
    const pairs = data
      .filter((d) => /^M(0[1-9]|1[0-2])$/.test(d.period))
      .map((d) => [`${d.year}-${d.period.slice(1)}`, parseFloat(d.value)]);
    return { ...cpiFromPairs(pairs), fuente: 'BLS' };
  } catch (e) {
    console.warn('[usCpi] BLS falló, pruebo FRED:', e.message);
    const csv = await get('https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCNS', { text: true });
    const pairs = csv
      .trim()
      .split('\n')
      .slice(1)
      .map((l) => l.split(','))
      .map(([d, v]) => [d.slice(0, 7), parseFloat(v)]);
    return { ...cpiFromPairs(pairs), fuente: 'FRED' };
  }
}

async function main() {
  try {
    prev = await get(PREV_URL, { timeout: 15000 });
  } catch {
    prev = null;
  }

  await Promise.all([
    source('usdc', () => get('https://criptoya.com/api/usdc/ars/1', { cors: true })),
    source('dolares', () => get('https://dolarapi.com/v1/dolares', { cors: true })),
    source('fciMp', async () => pickFondo(await get(`${AD}/finanzas/fci/fondos/mercado-fondo-clase-a`, { cors: true }))),
    source('fciArq', async () => pickFondo(await get(`${AD}/finanzas/fci/fondos/megaqm-pesos-clase-a`))),
    source('inflacion', async () => tail(await get(`${AD}/finanzas/indices/inflacion`, { cors: true }), 36)),
    source('rem', async () => {
      const rows = await get(`${AD}/finanzas/rem/ultimo`);
      return rows
        .filter((r) => r.muestra === 'todos' && /^(Precios minoristas \(IPC nivel general|Tipo de cambio nominal)/.test(r.indicador))
        .map(({ informe, fecha, indicador, periodo, periodoTipo, periodoDesde, periodoHasta, referencia, unidad, mediana, promedio }) => ({
          informe, fecha, indicador, periodo, periodoTipo, periodoDesde, periodoHasta, referencia, unidad, mediana, promedio,
        }));
    }),
    source('cuentasUsd', () => get(`${AD}/finanzas/cuentas-remuneradas-usd`)),
    source('histCripto', async () =>
      tail(await get(`${AD}/cotizaciones/dolares/cripto`), HIST_DAYS).map((d) => [d.fecha, d.compra, d.venta])),
    source('histMayorista', async () =>
      tail(await get(`${AD}/cotizaciones/dolares/mayorista`), HIST_DAYS).map((d) => [d.fecha, d.compra, d.venta])),
    source('histMp', async () => {
      const j = await get(`${AD}/finanzas/fci/fondos/mercado-fondo-clase-a/historico`);
      return tail(j.historico, HIST_DAYS).map((d) => [d.fecha, d.valorCuotaparte]);
    }),
    source('usCpi', usCpi),
    source('brubank', brubankCuentaMax),
    source('fciSbs', async () => {
      // Fondos de SBS Asset Management: los que ofrece Brubank (Brubank es el agente colocador).
      const j = await get(`${AD}/finanzas/fci/fondos`, { timeout: 90000 });
      const arr = Array.isArray(j) ? j : j.fondos || [];
      const cutoff = Date.now() - 15 * 864e5;
      return arr
        .filter((f) => /SBS/i.test(f.administradora || '') && /Clase A$/i.test(f.nombre || '') && f.fecha && Date.parse(f.fecha) > cutoff)
        .filter((f) => f.rendimientos && (f.rendimientos.unMes || f.rendimientos.doceMeses))
        .map((f) => ({
          slug: slugify(f.nombre), ...pickFondo(f), tipoRenta: f.tipoRenta, moneda: f.moneda, horizonte: f.horizonte,
          plazoLiquidacionDias: f.plazoLiquidacionDias,
        }))
        .sort((a, b) => b.patrimonio - a.patrimonio);
    }),
  ]);

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(snap));

  const ok = Object.entries(snap.sources).map(([k, v]) => `${v.ok ? 'OK ' : 'ERR'} ${k}${v.error ? ' — ' + v.error : ''}`);
  console.log(ok.join('\n'));
  console.log('CORS:', JSON.stringify(snap.cors, null, 2));
  const h = (a) => (Array.isArray(a) && a.length ? `${a.length} filas, ${a[0][0]} → ${a[a.length - 1][0]}` : 'vacío');
  console.log('Resumen:', JSON.stringify({
    arq: snap.usdc?.dolarapp,
    mpTna: snap.fciMp?.rendimientos?.tnaEstimada,
    arqPesosTna: snap.fciArq?.rendimientos?.tnaEstimada,
    inflacion: tail(snap.inflacion, 2),
    usCpi: snap.usCpi && { periodo: snap.usCpi.periodo, yoy: snap.usCpi.yoy, fuente: snap.usCpi.fuente },
    remFilas: snap.rem?.length,
    histCripto: h(snap.histCripto),
    histMayorista: h(snap.histMayorista),
    histMp: h(snap.histMp),
    brubank: snap.brubank,
    sbs: (snap.fciSbs || []).map((f) => `${f.slug} | ${f.tipoRenta} | ${f.moneda} | T+${f.plazoLiquidacionDias} | 30d ${f.rendimientos?.unMes} | 12m ${f.rendimientos?.doceMeses} | tna ${f.rendimientos?.tnaEstimada}`),
  }, null, 1));
  if (process.env.SNAPSHOT_DUMP) console.log('SNAPSHOT_JSON ' + JSON.stringify(snap));
}

main().catch((e) => {
  // Nunca romper el deploy por un problema de datos.
  console.error(e);
  process.exitCode = 0;
});
