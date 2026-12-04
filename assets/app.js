/* ¿USDC o pesos? — lógica del dashboard.
 * Todo corre en el navegador. Cotizaciones y tasas se piden en vivo a APIs públicas
 * con CORS. Lo que no tiene API (Brubank Cuenta Max, IPC de EE.UU., históricos)
 * llega en data/snapshot.json, que GitHub Actions regenera cada 2 horas. Si nada
 * carga, se usan valores de referencia del 3/12/2026.
 */
'use strict';
(() => {
  // ---------------------------------------------------------------- fuentes
  const AD = 'https://api.argentinadatos.com/v1';
  const URLS = {
    usdc: 'https://criptoya.com/api/usdc/ars/1',
    dolares: 'https://dolarapi.com/v1/dolares',
    fciMp: `${AD}/finanzas/fci/fondos/mercado-fondo-clase-a`,
    fciArq: `${AD}/finanzas/fci/fondos/megaqm-pesos-clase-a`,
    fciSbsAhorro: `${AD}/finanzas/fci/fondos/sbs-ahorro-pesos-clase-a`,
    inflacion: `${AD}/finanzas/indices/inflacion`,
    rem: `${AD}/finanzas/rem/ultimo`,
    cuentasUsd: `${AD}/finanzas/cuentas-remuneradas-usd`,
    histCripto: `${AD}/cotizaciones/dolares/cripto`,
    histMayorista: `${AD}/cotizaciones/dolares/mayorista`,
    histMp: `${AD}/finanzas/fci/fondos/mercado-fondo-clase-a/historico`,
  };
  const SOURCE_INFO = {
    usdc: ['USDC/ARS en ARQ y exchanges', 'CriptoYa', 'https://criptoya.com/'],
    dolares: ['Oficial, MEP, CCL, mayorista', 'DolarApi', 'https://dolarapi.com/'],
    fciMp: ['Mercado Pago (Mercado Fondo A)', 'ArgentinaDatos/CNV', 'https://argentinadatos.com/'],
    fciArq: ['ARQ Pesos (MegaQM Pesos A)', 'ArgentinaDatos/CNV', 'https://argentinadatos.com/'],
    fciSbsAhorro: ['Brubank · SBS Ahorro Pesos A', 'ArgentinaDatos/CNV', 'https://argentinadatos.com/'],
    fciSbs: ['Fondos SBS que ofrece Brubank', 'ArgentinaDatos/CNV', 'https://www.brubank.com/fondos-comunes-de-inversion'],
    brubank: ['Brubank Cuenta Max', 'ComparaTasas', 'https://comparatasas.ar/'],
    inflacion: ['Inflación mensual', 'INDEC', 'https://argentinadatos.com/'],
    rem: ['Expectativas (REM)', 'BCRA', 'https://www.bcra.gob.ar/relevamiento-de-expectativas-de-mercado-rem/'],
    cuentasUsd: ['Cuentas en USD (bancos AR)', 'ArgentinaDatos', 'https://argentinadatos.com/'],
    usCpi: ['Inflación EE.UU.', 'BLS', 'https://www.bls.gov/cpi/'],
    histCripto: ['Histórico dólar cripto', 'ArgentinaDatos', 'https://argentinadatos.com/'],
    histMayorista: ['Histórico mayorista', 'ArgentinaDatos', 'https://argentinadatos.com/'],
    histMp: ['Histórico Mercado Fondo', 'ArgentinaDatos/CNV', 'https://argentinadatos.com/'],
  };
  const BY_SNAPSHOT = new Set(['usCpi', 'histCripto', 'histMayorista', 'histMp', 'brubank', 'fciSbs']);
  const REF = {
    usdc: { dolarapp: { ask: 1745.06, totalAsk: 1745.06, bid: 1738.76, totalBid: 1738.76 } },
    dolares: [
      { casa: 'oficial', compra: 1590, venta: 1640 }, { casa: 'blue', compra: 1650, venta: 1670 },
      { casa: 'bolsa', compra: 1651.7, venta: 1659.5 }, { casa: 'contadoconliqui', compra: 1747.4, venta: 1750.7 },
      { casa: 'mayorista', compra: 1606, venta: 1615 }, { casa: 'cripto', compra: 1741.28, venta: 1753.16 },
    ],
    fciMp: { nombre: 'Mercado Fondo - Clase A', fecha: '2026-12-02', rendimientos: { tnaEstimada: 18.7401, unMes: 1.5734, doceMeses: 22.2445 } },
    fciArq: { nombre: 'MEGAQM Pesos - Clase A', fecha: '2026-12-02', rendimientos: { tnaEstimada: 18.9591, unMes: 1.5617, doceMeses: 22.2273 } },
    fciSbsAhorro: { nombre: 'SBS Ahorro Pesos - Clase A', fecha: '2026-12-02', rendimientos: { tnaEstimada: 19.0113, unMes: 1.585, doceMeses: 21.7744 } },
    brubank: [
      { nombre: 'Brubank Cuenta Max', seleccionada: false, tna: 19, tope: 1e6, vigencia: '02/12/2026' },
      { nombre: 'Brubank Cuenta Max (cartera seleccionada)', seleccionada: true, tna: 22, tope: 2e6, vigencia: '02/12/2026' },
    ],
    inflacion: [
      ['2025-11-30', 2.5], ['2025-12-31', 2.8], ['2026-01-31', 2.9], ['2026-02-28', 2.9], ['2026-03-31', 3.4], ['2026-04-30', 2.6],
      ['2026-05-31', 2.1], ['2026-06-30', 1.9], ['2026-07-31', 2.1], ['2026-08-31', 1.7], ['2026-09-30', 1.9], ['2026-10-31', 2.2],
    ].map(([fecha, valor]) => ({ fecha, valor })),
    usCpi: { periodo: '2026-09', yoy: 3.74, fuente: 'BLS' },
  };
  // Recetas que muestra la app de Brubank (la composición se ve dentro de la app).
  const RECETAS = ['Mix de manzana', 'Ensalada verde', 'Ensalada completa', 'Boniato argentino', 'Mix de boniatos', 'Jalapeños Mix', 'Picante verde', 'Hot Tabasco'];
  const BANDA = { idx: 2026 * 12 + 11, fin: 2032.88, desde: 2026 * 12 };
  const FONT = 'Archivo, system-ui, -apple-system, "Segoe UI", sans-serif';
  const MONTH = 30.4375;
  const DAY = 864e5;
  const STORE_KEY = 'usdc-o-pesos:v2';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const EX_NAMES = { dolarapp: 'ARQ', ripioexchange: 'Ripio Exchange', satoshitango: 'SatoshiTango', cryptomkt: 'CryptoMKT', letsbit: 'Letsbit', fiwind: 'Fiwind', lemoncash: 'Lemon', okexp2p: 'OKX P2P', vitawallet: 'Vita Wallet', belo: 'Belo', tiendacrypto: 'TiendaCrypto', vibrant: 'Vibrant', airtm: 'Airtm', bybitp2p: 'Bybit P2P', kucoinp2p: 'KuCoin P2P', bitgetp2p: 'Bitget P2P', bybit: 'Bybit', binance: 'Binance', bitsoalpha: 'Bitso', cocoscrypto: 'Cocos', takenos: 'Takenos', wallbit: 'Wallbit', mexcp2p: 'MEXC P2P', p2pme: 'P2P.me', peanut: 'Peanut', nexo: 'Nexo', ripio: 'Ripio' };

  // ---------------------------------------------------------------- estado
  const D = {};
  const ST = {};
  let snapshotAt = null;
  const charts = {};
  let activeTab = 'esc';

  // ---------------------------------------------------------------- utilidades
  const $ = (s) => document.querySelector(s);
  const nfC = {};
  const nf = (d) => (nfC[d] ||= new Intl.NumberFormat('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const fin = Number.isFinite;
  const ars = (v, d = 2) => (fin(v) ? '$' + nf(d).format(v) : '—');
  const usd = (v) => (fin(v) ? 'US$ ' + nf(2).format(v) : '—');
  const pct = (v, d = 2) => (fin(v) ? nf(d).format(v * 100) + '%' : '—');
  const spct = (v, d = 2) => (fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(d).format(Math.abs(v * 100)) + '%' : '—');
  const snum = (v, d = 2) => (fin(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(d).format(Math.abs(v)) : '—');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cls = (v, eps = 0) => (v > eps ? 'up' : v < -eps ? 'down' : '');
  const parseDate = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const todayUTC = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  const ymOf = (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  const dim = (idx) => new Date(Date.UTC(Math.floor(idx / 12), (idx % 12) + 1, 0)).getUTCDate();
  const monthLabel = (idx) => `${MESES[idx % 12]} ${String(Math.floor(idx / 12)).slice(2)}`;
  const dLabel = (t, year = true) => { const d = new Date(t); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}${year ? '/' + String(d.getUTCFullYear()).slice(2) : ''}`; };
  const isoDay = (t) => new Date(t).toISOString().slice(0, 10);
  const hhmm = (t) => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const ago = (t) => {
    const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
    if (m < 1) return 'recién';
    if (m < 60) return `hace ${m} min`;
    const h = Math.round(m / 60);
    return h < 48 ? `hace ${h} h` : `hace ${Math.round(h / 24)} días`;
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

  // ---------------------------------------------------------------- datos
  const NORM = {
    rem: (rows) => (rows || []).filter((r) => r.muestra === undefined || r.muestra === 'todos')
      .filter((r) => /^(Precios minoristas \(IPC nivel general|Tipo de cambio nominal)/.test(r.indicador)),
    inflacion: (rows) => (rows || []).slice(-36),
    histCripto: (rows) => (rows || []).map((d) => (Array.isArray(d) ? d : [d.fecha, d.compra, d.venta])),
    histMayorista: (rows) => (rows || []).map((d) => (Array.isArray(d) ? d : [d.fecha, d.compra, d.venta])),
    histMp: (j) => (Array.isArray(j) ? j : (j?.historico || []).map((d) => [d.fecha, d.valorCuotaparte])),
  };
  function setData(key, val, kind, at) {
    if (val === null || val === undefined) return;
    const v = NORM[key] ? NORM[key](val) : val;
    if (Array.isArray(v) && !v.length) return;
    D[key] = v;
    ST[key] = { kind, at: at || new Date().toISOString() };
    memo.clear();
  }
  async function loadSnapshot() {
    try {
      const s = await getJSON('data/snapshot.json?t=' + Date.now(), 12000);
      snapshotAt = s.generatedAt;
      for (const key of Object.keys(SOURCE_INFO)) {
        if (s[key]) setData(key, s[key], 'snap', s.sources?.[key]?.at || s.sources?.[key]?.reused || s.generatedAt);
      }
      // SBS Ahorro Pesos también viene dentro de la lista de fondos SBS
      const sa = (s.fciSbs || []).find((f) => f.slug === 'sbs-ahorro-pesos-clase-a');
      if (sa && !ST.fciSbsAhorro?.kind?.match(/live/)) setData('fciSbsAhorro', sa, 'snap', s.sources?.fciSbs?.at);
    } catch (e) {
      console.info('Sin snapshot:', e.message);
    }
  }
  async function loadLive(keys) {
    await Promise.allSettled(keys.map(async (key) => {
      try {
        setData(key, await getJSON(URLS[key], key.startsWith('hist') ? 25000 : 10000), 'live');
      } catch (e) {
        console.warn('Fuente', key, e.message);
        if (!ST[key]) ST[key] = { kind: 'err', at: new Date().toISOString() };
      }
    }));
  }

  // ---------------------------------------------------------------- inputs
  const INPUTS = ['amtUsdc', 'amtBofa', 'horizon', 'pesoSrc', 'pesoTnaManual', 'scenario', 'depManual', 'yArq', 'yBofa', 'achFee', 'achDays', 'bidManual', 'askManual'];
  let recipe = [{ slug: 'sbs-ahorro-pesos-clase-a', w: 100 }];
  function restoreInputs() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      for (const id of INPUTS) if (s[id] !== undefined && $('#' + id)) $('#' + id).value = s[id];
      if (s.tab) activeTab = s.tab;
      if (Array.isArray(s.recipe)) recipe = s.recipe;
    } catch { /* sin storage */ }
  }
  function saveInputs() {
    try {
      const s = { tab: activeTab, recipe };
      for (const id of INPUTS) s[id] = $('#' + id).value;
      localStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch { /* sin storage */ }
  }
  const num = (id, def = 0) => { const v = parseFloat($('#' + id).value); return fin(v) ? v : def; };
  const optNum = (id) => { const v = parseFloat($('#' + id).value); return fin(v) && v > 0 ? v : null; };

  // ---------------------------------------------------------------- modelo
  const memo = new Map();
  const memoize = (k, fn) => { if (!memo.has(k)) memo.set(k, fn()); return memo.get(k); };

  function quotes() {
    const dol = {};
    for (const r of D.dolares || []) dol[r.casa] = r;
    const a = D.usdc?.dolarapp;
    let bid = a?.totalBid || a?.bid;
    let ask = a?.totalAsk || a?.ask;
    if (!(bid > 0 && ask > 0) && dol.cripto) { bid = dol.cripto.compra; ask = dol.cripto.venta; }
    const mBid = optNum('bidManual');
    const mAsk = optNum('askManual');
    return { bid: mBid || bid, ask: mAsk || ask, liveBid: bid, liveAsk: ask, manual: !!(mBid || mAsk), mayorista: dol.mayorista?.venta, dol };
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
      const lastIdx = Math.max(...indec.keys());
      return { indec, rem, lastIdx, lastVal: indec.get(lastIdx) ?? 2 };
    });
  }
  function ipcMonth(idx) {
    const { indec, rem, lastIdx, lastVal } = inflMaps();
    if (indec.has(idx)) return indec.get(idx);
    if (rem.has(idx)) return rem.get(idx);
    if (idx > lastIdx) {
      const prev = [...rem.keys()].filter((k) => k <= idx).sort((a, b) => a - b);
      return prev.length ? rem.get(prev.at(-1)) : lastVal;
    }
    return null;
  }
  function inflFactorAR(t0, days) {
    let f = 1;
    let t = t0;
    const end = t0 + days * DAY;
    while (t < end) {
      const idx = ymOf(t);
      const seg = Math.min(end, Date.UTC(Math.floor(idx / 12), (idx % 12) + 1, 1)) - t;
      f *= (1 + (ipcMonth(idx) ?? inflMaps().lastVal) / 100) ** (seg / DAY / dim(idx));
      t += seg;
    }
    return f;
  }
  const usInfl = () => (D.usCpi || REF.usCpi).yoy / 100;

  const bandG = (idx) => (ipcMonth(idx - 2) ?? 2) / 100;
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

  // Tasas en pesos. `ars` = monto en pesos, para las cuentas con tope.
  function brubankMax(sel) {
    const list = D.brubank || REF.brubank;
    return list.find((b) => !!b.seleccionada === sel) || REF.brubank[sel ? 1 : 0];
  }
  function pesoRate(src, ars = 0) {
    const daily = (tna) => (d) => (1 + tna / 36500) ** d;
    const mk = (tna, label, short, extra = {}) => ({ label, short, tna, growth: daily(tna), ...extra });
    const r = (k) => (D[k]?.rendimientos || REF[k].rendimientos);
    switch (src) {
      case 'mp30': {
        const m = r('fciMp').unMes / 100;
        return { label: 'Mercado Pago', short: 'Mercado Pago', tna: ((1 + m) ** (1 / 30) - 1) * 36500, growth: (d) => (1 + m) ** (d / 30) };
      }
      case 'arq7': return mk(r('fciArq').tnaEstimada, 'ARQ Pesos', 'ARQ Pesos');
      case 'sbs': return mk(r('fciSbsAhorro').tnaEstimada, 'SBS Ahorro Pesos (Brubank)', 'SBS Ahorro');
      case 'bru':
      case 'bruSel': {
        const b = brubankMax(src === 'bruSel');
        const tope = b.tope || Infinity;
        const part = ars > tope ? tope / ars : 1;
        const g = daily(b.tna);
        return {
          label: 'Brubank Cuenta Max', short: 'Cuenta Max', tna: b.tna * part, tope, capped: ars > tope,
          growth: (d) => part * g(d) + (1 - part),
        };
      }
      case 'manual': return mk(num('pesoTnaManual', 20), 'tu tasa en pesos', 'tu tasa');
      default: return mk(r('fciMp').tnaEstimada, 'Mercado Pago', 'Mercado Pago');
    }
  }

  function realizedMonthly(days) {
    const h = D.histCripto;
    if (!h || h.length < 10) return null;
    const last = h.at(-1);
    const tLast = parseDate(last[0]);
    let base = null;
    for (let i = h.length - 1; i >= 0; i--) if (parseDate(h[i][0]) <= tLast - days * DAY) { base = h[i]; break; }
    if (!base) return null;
    return (last[2] / base[2]) ** (MONTH / ((tLast - parseDate(base[0])) / DAY)) - 1;
  }
  function remMonthly() {
    const rows = remRows('tc').filter((r) => r.periodoDesde && r.mediana > 0);
    if (rows.length < 2) return null;
    const months = ymOf(parseDate(rows.at(-1).periodoDesde)) - ymOf(parseDate(rows[0].periodoDesde));
    return months > 0 ? (rows.at(-1).mediana / rows[0].mediana) ** (1 / months) - 1 : null;
  }

  const SCN_NAMES = { rem: ['REM', 'Lo que espera el mercado'], m1: ['1 mes', 'Ritmo del último mes'], m3: ['3 meses', 'Ritmo de 3 meses'], m12: ['12 meses', 'Ritmo de 12 meses'], techo: ['techo', 'Toca el techo de la banda'], cero: ['quieto', 'Dólar quieto'], manual: ['tuyo', 'Tu estimación'] };
  function scenarios(q, t0) {
    const list = [];
    const byRate = (id, m) => { if (fin(m)) list.push({ id, m, path: (d) => q.ask * (1 + m) ** (d / MONTH) }); };
    byRate('rem', remMonthly());
    byRate('m1', realizedMonthly(30));
    byRate('m3', realizedMonthly(90));
    byRate('m12', realizedMonthly(365));
    if (q.mayorista > 0 && ceilAt(t0)) list.push({ id: 'techo', path: (d) => ceilAt(t0 + d * DAY) * (q.ask / q.mayorista) });
    byRate('cero', 0);
    byRate('manual', num('depManual', 2) / 100);
    return list.map((s) => ({ ...s, short: SCN_NAMES[s.id][0], name: SCN_NAMES[s.id][1] }));
  }

  function compute() {
    const t0 = todayUTC();
    const q = quotes();
    const h = Math.max(1, Math.round(num('horizon', 30)));
    const Q = num('amtUsdc', 0);
    const Qc = Q > 0 ? Q : 1000;
    const yArq = num('yArq', 0) / 100;
    const yB = num('yBofa', 0) / 100;
    const peso = pesoRate($('#pesoSrc').value, Qc * q.bid);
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
      return { ...s, Ah, dep, depM: (1 + dep) ** (MONTH / h) - 1, Up, Uu, diff: Up / Uu - 1 };
    });
    const selId = $('#scenario').value;
    const sel = scn.find((s) => s.id === selId) || scn.find((s) => s.id === 'm3') || scn[0];
    return { t0, q, h, Q, Qc, yArq, yB, peso, Gp, Gu, Astar, be, beM, scn, sel };
  }

  // Suba mensual del dólar con la que una opción en pesos empata con quedarse en USDC.
  function cutoff(m, src) {
    const p = pesoRate(src, m.Qc * m.q.bid);
    const be = (m.q.bid * p.growth(m.h)) / m.Gu / m.q.ask - 1;
    return { p, beM: (1 + be) ** (MONTH / m.h) - 1 };
  }

  // ---------------------------------------------------------------- veredicto
  function renderVerdict(m) {
    const { sel, h, Qc, peso, q } = m;
    if (!sel || !(q.bid > 0)) { $('#verdict').textContent = 'Faltan datos'; return; }
    const d = sel.Up - sel.Uu;
    const amount = `${nf(Qc % 1 ? 2 : 0).format(Qc)} USDC`;
    if (Math.abs(sel.diff) < 0.001) {
      $('#verdict').textContent = 'Da casi lo mismo';
      $('#verdictSub').textContent = `La diferencia es de ${nf(2).format(Math.abs(d))} USDC sobre ${amount} a ${h} días.`;
    } else if (d > 0) {
      $('#verdict').textContent = 'Pasá a pesos';
      $('#verdictSub').textContent = `En ${peso.label} terminás con ${nf(2).format(d)} USDC más (sobre ${amount}, a ${h} días).`;
    } else {
      $('#verdict').textContent = 'Quedate en USDC';
      $('#verdictSub').textContent = `Te deja ${nf(2).format(-d)} USDC más que ${peso.label} (sobre ${amount}, a ${h} días).`;
    }
    const v = pct(sel.depM, 1);
    const phrase = {
      rem: `El REM espera ${v}.`, m1: `En el último mes subió ${v}.`, m3: `Los últimos 3 meses promediaron ${v}.`,
      m12: `El último año promedió ${v}.`, techo: `Llegar al techo de la banda en ${h} días equivale a ${v} por mes.`,
      cero: 'Con el dólar quieto, la tasa en pesos gana sola.', manual: `Tu estimación: ${v}.`,
    }[sel.id];
    let capNote = '';
    if (peso.capped) capNote = ` Cuenta Max remunera hasta ${ars(peso.tope, 0)}: con ${ars(Qc * q.bid, 0)} el resto no rinde y la tasa efectiva baja a ${pct(peso.tna / 100, 1)}.`;
    $('#rule').innerHTML = `Los pesos ganan si el dólar sube menos de <b>${pct(m.beM)} por mes</b>. ${esc(phrase)}${esc(capNote)}`;
    renderMeter(m);
  }

  function renderMeter(m) {
    const box = $('#meter');
    const W = Math.max(300, Math.round(box.clientWidth || 340));
    const H = 108;
    const pad = 12;
    const pts = m.scn.filter((s) => s.id !== 'manual' || m.sel.id === 'manual');
    const vals = pts.map((p) => p.depM);
    const lo = Math.min(0, ...vals) * 1.1;
    let hi = Math.max(0.025, m.beM * 2.1, ...vals.filter((v) => v < 0.1)) * 1.08;
    hi = Math.min(hi, 0.12);
    const x = (v) => pad + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - 2 * pad);
    const xb = x(m.beM);
    const pesosC = cssVar('--pesos'), usdcC = cssVar('--usdc');
    const ink = cssVar('--ink'), ink2 = cssVar('--ink-2'), surf = cssVar('--surface');
    const cy = 52;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<rect x="${pad}" y="${cy - 8}" width="${Math.max(0, xb - pad)}" height="16" rx="8" fill="${cssVar('--pesos-wash')}"/>`;
    svg += `<rect x="${xb}" y="${cy - 8}" width="${Math.max(0, W - pad - xb)}" height="16" rx="8" fill="${cssVar('--usdc-wash')}"/>`;
    svg += `<line x1="${xb}" x2="${xb}" y1="${cy - 13}" y2="${cy + 13}" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`;
    // etiquetas de escenarios en dos filas, sin pisarse
    const ends = [-1e9, -1e9];
    const sorted = pts.map((p) => ({ p, x: x(p.depM), out: p.depM > hi })).sort((a, b) => a.x - b.x);
    for (const it of sorted) {
      const label = `${it.p.short} ${nf(1).format(it.p.depM * 100)}%`;
      const w = label.length * 6.3 + 4;
      const lx = Math.max(w / 2, Math.min(W - w / 2, it.x));
      let row = lx - w / 2 >= ends[1] + 5 ? 1 : lx - w / 2 >= ends[0] + 5 ? 0 : 1;
      ends[row] = lx + w / 2;
      it.lx = lx; it.ly = row === 1 ? 33 : 16; it.label = label;
    }
    for (const it of sorted) {
      const selected = it.p.id === m.sel.id;
      const c = it.p.diff > 0 ? pesosC : usdcC;
      const r = selected ? 7 : 5;
      svg += `<text x="${it.lx}" y="${it.ly}" text-anchor="middle" font-size="11.5" font-weight="${selected ? 700 : 450}" fill="${selected ? ink : ink2}">${esc(it.label)}${it.out ? ' ›' : ''}</text>`;
      svg += `<circle cx="${it.x}" cy="${cy}" r="${r}" fill="${c}" stroke="${surf}" stroke-width="2"/>`;
      svg += `<circle class="hit" data-id="${it.p.id}" cx="${it.x}" cy="${cy}" r="14" fill="transparent"><title>${esc(it.p.name)}</title></circle>`;
    }
    const bl = `corte ${nf(2).format(m.beM * 100)}%/mes`;
    const bw = bl.length * 6.6;
    svg += `<text x="${Math.max(bw / 2, Math.min(W - bw / 2, xb))}" y="${cy + 30}" text-anchor="middle" font-size="12" font-weight="700" fill="${ink}">${bl}</text>`;
    svg += `<text x="${pad}" y="${cy + 50}" font-size="11.5" fill="${ink2}">← ganan los pesos</text>`;
    svg += `<text x="${W - pad}" y="${cy + 50}" text-anchor="end" font-size="11.5" fill="${ink2}">gana el USDC →</text>`;
    svg += '</svg>';
    box.innerHTML = svg;
    box.setAttribute('aria-label', `Punto de corte ${pct(m.beM)} por mes. ` + pts.map((p) => `${p.name}: ${pct(p.depM, 1)}`).join('; '));
    box.querySelectorAll('.hit').forEach((c) => c.addEventListener('click', () => { $('#scenario').value = c.dataset.id; saveInputs(); render(); }));
  }

  // ---------------------------------------------------------------- pestañas
  function renderScenarios(m) {
    $('#scnTable thead').innerHTML = `<tr><th>Escenario</th><th class="r">USDC en ${m.h} d</th><th class="r">Pesos vs USDC</th></tr>`;
    $('#scnTable tbody').innerHTML = m.scn.map((s) => `
      <tr class="${s.id === m.sel.id ? 'sel' : ''}">
        <td>${esc(s.name)}<span class="sub">${pct(s.depM)} por mes</span></td>
        <td class="r">${ars(s.Ah, 0)}<span class="sub">${spct(s.dep, 1)}</span></td>
        <td class="r"><span class="${cls(s.diff, 0.001)}">${spct(s.diff)}</span><span class="sub">${nf(2).format(s.Up)} vs ${nf(2).format(s.Uu)}</span></td>
      </tr>`).join('');
    $('#scnNote').textContent = `Vendés a ${ars(m.q.bid)}, dejás los pesos en ${m.peso.label} (${pct(m.peso.tna / 100, 1)} TNA) y recomprás al precio del escenario. USDC en ARQ: ${pct(m.yArq)} anual.`;
  }

  // Fondos de Brubank (SBS) y recetas
  function fundList() {
    const list = (D.fciSbs || []).slice();
    if (!list.length && D.fciSbsAhorro) list.push({ slug: 'sbs-ahorro-pesos-clase-a', ...D.fciSbsAhorro, tipoRenta: 'Mercado de Dinero', moneda: 'Peso Argentino', plazoLiquidacionDias: 0 });
    return list;
  }
  // Los fondos SBS de la oferta minorista de Brubank primero; el resto, plegado.
  const SBS_MAIN = ['sbs-ahorro-pesos-clase-a', 'sbs-pesos-plus-clase-a', 'sbs-gestion-renta-fija-clase-a', 'sbs-renta-pesos-clase-a', 'sbs-balanceado-clase-a', 'sbs-acciones-argentina-clase-a', 'sbs-liquidez-usd-clase-a', 'sbs-renta-dolar-argentina-clase-a'];
  const shortFund = (n) => n.replace(/ - Clase [A-Z]$/i, '').replace(/^SBS /, '');
  const isUsd = (f) => /d[oó]lar/i.test(f.moneda || '');
  function usd12(f, dev12) {
    const r = f.rendimientos?.doceMeses;
    if (!fin(r)) return null;
    return isUsd(f) ? r / 100 : fin(dev12) ? (1 + r / 100) / (1 + dev12) - 1 : null;
  }
  function renderBrubank(m) {
    const dev12 = fin(realizedMonthly(365)) ? (1 + realizedMonthly(365)) ** (365 / MONTH) - 1 : null;
    const arsAmt = m.Qc * m.q.bid;
    const rows = [];
    for (const [src, name] of [['bru', 'Cuenta Max'], ['bruSel', 'Cuenta Max (cartera seleccionada)'], ['sbs', 'FCI SBS Ahorro Pesos']]) {
      const { p, beM } = cutoff(m, src);
      const sub = src === 'sbs' ? 'fondo money market, rescate inmediato' : `hasta ${ars(p.tope, 0)}${p.capped ? `; con tu monto rinde ${pct(p.tna / 100, 1)} efectivo` : ''}`;
      rows.push(`<div><dt>${name}<small>${sub}</small></dt><dd>${pct((src === 'sbs' ? p.tna : brubankMax(src === 'bruSel').tna) / 100, 1)} TNA<small>corte ${pct(beM)}/mes</small></dd></div>`);
    }
    $('#bruAccounts').innerHTML = rows.join('');
    const vig = brubankMax(false).vigencia;
    $('#bruNote').textContent = `"Corte": suba mensual del dólar hasta la que conviene pasar ${nf(0).format(m.Qc)} USDC (${ars(arsAmt, 0)}) a esa opción por ${m.h} días. Con el escenario elegido el dólar sube ${pct(m.sel?.depM)} por mes.${vig ? ` Tasas de Cuenta Max vigentes desde ${vig}.` : ''}`;

    const funds = fundList();
    const vals = funds.map((f) => usd12(f, dev12)).filter(fin);
    const span = Math.max(0.1, ...vals.map(Math.abs));
    const fundRow = (f) => {
      const r = f.rendimientos || {};
      const u = usd12(f, dev12);
      const wPct = fin(u) ? (Math.abs(u) / span) * 50 : 0;
      const bar = fin(u) ? `<i style="${u >= 0 ? 'left:50%' : 'right:50%'};width:${wPct}%;background:var(${u >= 0 ? '--pesos' : '--usdc'})"></i>` : '';
      return `<div class="mrow"><div class="n">${esc(shortFund(f.nombre))}<small>${esc(f.tipoRenta || '')}${isUsd(f) ? ' en USD' : ''} · rescate ${f.plazoLiquidacionDias ? `${f.plazoLiquidacionDias * 24} h` : 'inmediato'} · 30 d ${spct(r.unMes / 100, 1)}</small></div>
        <div class="bar" aria-hidden="true">${bar}</div><div class="v ${cls(u, 0.0005)}">${spct(u, 1)}</div></div>`;
    };
    const main = SBS_MAIN.map((s) => funds.find((f) => f.slug === s)).filter(Boolean);
    const rest = funds.filter((f) => !SBS_MAIN.includes(f.slug));
    $('#sbsList').innerHTML = (main.length ? main : funds).map(fundRow).join('') || '<p class="fine">Cargando fondos…</p>';
    $('#sbsMore').hidden = !rest.length || !main.length;
    $('#sbsMoreN').textContent = rest.length;
    $('#sbsRest').innerHTML = rest.map(fundRow).join('');
    $('#sbsHead').innerHTML = '<span>Fondo</span><span>12 meses, en USD</span>';

    // Recetas: mezcla de fondos con los % que muestra la app
    const opts = funds.map((f) => `<option value="${esc(f.slug)}">${esc(shortFund(f.nombre))}</option>`).join('');
    const box = $('#recipeRows');
    if (box.dataset.n !== String(funds.length) || box.dataset.rows !== String(recipe.length)) {
      box.innerHTML = recipe.map((r, i) => `<select data-i="${i}" class="rf">${opts}</select><input data-i="${i}" class="rw" type="number" inputmode="decimal" min="0" max="100" step="any" value="${r.w}" aria-label="Porcentaje">`).join('');
      box.querySelectorAll('.rf').forEach((s) => { s.value = recipe[s.dataset.i].slug; });
      box.dataset.n = String(funds.length);
      box.dataset.rows = String(recipe.length);
    }
    const bySlug = Object.fromEntries(funds.map((f) => [f.slug, f]));
    let tw = 0, r30 = 0, r12 = 0, ru = 0, ok = true;
    for (const it of recipe) {
      const f = bySlug[it.slug];
      if (!f || !(it.w > 0)) continue;
      tw += it.w;
      const rr = f.rendimientos || {};
      const u = usd12(f, dev12);
      if (!fin(rr.unMes) || !fin(rr.doceMeses) || !fin(u)) ok = false;
      r30 += it.w * (isUsd(f) ? (1 + rr.unMes / 100) * (1 + (realizedMonthly(30) ?? 0)) - 1 : rr.unMes / 100);
      r12 += it.w * (isUsd(f) ? (1 + rr.doceMeses / 100) * (1 + (dev12 ?? 0)) - 1 : rr.doceMeses / 100);
      ru += it.w * u;
    }
    $('#recipeOut').innerHTML = tw > 0 && ok
      ? `Tu receta (${nf(0).format(tw)}%): <b>${spct(r30 / tw, 1)}</b> en 30 días y <b>${spct(r12 / tw, 1)}</b> en 12 meses en pesos; medido en dólares, <b class="${cls(ru / tw)}">${spct(ru / tw, 1)}</b> en 12 meses (USDC en ARQ: ${spct(m.yArq, 1)}).`
      : 'Elegí fondos y porcentajes.';
  }

  function renderInflation(m) {
    const { h, t0, sel, q, yArq, yB } = m;
    const PiAR = inflFactorAR(t0, h);
    const PiUS = (1 + usInfl()) ** (h / 365);
    const inf = (D.inflacion || []).slice(-12);
    const i12 = inf.length === 12 ? inf.reduce((f, r) => f * (1 + r.valor / 100), 1) - 1 : null;
    const us = D.usCpi || REF.usCpi;
    const usIdx = us.periodo ? +us.periodo.slice(0, 4) * 12 + (+us.periodo.slice(5, 7) - 1) : null;
    const last = inf.at(-1);
    $('#inflStats').innerHTML = [
      ['Último mes', last ? pct(last.valor / 100, 1) : '—', last ? 'INDEC ' + monthLabel(ymOf(parseDate(last.fecha))) : ''],
      [`Próximos ${h} d`, pct(PiAR - 1, 1), 'REM'],
      ['12 meses', pct(i12, 1), 'Argentina'],
      ['EE.UU.', pct(usInfl(), 1), usIdx ? 'anual a ' + monthLabel(usIdx) : ''],
    ].map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}<small>${esc(c)}</small></dd></div>`).join('');

    const opts = [];
    if (sel) {
      const r = sel.Ah / q.ask;
      const Gu = (1 + yArq) ** (h / 365);
      opts.push(['USDC en ARQ', Gu, Gu * r]);
      for (const src of ['mp7', 'arq7', 'bru', 'sbs']) {
        const p = pesoRate(src, m.Qc * q.bid);
        const G = p.growth(h);
        opts.push([p.label, (q.bid * G) / sel.Ah, G]);
      }
      const Gb = (1 + yB) ** (h / 365);
      opts.push(['USD en Bank of America', Gb, Gb * r]);
    }
    $('#realTable tbody').innerHTML = opts.map(([name, Mu, Ma]) => {
      const ra = Ma / PiAR - 1;
      const ru = Mu / PiUS - 1;
      return `<tr><td>${esc(name)}</td><td class="r ${cls(Mu - 1, 1e-4)}">${spct(Mu - 1)}</td><td class="r ${cls(ra, 1e-4)}">${spct(ra)}</td><td class="r ${cls(ru, 1e-4)}">${spct(ru)}</td></tr>`;
    }).join('');
    $('#realTable thead').innerHTML = `<tr><th>En ${h} días</th><th class="r">En USD</th><th class="r">Real AR</th><th class="r">Real EE.UU.</th></tr>`;

    const c12 = realizedMonthly(365);
    const dev12 = fin(c12) ? (1 + c12) ** (365 / MONTH) - 1 : null;
    const mp12 = (D.fciMp?.rendimientos || REF.fciMp.rendimientos).doceMeses / 100;
    if (fin(i12) && fin(dev12)) {
      const mpReal = (1 + mp12) / (1 + i12) - 1;
      const usdReal = ((1 + dev12) * (1 + yArq)) / (1 + i12) - 1;
      $('#pastLine').innerHTML = `En 12 meses Mercado Pago rindió <b>${spct(mp12, 1)}</b>, el dólar subió <b>${spct(dev12, 1)}</b> y la inflación fue <b>${pct(i12, 1)}</b>. Gastando en pesos, MP perdió ${pct(-mpReal, 1)} de poder de compra y el USDC ${pct(-usdReal, 1)}.`;
    }
  }

  function histWindows(H, yArq) {
    const cr = D.histCripto, mp = D.histMp;
    if (!cr?.length || !mp?.length) return null;
    const crT = cr.map((r) => [parseDate(r[0]), r[1], r[2]]);
    const mpT = mp.map((r) => [parseDate(r[0]), r[1]]).sort((a, b) => a[0] - b[0]);
    const at = (arr, t) => {
      let lo = 0, hi = arr.length - 1, ans = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
      return ans >= 0 ? arr[ans] : null;
    };
    const tEnd = Math.min(crT.at(-1)[0], mpT.at(-1)[0]);
    const gU = (1 + yArq) ** (H / 365);
    const out = [];
    for (let s = tEnd - (H + 365) * DAY; s <= tEnd - H * DAY; s += DAY) {
      const e = s + H * DAY;
      const v0 = at(mpT, s), v1 = at(mpT, e), c0 = at(crT, s), c1 = at(crT, e);
      if (!v0 || !v1 || !c0 || !c1 || s - c0[0] > 5 * DAY) continue;
      out.push({ s, e, r: ((v1[1] / v0[1]) * (c0[1] / c1[2])) / gU - 1 });
    }
    return out;
  }
  function chartOpts(yFmt) {
    const ink2 = cssVar('--ink-2');
    return {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: cssVar('--surface'), titleColor: cssVar('--ink'), bodyColor: cssVar('--ink'),
          borderColor: cssVar('--axis'), borderWidth: 1, padding: 9, boxPadding: 4,
          titleFont: { family: FONT }, bodyFont: { family: FONT },
        },
      },
      scales: {
        x: { grid: { display: false }, border: { color: cssVar('--axis') }, ticks: { color: ink2, maxRotation: 0, autoSkip: true, maxTicksLimit: 5, font: { size: 11, family: FONT } } },
        y: { grid: { color: cssVar('--line') }, border: { display: false }, ticks: { color: ink2, font: { size: 11, family: FONT }, callback: yFmt, maxTicksLimit: 6 } },
      },
    };
  }
  function renderHist(m) {
    const H = Math.min(180, Math.max(7, m.h));
    const w = histWindows(H, m.yArq);
    $('#histLead').textContent = `Ventanas de ${H} días que empezaron en el último año: pasabas a pesos en Mercado Pago y volvías a USDC al final.`;
    if (!w?.length) { $('#histSummary').textContent = 'Cargando histórico…'; return; }
    const pos = w.filter((x) => x.r > 0).length;
    const last = w.at(-1);
    const worst = w.reduce((a, b) => (b.r < a.r ? b : a));
    $('#histSummary').innerHTML = `Los pesos ganaron en <b>${pos} de ${w.length}</b> ventanas (${pct(pos / w.length, 0)}). La última (${dLabel(last.s, false)} → ${dLabel(last.e, false)}) dio <b class="${cls(last.r)}">${spct(last.r)}</b>; la peor, ${spct(worst.r)}.`;
    $('#histLegend').innerHTML = '<span class="k"><span class="sw" style="background:var(--pesos)"></span>Ganaron los pesos</span><span class="k"><span class="sw" style="background:var(--usdc)"></span>Ganó el USDC</span>';
    $('#histTable tbody').innerHTML = w.slice().reverse().filter((_, i) => i % 7 === 0).map((x) =>
      `<tr><td>${dLabel(x.s)}</td><td>${dLabel(x.e)}</td><td class="r ${cls(x.r)}">${spct(x.r)}</td></tr>`).join('');
    if (!window.Chart || activeTab !== 'hist') return;
    const pc = cssVar('--pesos'), uc = cssVar('--usdc');
    const o = chartOpts((v) => nf(0).format(v) + '%');
    o.plugins.tooltip.callbacks = { title: (it) => { const x = w[it[0].dataIndex]; return `${dLabel(x.s)} → ${dLabel(x.e)}`; }, label: (it) => ` Pesos vs USDC: ${spct(it.raw / 100)}` };
    charts.hist?.destroy();
    charts.hist = new Chart($('#histChart'), {
      type: 'bar',
      data: { labels: w.map((x) => dLabel(x.s)), datasets: [{ data: w.map((x) => x.r * 100), backgroundColor: w.map((x) => (x.r >= 0 ? pc : uc)), borderRadius: 2, borderSkipped: 'start', barPercentage: 1, categoryPercentage: 0.85 }] },
      options: o,
    });
  }

  function renderMarket(m) {
    const { q } = m;
    const d = q.dol;
    const ceil = ceilAt(m.t0);
    const row = (a, b, c = '') => `<div><dt>${a}</dt><dd>${b}${c ? `<small>${c}</small>` : ''}</dd></div>`;
    const mpR = (D.fciMp?.rendimientos || REF.fciMp.rendimientos);
    $('#mktList').innerHTML = [
      row('USDC en ARQ', `${ars(q.liveBid)} / ${ars(q.liveAsk)}`, `vendés / comprás · costo ida y vuelta ${pct(1 - q.liveBid / q.liveAsk)}`),
      d.bolsa && row('MEP', ars(d.bolsa.venta)),
      d.contadoconliqui && row('CCL', ars(d.contadoconliqui.venta)),
      d.mayorista && row('Mayorista', ars(d.mayorista.venta), ceil ? `techo de la banda ${ars(ceil, 0)} (${pct(ceil / d.mayorista.venta - 1, 1)} arriba)` : ''),
      d.oficial && row('Oficial', ars(d.oficial.venta)),
      row('Mercado Pago', `${pct(mpR.tnaEstimada / 100, 1)} TNA`, `${pct(mpR.unMes / 100)} en 30 días`),
    ].filter(Boolean).join('');
    const ex = Object.entries(D.usdc || {}).filter(([, v]) => v && typeof v === 'object' && (v.totalBid > 0 || v.bid > 0))
      .map(([k, v]) => ({ k, name: EX_NAMES[k] || k, bid: v.totalBid || v.bid, ask: v.totalAsk || v.ask })).sort((a, b) => b.bid - a.bid);
    $('#exTable tbody').innerHTML = ex.map((e) => `<tr class="${e.k === 'dolarapp' ? 'sel' : ''}"><td>${esc(e.name)}</td><td class="r">${ars(e.bid)}</td><td class="r">${e.ask > 0 ? ars(e.ask) : '—'}</td></tr>`).join('');

    const ceilH = ceilAt(m.t0 + m.h * DAY);
    $('#bandSummary').textContent = ceil ? `El techo sigue a la inflación con dos meses de rezago: en ${m.h} días estaría en ~${ars(ceilH, 0)}. Si el USDC queda debajo de la línea de equilibrio, ganan los pesos.` : '';
    const c1 = cssVar('--s1'), c2 = cssVar('--s2'), c3 = cssVar('--s3'), ref = cssVar('--ref');
    $('#bandLegend').innerHTML = [['ln', c1, 'USDC'], ['ln', c2, 'Mayorista'], ['ln dash', ref, 'Techo de la banda'], ['ln', c3, 'Equilibrio']]
      .map(([k, c, t]) => `<span class="k"><span class="${k}" style="background:${c}"></span>${t}</span>`).join('');
    if (!window.Chart || activeTab !== 'mkt') return;
    const crMap = new Map((D.histCripto || []).map((r) => [r[0], r[2]]));
    const mayMap = new Map((D.histMayorista || []).map((r) => [r[0], r[2]]));
    const labels = [], sCr = [], sMay = [], sCeil = [], sCeilF = [], sBe = [];
    const tEnd = m.t0 + Math.max(m.h, 30) * DAY;
    for (let t = Math.max(Date.UTC(2026, 0, 1), m.t0 - 300 * DAY); t <= tEnd; t += DAY) {
      const k = isoDay(t);
      const today = t === m.t0;
      labels.push(dLabel(t));
      sCr.push(t <= m.t0 ? (today && q.liveAsk ? q.liveAsk : crMap.get(k) ?? null) : null);
      sMay.push(t <= m.t0 ? (today && q.mayorista ? q.mayorista : mayMap.get(k) ?? null) : null);
      const c = ceilAt(t);
      sCeil.push(t <= m.t0 ? c : null);
      sCeilF.push(t >= m.t0 ? c : null);
      const dd = (t - m.t0) / DAY;
      sBe.push(dd >= 0 && dd <= m.h ? (q.bid * m.peso.growth(dd)) / (1 + m.yArq) ** (dd / 365) : null);
    }
    const line = (label, data, color, extra = {}) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0, spanGaps: true, ...extra });
    const o = chartOpts((v) => '$' + nf(0).format(v));
    o.plugins.tooltip.filter = (it) => it.raw !== null;
    o.plugins.tooltip.callbacks = { label: (it) => ` ${it.dataset.label}: ${ars(it.raw, 0)}` };
    charts.band?.destroy();
    charts.band = new Chart($('#bandChart'), {
      type: 'line',
      data: { labels, datasets: [line('USDC', sCr, c1), line('Mayorista', sMay, c2), line('Techo', sCeil, ref, { borderDash: [5, 4] }), line('Techo proyectado', sCeilF, ref, { borderDash: [2, 4] }), line('Equilibrio', sBe, c3)] },
      options: o,
    });
  }

  function renderBofa(m) {
    const B = num('amtBofa', 0);
    const Bc = B > 0 ? B : 1000;
    const fee = num('achFee', 0);
    const tr = Math.max(0, Math.round(num('achDays', 0)));
    const { h, yArq, yB, q, sel } = m;
    const net = Math.max(Bc - fee, 0);
    const hh = Math.max(h - tr, 0);
    const peso = pesoRate($('#pesoSrc').value, net * q.bid);
    const stay = Bc * (1 + yB) ** (h / 365);
    const toArq = net * (1 + yArq) ** (hh / 365);
    const toPesos = sel ? (net * q.bid * peso.growth(hh)) / sel.Ah : NaN;
    const rows = [['Dejarlos en BofA', `${pct(yB)} anual`, stay], ['A ARQ, en USDC', `ACH ${usd(fee)} · ${tr} días`, toArq], [`A ARQ y a ${peso.short}`, `escenario: ${sel?.name || '—'}`, toPesos]];
    $('#bofaTable tbody').innerHTML = rows.map(([a, d, v], i) => `<tr><td>${esc(a)}<span class="sub">${esc(d)}</span></td><td class="r">${usd(v)}</td><td class="r">${i ? `<span class="${cls(v - stay, 0.005)}">${snum(v - stay)}</span>` : '—'}</td></tr>`).join('');
    const gain = (Bc * (yArq - yB)) / 365;
    $('#bofaNote').textContent = gain > 0
      ? `Sobre ${usd(Bc)} a ${h} días. Mover a ARQ se paga en ~${nf(0).format(Math.ceil(fee / gain) + tr)} días; antes de eso, el costo del ACH pesa más que la diferencia de tasa.`
      : `Sobre ${usd(Bc)} a ${h} días. Con estas tasas, mover a ARQ para quedarte en dólares no recupera el costo del ACH.`;
  }

  function renderStatus() {
    const core = ['usdc', 'dolares', 'fciMp'];
    const kinds = core.map((c) => ST[c]?.kind);
    if (kinds.every((k) => k === 'live')) {
      $('#liveDot').className = 'dot dot-live';
      $('#liveText').textContent = `En vivo ${hhmm(Math.max(...core.map((c) => new Date(ST[c].at).getTime())))}`;
    } else if (kinds.some((k) => k === 'live' || k === 'snap')) {
      $('#liveDot').className = 'dot dot-snap';
      $('#liveText').textContent = snapshotAt ? `Respaldo ${ago(snapshotAt)}` : 'Datos parciales';
    } else {
      $('#liveDot').className = 'dot dot-err';
      $('#liveText').textContent = 'Sin conexión';
    }
    $('#sources').innerHTML = Object.entries(SOURCE_INFO).map(([key, [what, who, url]]) => {
      const st = ST[key];
      const k = st?.kind || 'ref';
      const txt = k === 'live' ? `en vivo ${hhmm(st.at)}` : k === 'snap' ? `${BY_SNAPSHOT.has(key) ? 'cada 2 h' : 'respaldo'}, ${ago(st.at)}` : k === 'err' ? 'no disponible' : 'valor de referencia';
      return `<li><span class="dot ${k === 'live' ? 'dot-live' : k === 'snap' ? 'dot-snap' : k === 'err' ? 'dot-err' : 'dot-wait'}"></span><span>${esc(what)}: <a href="${url}" target="_blank" rel="noopener">${esc(who)}</a>, ${txt}</span></li>`;
    }).join('');
  }

  // ---------------------------------------------------------------- ciclo
  let last = null;
  function render() {
    const h = Math.round(num('horizon', 30));
    document.querySelectorAll('.chips button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.h === h)));
    $('#pesoManualWrap').hidden = $('#pesoSrc').value !== 'manual';
    $('#depManualWrap').hidden = $('#scenario').value !== 'manual';
    const m = compute();
    last = m;
    for (const fn of [renderVerdict, renderScenarios, renderBrubank, renderInflation, renderBofa, renderStatus]) {
      try { fn(m); } catch (e) { console.error(fn.name, e); }
    }
    clearTimeout(render.t);
    render.t = setTimeout(() => {
      try { renderHist(m); } catch (e) { console.error(e); }
      try { renderMarket(m); } catch (e) { console.error(e); }
    }, 80);
  }

  function setTab(id) {
    activeTab = id;
    document.querySelectorAll('.tabs button').forEach((b) => {
      const on = b.dataset.tab === id;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      $('#p-' + b.dataset.tab).hidden = !on;
    });
    saveInputs();
    if (last) { renderHist(last); renderMarket(last); }
  }

  async function init() {
    restoreInputs();
    for (const [k, v] of Object.entries(REF)) setData(k, v, 'ref', '2026-12-03T15:00:00Z');
    document.querySelectorAll('.verdict input, .verdict select').forEach((el) => el.addEventListener('input', () => { saveInputs(); render(); }));
    document.querySelectorAll('.chips button').forEach((b) => b.addEventListener('click', () => { $('#horizon').value = b.dataset.h; saveInputs(); render(); }));
    const tabs = [...document.querySelectorAll('.tabs button')];
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => setTab(b.dataset.tab));
      b.addEventListener('keydown', (e) => {
        const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
        if (j === null) return;
        const t = tabs[(j + tabs.length) % tabs.length];
        t.focus();
        setTab(t.dataset.tab);
      });
    });
    $('#recipeRows').addEventListener('input', (e) => {
      const i = +e.target.dataset.i;
      if (e.target.classList.contains('rf')) recipe[i].slug = e.target.value;
      if (e.target.classList.contains('rw')) recipe[i].w = parseFloat(e.target.value) || 0;
      saveInputs();
      render();
    });
    $('#recipeAdd').addEventListener('click', () => { if (recipe.length < 5) { recipe.push({ slug: recipe.at(-1)?.slug, w: 0 }); saveInputs(); render(); } });
    $('#recipeReset').addEventListener('click', () => { recipe = [{ slug: 'sbs-ahorro-pesos-clase-a', w: 100 }]; saveInputs(); render(); });
    $('#recipeNames').textContent = RECETAS.join(', ');
    $('#refreshBtn').addEventListener('click', () => { $('#liveText').textContent = 'Actualizando…'; loadLive(['usdc', 'dolares', 'fciMp', 'fciArq', 'fciSbsAhorro']).then(render); });
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', render);
    let rw = 0;
    window.addEventListener('resize', () => { if (window.innerWidth !== rw) { rw = window.innerWidth; if (last) renderMeter(last); } });
    setTab(activeTab);
    render();

    await loadSnapshot();
    render();
    await loadLive(['usdc', 'dolares', 'fciMp', 'fciArq', 'fciSbsAhorro', 'inflacion', 'rem', 'cuentasUsd']);
    render();
    const missing = ['histCripto', 'histMayorista', 'histMp'].filter((k) => !ST[k] || ST[k].kind === 'ref');
    if (missing.length) { await loadLive(missing); render(); }
    setInterval(() => { if (document.visibilityState === 'visible') loadLive(['usdc', 'dolares']).then(render); }, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') loadLive(['usdc', 'dolares']).then(render); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
