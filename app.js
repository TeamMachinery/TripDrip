'use strict';

/* =========================================================
   Trip Drip — praćenje troškova na putovanju
   Podaci se čuvaju samo na uređaju (localStorage).
   Iznosi se spremaju u centima (cijeli brojevi).
   ========================================================= */

const STORE_KEY = 'tripdrip-data';
const APP_VERSION = '1.2';

const PALETTE = [
  '#F07A6A', '#F29E5C', '#F5C84C', '#C5DD5E', '#7FCB76', '#5FCFC0',
  '#6FB1E8', '#8C9EF0', '#B48AE8', '#E58AC8', '#C4A484', '#9AA3B0',
];
const DEFAULT_CATEGORIES = [
  ['Put', '#F29E5C'],
  ['Smještaj', '#F07A6A'],
  ['Aktivnosti', '#C5DD5E'],
  ['Suveniri', '#E58AC8'],
  ['Lokalni transport', '#7FCB76'],
  ['Hrana', '#F5C84C'],
  ['Osiguranje', '#6FB1E8'],
];
const UNKNOWN_CAT = { id: '', name: 'Bez kategorije', color: '#9AA3B0' };
const BACKGROUNDS = [
  ['grey', 'Siva'], ['blue', 'Plava'], ['teal', 'Tirkizna'], ['green', 'Zelena'],
  ['yellow', 'Žuta'], ['orange', 'Narančasta'], ['pink', 'Roza'], ['purple', 'Ljubičasta'],
];
const DATA_VERSION = 2;

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet-root');

/* ---------------- Ikone ---------------- */
const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  right: svg('<path d="m9 6 6 6-6 6"/>'),
  left: svg('<path d="m15 5-7 7 7 7"/>'),
  settings: svg('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
  up: svg('<path d="m6 15 6-6 6 6"/>'),
  down: svg('<path d="m6 9 6 6 6-6"/>'),
  pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  download: svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  upload: svg('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  check: svg('<path d="m5 12 5 5 9-10"/>'),
  share: svg('<path d="M12 3v12M8 7l4-4 4 4"/><path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/>'),
  journal: svg('<path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M8 3v18M12 8h4M12 12h4"/>'),
};

/* ---------------- Pomoćne funkcije ---------------- */
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}
const daysDiff = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);

function dmy(iso, withYear = true) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return withYear ? `${d}.${m}.${y}.` : `${d}.${m}.`;
}

function tripRange(t) {
  if (!t.end || t.end === t.start) return dmy(t.start);
  const sameYear = t.start.slice(0, 4) === t.end.slice(0, 4);
  return `${dmy(t.start, !sameYear)} – ${dmy(t.end)}`;
}
const tripDays = (t) => daysDiff(t.start, t.end || t.start) + 1;

const WEEKDAY = ['Nedjelja', 'Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota'];

function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}

/** Iznos u centima → "€ 1.234,56" */
function money(cents) {
  const neg = cents < 0;
  const c = Math.abs(Math.round(cents || 0));
  const whole = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg ? '−' : ''}€ ${whole},${pad(c % 100)}`;
}

/** Iznos u centima → "1234,56" za polje za unos */
const amountInput = (cents) => `${Math.floor(cents / 100)},${pad(cents % 100)}`;

/** "12,5" / "12.50" / "1.234,56" / "1 234" → centi (ili NaN) */
function parseAmount(str) {
  let s = String(str || '').replace(/[\s€]/g, '');
  if (!s) return NaN;
  if (s.includes(',') && s.includes('.')) {
    // zadnji znak je decimalni separator
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // "1.234" = tisuću dvjesto…
  }
  if (!/^\d*\.?\d*$/.test(s) || s === '.') return NaN;
  return Math.round(parseFloat(s) * 100);
}

/** Tamni ili bijeli tekst ovisno o svjetlini boje */
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.78 ? '#3a3a3c' : '#fff';
}

function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

/* ---------------- Podaci ---------------- */
function defaultCategories() {
  return DEFAULT_CATEGORIES.map(([name, color]) => ({ id: uid(), name, color }));
}

/* Provjera podataka: sve što dolazi iz spremnika ili iz uvezene kopije
   mora imati ispravan oblik, da se u aplikaciju ne može ubaciti kod. */
const RE_ID = /^[\w-]{1,64}$/;
const RE_HEX = /^#[0-9a-f]{6}$/i;
const RE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const isId = (v) => typeof v === 'string' && RE_ID.test(v);
const isIso = (v) => typeof v === 'string' && RE_ISO.test(v);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const isCents = (v) => Number.isInteger(v) && v >= 0 && v < 1e13;
const num = (v) => (Number.isFinite(v) ? v : 0);
const arr = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function cleanCategory(c) {
  if (!obj(c) || !isId(c.id)) return null;
  return {
    id: c.id, name: text(c.name, 40) || 'Kategorija', color: RE_HEX.test(c.color) ? c.color : UNKNOWN_CAT.color,
    ...(isId(c.parentId) && c.parentId !== c.id ? { parentId: c.parentId } : {}),
    ...(c.archived ? { archived: true } : {}),
  };
}

/** Podkategorije smiju biti samo jednu razinu ispod glavne kategorije */
function fixParents(cats) {
  const byId = new Map(cats.map((c) => [c.id, c]));
  for (const c of cats) {
    const p = c.parentId && byId.get(c.parentId);
    if (c.parentId && (!p || p.parentId)) delete c.parentId;
  }
  // podkategorija obrisane glavne kategorije ostaje u arhivi
  for (const c of cats) if (c.parentId && byId.get(c.parentId).archived) c.archived = true;
  return cats;
}

function cleanTrip(t) {
  if (!obj(t) || !isId(t.id) || !isIso(t.start)) return null;
  const people = arr(t.people).filter((p) => obj(p) && isId(p.id)).map((p) => ({ id: p.id, name: text(p.name, 30) || '?' }));
  const settlements = arr(t.settlements).filter((x) => obj(x) && isId(x.id)).map((x) => ({
    id: x.id,
    date: isIso(x.date) ? x.date : t.start,
    at: num(x.at),
    transfers: arr(x.transfers).filter((r) => obj(r) && isId(r.from) && isId(r.to) && isCents(r.amount))
      .map((r) => ({ from: r.from, to: r.to, amount: r.amount })),
    expenseIds: arr(x.expenseIds).filter(isId),
  }));
  const journal = {};
  if (obj(t.journal)) {
    for (const [d, e] of Object.entries(t.journal)) {
      if (RE_ISO.test(d) && obj(e) && typeof e.text === 'string' && e.text.trim()) journal[d] = { text: e.text.slice(0, 20000), at: num(e.at) };
    }
  }
  return {
    id: t.id, name: text(t.name, 60) || 'Putovanje', start: t.start,
    end: isIso(t.end) && t.end >= t.start ? t.end : t.start,
    people, settlements, journal, createdAt: num(t.createdAt),
  };
}

function cleanExpense(e) {
  if (!obj(e) || !isId(e.id) || !isId(e.tripId) || !isIso(e.date) || !isCents(e.amount)) return null;
  const out = {
    id: e.id, tripId: e.tripId, date: e.date, amount: e.amount,
    categoryId: isId(e.categoryId) ? e.categoryId : '', note: text(e.note, 300), createdAt: num(e.createdAt),
  };
  if (isId(e.paidBy)) out.paidBy = e.paidBy;
  const split = arr(e.split).filter(isId);
  if (split.length) out.split = split;
  if (obj(e.shares)) {
    const sh = Object.fromEntries(Object.entries(e.shares).filter(([k, v]) => RE_ID.test(k) && isCents(v) && v > 0));
    if (Object.keys(sh).length) out.shares = sh;
  }
  if (isId(e.settledId)) out.settledId = e.settledId;
  return out;
}

function normalize(d) {
  const cats = fixParents(arr(d?.categories).map(cleanCategory).filter(Boolean));
  const set = obj(d?.settings) ? d.settings : {};
  const s = {
    v: DATA_VERSION,
    trips: arr(d?.trips).map(cleanTrip).filter(Boolean),
    expenses: arr(d?.expenses).map(cleanExpense).filter(Boolean),
    categories: cats.length ? cats : defaultCategories(),
    settings: {
      bg: BACKGROUNDS.some(([id]) => id === set.bg) ? set.bg : 'blue',
      pattern: typeof set.pattern === 'boolean' ? set.pattern : true,
    },
  };
  // v1 → v2: zadana kategorija "Izleti" postala je "Aktivnosti"
  if (d && (d.v || 1) < 2) {
    const c = s.categories.find((x) => x.name === 'Izleti');
    if (c && !s.categories.some((x) => x.name === 'Aktivnosti')) c.name = 'Aktivnosti';
  }
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.error(e); }
  return null;
}

let state = load();
if (!state) state = normalize(null);
save(); // spremi i eventualnu migraciju

/** Boja pomaknuta prema bijeloj (t > 0) ili crnoj (t < 0) */
function shade(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const to = t > 0 ? 255 : 0, k = Math.abs(t);
  const ch = (v) => Math.round(v + (to - v) * k).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}
/** Podkategorije dobivaju nijansu boje glavne kategorije (prema redoslijedu) */
function syncSubColors() {
  // redom: malo svjetlije, malo tamnije, pa sve dalje od glavne boje
  const shades = [0.2, -0.16, 0.4, -0.3, 0.55, -0.42, 0.68, -0.52, 0.1, -0.08, 0.3, -0.24];
  const cats = state.categories;
  for (const m of cats.filter((c) => !c.parentId)) {
    cats.filter((c) => c.parentId === m.id).forEach((c, i) => { c.color = shade(m.color, shades[i % shades.length]); });
  }
}

function save() {
  syncSubColors();
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) {
    alert('Spremanje nije uspjelo: ' + e.message);
  }
}

const tripById = (id) => state.trips.find((t) => t.id === id);
const catById = (id) => state.categories.find((c) => c.id === id) || UNKNOWN_CAT;
const activeCats = () => state.categories.filter((c) => !c.archived);
/** Glavne kategorije (bez nadređene) */
const mainCats = () => state.categories.filter((c) => !c.parentId);
const activeMains = () => activeCats().filter((c) => !c.parentId);
const subsOf = (id) => state.categories.filter((c) => c.parentId === id);
const activeSubsOf = (id) => subsOf(id).filter((c) => !c.archived);
/** Glavna kategorija troška ('' ako kategorija ne postoji) */
function mainIdOf(catId) {
  const c = state.categories.find((x) => x.id === catId);
  return c ? c.parentId || c.id : '';
}
/** Za prikaz troška: { main, sub } */
function catPair(catId) {
  const c = state.categories.find((x) => x.id === catId);
  if (!c) return { main: UNKNOWN_CAT, sub: null };
  return c.parentId ? { main: catById(c.parentId), sub: c } : { main: c, sub: null };
}
const catLabel = (catId) => { const { main, sub } = catPair(catId); return sub ? `${main.name} · ${sub.name}` : main.name; };
const tripExpenses = (id) => state.expenses.filter((e) => e.tripId === id);
const sum = (list) => list.reduce((s, e) => s + e.amount, 0);

/* ---------------- Podjela troškova ---------------- */
const personName = (trip, id) => trip.people.find((p) => p.id === id)?.name || '?';
const personColor = (trip, id) => PALETTE[Math.max(0, trip.people.findIndex((p) => p.id === id)) % PALETTE.length];

/** Iznos podijeljen na jednake dijelove; preostali centi idu prvima redom */
function splitShares(amount, ids) {
  const base = Math.floor(amount / ids.length);
  let rest = amount - base * ids.length;
  return ids.map((id) => [id, base + (rest-- > 0 ? 1 : 0)]);
}

/** Troškovi koji ulaze u obračun i stanje svake osobe (centi) */
function balances(trip) {
  const b = new Map(trip.people.map((p) => [p.id, { paid: 0, share: 0 }]));
  const open = tripExpenses(trip.id).filter((e) =>
    !e.settledId && b.has(e.paidBy) && Array.isArray(e.split) && e.split.some((id) => b.has(id)));
  for (const e of open) {
    b.get(e.paidBy).paid += e.amount;
    const parts = e.shares
      ? Object.entries(e.shares).filter(([id]) => b.has(id))
      : splitShares(e.amount, e.split.filter((x) => b.has(x)));
    for (const [id, c] of parts) b.get(id).share += c;
  }
  return { open, b };
}

/** Najmanje uplata da svi budu kvit: [{ from, to, amount }] */
function transfers(trip) {
  const { b } = balances(trip);
  const cred = [], debt = [];
  for (const p of trip.people) {
    const net = b.get(p.id).paid - b.get(p.id).share;
    if (net > 0) cred.push({ id: p.id, v: net });
    else if (net < 0) debt.push({ id: p.id, v: -net });
  }
  cred.sort((a, b2) => b2.v - a.v);
  debt.sort((a, b2) => b2.v - a.v);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const amount = Math.min(debt[i].v, cred[j].v);
    if (amount > 0) out.push({ from: debt[i].id, to: cred[j].id, amount });
    debt[i].v -= amount;
    cred[j].v -= amount;
    if (!debt[i].v) i++;
    if (!cred[j].v) j++;
  }
  return out;
}

/* ---------------- Router ---------------- */
let viewKey = '';
const scrollMem = new Map(); // položaj ekrana za povratak (početni, statistika…)

/* Statistika po kategoriji: #/t/<putovanje>/stats/<kategorija>[/<podkategorija>]
   "-" znači "bez kategorije" odnosno "bez podkategorije". */
const catToken = (id) => encodeURIComponent(id || '-');
const fromToken = (t) => (t === '-' ? '' : decodeURIComponent(t));
const statsHref = (tripId, catId, subId) =>
  `#/t/${encodeURIComponent(tripId)}/stats${catId !== undefined ? '/' + catToken(catId) : ''}${subId !== undefined ? '/' + catToken(subId) : ''}`;

function parseHash() {
  const [view, id, sub, cat, subcat] = (location.hash.slice(1) || '/').split('/').filter(Boolean);
  if (view === 't' && id && sub === 'journal') return { name: 'journal', id: decodeURIComponent(id) };
  if (view === 't' && id) {
    const r = { name: 'trip', id: decodeURIComponent(id), tab: ['stats', 'split'].includes(sub) ? sub : 'list' };
    if (r.tab === 'stats' && cat) {
      r.cat = fromToken(cat);
      if (subcat) r.sub = fromToken(subcat);
    }
    return r;
  }
  if (view === 'settings') return { name: 'settings' };
  return { name: 'home' };
}

function render() {
  const r = parseHash();
  const key = [r.name, r.id, r.tab, r.cat, r.sub].filter((x) => x !== undefined).join('|');
  const same = key === viewKey;
  const y = window.scrollY;
  if (!same && viewKey) scrollMem.set(viewKey, y);

  if (r.name === 'trip') {
    const trip = tripById(r.id);
    if (!trip) return location.replace('#/');
    if (r.cat !== undefined) renderCategory(trip, r.cat, r.sub);
    else renderTrip(trip, r.tab);
  } else if (r.name === 'journal') {
    const trip = tripById(r.id);
    if (!trip) return location.replace('#/');
    renderJournal(trip);
  } else if (r.name === 'settings') {
    renderSettings();
  } else {
    renderHome();
  }

  // Povratak na prethodni ekran (npr. iz kategorije na statistiku) vraća i položaj
  const back = key === 'home' || (viewKey.startsWith(key + '|'))
    || (r.name === 'trip' && viewKey === `journal|${r.id}`);
  window.scrollTo(0, same ? y : back ? scrollMem.get(key) || 0 : 0);
  // Dnevnik tijekom putovanja otvara se na današnjem danu
  if (r.name === 'journal' && !same) document.querySelector('.jday.today')?.scrollIntoView({ block: 'center' });
  viewKey = key;
}

window.addEventListener('hashchange', () => {
  closeSheet(true);
  closeDialog(false);
  render();
});

/* ---------------- Početni ekran ---------------- */
function tripStatus(t) {
  const today = todayISO();
  if (today >= t.start && today <= (t.end || t.start)) return '<span class="pill now">U tijeku</span>';
  if (today < t.start) {
    const n = daysDiff(today, t.start);
    return `<span class="pill soon">${n === 1 ? 'Sutra' : `Za ${n} ${plural(n, 'dan', 'dana', 'dana')}`}</span>`;
  }
  return '';
}

function renderHome() {
  const trips = [...state.trips].sort((a, b) =>
    (b.start || '').localeCompare(a.start || '') || (b.createdAt || 0) - (a.createdAt || 0));

  const body = trips.length
    ? `<div class="trips">${trips.map((t) => {
        const n = tripDays(t);
        return `<a class="trip" href="#/t/${encodeURIComponent(t.id)}">
          <div class="trip-main">
            <div class="trip-name">${esc(t.name)}</div>
            <div class="trip-dates">${tripRange(t)} · ${n} ${plural(n, 'dan', 'dana', 'dana')}</div>
            ${tripStatus(t)}
          </div>
          <div class="trip-total">${money(sum(tripExpenses(t.id)))}</div>
          ${ICON.right}
        </a>`;
      }).join('')}</div>`
    : `<div class="welcome">
        <div class="big">🧳</div>
        <h2>Još nema putovanja</h2>
        <p>Dodaj prvo putovanje i počni bilježiti troškove.</p>
        <button class="wide-btn primary" data-act="newTrip">${ICON.plus} Novo putovanje</button>
      </div>`;

  $app.innerHTML = `
    <header class="topbar">
      <button class="icon-btn" data-act="goSettings" aria-label="Postavke">${ICON.settings}</button>
      <div class="topbar-title"></div>
      <button class="icon-btn" data-act="newTrip" aria-label="Novo putovanje">${ICON.plus}</button>
    </header>
    <h1 class="large-title">Putovanja</h1>
    ${body}`;
}

/* ---------------- Putovanje ---------------- */
/** Naziv putovanja s olovkom odmah iza zadnje riječi (olovka ne ide sama u novi red) */
function titleWithEdit(name) {
  const i = name.lastIndexOf(' ');
  const head = i > 0 ? name.slice(0, i + 1) : '';
  const last = i > 0 ? name.slice(i + 1) : name;
  return `${esc(head)}<span class="nowrap">${esc(last)}<button class="icon-btn title-edit" data-act="editTrip" aria-label="Uredi putovanje">${ICON.pencil}</button></span>`;
}

let lastTripTab = 'list'; // na koju se karticu putovanja vraća iz dnevnika

function renderTrip(trip, tab) {
  lastTripTab = tab;
  const exps = tripExpenses(trip.id);
  const total = sum(exps);
  const n = tripDays(trip);

  $app.innerHTML = `
    <header class="topbar">
      <a class="text-btn" href="#/">${ICON.left}Putovanja</a>
      <div class="topbar-title"></div>
      <button class="icon-btn" data-act="goJournal" aria-label="Dnevnik">${ICON.journal}</button>
    </header>
    <h1 class="large-title">${titleWithEdit(trip.name)}</h1>
    <div class="subtitle">${tripRange(trip)} · ${n} ${plural(n, 'dan', 'dana', 'dana')}</div>
    <nav class="seg" role="tablist">
      <button role="tab" class="${tab === 'list' ? 'on' : ''}" data-act="tab" data-tab="list">Troškovi</button>
      <button role="tab" class="${tab === 'stats' ? 'on' : ''}" data-act="tab" data-tab="stats">Statistika</button>
      <button role="tab" class="${tab === 'split' ? 'on' : ''}" data-act="tab" data-tab="split">Podjela</button>
    </nav>
    ${tab === 'stats' ? statsView(trip, exps, total) : tab === 'split' ? splitView(trip) : expensesView(trip, exps, total)}
    <button class="fab" data-act="newExpense" aria-label="Novi trošak">${ICON.plus}</button>`;
}

function expensesView(trip, exps, total) {
  if (!exps.length) {
    return `<div class="welcome small">
      <div class="big">💸</div>
      <h2>Još nema troškova</h2>
      <p>Dodirni <b>+</b> dolje desno za prvi trošak.</p>
    </div>`;
  }

  // Prosjek po danu: tijekom putovanja dijeli s danima do danas
  const today = todayISO();
  const end = trip.end || trip.start;
  const days = today >= trip.start && today < end ? daysDiff(trip.start, today) + 1 : tripDays(trip);

  return `
    <div class="summary">
      <div class="sum-label">Ukupno</div>
      <div class="sum-total">${money(total)}</div>
      <div class="sum-sub">${exps.length} ${plural(exps.length, 'trošak', 'troška', 'troškova')} · ${money(Math.round(total / days))} / dan</div>
    </div>
    ${dayGroups(trip, exps)}`;
}

/** Troškovi grupirani po danima, najnoviji prvi */
function dayGroups(trip, exps) {
  const end = trip.end || trip.start;
  const byDate = new Map();
  for (const e of exps) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  const dates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));

  return `${dates.map((date) => {
      const list = byDate.get(date).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const inTrip = date >= trip.start && date <= end;
      const dayNo = inTrip ? daysDiff(trip.start, date) + 1 : 0;
      return `<section class="day">
        <div class="day-head">
          <span>${WEEKDAY[toDate(date).getDay()]}, ${dmy(date)}${dayNo ? ` <em>· ${dayNo}. dan</em>` : ''}</span>
          <span>${money(sum(list))}</span>
        </div>
        <div class="group">${list.map((e) => {
          const { main, sub } = catPair(e.categoryId);
          return `<button class="exp" data-act="editExpense" data-id="${e.id}">
            <span class="cat-dot" style="background:${main.color}"></span>
            <span class="exp-text">
              <span class="exp-cat">${esc(main.name)}${sub ? ` <span class="exp-sub">· ${esc(sub.name)}</span>` : ''}</span>
              ${e.note ? `<span class="exp-note">${esc(e.note)}</span>` : ''}
            </span>
            <span class="exp-amt">${money(e.amount)}</span>
          </button>`;
        }).join('')}</div>
      </section>`;
    }).join('')}`;
}

/* ---------------- Dnevnik ---------------- */
/** Svi datumi putovanja, od prvog do zadnjeg */
function tripDates(t) {
  const out = [];
  const d = toDate(t.start);
  const end = t.end || t.start;
  for (let iso = t.start; iso <= end && out.length < 1000;) {
    out.push(iso);
    d.setDate(d.getDate() + 1);
    iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return out;
}

function renderJournal(trip) {
  const j = trip.journal;
  const days = tripDates(trip);
  // zapisi s datuma koji više nisu u putovanju (npr. nakon promjene datuma) ne nestaju
  const extra = Object.keys(j).filter((d) => !days.includes(d)).sort();
  const today = todayISO();
  const n = tripDays(trip);
  const box = (date, outside) => {
    const e = j[date];
    const dayNo = outside ? 0 : daysDiff(trip.start, date) + 1;
    return `<button class="jday${e ? '' : ' blank'}${date === today ? ' today' : ''}" data-act="editJournal" data-date="${date}">
      <span class="jday-head">
        <span><b>${dayNo ? `${dayNo}. dan` : 'Izvan datuma putovanja'}</b> · ${WEEKDAY[toDate(date).getDay()]}, ${dmy(date)}</span>
        ${date === today ? '<span class="pill now">Danas</span>' : ''}
      </span>
      ${e ? `<span class="jday-text">${esc(e.text)}</span>` : '<span class="jday-ph">Dodirni i zapiši kako je bilo…</span>'}
    </button>`;
  };
  const tab = lastTripTab === 'list' ? '' : '/' + lastTripTab;
  $app.innerHTML = `
    <header class="topbar">
      <a class="text-btn back-trunc" href="#/t/${encodeURIComponent(trip.id)}${tab}">${ICON.left}<span>${esc(trip.name)}</span></a>
      <div class="topbar-title"></div>
      <button class="icon-btn" data-act="shareJournal" aria-label="Podijeli dnevnik kao PDF">${ICON.share}</button>
    </header>
    <h1 class="large-title">Dnevnik</h1>
    <div class="subtitle">${esc(trip.name)} · ${tripRange(trip)} · ${n} ${plural(n, 'dan', 'dana', 'dana')}</div>
    <div class="journal">
      ${days.map((d) => box(d, false)).join('')}
      ${extra.map((d) => box(d, true)).join('')}
    </div>`;
}

function journalSheet(trip, date) {
  const e = trip.journal[date];
  const inTrip = date >= trip.start && date <= (trip.end || trip.start);
  const el = openSheet(`
    ${sheetHead('Dnevnik', 'saveJournal')}
    <form class="form" data-submit="saveJournal" autocomplete="off">
      <div class="jsheet-date"><b>${inTrip ? `${daysDiff(trip.start, date) + 1}. dan` : 'Izvan datuma putovanja'}</b> · ${WEEKDAY[toDate(date).getDay()]}, ${dmy(date)}</div>
      <div class="form-group">
        <label class="field"><textarea class="jtext" name="text" placeholder="Gdje ste bili, što ste radili, što ste jeli…" maxlength="20000">${esc(e?.text || '')}</textarea></label>
      </div>
    </form>`, { type: 'journal', tripId: trip.id, date });
  const ta = el.querySelector('textarea');
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(ta.value.length, ta.value.length);
}

function saveJournal() {
  const trip = tripById(sheetCtx.tripId);
  const txt = $sheet.querySelector('[name=text]').value.trim();
  if (txt) trip.journal[sheetCtx.date] = { text: txt, at: Date.now() };
  else delete trip.journal[sheetCtx.date]; // prazan zapis: dan ostaje, samo bez teksta
  save();
  closeSheet();
  render();
  toast('Spremljeno');
}

/* ---------------- Dnevnik kao PDF (za ispis) ----------------
   Stranice se crtaju na canvas (sustavni font ima č, ć, đ, š, ž)
   i spremaju kao slike u jednostavan PDF formata A4. Sve se radi
   na mobitelu, bez interneta i bez vanjskih biblioteka. */
const PDF_FONT = '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif';

function journalPages(trip) {
  const W = 1240, H = 1754, M = 130, BOTTOM = H - 140; // A4 pri 150 dpi
  const pages = [];
  let ctx, y;
  const newPage = () => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'top';
    pages.push(c);
    y = M;
  };
  // prelamanje teksta u retke zadane širine
  const wrap = (txt, font, width) => {
    ctx.font = font;
    const out = [];
    for (const para of txt.split('\n')) {
      if (!para.trim()) { out.push(''); continue; }
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width <= width) { line = test; continue; }
        if (line) out.push(line);
        line = word;
        while (ctx.measureText(line).width > width) { // predugačka riječ
          let k = line.length - 1;
          while (k > 1 && ctx.measureText(line.slice(0, k)).width > width) k--;
          out.push(line.slice(0, k));
          line = line.slice(k);
        }
      }
      out.push(line);
    }
    return out;
  };
  const draw = (lines, font, color, lh) => {
    for (const line of lines) {
      if (y + lh > BOTTOM) newPage();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.fillText(line, M, y);
      y += lh;
    }
  };

  newPage();
  const n = tripDays(trip);
  draw(wrap(trip.name, `700 60px ${PDF_FONT}`, W - 2 * M), `700 60px ${PDF_FONT}`, '#1c1c1e', 74);
  draw([`Dnevnik · ${tripRange(trip)} · ${n} ${plural(n, 'dan', 'dana', 'dana')}`], `400 28px ${PDF_FONT}`, '#6e6e73', 40);
  y += 24;
  ctx.fillStyle = '#0b8f9c';
  ctx.fillRect(M, y, W - 2 * M, 4);
  y += 50;

  const days = tripDates(trip);
  const dates = [...days, ...Object.keys(trip.journal).filter((d) => !days.includes(d)).sort()]
    .filter((d) => trip.journal[d]);
  const HEAD = `700 30px ${PDF_FONT}`, BODY = `400 28px ${PDF_FONT}`, LH = 42;
  for (const date of dates) {
    const inTrip = days.includes(date);
    const head = `${inTrip ? `${daysDiff(trip.start, date) + 1}. dan` : 'Izvan datuma putovanja'} · ${WEEKDAY[toDate(date).getDay()]}, ${dmy(date)}`;
    const body = wrap(trip.journal[date].text, BODY, W - 2 * M);
    if (y + 48 + LH * Math.min(2, body.length) > BOTTOM) newPage(); // naslov dana ne ostaje sam na dnu
    draw([head], HEAD, '#0b8f9c', 48);
    y += 6;
    draw(body, BODY, '#1c1c1e', LH);
    y += 44;
  }

  // podnožje s brojem stranice
  pages.forEach((c, i) => {
    const g = c.getContext('2d');
    g.font = `400 22px ${PDF_FONT}`;
    g.fillStyle = '#8e8e93';
    g.textBaseline = 'alphabetic';
    g.fillText(`Trip Drip · ${trip.name}`, M, H - 80);
    const pn = `${i + 1} / ${pages.length}`;
    g.fillText(pn, W - M - g.measureText(pn).width, H - 80);
  });
  return pages;
}

/** Minimalni PDF: svaka stranica je jedna JPEG slika preko cijele A4 stranice */
function pagesToPdf(pages) {
  const enc = new TextEncoder();
  const chunks = [];
  const offs = [];
  let len = 0;
  const add = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); len += b.length; };
  const obj = (num, write) => { offs[num] = len; add(`${num} 0 obj\n`); write(); add('\nendobj\n'); };
  const PW = 595.28, PH = 841.89;
  add('%PDF-1.4\n%âãÏÓ\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
  pages.forEach((c, i) => {
    const pg = 3 + i * 3, ct = pg + 1, im = pg + 2;
    const bin = atob(c.toDataURL('image/jpeg', 0.88).split(',')[1]);
    const jpg = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) jpg[k] = bin.charCodeAt(k);
    const draw = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    obj(pg, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
    obj(ct, () => add(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(im, () => {
      add(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      add(jpg);
      add('\nendstream');
    });
  });
  const size = 3 + pages.length * 3;
  const xref = len;
  add(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let k = 1; k < size; k++) add(`${String(offs[k]).padStart(10, '0')} 00000 n \n`);
  add(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}

const fileSlug = (name) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'putovanje';

let pendingPdf = null; // ako iOS odbije dijeljenje nakon izrade, dijeli se na novi dodir

function sharePdfFile(file, title) {
  return navigator.share({ files: [file], title });
}

function shareJournal() {
  const trip = tripById(parseHash().id);
  if (!Object.keys(trip.journal).length) { toast('Dnevnik je još prazan'); return; }
  // sve se radi odmah (bez čekanja) da iOS dopusti dijeljenje na ovaj dodir
  const file = new File([pagesToPdf(journalPages(trip))], `dnevnik-${fileSlug(trip.name)}.pdf`, { type: 'application/pdf' });
  const title = `Dnevnik – ${trip.name}`;
  const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
  if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
    sharePdfFile(file, title).catch((e) => {
      if (e.name !== 'NotAllowedError') return;
      pendingPdf = { file, title };
      openSheet(`
        <div class="sheet-head"><button class="text-btn" data-act="closeSheet">Zatvori</button><div class="sheet-title">Dnevnik</div><span></span></div>
        <p class="hint">PDF je spreman.</p>
        <button class="wide-btn primary pdf-btn" data-act="sharePendingPdf">${ICON.share} Podijeli PDF</button>`, { type: 'pdf' });
    });
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------- Podjela (tko kome duguje) ---------------- */
function splitView(trip) {
  const people = trip.people;
  if (!people.length) {
    return `<div class="welcome small">
      <div class="big">👥</div>
      <h2>Podijeli troškove</h2>
      <p>Dodaj ljude s kojima putuješ (i sebe). Kod svakog troška zatim biraš tko je platio i za koga, a aplikacija izračuna tko kome koliko vraća.</p>
      <p>Trošak koji netko plati dijeli se na jednake dijelove (defoltno) ili odaberi opciju <b>Točni iznosi</b> pa svakoj osobi upiši točan iznos koji ona duguje u tom trošku.</p>
      <button class="wide-btn primary" data-act="newPerson">${ICON.plus} Dodaj osobu</button>
    </div>`;
  }

  const { open, b } = balances(trip);
  const missing = people.length >= 2 ? tripExpenses(trip.id).filter((e) => !e.settledId && !b.has(e.paidBy)).length : 0;

  const rows = people.map((p) => {
    const x = b.get(p.id);
    const net = x.paid - x.share;
    const col = personColor(trip, p.id);
    return `<button class="person-row" data-act="editPerson" data-id="${p.id}">
      <span class="avatar" style="background:${col};color:${textOn(col)}">${esc(p.name.trim().charAt(0).toUpperCase())}</span>
      <span class="exp-text">
        <span class="exp-cat">${esc(p.name)}</span>
        <span class="exp-note wrap">plaćeno ${money(x.paid)}<br>potrošeno ${money(x.share)}</span>
      </span>
      <span class="net ${net > 0 ? 'plus' : net < 0 ? 'minus' : ''}">
        <b>${net > 0 ? '+' : ''}${money(net)}</b>
        <small>${net > 0 ? 'dobiva natrag' : net < 0 ? 'duguje' : 'kvit'}</small>
      </span>
    </button>`;
  }).join('');

  const row = (t, done) => `
    <div class="transfer${done ? ' done' : ''}">
      <span>${esc(personName(trip, t.from))}</span>
      <span class="tr-arrow">→</span>
      <span>${esc(personName(trip, t.to))}</span>
      <span class="tr-amt">${money(t.amount)}</span>
      ${done ? '<span class="ok">✓</span>' : ''}
    </div>`;

  // Tko kome duguje: računa se odmah iz nepodmirenih troškova
  let debts = '';
  if (people.length >= 2) {
    const list = transfers(trip);
    const last = trip.settlements[trip.settlements.length - 1];
    if (open.length) {
      debts = `
        <div class="group-title row"><span>Tko kome duguje</span>${list.length ? '<button class="text-btn" data-act="shareSettle">Podijeli</button>' : ''}</div>
        <div class="group">${list.length ? list.map((t) => row(t)).join('') : '<div class="transfer muted">Svi su kvit, nitko nikome ne duguje.</div>'}</div>
        <div class="split-actions"><button class="wide-btn primary" data-act="settleAll">${ICON.check} Podmiri</button></div>
        <p class="hint">Kad dugove riješite uživo, stisni Podmiri. Ti troškovi tada više ne ulaze u račun.</p>`;
    } else if (last) {
      debts = `
        <div class="group-title">Tko kome duguje</div>
        <div class="group">${last.transfers.length ? last.transfers.map((t) => row(t, true)).join('') : '<div class="transfer muted">Svi su bili kvit.</div>'}</div>
        <div class="split-actions"><button class="wide-btn done" disabled>${ICON.check} Sve je podmireno</button></div>
        <p class="hint">Podmireno ${dmy(last.date)} · <button class="text-btn small" data-act="undoSettle">Poništi</button></p>`;
    } else {
      debts = `
        <div class="group-title">Tko kome duguje</div>
        <p class="empty">Još nema troškova za podjelu.</p>`;
    }
  }

  return `
    ${debts}
    <div class="group-title">Ljudi</div>
    <div class="group">
      ${rows}
      <button class="btn-row" data-act="newPerson">${ICON.plus} Dodaj osobu</button>
    </div>
    <p class="hint">${people.length < 2
      ? 'Dodaj barem dvije osobe. Zatim kod svakog troška biraš tko je platio i za koga.'
      : 'Iznosi se odnose na troškove koji još nisu podmireni. Dodirni osobu da joj promijeniš ime.'}</p>
    ${missing ? `<p class="hint warn">${missing} ${plural(missing, 'trošak nema', 'troška nemaju', 'troškova nema')} upisano tko je platio pa ne ulazi u obračun. Dodirni trošak i odaberi.</p>` : ''}
`;
}

/* ---------------- Statistika ---------------- */
function statsView(trip, exps, total) {
  const sums = new Map();
  for (const e of exps) {
    const id = mainIdOf(e.categoryId);
    sums.set(id, (sums.get(id) || 0) + e.amount);
  }
  const cats = mainCats().filter((c) => !c.archived || sums.get(c.id));
  if (sums.get('')) cats.push(UNKNOWN_CAT);
  const rows = cats
    .map((c, i) => ({ c, i, amount: sums.get(c.id) || 0 }))
    .filter((r) => r.amount > 0) // kategorije bez troškova se ne prikazuju
    .sort((a, b) => b.amount - a.amount || a.i - b.i);

  if (!(total > 0)) return '<p class="empty">Još nema troškova za statistiku.</p>';
  return `
    <div class="pie-wrap">${pieChart(rows, total)}</div>
    ${statTable(esc(trip.name), total, rows, (r) => statsHref(trip.id, r.c.id))}
    <p class="hint">Dodirni kategoriju za podkategorije i popis troškova.</p>
    ${personStats(trip, exps, total)}`;
}

/** Tablica postotaka; redovi s poveznicom vode na detalje */
function statTable(title, total, rows, hrefOf) {
  const pct = (a) => (total ? Math.round((a / total) * 100) : 0);
  return `
    <div class="stat-table">
      <div class="stat-head"><span>${title}</span><span>${money(total)}</span></div>
      ${rows.map((r) => {
        const href = hrefOf(r);
        const inner = `
          <span class="badge" style="background:${r.c.color};color:${textOn(r.c.color)}">${pct(r.amount)}%</span>
          <span class="stat-name">${esc(r.c.name)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span>
          <span class="stat-amt">${money(r.amount)}</span>`;
        return href
          ? `<a class="stat-row link" href="${href}">${inner}${ICON.right}</a>`
          : `<div class="stat-row">${inner}<span class="chev-space"></span></div>`;
      }).join('')}
    </div>`;
}

/* ---------------- Statistika: jedna kategorija ---------------- */
function renderCategory(trip, catId, subId) {
  const exps = tripExpenses(trip.id);
  const main = catId ? state.categories.find((c) => c.id === catId && !c.parentId) : UNKNOWN_CAT;
  if (!main) return location.replace(statsHref(trip.id));
  const inMain = exps.filter((e) => mainIdOf(e.categoryId) === (main.id || ''));
  const subs = main.id ? subsOf(main.id) : [];

  let title, back, backLabel, body, list, preset;

  if (subId === undefined && subs.length) {
    // Glavna kategorija s podkategorijama: torta i tablica podkategorija
    const total = sum(inMain);
    const sums = new Map();
    for (const e of inMain) {
      const id = e.categoryId === main.id ? '' : e.categoryId;
      sums.set(id, (sums.get(id) || 0) + e.amount);
    }
    const rows = subs.map((c, i) => ({ c, i, amount: sums.get(c.id) || 0 }))
      .filter((r) => r.amount > 0); // podkategorije bez troškova se ne prikazuju
    if (sums.get('')) {
      rows.push({ c: { id: '', name: 'Ostalo', color: main.color }, i: rows.length, amount: sums.get(''), note: 'Bez podkategorije' });
    }
    rows.sort((a, b) => b.amount - a.amount || a.i - b.i);
    title = main.name;
    back = statsHref(trip.id);
    backLabel = 'Statistika';
    preset = main.id;
    body = `
      <div class="subtitle">${money(total)} · ${inMain.length} ${plural(inMain.length, 'trošak', 'troška', 'troškova')}</div>
      ${total > 0 ? `
      <div class="pie-wrap">${pieChart(rows, total)}</div>
      ${statTable(esc(main.name), total, rows, (r) => statsHref(trip.id, main.id, r.c.id))}
      <p class="hint">Dodirni podkategoriju za popis troškova.</p>` : '<p class="empty">U ovoj kategoriji još nema troškova.</p>'}`;
  } else {
    // Popis troškova: kategorija bez podkategorija ili jedna podkategorija
    if (subId === undefined) {
      list = inMain;
      title = main.name;
      back = statsHref(trip.id);
      backLabel = 'Statistika';
      preset = main.id;
    } else {
      const sub = subId ? subs.find((c) => c.id === subId) : null;
      if (subId && !sub) return location.replace(statsHref(trip.id, main.id));
      list = inMain.filter((e) => e.categoryId === (sub ? sub.id : main.id));
      title = sub ? sub.name : 'Ostalo';
      back = statsHref(trip.id, main.id);
      backLabel = main.name;
      preset = sub ? sub.id : main.id;
    }
    const total = sum(list);
    body = `
      <div class="subtitle">${subId !== undefined ? `${esc(main.name)}${subId ? '' : ' bez podkategorije'} · ` : ''}${money(total)} · ${list.length} ${plural(list.length, 'trošak', 'troška', 'troškova')}</div>
      ${list.length ? dayGroups(trip, list) : '<p class="empty">Ovdje više nema troškova.</p>'}`;
  }

  $app.innerHTML = `
    <header class="topbar">
      <a class="text-btn" href="${back}">${ICON.left}<span class="back-label">${esc(backLabel)}</span></a>
      <div class="topbar-title"></div>
      <span></span>
    </header>
    <h1 class="large-title">${esc(title)}</h1>
    ${body}
    <button class="fab" data-act="newExpense" data-cat="${esc(preset || '')}" aria-label="Novi trošak">${ICON.plus}</button>`;
}

let statsPerson = ''; // odabrana osoba u statistici

/** Po osobi: koliko je tko potrošio po kategorijama (svi troškovi, i podmireni) */
function personStats(trip, exps, total) {
  if (trip.people.length < 2 || !total) return '';
  const ids = new Set(trip.people.map((p) => p.id));
  const byPerson = new Map(trip.people.map((p) => [p.id, new Map()]));
  const unassigned = new Map();
  const add = (m, catId, c) => m.set(catId, (m.get(catId) || 0) + c);
  for (const e of exps) {
    const catId = mainIdOf(e.categoryId);
    const parts = !ids.has(e.paidBy) ? []
      : e.shares ? Object.entries(e.shares).filter(([id]) => ids.has(id))
      : (e.split || []).some((id) => ids.has(id)) ? splitShares(e.amount, e.split.filter((id) => ids.has(id))) : [];
    if (!parts.length) { add(unassigned, catId, e.amount); continue; }
    for (const [id, c] of parts) add(byPerson.get(id), catId, c);
  }

  const table = (key, title, color, sums) => {
    const sub = [...sums.values()].reduce((x, y) => x + y, 0);
    const rows = [...mainCats(), UNKNOWN_CAT]
      .map((c, i) => ({ c, i, amount: sums.get(c.id) || 0 }))
      .filter((r) => r.amount > 0)
      .sort((x, y) => y.amount - x.amount || x.i - y.i);
    return `
      <div class="stat-table person-table" data-key="${key}"${key === sel ? '' : ' hidden'}>
        <div class="stat-head"><span>${color ? `<i class="pdot" style="background:${color}"></i>` : ''}${esc(title)}</span><span>${money(sub)}</span></div>
        ${rows.length ? rows.map((r) => `
          <div class="stat-row">
            <span class="badge" style="background:${r.c.color};color:${textOn(r.c.color)}">${sub ? Math.round((r.amount / sub) * 100) : 0}%</span>
            <span class="stat-name">${esc(r.c.name)}</span>
            <span class="stat-amt">${money(r.amount)}</span>
          </div>`).join('') : '<div class="stat-row"><span class="stat-name muted">Nema troškova</span></div>'}
      </div>`;
  };

  const tabs = trip.people.map((p) => [p.id, p.name]);
  if (unassigned.size) tabs.push(['-', 'Nije podijeljeno']);
  const sel = tabs.some(([k]) => k === statsPerson) ? statsPerson : tabs[0][0];

  return `
    <div class="group-title">Po osobi</div>
    <div class="chips person-tabs" role="tablist">${tabs.map(([k, name]) => `
      <button type="button" role="tab" class="chip person${k === sel ? ' on' : ''}" data-act="personTab" data-key="${k}">${esc(name)}</button>`).join('')}
    </div>
    ${trip.people.map((p) => table(p.id, p.name, personColor(trip, p.id), byPerson.get(p.id))).join('')}
    ${unassigned.size ? table('-', 'Nije podijeljeno', '', unassigned) : ''}
    ${unassigned.size && sel === '-' ? '<p class="hint">Troškovi kojima nije upisano tko je platio i za koga.</p>' : ''}`;
}

/** Naziv kategorije u najviše 2 reda po ~11 znakova */
function wrapLabel(name, max = 11) {
  const words = name.split(/\s+/).filter(Boolean);
  const lines = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last && (last + ' ' + w).length <= max) lines[lines.length - 1] = last + ' ' + w;
    else lines.push(w);
  }
  const out = lines.slice(0, 2).map((l) => (l.length > max + 1 ? l.slice(0, max) + '…' : l));
  if (lines.length > 2 && !out[1].endsWith('…')) out[1] += '…';
  return out;
}

function pieChart(rows, total) {
  const W = 400, H = 260, R = 88, CX = W / 2, CY = H / 2;
  const LINE = 16, GAP = 5;
  const f = (n) => n.toFixed(1);
  const parts = rows.filter((r) => r.amount > 0);

  let a = -Math.PI / 2;
  let slices = '', pcts = '';
  const items = [];
  for (const r of parts) {
    const frac = r.amount / total;
    const a2 = a + frac * Math.PI * 2;
    const mid = parts.length === 1 ? -Math.PI / 4 : (a + a2) / 2;
    if (parts.length === 1) {
      slices += `<circle cx="${CX}" cy="${CY}" r="${R}" fill="${r.c.color}"/>`;
    } else {
      const x1 = CX + R * Math.cos(a), y1 = CY + R * Math.sin(a);
      const x2 = CX + R * Math.cos(a2), y2 = CY + R * Math.sin(a2);
      slices += `<path d="M${CX} ${CY}L${f(x1)} ${f(y1)}A${R} ${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${f(x2)} ${f(y2)}Z" fill="${r.c.color}"/>`;
    }
    if (frac >= 0.06) {
      const pr = parts.length === 1 ? 0 : R * 0.62;
      pcts += `<text class="pct" x="${f(CX + pr * Math.cos(mid))}" y="${f(CY + pr * Math.sin(mid))}" fill="${textOn(r.c.color)}" text-anchor="middle" dominant-baseline="central">${Math.round(frac * 100)}%</text>`;
    }
    items.push({ mid, side: Math.cos(mid) >= 0 ? 1 : -1, lines: wrapLabel(r.c.name) });
    a = a2;
  }

  // Nazivi izvan torte, s linijama; razmakni ih da se ne preklapaju
  let labels = '';
  for (const side of [1, -1]) {
    const list = items
      .filter((it) => it.side === side)
      .map((it) => ({ ...it, h: it.lines.length * LINE, y: CY + (R + 18) * Math.sin(it.mid) }))
      .sort((p, q) => p.y - q.y);
    let prev = -Infinity;
    for (const it of list) { it.top = Math.max(it.y - it.h / 2, prev + GAP, 2); prev = it.top + it.h; }
    let limit = H - 2;
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      if (it.top + it.h > limit) it.top = limit - it.h;
      limit = it.top - GAP;
    }
    for (const it of list) {
      const ly = it.top + it.h / 2;
      const c = Math.cos(it.mid), s = Math.sin(it.mid);
      const tx = CX + side * (R + 28);
      labels += `<polyline class="lead" points="${f(CX + R * c)},${f(CY + R * s)} ${f(CX + (R + 10) * c)},${f(CY + (R + 10) * s)} ${f(CX + side * (R + 22))},${f(ly)}"/>`;
      labels += `<text class="lbl" text-anchor="${side > 0 ? 'start' : 'end'}">${it.lines.map((l, k) =>
        `<tspan x="${f(tx)}" y="${f(it.top + LINE / 2 + k * LINE)}" dominant-baseline="central">${esc(l)}</tspan>`).join('')}</text>`;
    }
  }

  return `<svg class="pie" viewBox="0 0 ${W} ${H}" role="img" aria-label="Troškovi po kategorijama">
    <g class="slices">${slices}</g>${pcts}${labels}</svg>`;
}

/* ---------------- Postavke ---------------- */
function renderSettings() {
  const mains = activeMains();
  const row = (c, i, n, isSub) => `<div class="srow${isSub ? ' sub' : ''}">
      <button class="srow-main" data-act="editCat" data-id="${c.id}">
        <span class="swatch" style="background:${c.color}"></span>
        <span class="sname">${esc(c.name)}</span>
      </button>
      <button class="icon-btn" data-act="moveCat" data-id="${c.id}" data-dir="-1" aria-label="Pomakni gore" ${i === 0 ? 'disabled' : ''}>${ICON.up}</button>
      <button class="icon-btn" data-act="moveCat" data-id="${c.id}" data-dir="1" aria-label="Pomakni dolje" ${i === n - 1 ? 'disabled' : ''}>${ICON.down}</button>
      <button class="icon-btn danger" data-act="deleteCat" data-id="${c.id}" aria-label="Obriši">${ICON.trash}</button>
    </div>`;

  $app.innerHTML = `
    <header class="topbar">
      <a class="text-btn" href="#/">${ICON.left}Putovanja</a>
      <div class="topbar-title">Postavke</div>
      <button class="icon-btn filled" data-act="newCat" aria-label="Nova kategorija">${ICON.plus}</button>
    </header>

    <div class="group-title">Kategorije</div>
    <div class="group">
      ${mains.map((c, i) => {
        const subs = activeSubsOf(c.id);
        return row(c, i, mains.length, false)
          + subs.map((s, j) => row(s, j, subs.length, true)).join('')
          + (subs.length ? `<button class="btn-row sub-add" data-act="newSubCat" data-id="${c.id}">${ICON.plus} Podkategorija</button>` : '');
      }).join('')}
    </div>
    <p class="hint">Novu kategoriju dodaješ s + gore desno. Za podkategorije (npr. Hrana → Restorani) dodirni glavnu kategoriju pa „Dodaj podkategoriju”. Dodirni kategoriju i da joj promijeniš ime ili boju. Strelicama mijenjaš redoslijed u kojem se nude pri unosu troška.</p>

    <div class="group-title">Izgled</div>
    <div class="group">
      <div class="srow pad bg-row">
        <span class="sname">Pozadina</span>
        <div class="bg-pick">${BACKGROUNDS.map(([id, label]) => `
          <button class="bgopt${state.settings.bg === id ? ' on' : ''}" data-act="setBg" data-bg="${id}" aria-pressed="${state.settings.bg === id}">
            <i class="bg-${id}"></i>${label}
          </button>`).join('')}
        </div>
      </div>
      <label class="srow pad">
        <span class="sname">Uzorak s aviončićima</span>
        <input type="checkbox" class="switch" id="pattern-toggle" ${state.settings.pattern ? 'checked' : ''}>
      </label>
    </div>

    <div class="group-title">Podaci</div>
    <div class="group">
      <button class="btn-row" data-act="exportData">${ICON.download} Izvezi sigurnosnu kopiju</button>
      <button class="btn-row" data-act="importData">${ICON.upload} Uvezi iz kopije</button>
    </div>
    <p class="hint">Podaci se čuvaju samo na ovom uređaju. Povremeno izvezi kopiju (npr. u iCloud Drive) da ih ne izgubiš ako promijeniš mobitel.</p>
    <p class="foot">Trip Drip ${APP_VERSION}<br>Made by <a href="https://www.instagram.com/lora.outofoffice/" target="_blank" rel="noopener">Lora Pleško</a>, <a href="https://www.masinerija.com/" target="_blank" rel="noopener">Machinery Agency</a></p>
    <input type="file" id="import-file" accept="application/json,.json" hidden>`;

  document.getElementById('import-file').addEventListener('change', importFile);
  document.getElementById('pattern-toggle').addEventListener('change', (e) => {
    state.settings.pattern = e.target.checked;
    save();
    applyLook();
  });
}

/* ---------------- Izgled (pozadina) ---------------- */
function applyLook() {
  const root = document.documentElement;
  root.dataset.bg = state.settings.bg;
  root.dataset.pattern = state.settings.pattern ? 'on' : 'off';
  const meta = document.querySelector('meta[name="theme-color"]:not([media*="dark"])');
  if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim() || '#f2f2f7';
}

/* ---------------- Sheet (ploča odozgo) ---------------- */
let sheetCtx = null;

function openSheet(html, ctx) {
  sheetCtx = ctx;
  $sheet.innerHTML = `<div class="backdrop" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  $sheet.offsetHeight; // pokreni animaciju
  $sheet.classList.add('open');
  document.body.classList.add('locked');
  return $sheet.querySelector('.sheet');
}

function closeSheet(immediate = false) {
  if (!$sheet.innerHTML) return;
  sheetCtx = null;
  $sheet.classList.remove('open');
  document.body.classList.remove('locked');
  if (document.activeElement) document.activeElement.blur();
  if (immediate) { $sheet.innerHTML = ''; return; }
  setTimeout(() => { if (!$sheet.classList.contains('open')) $sheet.innerHTML = ''; }, 260);
}

const sheetHead = (title, saveAct) => `
  <div class="sheet-head">
    <button class="text-btn" data-act="closeSheet">Odustani</button>
    <div class="sheet-title">${title}</div>
    <button class="text-btn bold" data-act="${saveAct}">Spremi</button>
  </div>`;

/* ---------------- Dijalog potvrde ---------------- */
let dialogResolve = null;

function confirmDialog(title, msg, okText = 'Obriši', danger = true) {
  closeDialog(false);
  return new Promise((resolve) => {
    dialogResolve = resolve;
    const el = document.createElement('div');
    el.className = 'dialog-root';
    el.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true">
      <div class="dialog-body"><div class="dialog-title">${esc(title)}</div>${msg ? `<div class="dialog-msg">${esc(msg)}</div>` : ''}</div>
      <div class="dialog-btns"><button data-act="dialogNo">Odustani</button><button class="${danger ? 'danger' : 'strong'}" data-act="dialogYes">${esc(okText)}</button></div>
    </div>`;
    document.body.appendChild(el);
  });
}

function closeDialog(result) {
  document.querySelectorAll('.dialog-root').forEach((d) => d.remove());
  if (dialogResolve) { const r = dialogResolve; dialogResolve = null; r(result); }
}

/* ---------------- Putovanje: unos / uređivanje ---------------- */
function tripSheet(trip) {
  const t = trip || { name: '', start: todayISO(), end: '' };
  const el = openSheet(`
    ${sheetHead(trip ? 'Uredi putovanje' : 'Novo putovanje', 'saveTrip')}
    <form class="form" data-submit="saveTrip" autocomplete="off">
      <div class="form-group">
        <label class="field"><span>Naziv</span><input name="name" value="${esc(t.name)}" placeholder="npr. Italija" maxlength="60" enterkeyhint="done"></label>
        <label class="field"><span>Od</span><input type="date" name="start" value="${t.start}"></label>
        <label class="field"><span>Do</span><input type="date" name="end" value="${t.end || ''}"></label>
      </div>
      ${trip ? `<button type="button" class="wide-btn danger" data-act="deleteTrip">${ICON.trash} Obriši putovanje</button>` : ''}
    </form>`, { type: 'trip', id: trip?.id });
  if (!trip) el.querySelector('[name=name]').focus({ preventScroll: true });
}

function saveTrip() {
  const f = $sheet.querySelector('form');
  const name = f.name.value.trim();
  const start = f.start.value;
  let end = f.end.value || start;
  if (!name) { toast('Upiši naziv putovanja'); return f.name.focus(); }
  if (!start) { toast('Odaberi početni datum'); return; }
  if (end < start) { toast('Kraj ne može biti prije početka'); return; }

  const id = sheetCtx.id;
  if (id) {
    Object.assign(tripById(id), { name, start, end });
    save();
    closeSheet();
    render();
  } else {
    const t = { id: uid(), name, start, end, people: [], settlements: [], journal: {}, createdAt: Date.now() };
    state.trips.push(t);
    save();
    closeSheet(true);
    location.hash = `#/t/${encodeURIComponent(t.id)}`;
  }
}

async function deleteTrip() {
  const trip = tripById(sheetCtx.id);
  const n = tripExpenses(trip.id).length;
  const jn = Object.keys(trip.journal).length;
  const parts = [n ? `${n} ${plural(n, 'trošak', 'troška', 'troškova')}` : '', jn ? 'dnevnik' : ''].filter(Boolean);
  const ok = await confirmDialog(`Obrisati „${trip.name}”?`,
    parts.length ? `Obrisat će se i ${parts.join(' i ')}. Ovo se ne može poništiti.` : 'Ovo se ne može poništiti.');
  if (!ok) return;
  state.trips = state.trips.filter((t) => t.id !== trip.id);
  state.expenses = state.expenses.filter((e) => e.tripId !== trip.id);
  save();
  closeSheet(true);
  location.replace('#/');
}

/* ---------------- Trošak: unos / uređivanje ---------------- */
/** Čipovi podkategorija za odabranu glavnu kategoriju */
function subChips(mainId, selId) {
  const subs = mainId ? subsOf(mainId).filter((c) => !c.archived || c.id === selId) : [];
  if (!subs.length) return '';
  return `
    <div class="group-title">Podkategorija</div>
    <div class="chips">${subs.map((c) => `
      <button type="button" class="chip${c.id === selId ? ' on' : ''}" data-act="pickSub" data-id="${c.id}" style="--c:${c.color}">
        <i></i>${esc(c.name)}
      </button>`).join('')}
    </div>`;
}

function expenseSheet(tripId, exp, presetCat = '') {
  const e = exp || { date: todayISO(), amount: null, categoryId: state.categories.some((c) => c.id === presetCat && !c.archived) ? presetCat : '', note: '' };
  const selMain = mainIdOf(e.categoryId);
  const selSub = selMain && selMain !== e.categoryId ? e.categoryId : '';
  const cats = mainCats().filter((c) => !c.archived || c.id === selMain);
  const trip = tripById(tripId);
  const people = trip.people;
  const splitOn = people.length >= 2;
  const allIds = people.map((p) => p.id);
  let payer = people.some((p) => p.id === e.paidBy) ? e.paidBy : '';
  let split = (e.split || []).filter((id) => allIds.includes(id));
  if (splitOn && !exp) {
    // zadano: zadnji platitelj na ovom putovanju, dijeli se na sve
    const last = tripExpenses(tripId).filter((x) => allIds.includes(x.paidBy))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
    payer = last ? last.paidBy : allIds[0];
  }
  if (splitOn && !split.length) split = allIds;
  const exact = splitOn && !!e.shares;
  const personChips = (act, isOn) => people.map((p) => `
    <button type="button" class="chip person${isOn(p.id) ? ' on' : ''}" data-act="${act}" data-id="${p.id}">${esc(p.name)}</button>`).join('');
  const splitHtml = splitOn ? `
      <div class="group-title">Tko je platio</div>
      <div class="chips">${personChips('pickPayer', (id) => id === payer)}</div>
      <div class="group-title row"><span>Za koga</span><button type="button" class="text-btn" data-act="splitAll"${exact ? ' hidden' : ''}>Svi</button></div>
      <nav class="seg two">
        <button type="button" class="${exact ? '' : 'on'}" data-act="splitMode" data-mode="equal">Jednako</button>
        <button type="button" class="${exact ? 'on' : ''}" data-act="splitMode" data-mode="exact">Točni iznosi</button>
      </nav>
      <div class="split-equal"${exact ? ' hidden' : ''}>
        <div class="chips">${personChips('toggleSplit', (id) => split.includes(id))}</div>
      </div>
      <div class="split-exact"${exact ? '' : ' hidden'}>
        <div class="form-group">${people.map((p) => `
          <label class="field share"><span>${esc(p.name)}</span><b>€</b><input data-pid="${p.id}" inputmode="decimal" placeholder="0,00" value="${exact && e.shares[p.id] ? amountInput(e.shares[p.id]) : ''}" enterkeyhint="done"></label>`).join('')}
        </div>
        <p class="hint share-left"></p>
      </div>
      <input type="hidden" name="splitMode" value="${exact ? 'exact' : 'equal'}">
      <input type="hidden" name="paidBy" value="${payer}">
      <input type="hidden" name="splitIds" value="${split.join(',')}">
      ${e.settledId ? '<p class="hint ok">✓ Ovaj trošak je već podmiren u obračunu.</p>' : ''}` : '';
  const el = openSheet(`
    ${sheetHead(exp ? 'Uredi trošak' : 'Novi trošak', 'saveExpense')}
    <form class="form" data-submit="saveExpense" autocomplete="off">
      <div class="form-group">
        <label class="field"><span>Datum</span><input type="date" name="date" value="${e.date}"></label>
        <label class="field amount"><span>Iznos</span><b>€</b><input name="amount" inputmode="decimal" placeholder="0,00" value="${e.amount != null ? amountInput(e.amount) : ''}" enterkeyhint="done"></label>
      </div>
      <div class="group-title">Kategorija</div>
      <div class="chips main-cats">${cats.map((c) => `
        <button type="button" class="chip${c.id === selMain ? ' on' : ''}" data-act="pickCat" data-id="${c.id}" style="--c:${c.color}">
          <i></i>${esc(c.name)}
        </button>`).join('')}
      </div>
      <div class="sub-cats">${subChips(selMain, selSub)}</div>
      <input type="hidden" name="categoryId" value="${e.categoryId || ''}">
      ${splitHtml}
      <div class="form-group">
        <label class="field"><textarea name="note" rows="2" placeholder="Bilješka (nije obavezno)" maxlength="300">${esc(e.note)}</textarea></label>
      </div>
      ${exp ? `<button type="button" class="wide-btn danger" data-act="deleteExpense">${ICON.trash} Obriši trošak</button>` : ''}
    </form>`, { type: 'expense', tripId, id: exp?.id });
  if (exact) updateShareLeft();
  if (!exp) el.querySelector('[name=amount]').focus({ preventScroll: true });
}

/** Točni iznosi po osobama iz obrasca: { shares, total, bad } */
function readShares() {
  const shares = {};
  let total = 0, bad = false;
  for (const inp of $sheet.querySelectorAll('[data-pid]')) {
    if (!inp.value.trim()) continue;
    const c = parseAmount(inp.value);
    if (Number.isNaN(c)) { bad = true; continue; }
    if (c > 0) { shares[inp.dataset.pid] = c; total += c; }
  }
  return { shares, total, bad };
}

/** "Preostalo za raspodjelu" ispod točnih iznosa */
function updateShareLeft() {
  const out = $sheet.querySelector('.share-left');
  if (!out) return;
  const amount = parseAmount($sheet.querySelector('[name=amount]').value) || 0;
  const { total } = readShares();
  const left = amount - total;
  out.classList.toggle('warn', left !== 0);
  out.classList.toggle('ok', left === 0 && amount > 0);
  out.textContent = left > 0 ? `Preostalo za raspodjelu: ${money(left)} od ${money(amount)}`
    : left < 0 ? `Upisano je ${money(-left)} previše (ukupno ${money(amount)})`
    : amount > 0 ? `✓ Raspodijeljeno svih ${money(amount)}` : 'Upiši iznos troška i koliko otpada na koga.';
}

function saveExpense() {
  const f = $sheet.querySelector('form');
  const cents = parseAmount(f.amount.value);
  const date = f.date.value;
  const categoryId = f.categoryId.value;
  if (!(cents > 0)) { toast('Upiši iznos'); return f.amount.focus(); }
  if (!categoryId) { toast('Odaberi kategoriju'); return; }
  if (!date) { toast('Odaberi datum'); return; }
  const note = f.note.value.trim();
  const data = { date, amount: cents, categoryId, note };
  const payerEl = f.querySelector('[name=paidBy]');
  if (payerEl) {
    if (!payerEl.value) { toast('Odaberi tko je platio'); return; }
    if (f.querySelector('[name=splitMode]').value === 'exact') {
      const { shares, total, bad } = readShares();
      if (bad) { toast('Neki iznos po osobi nije ispravan'); return; }
      if (total !== cents) { toast(`Iznosi po osobama moraju zbrojeno dati ${money(cents)}`); return; }
      Object.assign(data, { paidBy: payerEl.value, split: Object.keys(shares), shares });
    } else {
      const split = f.querySelector('[name=splitIds]').value.split(',').filter(Boolean);
      if (!split.length) { toast('Odaberi za koga je trošak'); return; }
      Object.assign(data, { paidBy: payerEl.value, split, shares: null });
    }
  }

  if (sheetCtx.id) {
    Object.assign(state.expenses.find((x) => x.id === sheetCtx.id), data);
  } else {
    state.expenses.push({ id: uid(), tripId: sheetCtx.tripId, ...data, createdAt: Date.now() });
  }
  save();
  closeSheet();
  render();
  toast('Spremljeno');
}

async function deleteExpense() {
  const id = sheetCtx.id;
  if (!(await confirmDialog('Obrisati trošak?', 'Ovo se ne može poništiti.'))) return;
  state.expenses = state.expenses.filter((e) => e.id !== id);
  save();
  closeSheet();
  render();
}

/* ---------------- Ljudi ---------------- */
function personSheet(trip, p) {
  const el = openSheet(`
    ${sheetHead(p ? 'Uredi osobu' : 'Nova osoba', 'savePerson')}
    <form class="form" data-submit="savePerson" autocomplete="off">
      <div class="form-group">
        <label class="field"><span>Ime</span><input name="name" value="${esc(p?.name || '')}" placeholder="npr. Ana" maxlength="30" enterkeyhint="done"></label>
      </div>
      ${p ? `<button type="button" class="wide-btn danger" data-act="deletePerson">${ICON.trash} Ukloni osobu</button>` : ''}
    </form>`, { type: 'person', tripId: trip.id, id: p?.id });
  if (!p) el.querySelector('[name=name]').focus({ preventScroll: true });
}

function savePerson() {
  const f = $sheet.querySelector('form');
  const name = f.querySelector('[name=name]').value.trim();
  const trip = tripById(sheetCtx.tripId);
  if (!name) { toast('Upiši ime'); return; }
  const clash = trip.people.find((p) => p.id !== sheetCtx.id && p.name.toLocaleLowerCase('hr') === name.toLocaleLowerCase('hr'));
  if (clash) { toast('Ta osoba već postoji'); return; }
  if (sheetCtx.id) trip.people.find((p) => p.id === sheetCtx.id).name = name;
  else trip.people.push({ id: uid(), name });
  save();
  closeSheet();
  render();
}

async function deletePerson() {
  const trip = tripById(sheetCtx.tripId);
  const p = trip.people.find((x) => x.id === sheetCtx.id);
  const used = tripExpenses(trip.id).some((e) => e.paidBy === p.id || (e.split || []).includes(p.id))
    || trip.settlements.some((s) => s.transfers.some((t) => t.from === p.id || t.to === p.id));
  if (used) {
    await confirmDialog(`${p.name} se ne može ukloniti`, 'Osoba je upisana u nekom trošku ili obračunu. Prvo je makni iz tih troškova.', 'U redu', false);
    return;
  }
  if (!(await confirmDialog(`Ukloniti osobu „${p.name}”?`, ''))) return;
  trip.people = trip.people.filter((x) => x.id !== p.id);
  save();
  closeSheet();
  render();
}

/* ---------------- Obračun ---------------- */
function settleText(trip, list) {
  return [`${trip.name} – tko kome duguje`, ...list.map((t) => `${personName(trip, t.from)} → ${personName(trip, t.to)}: ${money(t.amount)}`)].join('\n');
}

async function shareSettle() {
  const trip = tripById(parseHash().id);
  const text = settleText(trip, transfers(trip));
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); toast('Kopirano'); } catch { toast('Dijeljenje nije uspjelo'); }
}

async function settleAll() {
  const trip = tripById(parseHash().id);
  const { open } = balances(trip);
  const ok = await confirmDialog('Podmiriti sve?',
    `Potvrdi kad ste dugove riješili uživo. ${open.length} ${plural(open.length, 'trošak', 'troška', 'troškova')} više neće ulaziti u račun. Ovo možeš poništiti.`, 'Podmiri', false);
  if (!ok) return;
  const s = { id: uid(), date: todayISO(), at: Date.now(), transfers: transfers(trip), expenseIds: open.map((e) => e.id) };
  for (const e of open) e.settledId = s.id;
  trip.settlements.push(s);
  save();
  render();
  toast('Podmireno');
}

async function undoSettle() {
  const trip = tripById(parseHash().id);
  const s = trip.settlements[trip.settlements.length - 1];
  if (!s) return;
  const ok = await confirmDialog('Poništiti zadnji obračun?', 'Troškovi iz njega ponovno ulaze u obračun.', 'Poništi', false);
  if (!ok) return;
  for (const e of state.expenses) if (e.settledId === s.id) delete e.settledId;
  trip.settlements.pop();
  save();
  render();
}

/* ---------------- Kategorije ---------------- */
/** Prva boja iz palete koju još ne koristi nijedna od zadanih kategorija */
function freeColor(cats, avoid = []) {
  const used = new Set([...cats.map((c) => c.color), ...avoid]);
  return PALETTE.find((p) => !used.has(p)) || PALETTE.find((p) => !avoid.includes(p)) || PALETTE[0];
}

function categorySheet(cat, parentId = '') {
  // Glavna kategorija ostaje glavna, a podkategorija ostaje u svojoj glavnoj kategoriji
  const parent = cat ? cat.parentId || '' : parentId;
  const main = parent ? catById(parent) : null;
  const color = cat?.color || freeColor(activeMains());
  const el = openSheet(`
    ${sheetHead(cat ? (parent ? 'Uredi podkategoriju' : 'Uredi kategoriju') : (parent ? 'Nova podkategorija' : 'Nova kategorija'), 'saveCat')}
    <form class="form" data-submit="saveCat" autocomplete="off">
      <div class="form-group">
        ${main ? `<div class="field"><span>Kategorija</span><b class="parent-name"><i class="swatch" style="background:${main.color}"></i>${esc(main.name)}</b></div>` : ''}
        <label class="field"><span>Naziv</span><input name="name" value="${esc(cat?.name || '')}" placeholder="${parent ? 'npr. Restorani' : 'npr. Ulaznice'}" maxlength="40" enterkeyhint="done"></label>
      </div>
      <input type="hidden" name="parentId" value="${parent}">
      ${main ? `<p class="hint">Boja podkategorije je nijansa boje kategorije ${esc(main.name)}, pa se na grafikonu podkategorije lako razlikuju.</p>` : `
      <div class="group-title">Boja</div>
      <div class="palette">${PALETTE.map((p) => `
        <button type="button" class="color${p === color ? ' on' : ''}" data-act="pickColor" data-color="${p}" style="background:${p}" aria-label="Boja ${p}">${ICON.check}</button>`).join('')}
      </div>
      <input type="hidden" name="color" value="${color}">`}
      ${cat && !parent ? `
      <div class="group-title">Podkategorije</div>
      <div class="group">
        ${activeSubsOf(cat.id).map((s) => `<div class="srow"><span class="srow-main"><span class="swatch" style="background:${s.color}"></span><span class="sname">${esc(s.name)}</span></span></div>`).join('')}
        <button type="button" class="btn-row" data-act="newSubCat" data-id="${cat.id}">${ICON.plus} Dodaj podkategoriju</button>
      </div>` : ''}
    </form>`, { type: 'cat', id: cat?.id });
  if (!cat) el.querySelector('[name=name]').focus({ preventScroll: true });
}

function saveCat() {
  const f = $sheet.querySelector('form');
  const name = f.name.value.trim();
  const parentId = f.parentId.value;
  const color = parentId ? catById(parentId).color : f.color.value; // podkategoriji boju određuje syncSubColors
  if (!name) { toast(parentId ? 'Upiši naziv podkategorije' : 'Upiši naziv kategorije'); return f.name.focus(); }
  // Isti naziv smije postojati pod različitim glavnim kategorijama
  const clash = activeCats().find((c) => c.id !== sheetCtx.id && (c.parentId || '') === parentId
    && c.name.toLocaleLowerCase('hr') === name.toLocaleLowerCase('hr'));
  if (clash) { toast(parentId ? 'Ta podkategorija već postoji' : 'Ta kategorija već postoji'); return; }
  if (sheetCtx.id) Object.assign(catById(sheetCtx.id), { name, color });
  else state.categories.push({ id: uid(), name, color, ...(parentId ? { parentId } : {}) });
  save();
  closeSheet();
  render();
}

async function deleteCat(id) {
  const c = catById(id);
  const subs = subsOf(id);
  const ids = new Set([id, ...subs.map((s) => s.id)]);
  const n = state.expenses.filter((e) => ids.has(e.categoryId)).length;
  const activeSubs = subs.filter((s) => !s.archived).length;
  const what = c.parentId ? 'podkategoriju' : 'kategoriju';
  const msg = [
    activeSubs ? `Obrisat će se i ${activeSubs} ${plural(activeSubs, 'podkategorija', 'podkategorije', 'podkategorija')}.` : '',
    n ? `Koristi se u ${n} ${plural(n, 'trošku', 'troška', 'troškova')}. Ti troškovi ostaju i dalje se vide u statistici, ali se ${activeSubs ? 'ove kategorije' : `ova ${c.parentId ? 'podkategorija' : 'kategorija'}`} više neće nuditi za nove unose.` : '',
  ].filter(Boolean).join(' ');
  const ok = await confirmDialog(`Obrisati ${what} „${c.name}”?`, msg);
  if (!ok) return;
  // Korištene kategorije idu u arhivu (zbog statistike), nekorištene se brišu
  const usedIds = new Set(state.expenses.map((e) => e.categoryId));
  const keep = (x) => usedIds.has(x.id) || (x.id === id && subs.some((s) => usedIds.has(s.id)));
  state.categories = state.categories.filter((x) => !ids.has(x.id) || keep(x));
  for (const x of state.categories) if (ids.has(x.id)) x.archived = true;
  save();
  render();
}

function moveCat(id, dir) {
  const cat = catById(id);
  const active = activeCats().filter((c) => (c.parentId || '') === (cat.parentId || ''));
  const i = active.findIndex((c) => c.id === id);
  const other = active[i + dir];
  if (!other) return;
  const a = state.categories.indexOf(active[i]);
  const b = state.categories.indexOf(other);
  [state.categories[a], state.categories[b]] = [state.categories[b], state.categories[a]];
  save();
  render();
}

/* ---------------- Sigurnosna kopija ---------------- */
async function exportData() {
  const data = JSON.stringify({ app: 'trip-drip', version: 1, exportedAt: new Date().toISOString(), ...state }, null, 2);
  const name = `trip-drip-${todayISO()}.json`;
  const file = new File([data], name, { type: 'application/json' });
  const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
  if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Trip Drip kopija' });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importFile(ev) {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
    if (!Array.isArray(data.trips) || !Array.isArray(data.expenses) || !Array.isArray(data.categories)) throw new Error('format');
  } catch {
    toast('To nije ispravna Trip Drip kopija');
    return;
  }
  const n = data.trips.length;
  const ok = await confirmDialog('Zamijeniti sve podatke?',
    `Kopija sadrži ${n} ${plural(n, 'putovanje', 'putovanja', 'putovanja')} i ${data.expenses.length} ${plural(data.expenses.length, 'trošak', 'troška', 'troškova')}. Sadašnji podaci na uređaju bit će zamijenjeni.`,
    'Zamijeni');
  if (!ok) return;
  state = normalize(data);
  save();
  applyLook();
  toast('Podaci su uvezeni');
  render();
}

/* ---------------- Akcije ---------------- */
const ACTIONS = {
  goSettings: () => { location.hash = '#/settings'; },
  newTrip: () => tripSheet(null),
  editTrip: () => tripSheet(tripById(parseHash().id)),
  goJournal: () => { location.hash = `#/t/${encodeURIComponent(parseHash().id)}/journal`; },
  editJournal: (el) => journalSheet(tripById(parseHash().id), el.dataset.date),
  saveJournal,
  shareJournal,
  sharePendingPdf: () => {
    if (!pendingPdf) return;
    const { file, title } = pendingPdf;
    pendingPdf = null;
    closeSheet();
    sharePdfFile(file, title).catch(() => {});
  },
  saveTrip,
  deleteTrip,
  tab: (el) => {
    const r = parseHash();
    location.replace(`#/t/${encodeURIComponent(r.id)}${el.dataset.tab === 'list' ? '' : '/' + el.dataset.tab}`);
  },
  newPerson: () => personSheet(tripById(parseHash().id), null),
  editPerson: (el) => {
    const trip = tripById(parseHash().id);
    personSheet(trip, trip.people.find((p) => p.id === el.dataset.id));
  },
  savePerson,
  deletePerson,
  pickPayer: (el) => {
    el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === el));
    $sheet.querySelector('[name=paidBy]').value = el.dataset.id;
  },
  toggleSplit: (el) => {
    el.classList.toggle('on');
    $sheet.querySelector('[name=splitIds]').value =
      [...el.parentElement.querySelectorAll('.chip.on')].map((c) => c.dataset.id).join(',');
  },
  personTab: (el) => {
    statsPerson = el.dataset.key;
    render();
  },
  splitMode: (el) => {
    const exact = el.dataset.mode === 'exact';
    el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
    $sheet.querySelector('[name=splitMode]').value = el.dataset.mode;
    $sheet.querySelector('.split-equal').hidden = exact;
    $sheet.querySelector('.split-exact').hidden = !exact;
    $sheet.querySelector('[data-act=splitAll]').hidden = exact;
    if (exact) {
      // prvi put: popuni jednakim dijelovima za odabrane osobe
      const inputs = [...$sheet.querySelectorAll('[data-pid]')];
      const amount = parseAmount($sheet.querySelector('[name=amount]').value);
      const ids = $sheet.querySelector('[name=splitIds]').value.split(',').filter(Boolean);
      if (amount > 0 && ids.length && inputs.every((i) => !i.value.trim())) {
        const parts = new Map(splitShares(amount, ids));
        for (const i of inputs) i.value = parts.has(i.dataset.pid) ? amountInput(parts.get(i.dataset.pid)) : '';
      }
      updateShareLeft();
    }
  },
  splitAll: () => {
    const chips = [...$sheet.querySelectorAll('.split-equal .chip')];
    chips.forEach((c) => c.classList.add('on'));
    $sheet.querySelector('[name=splitIds]').value = chips.map((c) => c.dataset.id).join(',');
  },
  shareSettle,
  settleAll,
  undoSettle,
  newExpense: (el) => expenseSheet(parseHash().id, null, el.dataset.cat || ''),
  editExpense: (el) => expenseSheet(parseHash().id, state.expenses.find((e) => e.id === el.dataset.id)),
  saveExpense,
  deleteExpense,
  pickCat: (el) => {
    const input = $sheet.querySelector('[name=categoryId]');
    if (mainIdOf(input.value) === el.dataset.id) return; // ista kategorija: zadrži podkategoriju
    el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === el));
    input.value = el.dataset.id;
    $sheet.querySelector('.sub-cats').innerHTML = subChips(el.dataset.id, '');
  },
  pickSub: (el) => {
    // ponovni dodir poništava podkategoriju (trošak ostaje samo u glavnoj kategoriji)
    const on = !el.classList.contains('on');
    el.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', on && c === el));
    $sheet.querySelector('[name=categoryId]').value = on ? el.dataset.id : mainIdOf(el.dataset.id);
  },
  newCat: () => categorySheet(null),
  newSubCat: (el) => categorySheet(null, el.dataset.id),
  editCat: (el) => categorySheet(catById(el.dataset.id)),
  saveCat,
  deleteCat: (el) => deleteCat(el.dataset.id),
  moveCat: (el) => moveCat(el.dataset.id, Number(el.dataset.dir)),
  pickColor: (el) => {
    el.parentElement.querySelectorAll('.color').forEach((c) => c.classList.toggle('on', c === el));
    $sheet.querySelector('[name=color]').value = el.dataset.color;
  },
  setBg: (el) => {
    state.settings.bg = el.dataset.bg;
    save();
    applyLook();
    render();
  },
  exportData,
  importData: () => document.getElementById('import-file').click(),
  closeSheet: () => closeSheet(),
  dialogYes: () => closeDialog(true),
  dialogNo: () => closeDialog(false),
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  fn(el, e);
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  ACTIONS[e.target.dataset.submit]?.();
});

document.addEventListener('input', (e) => {
  if (e.target.matches('[data-pid], #sheet-root [name=amount]')) updateShareLeft();
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('.dialog-root')) closeDialog(false);
  else closeSheet();
});

/* ---------------- Start ---------------- */
applyLook();
render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
