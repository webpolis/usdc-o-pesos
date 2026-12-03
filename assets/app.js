/* ¿USDC o pesos? — lógica del dashboard.
 * Todo corre en el navegador. Las cotizaciones y tasas se piden en vivo a las APIs
 * públicas (todas permiten CORS). Si alguna falla, se usa el snapshot que genera
 * GitHub Actions cada 2 horas (data/snapshot.json) y, en último caso, valores de
 * referencia del 3/12/2026.
 */
'use strict';
(() => {
  // ---------------------------------------------------------------- constantes
  const AD = 'https://api.argentinadatos.com/v1';
  const URLS = {
    usdc: 'https://criptoya.com/api/usdc/ars/1',
    dolares: 'https://dolarapi.com/v1/dolares',
    fciMp: `${AD}/finanzas/fci/fondos/mercado-fondo-clase-a`,
    fciArq: `${AD}/finanzas/fci/fondos/megaqm-pesos-clase-a`,
    inflacion: `${AD}/finanzas/indices/inflacion`,
    rem: `${AD}/finanzas/rem/ultimo`,
    cuentasUsd: `${AD}/finanzas/cuentas-remuneradas-usd`,
    histCripto: `${AD}/cotizaciones/dolares/cripto`,
    histMayorista: `${AD}/cotizaciones/dolares/mayorista`,
    histMp: `${AD}/finanzas/fci/fondos/mercado-fondo-clase-a/historico`,
  };
  const SOURCE_INFO = {
    usdc: ['USDC/ARS en ARQ y otros exchanges', 'CriptoYa', 'https://criptoya.com/'],
    dolares: ['Dólar oficial, MEP, CCL, mayorista, cripto', 'DolarApi', 'https://dolarapi.com/'],
    fciMp: ['Rendimiento Mercado Pago (Mercado Fondo clase A)', 'ArgentinaDatos / CNV', 'https://argentinadatos.com/'],
    fciArq: ['Rendimiento ARQ Pesos (MegaQM Pesos clase A)', 'ArgentinaDatos / CNV', 'https://argentinadatos.com/'],
    inflacion: ['Inflación mensual', 'INDEC vía ArgentinaDatos', 'https://argentinadatos.com/'],
    rem: ['Expectativas de inflación y tipo de cambio (REM)', 'BCRA vía ArgentinaDatos', 'https://www.bcra.gob.ar/relevamiento-de-expectativas-de-mercado-rem/'],
    cuentasUsd: ['Cuentas remuneradas en USD (bancos AR)', 'ArgentinaDatos', 'https://argentinadatos.com/'],
    usCpi: ['Inflación EE.UU. (CPI-U)', 'BLS (vía snapshot)', 'https://www.bls.gov/cpi/'],
    histCripto: ['Histórico dólar cripto', 'ArgentinaDatos', 'https://argentinadatos.com/'],
    histMayorista: ['Histórico dólar mayorista', 'ArgentinaDatos', 'https://argentinadatos.com/'],
    histMp: ['Histórico cuotaparte Mercado Fondo', 'ArgentinaDatos / CNV', 'https://argentinadatos.com/'],
  };
  // Valores de referencia (3/12/2026) por si no carga nada.
  const REF = {
    usdc: { dolarapp: { ask: 1745.06, totalAsk: 1745.06, bid: 1738.76, totalBid: 1738.76 } },
    dolares: [
      { casa: 'oficial', nombre: 'Oficial', compra: 1590, venta: 1640 },
      { casa: 'blue', nombre: 'Blue', compra: 1650, venta: 1670 },
      { casa: 'bolsa', nombre: 'Bolsa', compra: 1651.7, venta: 1659.5 },
      { casa: 'contadoconliqui', nombre: 'Contado con liquidación', compra: 1747.4, venta: 1750.7 },
      { casa: 'mayorista', nombre: 'Mayorista', compra: 1606, venta: 1615 },
      { casa: 'cripto', nombre: 'Cripto', compra: 1741.28, venta: 1753.16 },
    ],
    fciMp: { nombre: 'Mercado Fondo - Clase A', fecha: '2026-12-02', rendimientos: { tnaEstimada: 18.7401, unMes: 1.5734, doceMeses: 22.2445 } },
    fciArq: { nombre: 'MEGAQM Pesos - Clase A', fecha: '2026-12-02', rendimientos: { tnaEstimada: 18.9591, unMes: 1.5617, doceMeses: 22.2273 } },
    inflacion: [
      ['2025-11-30', 2.5], ['2025-12-31', 2.8], ['2026-01-31', 2.9], ['2026-02-28', 2.9], ['2026-03-31', 3.4], ['2026-04-30', 2.6],
      ['2026-05-31', 2.1], ['2026-06-30', 1.9], ['2026-07-31', 2.1], ['2026-08-31', 1.7], ['2026-09-30', 1.9], ['2026-10-31', 2.2],
    ].map(([fecha, valor]) => ({ fecha, valor })),
    usCpi: { periodo: '2026-09', yoy: 3.7, fuente: 'BLS (referencia)' },
  };
  // Techo de la banda cambiaria publicado por el BCRA para el 31/12/2026.
  const BANDA = { idx: 2026 * 12 + 11, fin: 2032.88, desde: 2026 * 12 + 0 };
  const BY_SNAPSHOT = new Set(['usCpi', 'histCripto', 'histMayorista', 'histMp']);
  const MONTH = 30.4375;
  const DAY = 864e5;
  const STORE_KEY = 'usdc-o-pesos:v1';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const EX_NAMES = { dolarapp: 'ARQ (ex DolarApp)', ripioexchange: 'Ripio Exchange', satoshitango: 'SatoshiTango', cryptomkt: 'CryptoMKT', letsbit: 'Letsbit', fiwind: 'Fiwind', lemoncash: 'Lemon', okexp2p: 'OKX P2P', vitawallet: 'Vita Wallet', belo: 'Belo', tiendacrypto: 'TiendaCrypto', vibrant: 'Vibrant', airtm: 'Airtm', bybitp2p: 'Bybit P2P', kucoinp2p: 'KuCoin P2P', bitgetp2p: 'Bitget P2P', bybit: 'Bybit', binance: 'Binance', bitsoalpha: 'Bitso', cocoscrypto: 'Cocos Crypto', takenos: 'Takenos', wallbit: 'Wallbit', mexcp2p: 'MEXC P2P', p2pme: 'P2P.me', peanut: 'Peanut', nexo: 'Nexo', ripio: 'Ripio' };

  // ---------------------------------------------------------------- estado
  const D = {};   // datos por fuente
  const ST = {};  // estado por fuente: {kind: live|snap|ref|err, at}
  let snapshotAt = null;
  const charts = {};

  // ---------------------------------------------------------------- utilidades
  const $ = (s) => document.querySelector(s);
  const nfCache = {};
  const nf = (d) => (nfCache[d] ||= new Intl.NumberFormat('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const fin = Number.isFinite;
  const ars = (v, d = 2) => (fin(v) ? '$' + nf(d).format(v) : '—');
  const usd = (v) => (fin(v) ? 'US$ ' + nf(2).format(v) : '—');
  const usdc = (v) => (fin(v) ? nf(2).format(v) + ' USDC' : '—');
  const pct = (v, d = 2) => (fin(v) ? nf(d).format(v * 100) + '%' : '—');
  const spct = (v, d = 2) => (fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(d).format(Math.abs(v * 100)) + '%' : '—');
  const snum = (v, d = 2) => (fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(d).format(Math.abs(v)) : '—');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cls = (v, eps = 0) => (v > eps ? 'up' : v < -eps ? 'down' : '');

  const parseDate = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const todayUTC = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  const ymOf = (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  const dim = (idx) => new Date(Date.UTC(Math.floor(idx / 12), (idx % 12) + 1, 0)).getUTCDate();
  const monthLabel = (idx) => `${MESES[idx % 12]}-${String(Math.floor(idx / 12)).slice(2)}`;
  const dLabel = (t, year = true) => { const d = new Date(t); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}${year ? '/' + String(d.getUTCFullYear()).slice(2) : ''}`; };
  const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
  const hhmm = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const ago = (t) => {
    const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
    if (m < 1) return 'recién';
    if (m < 60) return `hace ${m} min`;
    const h = Math.round(m / 60);
    if (h < 48) return `hace ${h} h`;
    return `hace ${Math.round(h / 24)} días`;
  };
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  async function getJSON(url, timeout = 10000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  }

  // ---------------------------------------------------------------- normalización
  const NORM = {
    rem: (rows) => (rows || []).filter((r) => r.muestra === undefined || r.muestra === 'todos')
      .filter((r) => /^(Precios minoristas \(IPC nivel general|Tipo de cambio nominal)/.test(r.indicador)),
    inflacion: (rows) => (rows || []).slice(-36),
    histCripto: (rows) => (rows || []).map((d) => (Array.isArray(d) ? d : [d.fecha, d.compra, d.venta])),
    histMayorista: (rows) => (rows || []).map((d) => (Array.isArray(d) ? d : [d.fecha, d.compra, d.venta])),
    histMp: (j) => (Array.isArray(j) ? j : (j?.historico || []).map((d) => [d.fecha, d.valorCuotaparte])),
  };
  function setData(key, val, kind, at) {
    if (val === null || val === undefined) return false;
    const v = NORM[key] ? NORM[key](val) : val;
    if (Array.isArray(v) && !v.length) return false;
    D[key] = v;
    ST[key] = { kind, at: at || new Date().toISOString() };
    memo.clear();
    return true;
  }

  // ---------------------------------------------------------------- carga
  async function loadSnapshot() {
    try {
      const s = await getJSON('data/snapshot.json?t=' + Date.now(), 12000);
      snapshotAt = s.generatedAt;
      for (const key of Object.keys(SOURCE_INFO)) {
        if (s[key]) setData(key, s[key], 'snap', s.sources?.[key]?.at || s.sources?.[key]?.reused || s.generatedAt);
      }
      return true;
    } catch (e) {
      console.info('Sin snapshot:', e.message);
      return false;
    }
  }

  async function loadLive(keys) {
    await Promise.allSettled(keys.map(async (key) => {
      try {
        setData(key, await getJSON(URLS[key], key.startsWith('hist') ? 25000 : 10000), 'live');
      } catch (e) {
        console.warn('Fuente', key, e.message);
        if (!ST[key]) ST[key] = { kind: 'err', at: new Date().toISOString(), error: e.message };
      }
    }));
  }

  // ---------------------------------------------------------------- inputs
  const INPUTS = ['amtUsdc', 'amtBofa', 'horizon', 'pesoSrc', 'pesoTnaManual', 'scenario', 'depManual', 'yArq', 'yBofa', 'achFee', 'achDays', 'bidManual', 'askManual'];
  function restoreInputs() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      for (const id of INPUTS) if (s[id] !== undefined && $('#' + id)) $('#' + id).value = s[id];
    } catch { /* storage no disponible */ }
  }
  function saveInputs() {
    try {
      const s = {};
      for (const id of INPUTS) s[id] = $('#' + id).value;
      localStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch { /* storage no disponible */ }
  }
  const num = (id, def = 0) => { const v = parseFloat($('#' + id).value); return fin(v) ? v : def; };
  const optNum = (id) => { const v = parseFloat($('#' + id).value); return fin(v) && v > 0 ? v : null; };

  // ---------------------------------------------------------------- modelo
  const memo = new Map();
  const memoize = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k); };

  function quotes() {
    const dol = {};
    for (const r of D.dolares || []) dol[r.casa] = r;
    const arqRaw = D.usdc?.dolarapp;
    let bid = arqRaw?.totalBid || arqRaw?.bid;
    let ask = arqRaw?.totalAsk || arqRaw?.ask;
    let arqSource = 'ARQ';
    if (!(bid > 0 && ask > 0) && dol.cripto) { bid = dol.cripto.compra; ask = dol.cripto.venta; arqSource = 'dólar cripto promedio'; }
    const mBid = optNum('bidManual');
    const mAsk = optNum('askManual');
    return {
      bid: mBid || bid, ask: mAsk || ask, liveBid: bid, liveAsk: ask, manual: !!(mBid || mAsk), arqSource,
      mayorista: dol.mayorista?.venta, dol,
    };
  }

  function remRows(kind, tipo = 'mensual') {
    const re = kind === 'tc' ? /^Tipo de cambio nominal/ : /^Precios minoristas \(IPC nivel general/;
    return (D.rem || []).filter((r) => re.test(r.indicador) && r.periodoTipo === tipo)
      .sort((a, b) => String(a.periodoDesde).localeCompare(String(b.periodoDesde)));
  }

  function inflMaps() {
    return memoize('infl', () => {
      const indec = new Map();
      for (const r of D.inflacion || []) indec.set(ymOf(parseDate(r.fecha)), r.valor);
      const rem = new Map();
      for (const r of remRows('ipc')) if (r.periodoDesde) rem.set(ymOf(parseDate(r.periodoDesde)), r.mediana);
      const ik = [...indec.keys()].sort((a, b) => a - b);
      const lastIdx = ik.at(-1);
      return { indec, rem, lastIdx, lastVal: indec.get(lastIdx) ?? 2 };
    });
  }
  function ipcMonth(idx) {
    const { indec, rem, lastIdx, lastVal } = inflMaps();
    if (indec.has(idx)) return indec.get(idx);
    if (rem.has(idx)) return rem.get(idx);
    if (idx > lastIdx) {
      const later = [...rem.keys()].filter((k) => k <= idx).sort((a, b) => a - b);
      return later.length ? rem.get(later.at(-1)) : lastVal;
    }
    return null;
  }
  function inflFactorAR(t0, days) {
    let f = 1;
    let t = t0;
    const end = t0 + days * DAY;
    while (t < end) {
      const idx = ymOf(t);
      const monthEnd = Date.UTC(Math.floor(idx / 12), (idx % 12) + 1, 1);
      const seg = Math.min(end, monthEnd) - t;
      const r = (ipcMonth(idx) ?? inflMaps().lastVal) / 100;
      f *= (1 + r) ** (seg / DAY / dim(idx));
      t += seg;
    }
    return f;
  }
  function usInfl() {
    const c = D.usCpi || REF.usCpi;
    return c.yoy / 100;
  }

  // Techo de la banda: se ajusta cada mes por la inflación de 2 meses antes.
  const bandG = (idx) => { const v = ipcMonth(idx - 2); return (v ?? 2) / 100; };
  function ceilEnd(idx) {
    return memoize('ceil' + idx, () => {
      let v = BANDA.fin;
      let cur = BANDA.idx;
      while (cur < idx) { cur++; v *= 1 + bandG(cur); }
      while (cur > idx) { v /= 1 + bandG(cur); cur--; }
      return v;
    });
  }
  function ceilAt(t) {
    const idx = ymOf(t);
    if (idx < BANDA.desde) return null;
    return ceilEnd(idx - 1) * (1 + bandG(idx)) ** (new Date(t).getUTCDate() / dim(idx));
  }

  function pesoRate(src) {
    const mk = (tna, label, extra = {}) => ({
      label, tna, growth: (d) => (1 + tna / 36500) ** d, tea: (1 + tna / 36500) ** 365 - 1, ...extra,
    });
    const mp = D.fciMp?.rendimientos || REF.fciMp.rendimientos;
    const aq = D.fciArq?.rendimientos || REF.fciArq.rendimientos;
    switch (src) {
      case 'mp30': {
        const m = mp.unMes / 100;
        const tna = ((1 + m) ** (1 / 30) - 1) * 36500;
        return { label: 'Mercado Pago', tna, growth: (d) => (1 + m) ** (d / 30), tea: (1 + m) ** (365 / 30) - 1, short: 'MP' };
      }
      case 'arq7': return mk(aq.tnaEstimada, 'ARQ Pesos', { short: 'ARQ Pesos' });
      case 'manual': return mk(num('pesoTnaManual', 20), 'tu tasa en pesos', { short: 'tu tasa' });
      default: return mk(mp.tnaEstimada, 'Mercado Pago', { short: 'MP' });
    }
  }

  function realizedMonthly(days) {
    const h = D.histCripto;
    if (!h || h.length < 10) return null;
    const last = h.at(-1);
    const tLast = parseDate(last[0]);
    const target = tLast - days * DAY;
    let base = null;
    for (let i = h.length - 1; i >= 0; i--) if (parseDate(h[i][0]) <= target) { base = h[i]; break; }
    if (!base) return null;
    const span = (tLast - parseDate(base[0])) / DAY;
    return (last[2] / base[2]) ** (MONTH / span) - 1;
  }
  function remMonthly() {
    const rows = remRows('tc').filter((r) => r.periodoDesde && r.mediana > 0);
    if (rows.length < 2) return null;
    const a = rows[0];
    const b = rows.at(-1);
    const months = ymOf(parseDate(b.periodoDesde)) - ymOf(parseDate(a.periodoDesde));
    return months > 0 ? (b.mediana / a.mediana) ** (1 / months) - 1 : null;
  }

  function scenarios(q, t0) {
    const list = [];
    const byRate = (id, name, desc, m) => { if (fin(m)) list.push({ id, name, desc, m, path: (d) => q.ask * (1 + m) ** (d / MONTH) }); };
    const remInf = (D.rem || [])[0];
    byRate('rem', 'REM (mercado)', `Expectativa de analistas (BCRA)${remInf ? ' · ' + remInf.informe : ''}`, remMonthly());
    byRate('m1', 'Ritmo último mes', 'Suba de los últimos 30 días', realizedMonthly(30));
    byRate('m3', 'Ritmo 3 meses', 'Promedio de los últimos 90 días', realizedMonthly(90));
    byRate('m12', 'Ritmo 12 meses', 'Promedio del último año', realizedMonthly(365));
    if (q.mayorista > 0 && ceilAt(t0)) {
      const prem = q.ask / q.mayorista;
      list.push({
        id: 'techo', name: 'Techo de la banda', desc: 'El mayorista toca el techo (peor caso con bandas)',
        path: (d) => ceilAt(t0 + d * DAY) * prem,
      });
    }
    byRate('cero', 'Dólar quieto', 'Sin suba', 0);
    byRate('manual', 'Tu estimación', 'El % mensual que cargaste', num('depManual', 2) / 100);
    return list;
  }

  function compute() {
    const t0 = todayUTC();
    const q = quotes();
    const h = Math.max(1, Math.round(num('horizon', 30)));
    const Q = num('amtUsdc', 0);
    const Qc = Q > 0 ? Q : 1000;
    const yArq = num('yArq', 0) / 100;
    const yB = num('yBofa', 0) / 100;
    const peso = pesoRate($('#pesoSrc').value);
    const Gp = peso.growth(h);
    const Gu = (1 + yArq) ** (h / 365);
    const Astar = (q.bid * Gp) / Gu;
    const be = Astar / q.ask - 1;
    const beM = (1 + be) ** (MONTH / h) - 1;
    const scn = scenarios(q, t0).map((s) => {
      const Ah = s.path(h);
      const dep = Ah / q.ask - 1;
      const Up = (Qc * q.bid * Gp) / Ah;
      const Uu = Qc * Gu;
      const tnaNeed = ((Ah * Gu) / q.bid) ** (1 / h) * 36500 - 36500;
      return { ...s, Ah, dep, depM: (1 + dep) ** (MONTH / h) - 1, Up, Uu, diff: Up / Uu - 1, tnaNeed };
    });
    let selId = $('#scenario').value;
    let sel = scn.find((s) => s.id === selId) || scn.find((s) => s.id === 'm3') || scn[0];
    return { t0, q, h, Q, Qc, yArq, yB, peso, Gp, Gu, Astar, be, beM, scn, sel };
  }

  // ---------------------------------------------------------------- render: veredicto
  function renderHero(m) {
    const { sel, h, Qc, Q, peso, q } = m;
    const hero = $('#hero');
    hero.classList.remove('v-pesos', 'v-usd', 'v-tie');
    if (!sel || !(q.bid > 0)) { $('#heroTitle').textContent = 'Faltan datos para calcular'; return; }
    const tie = Math.abs(sel.diff) < 0.001;
    let title;
    if (tie) { title = 'Da prácticamente lo mismo'; hero.classList.add('v-tie'); }
    else if (sel.diff > 0) { title = `Conviene pasar a pesos (${peso.label})`; hero.classList.add('v-pesos'); }
    else { title = 'Conviene quedarte en USDC'; hero.classList.add('v-usd'); }
    $('#heroEyebrow').textContent = `Veredicto a ${h} días · escenario: ${sel.name}`;
    $('#heroTitle').textContent = title;
    const qtxt = Q > 0 ? `tus ${nf(2).format(Q)} USDC` : '1.000 USDC';
    $('#heroBody').innerHTML =
      `Si el dólar sube <b>${pct(sel.depM)} por mes</b> (${spct(sel.dep)} en ${h} días), ${qtxt} terminan en ` +
      `<b>${usdc(sel.Up)}</b> pasando a pesos y en <b>${usdc(sel.Uu)}</b> quedándote en USDC: ` +
      `<span class="${cls(sel.diff)}">${spct(sel.diff)} (${snum(sel.Up - sel.Uu)} USDC)</span> a favor de ${sel.diff >= 0 ? 'los pesos' : 'los USDC'}.`;
    $('#heroRule').innerHTML =
      `<b>La regla:</b> pasar a pesos le gana a los USDC mientras el dólar suba <b>menos de ${pct(m.beM)} por mes</b>. ` +
      `En ${h} días eso es un USDC de hasta <b>${ars(m.Astar)}</b> (hoy ${ars(q.ask)}, ${spct(m.be)}). ` +
      `Con el escenario elegido, la tasa en pesos debería ser de al menos <b>${pct(sel.tnaNeed / 100, 1)} TNA</b>; ${esc(peso.label)} paga <b>${pct(peso.tna / 100, 1)}</b>.`;
    const favor = m.scn.filter((s) => s.id !== 'manual' && s.diff > 0).length;
    const total = m.scn.filter((s) => s.id !== 'manual').length;
    const ceil = ceilAt(m.t0);
    const chips = [
      `<span class="chip"><span class="sw" style="background:var(--pos)"></span>${favor} de ${total} escenarios favorecen pesos</span>`,
      `<span class="chip">Costo de ida y vuelta: ${pct(1 - q.bid / q.ask)}</span>`,
    ];
    if (ceil && q.mayorista) chips.push(`<span class="chip">Mayorista a ${pct(ceil / q.mayorista - 1, 1)} del techo de la banda</span>`);
    if (q.manual) chips.push('<span class="chip">Usando precios manuales</span>');
    $('#heroFoot').innerHTML = chips.join('');
  }

  function renderScenarios(m) {
    $('#scnH').textContent = `· ${m.h} días`;
    $('#scnTable thead').innerHTML = `<tr><th>Escenario</th><th class="r">Dólar en ${m.h} d</th><th class="r">Pesos vs USDC</th></tr>`;
    $('#scnLead').textContent = `Partiendo de ${m.Q > 0 ? nf(2).format(m.Q) : '1.000'} USDC: cuántos USDC tenés al final pasando a pesos vs quedándote. Vendés a ${ars(m.q.bid)} y recomprás al precio proyectado. Tasa en pesos: ${m.peso.label} ${pct(m.peso.tna / 100, 1)} TNA. USDC: ${pct(m.yArq, 2)} anual.`;
    const rows = m.scn.map((s) => `
      <tr class="${s.id === m.sel.id ? 'sel' : ''}">
        <td>${esc(s.name)}<span class="desc">${esc(s.desc)}</span></td>
        <td class="r">${spct(s.dep)}<span class="desc">${pct(s.depM)}/mes</span><span class="desc">${ars(s.Ah, 0)}</span></td>
        <td class="r"><span class="${cls(s.diff, 0.001)}">${spct(s.diff)}</span><span class="desc">${nf(2).format(s.Up)} vs ${nf(2).format(s.Uu)}</span></td>
      </tr>`).join('');
    $('#scnTable tbody').innerHTML = rows;
  }

  function renderBofa(m) {
    const B = num('amtBofa', 0);
    const Bc = B > 0 ? B : 1000;
    const fee = num('achFee', 0);
    const tr = Math.max(0, Math.round(num('achDays', 0)));
    const { h, yArq, yB, q, peso, sel } = m;
    const stay = Bc * (1 + yB) ** (h / 365);
    const net = Math.max(Bc - fee, 0);
    const hh = Math.max(h - tr, 0);
    const toArq = net * (1 + yArq) ** (hh / 365);
    const toPesos = sel ? (net * q.bid * peso.growth(hh)) / sel.Ah : NaN;
    $('#bofaH').textContent = `· ${h} días · ${B > 0 ? usd(B) : 'por cada US$ 1.000'}`;
    const rows = [
      ['Dejarlos en Bank of America', `${pct(yB, 2)} anual`, stay],
      ['Pasarlos a ARQ y quedarte en USDC', `ACH ${usd(fee)} · ${tr} días en tránsito · ${pct(yArq, 2)} anual`, toArq],
      [`Pasarlos a ARQ y a pesos (${peso.label})`, `Escenario: ${sel?.name || '—'}`, toPesos],
    ];
    $('#bofaTable tbody').innerHTML = rows.map(([a, d, v], i) => `
      <tr><td>${esc(a)}<span class="desc">${esc(d)}</span></td><td class="r">${usd(v)}</td>
      <td class="r">${i === 0 ? '—' : `<span class="${cls(v - stay, 0.005)}">${snum(v - stay)}</span>`}</td></tr>`).join('');
    const gain = Bc * (yArq - yB) / 365;
    let note;
    if (gain <= 0) note = `Con estas tasas, mover a ARQ para quedarte en dólares no recupera el costo de ${usd(fee)}.`;
    else {
      const pay = Math.ceil(fee / gain) + tr;
      note = `Mover a ARQ para quedarte en USDC se paga solo en ~${nf(0).format(pay)} días (el costo de ${usd(fee)} se recupera con la diferencia de tasa). En un año, la diferencia es ${usd(Bc * ((1 + yArq) - (1 + yB)) - fee)}.`;
    }
    $('#bofaNote').textContent = note + ' Bank of America paga 0,01% en Advantage Savings (hasta 0,04% con Preferred Rewards) y 0% en cuenta corriente.';
  }

  // ---------------------------------------------------------------- render: inflación
  function tile(lbl, val, sub = '', srcKey = null) {
    let src = '';
    if (srcKey) {
      const st = ST[srcKey];
      const k = st?.kind || 'ref';
      const txt = k === 'live' ? `en vivo · ${hhmm(st.at)}` : k === 'snap' ? `${BY_SNAPSHOT.has(srcKey) ? 'actualizado' : 'respaldo'} · ${ago(st.at)}` : k === 'err' ? 'sin datos' : 'valor de referencia';
      src = `<div class="src"><span class="dot ${k === 'live' ? 'dot-live' : k === 'snap' ? 'dot-snap' : k === 'err' ? 'dot-err' : 'dot-wait'}"></span>${txt}</div>`;
    }
    return `<div class="tile"><div class="lbl">${lbl}</div><div class="val">${val}</div>${sub ? `<div class="sub2">${sub}</div>` : ''}${src}</div>`;
  }

  function past12() {
    const inf = (D.inflacion || []).slice(-12);
    const i12 = inf.length === 12 ? inf.reduce((f, r) => f * (1 + r.valor / 100), 1) - 1 : null;
    const c12 = realizedMonthly(365);
    const dev12 = fin(c12) ? (1 + c12) ** (365 / MONTH) - 1 : null;
    const mp12 = (D.fciMp?.rendimientos || REF.fciMp.rendimientos).doceMeses / 100;
    return { i12, dev12, mp12, lastInf: inf.at(-1) };
  }

  function renderInflation(m) {
    const { h, t0, sel, q, yArq, yB } = m;
    const PiAR = inflFactorAR(t0, h);
    const PiUS = (1 + usInfl()) ** (h / 365);
    const { i12, dev12, mp12, lastInf } = past12();
    const remIpc = remRows('ipc', 'proximos_12_meses')[0];
    const us = D.usCpi || REF.usCpi;
    const usIdx = us.periodo ? (+us.periodo.slice(0, 4)) * 12 + (+us.periodo.slice(5, 7) - 1) : null;
    $('#inflH').textContent = `· ${h} días · escenario: ${sel?.name || '—'}`;
    $('#inflTiles').innerHTML = [
      tile('Inflación último mes', lastInf ? pct(lastInf.valor / 100, 1) : '—', lastInf ? `INDEC ${monthLabel(ymOf(parseDate(lastInf.fecha)))}` : '', 'inflacion'),
      tile(`Inflación esperada ${h} días`, pct(PiAR - 1), 'REM (mediana) mes a mes', 'rem'),
      tile('Inflación 12 meses AR', pct(i12, 1), remIpc ? `REM próx. 12 meses: ${pct(remIpc.mediana / 100, 1)}` : '', 'inflacion'),
      tile('Inflación EE.UU.', pct(usInfl(), 1), `interanual ${usIdx ? monthLabel(usIdx) : ''} · ${esc(us.fuente || 'BLS')}`, 'usCpi'),
    ].join('');

    const opts = [];
    const add = (name, desc, Musd, Mars) => opts.push({ name, desc, Musd, Mars });
    if (sel) {
      const r = sel.Ah / q.ask;
      const Gu = (1 + yArq) ** (h / 365);
      add('USDC en ARQ', `${pct(yArq)} anual`, Gu, Gu * r);
      for (const src of ['mp7', 'arq7'].concat($('#pesoSrc').value === 'manual' ? ['manual'] : [])) {
        const p = pesoRate(src);
        const G = p.growth(h);
        add(`Pesos en ${p.label}`, `${pct(p.tna / 100, 1)} TNA`, (q.bid * G) / sel.Ah, G);
      }
      const Gb = (1 + yB) ** (h / 365);
      add('USD en Bank of America', `${pct(yB)} anual`, Gb, Gb * r);
    }
    $('#realTable tbody').innerHTML = opts.map((o) => {
      const ra = o.Mars / PiAR - 1;
      const ru = o.Musd / PiUS - 1;
      return `<tr><td>${esc(o.name)}<span class="desc">${esc(o.desc)}</span></td>
        <td class="r"><span class="${cls(o.Musd - 1, 1e-4)}">${spct(o.Musd - 1)}</span></td>
        <td class="r"><span class="${cls(ra, 1e-4)}">${spct(ra)}</span></td>
        <td class="r"><span class="${cls(ru, 1e-4)}">${spct(ru)}</span></td></tr>`;
    }).join('');

    // Últimos 12 meses
    const tiles = [];
    if (fin(i12) && fin(dev12)) {
      const usdReal = ((1 + dev12) * (1 + yArq)) / (1 + i12) - 1;
      const mpReal = (1 + mp12) / (1 + i12) - 1;
      const mpUsd = (1 + mp12) / (1 + dev12) - 1;
      tiles.push(tile('Subió el dólar cripto', spct(dev12, 1), 'últimos 12 meses', 'histCripto'));
      tiles.push(tile('Rindió Mercado Pago', spct(mp12, 1), 'últimos 12 meses', 'fciMp'));
      tiles.push(tile('MP medido en dólares', spct(mpUsd, 1), `vs ${spct(yArq, 1)} del USDC`));
      tiles.push(tile('Inflación en dólares', spct((1 + i12) / (1 + dev12) - 1, 1), 'cuánto se encareció Argentina medida en USD'));
      tiles.push(tile('Poder de compra en AR', `MP ${spct(mpReal, 1)}`, `USDC ${spct(usdReal, 1)}`));
      $('#pastNote').textContent = `Inflación INDEC de los últimos 12 meses publicados (${pct(i12, 1)}) contra la suba del dólar cripto hasta hoy: los períodos no coinciden exactamente. Si gastás en pesos, ${mpReal > usdReal ? 'los pesos en MP perdieron menos poder de compra que los dólares' : 'los dólares cuidaron mejor el poder de compra que los pesos en MP'}.`;
    } else {
      $('#pastNote').textContent = 'Cargando histórico…';
    }
    $('#pastTiles').innerHTML = tiles.join('');
  }

  // ---------------------------------------------------------------- render: cotizaciones y tasas
  function renderQuotes(m) {
    const { q } = m;
    const d = q.dol;
    const ceil = ceilAt(m.t0);
    const ex = Object.entries(D.usdc || {})
      .filter(([, v]) => v && typeof v === 'object' && (v.totalBid > 0 || v.bid > 0))
      .map(([k, v]) => ({ k, name: EX_NAMES[k] || k, bid: v.totalBid || v.bid, ask: v.totalAsk || v.ask }));
    const best = ex.slice().sort((a, b) => b.bid - a.bid)[0];
    const T = [
      tile('USDC en ARQ', `${ars(q.liveBid)}`, `vendés a ${ars(q.liveBid)} · comprás a ${ars(q.liveAsk)}`, 'usdc'),
    ];
    if (best) T.push(tile('Mejor precio para vender USDC', ars(best.bid), esc(best.name), 'usdc'));
    if (d.bolsa) T.push(tile('Dólar MEP', ars(d.bolsa.venta), `compra ${ars(d.bolsa.compra)}`, 'dolares'));
    if (d.contadoconliqui) T.push(tile('CCL', ars(d.contadoconliqui.venta), `compra ${ars(d.contadoconliqui.compra)}`, 'dolares'));
    if (d.mayorista) T.push(tile('Mayorista', ars(d.mayorista.venta), q.liveBid ? `USDC ${spct(q.liveAsk / d.mayorista.venta - 1, 1)} arriba` : '', 'dolares'));
    if (d.oficial) T.push(tile('Oficial (banco)', ars(d.oficial.venta), `compra ${ars(d.oficial.compra)}`, 'dolares'));
    if (d.blue) T.push(tile('Blue', ars(d.blue.venta), `compra ${ars(d.blue.compra)}`, 'dolares'));
    if (ceil) T.push(tile('Techo de la banda hoy', ars(ceil), d.mayorista ? `mayorista ${pct(ceil / d.mayorista.venta - 1, 1)} abajo` : 'estimado'));
    $('#quoteTiles').innerHTML = T.join('');
    $('#exTable tbody').innerHTML = ex.sort((a, b) => b.bid - a.bid).map((e) =>
      `<tr${e.k === 'dolarapp' ? ' class="sel"' : ''}><td>${esc(e.name)}</td><td class="r">${ars(e.bid)}</td><td class="r">${e.ask > 0 ? ars(e.ask) : '—'}</td></tr>`).join('');
  }

  function renderRates(m) {
    const mp = D.fciMp?.rendimientos || REF.fciMp.rendimientos;
    const aq = D.fciArq?.rendimientos || REF.fciArq.rendimientos;
    const tea = (tna) => (1 + tna / 36500) ** 365 - 1;
    const cu = (D.cuentasUsd || []).slice().sort((a, b) => b.tasa - a.tasa)[0];
    const T = [
      tile('Mercado Pago', `${pct(mp.tnaEstimada / 100, 2)} TNA`, `TEA ${pct(tea(mp.tnaEstimada), 1)} · 30 días ${pct(mp.unMes / 100)} · 12 m ${pct(mp.doceMeses / 100, 1)}`, 'fciMp'),
      tile('ARQ Pesos (MegaQM)', `${pct(aq.tnaEstimada / 100, 2)} TNA`, `TEA ${pct(tea(aq.tnaEstimada), 1)} · 30 días ${pct(aq.unMes / 100)}`, 'fciArq'),
      tile('Inflación mensual', pct(((ipcMonth(ymOf(m.t0)) ?? 2) / 100), 1), `esperada para ${monthLabel(ymOf(m.t0))} (REM)`, 'rem'),
      tile('USDC en ARQ', `${pct(m.yArq)} anual`, 'según lo que cargaste'),
      tile('Bank of America', `${pct(m.yB)} APY`, 'Advantage Savings'),
    ];
    if (cu) T.push(tile('Mejor cuenta en USD (bancos AR)', `${pct(cu.tasa, 1)} anual`, `${esc(cu.entidad)}${cu.tope ? ' · hasta US$ ' + nf(0).format(cu.tope) : ''}`, 'cuentasUsd'));
    $('#rateTiles').innerHTML = T.join('');
    const mpMonthly = (1 + mp.tnaEstimada / 36500) ** MONTH - 1;
    $('#rateNote').textContent = `Mercado Pago hoy rinde ~${pct(mpMonthly)} por mes. Esa es la vara: si el dólar sube más que eso (más el costo de ida y vuelta), conviene quedarse en USDC. La TNA de 7 días es la que muestra la app y varía todos los días.`;
  }

  function renderSources() {
    const k = Object.keys(SOURCE_INFO);
    $('#sources').innerHTML = k.map((key) => {
      const [what, who, url] = SOURCE_INFO[key];
      const st = ST[key];
      const kind = st?.kind || 'ref';
      const txt = kind === 'live' ? `en vivo (${hhmm(st.at)})` : kind === 'snap' ? `${BY_SNAPSHOT.has(key) ? 'se actualiza cada 2 h' : 'respaldo'} vía GitHub Actions (${ago(st.at)})` : kind === 'err' ? 'no disponible' : 'valor de referencia';
      return `<li><span class="dot ${kind === 'live' ? 'dot-live' : kind === 'snap' ? 'dot-snap' : kind === 'err' ? 'dot-err' : 'dot-wait'}"></span><span><b>${esc(what)}</b> — <a href="${url}" target="_blank" rel="noopener">${esc(who)}</a> · ${txt}</span></li>`;
    }).join('');
    const core = ['usdc', 'dolares', 'fciMp'];
    const kinds = core.map((c) => ST[c]?.kind);
    const dot = $('#liveDot');
    const txt = $('#liveText');
    if (kinds.every((x) => x === 'live')) {
      dot.className = 'dot dot-live';
      txt.textContent = `En vivo · ${hhmm(Math.max(...core.map((c) => new Date(ST[c].at).getTime())))}`;
    } else if (kinds.some((x) => x === 'live' || x === 'snap')) {
      dot.className = 'dot dot-snap';
      txt.textContent = snapshotAt ? `Datos de respaldo · ${ago(snapshotAt)}` : 'Algunos datos no cargaron';
    } else {
      dot.className = 'dot dot-err';
      txt.textContent = 'Sin conexión: valores de referencia';
    }
  }

  // ---------------------------------------------------------------- gráficos
  function histWindows(H, yArq) {
    const cr = D.histCripto;
    const mp = D.histMp;
    if (!cr?.length || !mp?.length) return null;
    const crT = cr.map((r) => [parseDate(r[0]), r[1], r[2]]);
    const mpT = mp.map((r) => [parseDate(r[0]), r[1]]).sort((a, b) => a[0] - b[0]);
    const at = (arr, t) => { // último valor con fecha <= t
      let lo = 0, hi = arr.length - 1, ans = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
      return ans >= 0 ? arr[ans] : null;
    };
    const tEnd = Math.min(crT.at(-1)[0], mpT.at(-1)[0]);
    const out = [];
    const gU = (1 + yArq) ** (H / 365);
    for (let s = tEnd - H * DAY - 365 * DAY; s <= tEnd - H * DAY; s += DAY) {
      const e = s + H * DAY;
      const v0 = at(mpT, s), v1 = at(mpT, e), c0 = at(crT, s), c1 = at(crT, e);
      if (!v0 || !v1 || !c0 || !c1 || s - c0[0] > 5 * DAY) continue;
      out.push({ s, e, r: ((v1[1] / v0[1]) * (c0[1] / c1[2])) / gU - 1 });
    }
    return out;
  }

  function baseChartOpts(yFmt) {
    const ink2 = cssVar('--text-secondary');
    const grid = cssVar('--grid');
    return {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: cssVar('--surface-1'), titleColor: cssVar('--text-primary'), bodyColor: cssVar('--text-primary'),
          borderColor: cssVar('--axis'), borderWidth: 1, padding: 10, displayColors: true, boxPadding: 4,
        },
      },
      scales: {
        x: { grid: { display: false }, border: { color: cssVar('--axis') }, ticks: { color: ink2, maxRotation: 0, autoSkip: true, maxTicksLimit: 6, font: { size: 11 } } },
        y: { grid: { color: grid }, border: { display: false }, ticks: { color: ink2, font: { size: 11 }, callback: yFmt } },
      },
    };
  }

  function renderHistChart(m) {
    const H = Math.min(180, Math.max(7, m.h));
    const w = histWindows(H, m.yArq);
    if (!w || !w.length) { $('#histSummary').textContent = 'Cargando histórico…'; return; }
    const pos = w.filter((x) => x.r > 0).length;
    const sorted = w.map((x) => x.r).sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const best = w.reduce((a, b) => (b.r > a.r ? b : a));
    const worst = w.reduce((a, b) => (b.r < a.r ? b : a));
    const last = w.at(-1);
    $('#histLead').textContent = `Cada barra es una ventana de ${H} días que empezó en el último año: convertías USDC a pesos ese día, los dejabas en Mercado Pago y volvías a USDC al final. Arriba de cero, ganaron los pesos (ya descontado el ${pct(m.yArq)} anual del USDC).`;
    $('#histSummary').innerHTML =
      `Pasar a pesos le ganó a los USDC en <b>${pos} de ${w.length}</b> ventanas (${pct(pos / w.length, 0)}). Mediana: <b>${spct(med)}</b>. ` +
      `Mejor: ${spct(best.r)} (desde ${dLabel(best.s)}); peor: ${spct(worst.r)} (desde ${dLabel(worst.s)}). ` +
      `Última ventana completa (${dLabel(last.s, false)} → ${dLabel(last.e, false)}): <b class="${cls(last.r)}">${spct(last.r)}</b>.`;
    $('#histLegend').innerHTML = `<span class="k"><span class="sw" style="background:var(--pos)"></span>Ganaron los pesos</span><span class="k"><span class="sw" style="background:var(--neg)"></span>Ganó el USDC</span>`;
    $('#histTable tbody').innerHTML = w.slice().reverse().filter((_, i) => i % 7 === 0).map((x) =>
      `<tr><td>${dLabel(x.s)}</td><td>${dLabel(x.e)}</td><td class="r"><span class="${cls(x.r)}">${spct(x.r)}</span></td></tr>`).join('');
    if (!window.Chart) return;
    const posC = cssVar('--pos'), negC = cssVar('--neg');
    const data = {
      labels: w.map((x) => dLabel(x.s)),
      datasets: [{
        data: w.map((x) => x.r * 100),
        backgroundColor: w.map((x) => (x.r >= 0 ? posC : negC)),
        borderRadius: 2, borderSkipped: 'start', barPercentage: 1, categoryPercentage: 0.85,
      }],
    };
    const opts = baseChartOpts((v) => nf(1).format(v) + '%');
    opts.plugins.tooltip.callbacks = {
      title: (it) => { const x = w[it[0].dataIndex]; return `${dLabel(x.s)} → ${dLabel(x.e)}`; },
      label: (it) => ` Pesos vs USDC: ${spct(it.raw / 100)}`,
    };
    opts.scales.x.ticks.maxTicksLimit = 5;
    if (charts.hist) charts.hist.destroy();
    charts.hist = new Chart($('#histChart'), { type: 'bar', data, options: opts });
  }

  function renderBandChart(m) {
    const cr = D.histCripto, may = D.histMayorista;
    const start = Date.UTC(2026, 0, 1);
    const tEndHist = m.t0;
    const tEnd = m.t0 + Math.max(m.h, 30) * DAY;
    const crMap = new Map((cr || []).map((r) => [r[0], r[2]]));
    const mayMap = new Map((may || []).map((r) => [r[0], r[2]]));
    const labels = [], sCr = [], sMay = [], sCeil = [], sCeilF = [], sBe = [];
    for (let t = start; t <= tEnd; t += DAY) {
      const k = isoDay(t);
      labels.push(dLabel(t));
      const c = ceilAt(t);
      const future = t > tEndHist;
      sCr.push(!future ? (t === tEndHist && m.q.liveAsk ? m.q.liveAsk : crMap.get(k) ?? null) : null);
      sMay.push(!future ? (t === tEndHist && m.q.mayorista ? m.q.mayorista : mayMap.get(k) ?? null) : null);
      sCeil.push(t <= tEndHist ? c : null);
      sCeilF.push(t >= tEndHist ? c : null);
      const d = (t - m.t0) / DAY;
      sBe.push(d >= 0 && d <= m.h ? (m.q.bid * m.peso.growth(d)) / (1 + m.yArq) ** (d / 365) : null);
    }
    const ceilT = ceilAt(m.t0), ceilH = ceilAt(m.t0 + m.h * DAY);
    $('#bandSummary').innerHTML = ceilT
      ? `Techo hoy: <b>${ars(ceilT)}</b>${m.q.mayorista ? ` · mayorista ${ars(m.q.mayorista)} (${pct(ceilT / m.q.mayorista - 1, 1)} abajo)` : ''}. En ${m.h} días el techo sería ~${ars(ceilH)}. ` +
        `La línea de equilibrio muestra hasta dónde puede subir el USDC para que pasar a pesos (${esc(m.peso.label)}) siga ganando.`
      : '';
    const c1 = cssVar('--series-1'), c2 = cssVar('--series-2'), c3 = cssVar('--series-3'), ref = cssVar('--ref');
    $('#bandLegend').innerHTML = [
      ['ln', c1, 'USDC / dólar cripto'], ['ln', c2, 'Mayorista'], ['ln dash', ref, 'Techo de la banda'], ['ln', c3, 'Equilibrio pesos = USDC'],
    ].map(([k, c, t]) => `<span class="k"><span class="${k}" style="background:${c}"></span>${t}</span>`).join('');
    if (!window.Chart) return;
    const line = (label, data, color, extra = {}) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0, spanGaps: true, ...extra });
    const data = {
      labels,
      datasets: [
        line('USDC / cripto', sCr, c1),
        line('Mayorista', sMay, c2),
        line('Techo de la banda', sCeil, ref, { borderDash: [5, 4] }),
        line('Techo proyectado', sCeilF, ref, { borderDash: [2, 4] }),
        line('Equilibrio', sBe, c3),
      ],
    };
    const opts = baseChartOpts((v) => '$' + nf(0).format(v));
    opts.plugins.tooltip.filter = (it) => it.raw !== null;
    opts.plugins.tooltip.callbacks = { label: (it) => ` ${it.dataset.label}: ${ars(it.raw, 0)}` };
    if (charts.band) charts.band.destroy();
    charts.band = new Chart($('#bandChart'), { type: 'line', data, options: opts });
  }

  // ---------------------------------------------------------------- ciclo de render
  function render() {
    const h = Math.round(num('horizon', 30));
    $('#horizonLabel').textContent = h >= 365 ? '1 año' : `${h} días`;
    document.querySelectorAll('.ticks button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.h === h)));
    $('#pesoManualWrap').hidden = $('#pesoSrc').value !== 'manual';
    $('#depManualWrap').hidden = $('#scenario').value !== 'manual';
    const m = compute();
    try { renderHero(m); } catch (e) { console.error(e); }
    try { renderScenarios(m); } catch (e) { console.error(e); }
    try { renderBofa(m); } catch (e) { console.error(e); }
    try { renderInflation(m); } catch (e) { console.error(e); }
    try { renderQuotes(m); } catch (e) { console.error(e); }
    try { renderRates(m); } catch (e) { console.error(e); }
    try { renderSources(); } catch (e) { console.error(e); }
    scheduleCharts(m);
  }
  let chartTimer = null;
  function scheduleCharts(m) {
    clearTimeout(chartTimer);
    chartTimer = setTimeout(() => {
      try { renderHistChart(m); } catch (e) { console.error(e); }
      try { renderBandChart(m); } catch (e) { console.error(e); }
    }, 120);
  }

  // ---------------------------------------------------------------- arranque
  async function refreshQuotes() {
    await loadLive(['usdc', 'dolares']);
    render();
  }

  async function init() {
    restoreInputs();
    for (const [k, v] of Object.entries(REF)) setData(k, v, 'ref', '2026-12-03T15:00:00Z');
    document.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', () => { saveInputs(); render(); }));
    document.querySelectorAll('.ticks button').forEach((b) => b.addEventListener('click', () => { $('#horizon').value = b.dataset.h; saveInputs(); render(); }));
    $('#refreshBtn').addEventListener('click', () => { $('#liveText').textContent = 'Actualizando…'; loadLive(['usdc', 'dolares', 'fciMp', 'fciArq']).then(render); });
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', render);
    render();

    await loadSnapshot();
    render();
    await loadLive(['usdc', 'dolares', 'fciMp', 'fciArq', 'inflacion', 'rem', 'cuentasUsd']);
    render();
    const missing = ['histCripto', 'histMayorista', 'histMp'].filter((k) => !D[k]);
    if (missing.length) { await loadLive(missing); render(); }

    setInterval(() => { if (document.visibilityState === 'visible') refreshQuotes(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshQuotes(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
