// Estadísticas calculadas SIEMPRE a partir de partidos aprobados.
// Partido: { id, date, seats:[6 ids o null], sA, sB, af, duels:[{pair,pa,pb}], status }
// Asientos 1,3,5 (índices 0,2,4) = Celeste (A); 2,4,6 = Blanco (B).
// Duelos: pair 1 = asientos 1 vs 4, pair 2 = 3 vs 6, pair 3 = 5 vs 2.

export const PAIRS = { 1: [0, 3], 2: [2, 5], 3: [4, 1] };
export const team = (m, t) => (t === 'A' ? [m.seats[0], m.seats[2], m.seats[4]] : [m.seats[1], m.seats[3], m.seats[5]]);
export const winner = m => (m.sA > m.sB ? 'A' : 'B');
// Puntos de tabla: ganado +1, perdido -1; con dormida afuera ±1,5
export const tablePoints = (won, sleptOut) => (won ? (sleptOut ? 1.5 : 1) : (sleptOut ? -1.5 : -1));

export function computeStats(players, matches) {
  const ok = matches.filter(m => m.status === 'approved').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created < b.created ? -1 : 1));
  const pl = {}, te = {}, pk = {};
  players.forEach(p => {
    pl[p.id] = { id: p.id, pj: 0, g: 0, p: 0, af: 0, dorm: 0, pts: 0, dif: 0, run: 0, best: 0, worst: 0, mates: {}, last: [] };
    pk[p.id] = { id: p.id, d: 0, g: 0, p: 0, e: 0, pf: 0, pc: 0, vs: {} };
  });
  ok.forEach(m => {
    const w = winner(m);
    ['A', 'B'].forEach(t => {
      const mine = t === 'A' ? m.sA : m.sB, their = t === 'A' ? m.sB : m.sA, won = t === w, ids = team(m, t);
      ids.forEach(id => {
        const s = pl[id]; if (!s) return; // anónimo o jugador desconocido: no suma
        s.pj++; won ? s.g++ : s.p++;
        if (won && m.af) s.af++;
        if (!won && m.af) s.dorm++;
        s.pts += tablePoints(won, m.af);
        s.dif += mine - their;
        s.run = won ? (s.run > 0 ? s.run + 1 : 1) : (s.run < 0 ? s.run - 1 : -1);
        s.best = Math.max(s.best, s.run); s.worst = Math.min(s.worst, s.run);
        s.last.push(won ? 'G' : 'P');
        ids.forEach(o => { if (o !== id && pl[o]) { s.mates[o] = s.mates[o] || { j: 0, g: 0 }; s.mates[o].j++; if (won) s.mates[o].g++; } });
      });
      if (ids.some(id => !pl[id])) return; // equipo con anónimo: no cuenta como equipo
      const k = [...ids].sort().join('|');
      const T = te[k] = te[k] || { ids: [...ids].sort(), pj: 0, g: 0, p: 0, pts: 0, dif: 0 };
      T.pj++; won ? T.g++ : T.p++; T.pts += tablePoints(won, m.af); T.dif += mine - their;
    });
    m.duels.forEach(d => {
      const [ia, ib] = PAIRS[d.pair], a = m.seats[ia], b = m.seats[ib];
      const A = pk[a], B = pk[b]; if (!A || !B) return; // duelo contra anónimo: no cuenta
      A.d++; B.d++; A.pf += d.pa; A.pc += d.pb; B.pf += d.pb; B.pc += d.pa;
      const h = (x, o, k) => { x.vs[o] = x.vs[o] || { g: 0, p: 0 }; x.vs[o][k]++; };
      if (d.pa > d.pb) { A.g++; B.p++; h(A, b, 'g'); h(B, a, 'p'); }
      else if (d.pb > d.pa) { B.g++; A.p++; h(B, a, 'g'); h(A, b, 'p'); }
      else { A.e++; B.e++; }
    });
  });
  const gen = Object.values(pl).filter(s => s.pj).sort((a, b) => b.pts - a.pts || b.dif - a.dif);
  return {
    ok, pl, pk, gen,
    teams: Object.values(te).sort((a, b) => b.pts - a.pts || b.dif - a.dif),
    pica: Object.values(pk).filter(s => s.d).sort((a, b) => (b.g - b.p) - (a.g - a.p) || (b.pf - b.pc) - (a.pf - a.pc)),
  };
}
