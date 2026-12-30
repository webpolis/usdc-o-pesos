/* ¿Dólares o pesos? — la parte que se ve y se toca. Las cuentas están en modelo.js */
import {
  P, D, ESTADO, FUENTES, LUGARES, ESCENARIOS, MES, DIA, leerParametros, guardarParametros, cargarSnapshot, cargarVivo,
  hayDatos, calcular, aMensual, ranking, traerBofa, fondos, changuito, inflaciones, semanas, serieTecho, techo, lugarDisponible, fecha,
} from './modelo.js?v=3';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const fin = Number.isFinite;
const nfs = {};
const n = (v, d = 0) => (nfs[d] ||= new Intl.NumberFormat('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d })).format(v);
const signo = (v, d) => { const r = +Math.abs(v).toFixed(d); return (r === 0 ? '' : v > 0 ? '+' : '−') + n(r, d); };
const pct = (v, d = 1) => signo(v * 100, d) + '%';
const pctS = (v, d = 1) => n(v * 100, d) + '%';
const pesos = (v, d = 0) => '$' + n(v, d);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ico = (id, c = '') => `<svg class="i ${c}"><use href="#i-${id}"/></svg>`;
const color = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const ancho = matchMedia('(min-width: 980px)');
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dia = (t) => { const d = new Date(t); return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`; };
const PLAZOS = { 7: '7 días', 30: '1 mes', 90: '3 meses', 180: '6 meses', 365: '1 año' };
const plazo = (h) => PLAZOS[h] || `${h} días`;

let m = null;          // último cálculo
let ganador = null;    // para festejar solo cuando cambia
let escala = null;     // escala fija mientras (y después de) arrastrar la moneda
let verTodos = false;
let semanaSel = null;

/* ------------------------------------------------------------ contador animado */
const contando = new WeakMap();
function contar(el, a, formato, ya = false) {
  const de = contando.get(el)?.v ?? 0;
  cancelAnimationFrame(contando.get(el)?.raf);
  if (ya || quieto.matches || Math.abs(a - de) < 1e-9) { contando.set(el, { v: a }); el.textContent = formato(a); return; }
  const t0 = performance.now();
  const paso = (t) => {
    const k = Math.min(1, (t - t0) / 900);
    const v = de + (a - de) * (1 - (1 - k) ** 3);
    el.textContent = formato(v);
    contando.set(el, { v, raf: k < 1 ? requestAnimationFrame(paso) : 0 });
  };
  contando.set(el, { v: de, raf: requestAnimationFrame(paso) });
}

/* ------------------------------------------------------------ la carrera */
function calcularEscala() {
  const base = 1.03 ** (m.h / MES) - 1;
  const a = [m.pesos, m.sel.dolar];
  const hi = Math.max(base, m.pesos * 1.3, m.sel.dolar * 1.12);
  return { lo: Math.min(0, ...a) * 1.15, hi, h: m.h };
}
const MARGEN = [44, 40];
const equis = (v, W) => MARGEN[0] + ((v - escala.lo) / (escala.hi - escala.lo)) * (W - MARGEN[0] - MARGEN[1]);

function correr(arrastrando = false) {
  const { pesos: a, sel, h } = m;
  const quien = m.empate ? 'empate' : sel.dif > 0 ? 'pesos' : 'dolar';
  document.body.dataset.gana = quien;
  $('meta[name=theme-color]').content = color(`--cielo-${quien}`);
  if (!escala || escala.h !== h || (P.esc !== 'manual' && !arrastrando)) escala = calcularEscala();
  $('#pista').classList.toggle('arrastra', arrastrando);

  const W = $('#callePesos').clientWidth;
  const x0 = equis(0, W);
  const mover = (calle, movil, v, radio) => {
    const x = Math.max(8, Math.min(W - 8, equis(v, W)));
    movil.style.setProperty('--x', x + 'px');
    movil.style.setProperty('--rot', ((x - x0) / (2 * Math.PI * radio)) * 360 + 'deg');
    const e = calle.querySelector('.estela');
    e.style.left = Math.min(x, x0) + 'px';
    e.style.width = Math.abs(x - x0) + 'px';
    return x;
  };
  $('#llegada').style.setProperty('--x', mover($('#callePesos'), $('#bici'), a, 13) + 'px');
  mover($('#calleDolar'), $('#moneda'), sel.dolar, 27);
  const d = Math.max(Math.abs(a), Math.abs(sel.dolar)) < 0.1 ? 2 : 1;
  const marca = (g) => (g ? ico('trophy') : '');
  $('#pasoPesos').innerHTML = marca(quien === 'pesos') + pct(a, d);
  $('#pasoDolar').innerHTML = marca(quien === 'dolar') + pct(sel.dolar, d);
  $('#carrilPesos').classList.toggle('gano', quien === 'pesos');
  $('#carrilDolar').classList.toggle('gano', quien === 'dolar');
  $('#dolarComo').textContent = ESCENARIOS[sel.id][1];

  const mon = $('#moneda');
  mon.setAttribute('aria-valuemin', (aMensual(Math.max(-0.5, escala.lo), h) * 100).toFixed(1));
  mon.setAttribute('aria-valuemax', (aMensual(escala.hi, h) * 100).toFixed(1));
  mon.setAttribute('aria-valuenow', (aMensual(sel.dolar, h) * 100).toFixed(1));
  mon.setAttribute('aria-valuetext', `${pct(sel.dolar, d)} en ${plazo(h)}. ${quien === 'pesos' ? 'Ganan los pesos' : quien === 'dolar' ? 'Gana el dólar' : 'Empate'}`);

  if (!arrastrando) dibujarRegla(W);
  $('#titular').innerHTML = { pesos: 'Pasate<br>a pesos', dolar: 'Quedate<br>en dólares', empate: 'Da casi<br>lo mismo' }[quien];
  $('#premio').hidden = false;
  contar($('#ventaja'), Math.abs(m.ventaja), (v) => `+${n(v, 2)} USDC`, arrastrando);
  $('#ventajaDe').textContent = `de ventaja en ${plazo(h)}, con `;
  $('#monto').textContent = `${n(m.Q, m.Q % 1 ? 2 : 0)} USDC`;
  if (ganador !== quien) { if (quien !== 'empate') festejar(quien); ganador = quien; }
}

function dibujarRegla(W) {
  const rango = escala.hi - escala.lo;
  const paso = [0.0025, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5].find((p) => rango / p <= 5) || 1;
  const s = [];
  for (let v = Math.ceil(escala.lo / paso) * paso; v <= escala.hi + 1e-9; v += paso) {
    const x = equis(v, W);
    if (x > W - 14) break;
    s.push(`<span style="left:${x}px">${Math.abs(v) < 1e-9 ? 'Hoy' : n(v * 100, paso < 0.005 ? 2 : paso < 0.01 ? 1 : 0) + '%'}</span>`);
  }
  $('#regla').innerHTML = s.join('');
}

function festejar(quien) {
  if (quieto.matches) return;
  const c = quien === 'pesos' ? ['#9fd2f7', '#ffffff', '#ffc531'] : ['#a5e8c3', '#ffffff', '#ffc531'];
  const caja = $('#papelitos');
  caja.innerHTML = Array.from({ length: 30 }, (_, i) =>
    `<i style="left:${Math.random() * 100}%;background:${c[i % 3]};--x:${Math.random() * 90 - 45}px;--g:${Math.random() * 720 - 360}deg;--d:${1.3 + Math.random() * 1.1}s;--a:${0.35 + Math.random() * 0.5}s"></i>`).join('');
  clearTimeout(festejar.t);
  festejar.t = setTimeout(() => { caja.innerHTML = ''; }, 3400);
}

/* Cada futuro es un dibujito: la línea que sube es el dólar; la punteada, hasta dónde llega la bici. */
function futuros() {
  const orden = ['rem', 'cero', 'm1', 'm3', 'm12', 'techo'].filter((k) => m.esc[k]);
  const vals = orden.filter((k) => k !== 'techo').map((k) => m.esc[k].dolar);
  const lo = Math.min(0, m.pesos, ...vals);
  const hi = Math.max(m.pesos * 2, 0.002, ...vals) * 1.08;
  const y = (v) => 42 - ((Math.min(v, hi) - lo) / (hi - lo)) * 38;
  $('#futuros').innerHTML = orden.map((k) => {
    const e = m.esc[k];
    const gana = Math.abs(e.dif) < 0.0005 ? 'e' : e.dif > 0 ? 'p' : 'd';
    const fuera = e.dolar > hi;
    const xf = fuera ? 58 : 92;
    return `<button type="button" data-e="${k}" aria-pressed="${m.sel.id === k}" aria-label="${esc(ESCENARIOS[k][0])}: el dólar ${pct(e.dolar)}. ${gana === 'p' ? 'Ganan los pesos' : gana === 'd' ? 'Gana el dólar' : 'Empate'}">
      <svg class="dibujo" viewBox="0 0 100 46" preserveAspectRatio="none" aria-hidden="true">
        <line x1="4" x2="96" y1="${y(m.pesos)}" y2="${y(m.pesos)}" stroke="var(--pesos)" stroke-width="2" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
        <line x1="6" y1="${y(0)}" x2="${xf}" y2="${y(e.dolar)}" stroke="var(--dolar)" stroke-width="3.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        ${fuera ? `<path d="M${xf - 9} ${y(e.dolar) + 5}L${xf} ${y(e.dolar)}l1 11" fill="none" stroke="var(--dolar)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ''}
      </svg>
      <span class="n">${ESCENARIOS[k][0]}</span>
      <span class="v">${pct(e.dolar)}<span class="sello ${gana}">${ico({ p: 'bike', d: 'banknote', e: 'equal' }[gana])}</span></span>
    </button>`;
  }).join('');
}

function suma() {
  // tres pasos encadenados, para que la cuenta cierre justo
  const conCosto = (m.gPesos * m.q.bid) / m.q.ask;
  $('#suma').innerHTML = [
    ['piggy-bank', pct(m.gPesos - 1, 2), `rinde ${LUGARES[m.lugar].nombre}`],
    ['repeat', pct(conCosto - m.gPesos, 2), 'cambiar ida y vuelta'],
    ['wallet', pct(1 + m.pesos - conCosto, 2), 'lo que dejás de ganar en USDC'],
  ].map(([i, v, t]) => `<span>${ico(i)}<b>${v}</b>${esc(t)}</span>`).join('') + `<span class="total">${ico('bike')}<b>${pct(m.pesos, 2)}</b>avanza la bici</span>`;
}

/* ------------------------------------------------------------ dónde */
function barra(v, max, min, tipo) {
  const cero = (-min / (max - min)) * 100;
  const w = (Math.abs(v) / (max - min)) * 100;
  return `<div class="barra-d" style="--cero:${cero}%"><i class="${tipo} ${v >= 0 ? 'der' : 'izq'}" style="left:${v >= 0 ? cero : cero - w}%;width:${w}%"></i></div>`;
}
let ordenPrevio = {};
function donde() {
  const r = ranking(m);
  $('#rankDe').textContent = `Lo que ganás o perdés en ${plazo(m.h)} con ${n(m.Q)} USDC, si el dólar ${m.sel.dolar < -0.0005 ? `baja ${pctS(-m.sel.dolar)}` : m.sel.dolar < 0.0005 ? 'queda quieto' : `sube ${pctS(m.sel.dolar)}`}`;
  const max = Math.max(0, ...r.map((x) => x.gana)), min = Math.min(0, ...r.map((x) => x.gana));
  const cierto = max - min || 1;
  const antes = Object.fromEntries($$('#rank li').map((li) => [li.dataset.id, li.getBoundingClientRect().top]));
  $('#rank').innerHTML = r.map((x, i) => {
    const L = LUGARES[x.id];
    const t = L.pesos ? 'p' : 'd';
    const tope = x.t?.recortada ? `<span class="chapa">${ico('lock')}rinde solo hasta ${pesos(x.t.tope / 1e6)} M</span>` : '';
    const adentro = `<span class="icono ${t}">${ico(L.icono)}${i === 0 ? `<span class="oro">${ico('trophy')}</span>` : ''}</span>
      <span class="nm"><span>${esc(L.nombre)} ${x.id === P.lugar ? `<span class="chapa">${ico('bike')}corre hoy</span>` : tope}</span><b>${signo(x.gana, 2)}</b></span>
      ${barra(x.gana, max || cierto * 0.02, min, t)}`;
    return `<li data-id="${x.id}">${adentro}</li>`;
  }).join('');
  if (!quieto.matches) {
    for (const li of $$('#rank li')) { // las filas se deslizan a su nuevo puesto
      const dy = antes[li.dataset.id] - li.getBoundingClientRect().top;
      if (antes[li.dataset.id] && Math.abs(dy) > 2) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(.22,.8,.24,1)' });
    }
  }

  const v = traerBofa();
  $('#vjBofa').textContent = `US$ ${n(v.B)}`;
  $('#vjArq').textContent = `${n(P.yArq, P.yArq % 1 ? 1 : 0)}% al año`;
  $('#vjCosto').textContent = `−US$ ${n(P.fee, P.fee % 1 ? 2 : 0)}`;
  if (!fin(v.dia)) { $('#repago').innerHTML = '<p>No: con estas tasas nunca recuperás el costo del envío.</p>'; return; }
  const total = Math.max(365, v.dia * 1.3);
  const px = (v.dia / total) * 100;
  const d = Math.ceil(v.dia);
  $('#repago').innerHTML = `<div class="linea-t" role="img" aria-label="Recuperás el costo a los ${d} días">
      <i style="left:${px}%"></i><u style="left:${px}%"></u>
      <span class="arriba ${px < 22 ? 'izq' : px > 78 ? 'der' : ''}" style="left:${px < 22 ? 0 : px}%">Recuperás el costo: día ${n(d)}</span>
      <span class="abajo izq" style="left:0">Hoy</span><span class="abajo der" style="left:100%">${total > 366 ? n(total / 365, 1) + ' años' : '1 año'}</span></div>
    <p>${v.anual > 0 ? `Sí, si los dejás más de ${n(d)} días. En un año ganás US$ ${n(v.anual, 2)}.` : `Solo si los dejás más de ${n(d)} días.`}</p>`;
}

function ajies(k) { return k ? `<span class="ajies" role="img" aria-label="Riesgo ${k} de 3">${'<svg class="aji"><use href="#i-aji"/></svg>'.repeat(k)}</span>` : ''; }
function dibujarFondos() {
  const todos = fondos();
  const prin = todos.filter((f) => f.principal >= 0);
  const lista = (verTodos || !prin.length ? todos : prin).slice().sort((a, b) => b.contra - a.contra);
  const max = Math.max(0.01, ...lista.map((f) => f.contra)), min = Math.min(0, ...lista.map((f) => f.contra));
  $('#fondos').innerHTML = lista.map((f) => `<li><span class="nm"><span>${esc(f.nombre)}${ajies(f.picante)}${f.usd ? ' <span class="chapa">en US$</span>' : ''}</span><b>${pct(f.contra)}</b></span>${barra(f.contra, max, min, f.contra >= 0 ? 'p' : 'd')}</li>`).join('');
  $('#masFondos').hidden = !prin.length || todos.length === prin.length;
  $('#masFondos').textContent = verTodos ? 'Ver menos' : `Ver los ${todos.length} fondos`;
}

const sector = (a, b, r = 56) => {
  if (b - a >= 0.9999) return `<circle cx="80" cy="80" r="${r}"`;
  const pt = (t) => [80 + r * Math.sin(t * 2 * Math.PI), 80 - r * Math.cos(t * 2 * Math.PI)].map((z) => z.toFixed(2)).join(' ');
  return `<path d="M80 80L${pt(a)}A${r} ${r} 0 ${b - a > 0.5 ? 1 : 0} 1 ${pt(b)}Z"`;
};
function receta(reconstruir = true) {
  const f = Object.fromEntries(fondos().map((x) => [x.slug, x]));
  if (!Object.keys(f).length) return;
  const tot = P.receta.reduce((s, r) => s + (f[r.slug] ? +r.w : 0), 0);
  let a = 0, da = 0, pic = 0;
  const partes = P.receta.map((r, i) => {
    const w = tot && f[r.slug] ? r.w / tot : 0;
    const s = w > 0 ? sector(a, a + w) + ` fill="var(--r${i + 1})" stroke="var(--papel)" stroke-width="2"/>` : '';
    a += w;
    if (f[r.slug]) { da += w * f[r.slug].contra; pic += w * f[r.slug].picante; }
    return { s, w };
  });
  $('#plato').innerHTML = '<circle class="borde" cx="80" cy="80" r="78"/><circle class="fondo" cx="80" cy="80" r="62"/>' + partes.map((p) => p.s).join('');
  $('#recetaDa').innerHTML = tot ? `<b>${pct(da)}</b>contra el dólar en un año<br>${ajies(Math.round(pic)) || 'Sin picante'}` : 'Mové las barras para servir el plato.';
  if (reconstruir) {
    const ops = Object.values(f).sort((x, y) => x.nombre.localeCompare(y.nombre)).map((x) => `<option value="${esc(x.slug)}">${esc(x.nombre)}</option>`).join('');
    $('#ingredientes').innerHTML = P.receta.map((r, i) => `<div class="ing"><span class="co" style="background:var(--r${i + 1})"></span><select data-i="${i}" aria-label="Fondo ${i + 1}">${ops}</select><b></b><button type="button" data-quitar="${i}" aria-label="Quitar fondo" ${P.receta.length < 2 ? 'hidden' : ''}>${ico('x', 'chico')}</button><input type="range" min="0" max="100" step="5" value="${r.w}" data-i="${i}" aria-label="Porción del fondo ${i + 1}"></div>`).join('');
    $$('#ingredientes select').forEach((s) => { s.value = P.receta[s.dataset.i].slug; });
  }
  $$('#ingredientes b').forEach((b, i) => { b.textContent = n(partes[i].w * 100) + '%'; });
  $('#masIngrediente').hidden = P.receta.length >= 4;
}

/* ------------------------------------------------------------ precios: el changuito */
const COSAS = ['milk', 'apple', 'egg', 'croissant', 'beef', 'carrot', 'banana', 'fish', 'coffee', 'cookie', 'cherry', 'pizza', 'grape', 'citrus', 'soup', 'wheat', 'salad', 'ham', 'cake', 'sandwich', 'nut', 'cup-soda', 'candy', 'ice-cream-cone', 'donut'];
function carrito(titulo, icono, c, r) {
  const faltan = r < 0 ? Math.min(25, Math.round(-r * 25)) : 0;
  const sobran = r > 0 ? Math.min(10, Math.round(r * 25)) : 0;
  const items = COSAS.map((k, i) => `<svg class="i ${i >= 25 - faltan ? 'no' : ''}" style="--k:${i}"><use href="#i-${k}"/></svg>`).join('')
    + COSAS.slice(0, sobran).map((k, i) => `<svg class="i extra" style="--k:${25 + i}"><use href="#i-${k}"/></svg>`).join('');
  const que = Math.abs(r) < 0.005 ? 'Comprás casi lo mismo' : r < 0 ? (faltan ? `De 25 productos, perdés ${faltan}` : 'Comprás un poquito menos') : sobran ? `Sumás ${sobran} a tus 25` : 'Comprás un poquito más';
  return `<div class="carrito" style="--c:var(--${c})"><h3>${ico(icono)}${esc(titulo)}</h3><p class="cuanto">${pct(r)}</p><p class="que">${que}</p><div class="canasto" role="img" aria-label="${que}"><div>${items}</div></div></div>`;
}
function precios() {
  $('#carritoFuturo').textContent = `En ${plazo(m.h)}`;
  const c = changuito(m, P.carrito);
  if (!c) { $('#carritos').innerHTML = ''; $('#carritoDe').textContent = 'Todavía no cargó la historia de precios.'; return; }
  $('#carritoDe').textContent = P.carrito === 'pasado'
    ? `Los precios subieron ${pctS(c.precios, 0)}. Así quedó tu changuito.`
    : `Los precios subirían ${pctS(c.precios)}. Así quedaría tu changuito, con el dólar ${ESCENARIOS[m.sel.id][1]}.`;
  $('#carritos').innerHTML = carrito(LUGARES[c.lugar].nombre, 'bike', 'pesos', c.pesos) + carrito('USDC en ARQ', 'banknote', 'dolar', c.usdc);
  const i = inflaciones();
  const mes = i.fecha ? MESES[+i.fecha.slice(5, 7) - 1] : '';
  $('#fuegos').innerHTML = [
    fin(i.mes) && `<div>${ico('flame')}<b>${pctS(i.mes)}</b>Argentina, en ${mes}</div>`,
    fin(i.eeuu) && `<div>${ico('flame')}<b>${pctS(i.eeuu)}</b>EE.UU., en un año</div>`,
    fin(i.eeuu) && `<div>${ico('plane')}<b>${pct((1 + P.yArq / 100) / (1 + i.eeuu) - 1)}</b>tus USDC por año, si gastás afuera</div>`,
  ].filter(Boolean).join('');
}

/* ------------------------------------------------------------ historia */
function historia() {
  const s = semanas();
  if (!s?.lista.length) { $('#histDe').textContent = 'Todavía no cargó la historia.'; return; }
  const L = s.lista;
  const p = L.filter((x) => x.r > 0).length;
  $('#histDe').textContent = `52 carreras de ${plazo(s.H)}, una por semana. Más grande, más ventaja.`.replace('52', L.length);
  $('#cinchada').innerHTML = `<div class="p" style="flex-grow:${p}">${ico('bike')}${p}<small>la bici</small></div><div class="d" style="flex-grow:${L.length - p}"><small>el dólar</small>${L.length - p}${ico('banknote')}</div>`;
  $('#cinchada').setAttribute('role', 'img');
  $('#cinchada').setAttribute('aria-label', `La bici ganó ${p} y el dólar ${L.length - p}`);
  const tope = L.map((x) => Math.abs(x.r)).sort((a, b) => a - b)[Math.floor(L.length * 0.95)] || 0.01;
  const grupos = new Map();
  L.forEach((x, i) => { const d = new Date(x.s); const k = d.getUTCFullYear() * 12 + d.getUTCMonth(); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push([x, i]); });
  if (semanaSel === null || semanaSel >= L.length) semanaSel = L.length - 1;
  $('#burbujas').innerHTML = [...grupos].map(([k, xs]) => `<div>${xs.map(([x, i]) => {
    const t = 8 + 17 * Math.sqrt(Math.min(1, Math.abs(x.r) / tope));
    return `<button type="button" class="${x.r > 0 ? 'p' : 'd'}" data-s="${i}" aria-pressed="${i === semanaSel}" style="--t:${t.toFixed(1)}px;--k:${i}" aria-label="Desde el ${dia(x.s)}: ${x.r > 0 ? 'ganó la bici' : 'ganó el dólar'} por ${pctS(Math.abs(x.r))}"><i></i></button>`;
  }).join('')}<small>${MESES[k % 12]}</small></div>`).join('');
  const x = L[semanaSel];
  $('#burbujaDe').innerHTML = `<span class="sello ${x.r > 0 ? 'p' : 'd'}">${ico(x.r > 0 ? 'bike' : 'banknote')}</span><span>${dia(x.s)} al ${dia(x.e)}: <b>${x.r > 0 ? 'ganó la bici' : 'ganó el dólar'} por ${pctS(Math.abs(x.r))}</b></span>`;
}

/* ------------------------------------------------------------ techo */
function dibujarTecho() {
  const c = techo(m.t0);
  const may = m.q.mayorista;
  $('#techoDe').textContent = may ? `Al dólar mayorista le falta ${pctS(c / may - 1, 0)} para tocar el techo` : '';
  const S = serieTecho(m);
  const caja = $('#grafico');
  const W = caja.clientWidth || 340, H = 240, bi = 24, izq = 4, der = 4;
  const vals = S.flatMap((x) => [x.techo, x.usdc, x.may]).filter(fin);
  const lo = Math.min(...vals) * 0.985, hi = Math.max(...vals) * 1.03;
  const x = (i) => izq + (i / (S.length - 1)) * (W - izq - der);
  const y = (v) => H - bi - ((v - lo) / (hi - lo)) * (H - bi - 14);
  const linea = (k) => { let d = '', sube = true; S.forEach((p, i) => { if (!fin(p[k])) return; d += `${sube ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p[k]).toFixed(1)}`; sube = false; }); return d; };
  const iHoy = S.findIndex((p) => p.t === m.t0);
  // lo que le falta: el espacio entre el mayorista y el techo
  const pas = S.map((q, i) => [q, i]).filter(([q]) => fin(q.may));
  const area = pas.length ? 'M' + pas.map(([q, i]) => `${x(i).toFixed(1)} ${y(q.techo).toFixed(1)}`).join('L') + 'L' + pas.slice().reverse().map(([q, i]) => `${x(i).toFixed(1)} ${y(q.may).toFixed(1)}`).join('L') + 'Z' : '';
  const alto = Math.min(...S.map((q, i) => (fin(q.usdc) && x(i) > x(iHoy) - 75 ? y(q.usdc) : Infinity)));
  const meses = S.map((p, i) => [new Date(p.t), i]).filter(([d]) => d.getUTCDate() === 1 && d.getUTCMonth() % 3 === 0);
  const usd = m.q.vivoAsk;
  caja.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Dólar y techo desde ${dia(S[0].t)}">
    <path d="${area}" fill="var(--dolar-claro)" opacity=".7"/>
    <line x1="${x(iHoy)}" x2="${x(iHoy)}" y1="8" y2="${H - bi}" stroke="var(--linea)" stroke-width="2"/>
    <path d="${linea('techo')}" fill="none" stroke="var(--tinta)" stroke-width="2" stroke-dasharray="6 5"/>
    <path class="trazo" pathLength="1" d="${linea('may')}" fill="none" stroke="var(--tinta2)" stroke-width="2" stroke-linejoin="round"/>
    <path class="trazo" pathLength="1" d="${linea('usdc')}" fill="none" stroke="var(--dolar)" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${x(iHoy)}" cy="${y(usd)}" r="6" fill="var(--dolar)" stroke="var(--fondo)" stroke-width="2"/>
    <text x="${x(iHoy) - 10}" y="${alto - 8}" text-anchor="end" font-size="14" font-weight="750" fill="var(--tinta)">USDC ${pesos(usd)}</text>
    <text x="${x(iHoy) - 10}" y="${y(c) - 11}" text-anchor="end" font-size="14" font-weight="750" fill="var(--tinta)">Techo ${pesos(c)}</text>
    ${meses.filter(([, i]) => Math.abs(x(i) - x(iHoy)) > 34).map(([d, i]) => `<text x="${Math.max(14, x(i))}" y="${H - 5}" text-anchor="middle" font-size="12" fill="var(--tinta2)">${MESES[d.getUTCMonth()]}</text>`).join('')}
    <text x="${x(iHoy)}" y="${H - 5}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--tinta)">Hoy</text>
    <line class="cruz" y1="8" y2="${H - bi}" stroke="var(--tinta)" stroke-width="1" visibility="hidden"/>
  </svg><div class="globo" hidden></div>`;
  const globo = caja.querySelector('.globo'), cruz = caja.querySelector('.cruz');
  caja.onpointermove = caja.onpointerdown = (e) => {
    const r = caja.getBoundingClientRect();
    const i = Math.max(0, Math.min(S.length - 1, Math.round(((e.clientX - r.left - izq) / (W - izq - der)) * (S.length - 1))));
    const p = S[i];
    cruz.setAttribute('x1', x(i)); cruz.setAttribute('x2', x(i)); cruz.setAttribute('visibility', 'visible');
    globo.hidden = false;
    globo.innerHTML = `<b>${dia(p.t)}</b><br>Techo ${pesos(p.techo)}${fin(p.usdc) ? `<br>USDC ${pesos(p.usdc)}` : ''}${fin(p.may) ? `<br>Mayorista ${pesos(p.may)}` : ''}`;
    const gw = globo.offsetWidth;
    globo.style.left = Math.max(0, Math.min(W - gw, x(i) + (x(i) > W / 2 ? -gw - 10 : 10))) + 'px';
    globo.style.top = `${H - bi - globo.offsetHeight - 6}px`;
  };
  caja.onpointerleave = () => { globo.hidden = true; cruz.setAttribute('visibility', 'hidden'); };
  const d = m.q.dol;
  $('#precios').innerHTML = [
    ['Vendés USDC', m.q.bid], ['Comprás USDC', m.q.ask], ['CCL', d.contadoconliqui?.venta], ['MEP', d.bolsa?.venta], ['Blue', d.blue?.venta], ['Mayorista', may],
  ].filter(([, v]) => fin(v)).map(([k, v]) => `<div><b>${pesos(v)}</b>${k}</div>`).join('');
}

/* ------------------------------------------------------------ ayuda: cómo leer cada pantalla */
/* Cada renglón muestra el mismo dibujo que se ve en la pantalla y dice qué significa. */
function guia(clave) {
  const bici = `<span class="bici">${$('#bici svg').outerHTML}</span>`;
  const moneda = '<span class="moneda"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><circle class="muesca" cx="26" cy="26" r="20.5"/><text x="26" y="34" style="font-size:24px">$</text></svg></span>';
  const escena = (en, c, i, si, da) => `<div class="escena"><div class="mini" style="--en:${en}" aria-hidden="true"><i class="riel a"></i><i class="riel b"></i><i class="meta"></i>${bici}${moneda}</div><p>${si}</p><b class="${c}">${ico(i, 'chico')}${da}</b></div>`;
  const barras = (a, b) => `<span class="ej">${barra(0.7, 1, -1, a)}${barra(-0.7, 1, -1, b)}</span>`;
  const cosa = (k, c) => `<svg class="i cosa ${c}"><use href="#i-${k}"/></svg>`;
  const circulos = (...l) => l.map(([c, t]) => `<i class="pt ${c}" style="width:${t}px;height:${t}px"></i>`).join('');
  return {
    hoy: ['Cómo leer la carrera', [
      [bici, '<b>La bici son tus pesos.</b> Avanza lo que rinden, ya descontados el cambio de ida y vuelta y lo que ganarían tus USDC.'],
      [moneda, '<b>La moneda es el dólar.</b> Avanza lo que sube. Arrastrala para probar.'],
      ['<svg class="futurito" viewBox="0 0 56 34"><path d="M3 20h50" stroke="var(--pesos)" stroke-width="2" stroke-dasharray="4 4"/><path d="M4 30 52 6" stroke="var(--dolar)" stroke-width="3.5" stroke-linecap="round"/></svg>', '<b>Cada dibujito es un futuro del dólar.</b> Tocá uno y se corre la carrera.'],
      [`<span class="redondo copia">${ico('refresh-cw')}<i class="pulso vivo"></i></span>`, '<b>Punto verde: precios en vivo.</b> Si está amarillo, son los últimos guardados.'],
    ], `<div class="escenas">${escena('20%', 'p', 'bike', 'No llega a la línea', 'Pesos')}${escena('84%', 'd', 'banknote', 'Pasa la línea', 'Dólares')}</div>`],
    lugares: ['Cómo leer el ranking', [
      [barras('d', 'p'), '<b>A la derecha, terminás con más dólares.</b> A la izquierda, con menos.'],
      [circulos(['p', 20], ['d', 20]), '<b>Celeste es plata en pesos.</b> Verde, en dólares.'],
      [`<span class="copa">${ico('trophy')}</span>`, '<b>La copa es del que más rinde</b> con el plazo y el dólar que elegiste en Hoy.'],
      [ico('lock'), '<b>El candado avisa un tope.</b> Lo que lo pasa no rinde.'],
    ]],
    fondos: ['Cómo leer los fondos', [
      [barras('p', 'd'), '<b>Celeste: le ganó al dólar</b> en el último año. Verde: perdió contra el dólar.'],
      [ajies(3), '<b>Más ajíes, más riesgo.</b> Puede subir mucho o bajar mucho.'],
      [`<svg class="platito" viewBox="0 0 160 160"><circle cx="80" cy="80" r="78" fill="var(--hondo)"/>${sector(0, 0.65)} fill="var(--r1)"/>${sector(0.65, 1)} fill="var(--r2)"/></svg>`, '<b>El plato es tu receta.</b> Mové las barras y ves cómo le fue a esa mezcla.'],
      [ico('info'), '<b>Es lo que ya pasó.</b> No asegura lo que viene.'],
    ]],
    precios: ['Cómo leer el changuito', [
      [cosa('milk', '') + cosa('apple', ''), '<b>Los 25 productos</b> que comprabas al empezar.'],
      [cosa('candy', 'no') + cosa('donut', 'no'), '<b>Apagados:</b> ya no te alcanza para esos.'],
      [cosa('milk', 'extra') + cosa('apple', 'extra'), '<b>En amarillo:</b> los que ahora podés sumar.'],
      [`<span class="fuego">${ico('flame')}</span>`, '<b>La llama es la inflación:</b> cuánto subieron los precios.'],
    ]],
    historia: ['Cómo leer la historia', [
      [circulos(['p', 22], ['d', 22]), '<b>Cada círculo es una carrera</b> de Mercado Pago contra el dólar. Celeste: ganaron los pesos. Verde: ganó el dólar.'],
      [circulos(['p', 9], ['p', 26]), '<b>Más grande, más ventaja.</b>'],
      [ico('pointer'), '<b>Tocá un círculo</b> para ver las fechas y por cuánto ganó.'],
    ]],
    techo: ['Cómo leer el techo', [
      ['<i class="ln t"></i>', '<b>La punteada es el techo.</b> Si el mayorista llega ahí, el Banco Central sale a vender dólares.'],
      ['<i class="zona"></i>', '<b>La zona verde es lo que falta:</b> cuánto puede subir el mayorista.'],
      ['<i class="ln d"></i>', '<b>La línea verde es el USDC.</b> El techo no lo frena, porque rige solo para el mayorista.'],
      [ico('pointer'), '<b>Pasá el dedo por el gráfico</b> para ver cada día.'],
    ]],
  }[clave];
}
function abrirAyuda(clave) {
  const [titulo, filas, escena = ''] = guia(clave);
  $('#ayudaTitulo').textContent = titulo;
  $('#ayudaEscena').innerHTML = escena;
  $('#ayudaGuia').innerHTML = filas.map(([d, t]) => `<li><span class="dib" aria-hidden="true">${d}</span><p>${t}</p></li>`).join('');
  $('#ayuda').showModal();
  $('#ayuda').scrollTop = 0;
}

/* ------------------------------------------------------------ estado y armado */
function estado() {
  const k = ['usdc', 'dolares', 'fciMp'].map((x) => ESTADO[x]?.tipo);
  const vivo = k.every((x) => x === 'vivo');
  $('#pulso').className = 'pulso ' + (vivo ? 'vivo' : k.some(Boolean) ? 'snap' : 'mal');
  const hora = ESTADO.usdc ? new Date(ESTADO.usdc.at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  $('#refrescar').setAttribute('aria-label', `${vivo ? 'En vivo' : 'Datos guardados'} de las ${hora}. Actualizar`);
  $('#refrescar').title = `${vivo ? 'En vivo' : 'Datos guardados'}, ${hora}`;
  $('#fuentes').innerHTML = Object.entries(FUENTES).map(([key, [que, quien, url]]) => {
    const e = ESTADO[key];
    const cu = e ? new Date(e.at).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : 'sin datos';
    return `<li><span>${esc(que)}</span><small><a href="${url}" target="_blank" rel="noopener">${esc(quien)}</a><br>${e?.tipo === 'vivo' ? 'en vivo, ' : ''}${cu}</small></li>`;
  }).join('');
}
function opcionesLugar() {
  $('#lugar').innerHTML = ['mp', 'arq', 'bru', 'sbs', 'otra'].filter(lugarDisponible).map((k) => `<option value="${k}">${esc(LUGARES[k].nombre)}</option>`).join('');
  $('#lugar').value = m.lugar;
}
const PANTALLAS = {
  hoy: () => {},
  donde: () => { if (P.donde === 'fondos') { dibujarFondos(); receta(); } else donde(); },
  precios, historia, techo: dibujarTecho,
};
const actual = () => (ancho.matches && P.vista === 'hoy' ? 'donde' : P.vista);

function pintar({ entra = false } = {}) {
  if (!hayDatos()) return;
  m = calcular();
  opcionesLugar();
  correr();
  futuros();
  suma();
  $$('.plazos button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.h === m.h)));
  pantalla(entra);
  estado();
}
function pantalla(entra = false) {
  const v = actual();
  $('#v-hoy').hidden = !(ancho.matches || v === 'hoy');
  for (const k of ['donde', 'precios', 'historia', 'techo']) $('#v-' + k).hidden = k !== v;
  $$('.menu button').forEach((b) => { const s = b.dataset.v === v; b.setAttribute('aria-selected', String(s)); b.tabIndex = s ? 0 : -1; });
  $$('[data-donde]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.donde === P.donde)));
  $$('[data-carrito]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.carrito === P.carrito)));
  $('#d-lugares').hidden = P.donde !== 'lugares';
  $('#d-fondos').hidden = P.donde !== 'fondos';
  const el = $('#v-' + v);
  el.classList.remove('entra');
  if (entra) { void el.offsetWidth; el.classList.add('entra'); clearTimeout(pantalla.t); pantalla.t = setTimeout(() => el.classList.remove('entra'), 2200); }
  if (m) PANTALLAS[v]();
}
const cambiar = (op) => { guardarParametros(); pintar(op); };

function arrastre() {
  const mon = $('#moneda'), calle = $('#calleDolar');
  let desde = null;
  const poner = (dolar) => {
    const v = Math.max(escala.lo, Math.min(escala.hi, dolar));
    P.esc = 'manual';
    P.man = aMensual(Math.max(-0.95, v), m.h) * 100;
    m = calcular();
    correr(true);
    $$('#futuros button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  };
  mon.addEventListener('pointerdown', (e) => {
    if (!m) return;
    mon.setPointerCapture(e.pointerId);
    desde = { x: e.clientX, v: m.sel.dolar };
    $('#tip').style.visibility = 'hidden';
  });
  mon.addEventListener('pointermove', (e) => {
    if (!desde) return;
    const W = calle.clientWidth;
    poner(desde.v + ((e.clientX - desde.x) / (W - MARGEN[0] - MARGEN[1])) * (escala.hi - escala.lo));
  });
  const soltar = () => { if (!desde) return; desde = null; cambiar(); };
  mon.addEventListener('pointerup', soltar);
  mon.addEventListener('pointercancel', soltar);
  mon.addEventListener('keydown', (e) => {
    const s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!s || !m) return;
    e.preventDefault();
    poner(m.sel.dolar + s * (escala.hi - escala.lo) * 0.02);
    cambiar();
  });
}

function eventos() {
  $('#lugar').addEventListener('change', (e) => { P.lugar = e.target.value; cambiar(); if (P.lugar === 'otra') abrir('tna'); });
  $$('.plazos button').forEach((b) => b.addEventListener('click', () => { P.h = +b.dataset.h; semanaSel = null; cambiar(); }));
  $('#futuros').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { P.esc = b.dataset.e; cambiar(); $(`#futuros [data-e=${b.dataset.e}]`)?.focus({ preventScroll: true }); } });
  const menu = $$('.menu button');
  menu.forEach((b, i) => {
    b.addEventListener('click', () => { P.vista = b.dataset.v; guardarParametros(); pantalla(true); if (!ancho.matches) scrollTo(0, 0); if (P.vista === 'hoy' && m) correr(); });
    b.addEventListener('keydown', (e) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s) { const t = menu[(i + s + menu.length) % menu.length]; t.focus(); t.click(); } });
  });
  $$('[data-donde]').forEach((b) => b.addEventListener('click', () => { P.donde = b.dataset.donde; guardarParametros(); pantalla(true); }));
  $$('[data-carrito]').forEach((b) => b.addEventListener('click', () => { P.carrito = b.dataset.carrito; guardarParametros(); pantalla(true); }));
  $('#masFondos').addEventListener('click', () => { verTodos = !verTodos; dibujarFondos(); });
  $('#ingredientes').addEventListener('input', (e) => {
    const i = e.target.dataset.i;
    if (e.target.type === 'range') P.receta[i].w = +e.target.value; else P.receta[i].slug = e.target.value;
    guardarParametros(); receta(false);
  });
  $('#ingredientes').addEventListener('click', (e) => { const b = e.target.closest('[data-quitar]'); if (b) { P.receta.splice(+b.dataset.quitar, 1); guardarParametros(); receta(); } });
  $('#masIngrediente').addEventListener('click', () => {
    const libre = fondos().find((f) => !P.receta.some((r) => r.slug === f.slug));
    if (libre && P.receta.length < 4) { P.receta.push({ slug: libre.slug, w: 25 }); guardarParametros(); receta(); }
  });
  $('#burbujas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { semanaSel = +b.dataset.s; historia(); $(`#burbujas [data-s="${semanaSel}"]`).focus({ preventScroll: true }); } });
  $('#refrescar').addEventListener('click', async () => { $('#refrescar').classList.add('gira'); await cargarVivo(); $('#refrescar').classList.remove('gira'); pintar(); });

  $$('[data-ayuda]').forEach((b) => b.addEventListener('click', () => abrirAyuda(b.dataset.ayuda || (actual() === 'donde' ? P.donde : actual()))));
  $('#ayuda').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  const dlg = $('#ajustes');
  const campos = $$('#ajustes [data-p]');
  const abrir = (foco) => {
    campos.forEach((c) => { if (c.type === 'checkbox') c.checked = !!P[c.dataset.p]; else c.value = P[c.dataset.p] ?? ''; });
    dlg.showModal();
    if (foco) $(`#ajustes [data-p=${foco}]`).focus();
  };
  $('#abrirAjustes').addEventListener('click', () => abrir());
  $('#monto').addEventListener('click', () => abrir('usdc'));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => pintar());
  campos.forEach((c) => c.addEventListener('input', () => {
    const v = parseFloat(c.value);
    if (c.type === 'checkbox') P[c.dataset.p] = c.checked;
    else if (['bid', 'ask'].includes(c.dataset.p)) P[c.dataset.p] = v > 0 ? v : null;
    else if (fin(v)) P[c.dataset.p] = v;
    guardarParametros();
  }));
  eventos.abrir = abrir;
  ancho.addEventListener('change', () => pintar());
  let w = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; if (m) pintar(); } });
}
const abrir = (x) => eventos.abrir(x);

(async function inicio() {
  leerParametros();
  eventos();
  arrastre();
  pantalla();
  await cargarSnapshot();
  pintar();
  await cargarVivo();
  if (!hayDatos()) {
    document.body.dataset.gana = 'error';
    $('#titular').innerHTML = 'No llegan<br>los precios';
    $('#ventajaDe').textContent = 'Revisá tu conexión y tocá Actualizar, arriba a la derecha.';
    $('#ventaja').textContent = '';
    $('#monto').textContent = '';
    $('#premio').hidden = false;
    estado();
    return;
  }
  pintar();
  setInterval(async () => {
    if (document.visibilityState !== 'visible') return;
    await cargarVivo(['usdc', 'dolares']);
    // no repintar debajo del dedo
    if (!$('#pista').classList.contains('arrastra') && !document.activeElement?.closest?.('#ingredientes, #lugar, #ajustes')) pintar();
  }, 60000);
})();
