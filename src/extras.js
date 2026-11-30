// Estadísticas extra para la competencia: nivel (Elo), rachas de semanas, logros,
// cara a cara y premios del mes. Todo se calcula en el momento a partir de los
// partidos APROBADOS; no se guarda nada nuevo en la base.
import { PAIRS, team, winner, computeStats } from './stats.js';

// ---------------------------------------------------------------- nivel (Elo)
// Cada jugador arranca en 1000. El equipo vale el promedio de sus 3 jugadores
// (un anónimo cuenta como 1000). Ganarle a un equipo más fuerte da más puntos.
// Dejar al rival durmiendo afuera pesa un 25% más.
export const ELO0 = 1000;
const K = 32;
export const expected = (ra, rb) => 1 / (1 + 10 ** ((rb - ra) / 400));
export function computeElo(ok) {
  const r = {}, hist = {};
  const get = id => (id && r[id] != null ? r[id] : ELO0);
  ok.forEach(m => {
    const A = team(m, 'A'), B = team(m, 'B');
    const ra = A.reduce((s, id) => s + get(id), 0) / 3, rb = B.reduce((s, id) => s + get(id), 0) / 3;
    const ea = expected(ra, rb), sa = winner(m) === 'A' ? 1 : 0, mult = m.af ? 1.25 : 1;
    const delta = K * mult * (sa - ea);
    A.forEach(id => { if (!id) return; r[id] = get(id) + delta; (hist[id] = hist[id] || []).push(r[id]); });
    B.forEach(id => { if (!id) return; r[id] = get(id) - delta; (hist[id] = hist[id] || []).push(r[id]); });
  });
  return { r, hist, get };
}

// ---------------------------------------------------------------- semanas seguidas
// Semana = de lunes a domingo. La racha cuenta semanas consecutivas con al menos
// un partido; si esta semana todavía no jugó, se cuenta desde la anterior.
const DAY = 864e5;
export const weekKey = d => { const t = new Date(d + 'T12:00:00'); const wd = (t.getDay() + 6) % 7; return Math.round((t.getTime() - wd * DAY) / (7 * DAY)); };
export function weekStreaks(ok, todayIso) {
  const wk = {};
  ok.forEach(m => m.seats.forEach(id => { if (id) (wk[id] = wk[id] || new Set()).add(weekKey(m.date)); }));
  const now = weekKey(todayIso), out = {};
  Object.entries(wk).forEach(([id, set]) => {
    let cur = 0, w = set.has(now) ? now : now - 1;
    while (set.has(w)) { cur++; w--; }
    const arr = [...set].sort((a, b) => a - b); let best = 0, run = 0;
    arr.forEach((x, i) => { run = i && x === arr[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
    out[id] = { cur, best, weeks: set.size, thisWeek: set.has(now) };
  });
  return out;
}

// ---------------------------------------------------------------- cara a cara
export function headToHead(ok, a, b) {
  const h = { vs: { j: 0, g: 0, p: 0 }, jun: { j: 0, g: 0 }, du: { g: 0, p: 0, e: 0 }, last: null };
  ok.forEach(m => {
    if (!m.seats.includes(a) || !m.seats.includes(b)) return;
    const ta = team(m, 'A').includes(a) ? 'A' : 'B', tb = team(m, 'A').includes(b) ? 'A' : 'B', won = winner(m) === ta;
    if (ta === tb) { h.jun.j++; if (won) h.jun.g++; return; }
    h.vs.j++; won ? h.vs.g++ : h.vs.p++; h.last = m;
    m.duels.forEach(d => {
      const [x, y] = PAIRS[d.pair], pa = m.seats[x], pb = m.seats[y];
      if (!((pa === a && pb === b) || (pa === b && pb === a))) return;
      const mine = pa === a ? d.pa : d.pb, his = pa === a ? d.pb : d.pa;
      mine > his ? h.du.g++ : mine < his ? h.du.p++ : h.du.e++;
    });
  });
  return h;
}
// El rival con el que más se cruzó (para sugerir el cara a cara)
export function clasicos(ok) {
  const c = {};
  ok.forEach(m => team(m, 'A').forEach(a => team(m, 'B').forEach(b => { if (!a || !b) return; const k = [a, b].sort().join('|'); c[k] = (c[k] || 0) + 1; })));
  return Object.entries(c).sort((x, y) => y[1] - x[1]).map(([k, n]) => ({ ids: k.split('|'), n }));
}

// ---------------------------------------------------------------- datos por jugador para logros
function perPlayer(ok) {
  const P = {};
  const g = id => (P[id] = P[id] || { zap: 0, inf: 0, load: 0, mates: {}, fenix: 0, run: 0, months: new Set(), dates: {} });
  ok.forEach(m => {
    if (m.by) g(m.by).load++;
    const w = winner(m);
    ['A', 'B'].forEach(t => {
      const ids = team(m, t), won = t === w, their = t === 'A' ? m.sB : m.sA;
      ids.forEach(id => {
        if (!id) return; const s = g(id);
        if (won && their === 0) s.zap++;
        if (won && their >= 27) s.inf++;
        if (won && s.run <= -3) s.fenix++;
        s.run = won ? Math.max(1, s.run + 1) : Math.min(-1, s.run - 1);
        s.months.add(m.date.slice(0, 7));
        s.dates[m.date] = (s.dates[m.date] || 0) + 1;
        ids.forEach(o => { if (o && o !== id) s.mates[o] = (s.mates[o] || 0) + 1; });
      });
    });
  });
  return P;
}

// ---------------------------------------------------------------- logros
// Cada logro: emoji, nombre, cómo se gana, valor actual y meta.
export function achievements(id, st, ex) {
  const s = st.pl[id] || { pj: 0, g: 0, af: 0, dorm: 0, best: 0 }, k = st.pk[id] || { g: 0, vs: {} }, p = ex.pp[id] || { zap: 0, inf: 0, load: 0, mates: {}, fenix: 0, months: new Set(), dates: {} };
  const ws = ex.ws[id] || { best: 0 };
  const maxMate = Math.max(0, ...Object.values(p.mates)), nMates = Object.keys(p.mates).length;
  const verdugo = Math.max(0, ...Object.values(k.vs).map(v => v.g));
  const noche = Math.max(0, ...Object.values(p.dates));
  const L = [
    ['🃏', 'Debut', 'Jugar tu primer partido', s.pj, 1],
    ['🪑', 'Habitué', 'Jugar 10 partidos', s.pj, 10],
    ['🏟️', 'Socio vitalicio', 'Jugar 50 partidos', s.pj, 50],
    ['🏆', 'Leyenda', 'Jugar 100 partidos', s.pj, 100],
    ['🔥', 'En llamas', 'Ganar 3 partidos seguidos', s.best, 3],
    ['☄️', 'Imparable', 'Ganar 5 partidos seguidos', s.best, 5],
    ['🛏️', 'A dormir', 'Dejar a los rivales durmiendo afuera', s.af, 1],
    ['🏨', 'Hotelero', 'Dejar 10 veces a los rivales durmiendo afuera', s.af, 10],
    ['👞', 'Zapatero', 'Ganar dejando al rival en 0', p.zap, 1],
    ['😮‍💨', 'Infartante', 'Ganar un partido en el que el rival llegó a 27 o más', p.inf, 1],
    ['🐦‍🔥', 'Fénix', 'Ganar después de perder 3 seguidos', p.fenix, 1],
    ['🌶️', 'Picante', 'Ganar 10 duelos de pica pica', k.g, 10],
    ['🗡️', 'Verdugo', 'Ganarle 5 duelos de pica pica al mismo rival', verdugo, 5],
    ['🤝', 'Dupla de oro', 'Jugar 10 partidos con el mismo compañero', maxMate, 10],
    ['🌐', 'Juega con todos', 'Compartir equipo con 12 compañeros distintos', nMates, 12],
    ['📅', 'Fiel a la mesa', 'Jugar 4 semanas seguidas', ws.best, 4],
    ['🗓️', 'Todo el año', 'Jugar en 6 meses distintos', p.months.size, 6],
    ['🌙', 'Trasnoche', 'Jugar 3 partidos la misma noche', noche, 3],
    ['✍️', 'Escribano', 'Cargar 10 partidos que se aprobaron', p.load, 10],
    ['📚', 'Historiador', 'Cargar 30 partidos que se aprobaron', p.load, 30],
  ];
  return L.map(([ic, name, how, v, goal]) => ({ ic, name, how, v: Math.min(v, goal), goal, have: v >= goal }));
}

// ---------------------------------------------------------------- premios del mes
export function monthAwards(players, matches, ym) {
  const mm = matches.filter(m => m.date.startsWith(ym));
  const st = computeStats(players, mm);
  if (!st.ok.length) return null;
  const top = (arr, f) => arr.length ? [...arr].sort((a, b) => f(b) - f(a))[0] : null;
  const loads = {}; st.ok.forEach(m => { if (m.by) loads[m.by] = (loads[m.by] || 0) + 1; });
  const esc = Object.entries(loads).sort((a, b) => b[1] - a[1])[0];
  const jug = top(st.gen, s => s.pj), mufa = top(st.gen.filter(s => s.dorm), s => s.dorm);
  return {
    n: st.ok.length,
    mvp: st.gen[0] || null,
    jugador: jug,
    mufa,
    pica: st.pica[0] && st.pica[0].g ? st.pica[0] : null,
    escribano: esc ? { id: esc[0], n: esc[1] } : null,
  };
}

export function computeExtras(st, todayIso) {
  return { elo: computeElo(st.ok), ws: weekStreaks(st.ok, todayIso), pp: perPlayer(st.ok) };
}
