import './style.css';
import { api, DEMO } from './data.js';
import { computeStats, team, winner, PAIRS } from './stats.js';
import logo from './logo.png';

// ------------------------------------------------------------ estado
const S = { players: [], matches: [], me: null, role: null, tab: 'inicio', rk: 'general', hist: '', pid: null, draft: null, pick: null, busy: false };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isAdmin = () => S.role === 'admin';
const pp = id => S.players.find(p => p.id === id);
const full = p => ((p?.f || '') + ' ' + (p?.l || '')).trim();
const nm = id => { if (!id || id === 'anon') return 'Anónimo'; const p = pp(id); return p ? (p.a || full(p)) : '?'; };
const fmt = x => (x > 0 ? '+' : '') + String(x).replace('.', ',');
const fdate = d => d.split('-').reverse().join('/');
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const av = (id, z) => {
  const p = pp(id);
  if (p?.ph) return `<img class="av" src="${esc(p.ph)}" alt="" style="width:${z}px;height:${z}px">`;
  const t = nm(id).split(' ').map(x => x[0]).join('').slice(0, 2);
  return `<span class="av" style="width:${z}px;height:${z}px;font-size:${Math.round(z * 0.45)}px">${esc(t)}</span>`;
};
const stats = () => computeStats(S.players, S.matches);

function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }
function sheet(html) { $('sheetBody').innerHTML = html; $('sheet').classList.add('on'); }
function closeSheet() { $('sheet').classList.remove('on'); S.pick = null; }
async function run(fn, okMsg) {
  if (S.busy) return; S.busy = true;
  try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(e.message || 'Error'); console.error(e); }
  finally { S.busy = false; }
}
async function reload() { const d = await api.loadAll(); S.players = d.players; S.matches = d.matches; render(); }

// ------------------------------------------------------------ ingreso
function gate(mode = 'pin', msg = '') {
  const g = $('gate'); g.style.display = 'flex';
  g.innerHTML = `<img src="${logo}" alt="Escudo Pecho Antártico" style="width:180px;height:auto"><h1>Pecho Antártico Truco</h1><p style="margin:0 0 18px;font-weight:600">El histórico del grupo</p>
  <div class="box">${mode === 'pin'
    ? `<label for="pin">PIN del grupo</label><input class="txt" type="password" id="pin" autocomplete="current-password"><button class="btn" style="background:#0c0c0c;color:#fff" id="pinGo">Entrar</button><button class="link" id="toAdmin">Soy administrador</button>`
    : `<label for="mail">Tu mail de administrador</label><input class="txt" type="email" id="mail" autocomplete="email"><button class="btn" style="background:#0c0c0c;color:#fff" id="mailGo">Mandarme el link</button><button class="link" id="toPin">Volver</button>`}
  <p id="gateMsg" style="color:#8a0f0f;font-weight:700;min-height:24px">${esc(msg)}</p>
  ${DEMO ? '<p class="demo">Modo demo con datos de ejemplo: PIN <b>pecho2026</b>. Nada se guarda.</p>' : ''}</div>`;
}
function hideGate() { $('gate').style.display = 'none'; }

function pickPlayer(title, exclude, cb, opts = {}) {
  S.pick = cb;
  const list = S.players.filter(p => p.active).sort((a, b) => nm(a.id).localeCompare(nm(b.id), 'es'));
  sheet(`<h3>${esc(title)}</h3><div class="plist">${list.map(p => `<button data-pp="${p.id}" ${exclude.includes(p.id) ? 'disabled' : ''}>${esc(nm(p.id))}</button>`).join('')}</div>
  ${opts.extra ? `<div class="row2" style="margin-top:8px"><button class="btn alt" id="anon">Anónimo</button><button class="btn alt" id="newP">+ Registrar</button></div><p class="muted">Anónimo: no suma en ningún ranking, ni él ni su equipo de 3, ni el duelo de pica pica contra él. Sus compañeros sí suman en el partido.</p>` : ''}
  ${opts.locked ? '' : '<button class="btn alt" data-close>Cancelar</button>'}`);
}

async function boot() {
  $('view').innerHTML = '<p class="loading">Cargando…</p>';
  const s = await api.session();
  if (!s) return gate();
  let prof = await api.profile();
  if (s.email && (!prof || prof.role !== 'admin')) { await api.claimAdmin(); prof = await api.profile(); }
  if (!prof) { await api.signOut(); return gate(s.email ? 'admin' : 'pin', s.email ? 'Ese mail no está habilitado como administrador.' : ''); }
  hideGate(); S.role = prof.role; S.me = prof.player;
  await reload();
  if (!S.me) askWho(true);
}
function askWho(locked) {
  pickPlayer('¿Quién sos?', [], id => run(async () => { await api.setMyPlayer(id); S.me = id; render(); }, 'Listo, ' + nm(id)), { locked });
}

// ------------------------------------------------------------ vistas
function scoreCard(m, extra = '') {
  const w = winner(m);
  return `<div class="card"><div class="muted">${esc(fdate(m.date))} ${m.af ? '<span class="tag af">Durmió afuera</span>' : ''} ${m.status === 'pending' ? '<span class="tag pend">Pendiente</span>' : ''}${m.status === 'rejected' ? '<span class="tag af" style="background:var(--bad)">Rechazado</span>' : ''}</div>
  <div class="score"><div><div class="n a">${m.sA}</div><div class="t">${team(m, 'A').map(nm).map(esc).join(' · ')}</div></div><div class="muted">vs</div><div><div class="n">${m.sB}</div><div class="t">${team(m, 'B').map(nm).map(esc).join(' · ')}</div></div></div>
  ${m.duels.length ? '<h3 style="margin-top:12px">Pica pica</h3>' : ''}${m.duels.map(d => { const [x, y] = PAIRS[d.pair]; return `<div class="duel"><div class="who ${d.pa > d.pb ? 'a' : ''}">${esc(nm(m.seats[x]))} <b>${d.pa}</b></div><div class="vs">vs</div><div class="who"><b>${d.pb}</b> ${esc(nm(m.seats[y]))}</div></div>`; }).join('')}
  <div class="muted" style="margin-top:6px">Ganó el equipo ${w === 'A' ? 'celeste' : 'blanco'}${m.by ? ' · cargó ' + esc(nm(m.by)) : ''}</div>
  ${m.reason ? `<div class="reason">Motivo del rechazo: ${esc(m.reason)}</div>` : ''}${extra}</div>`;
}

function vInicio() {
  const st = stats(); let h = '';
  if (S.me) {
    const i = st.gen.findIndex(s => s.id === S.me), s = st.gen[i];
    h += `<h2>Hola, ${esc(nm(S.me))}</h2>`;
    h += s ? `<div class="card"><div class="kpis"><div><b>${i + 1}º</b><span>Posición</span></div><div><b>${fmt(s.pts)}</b><span>Puntos</span></div><div><b>${s.g}-${s.p}</b><span>G-P</span></div><div><b class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</b><span>Dif.</span></div></div>
      <p class="muted" style="margin:12px 0 0">Racha: <b>${s.run > 0 ? s.run + ' ganados seguidos' : -s.run + ' perdidos seguidos'}</b> · Dejó afuera: <b>${s.af}</b> · Durmió afuera: <b>${s.dorm}</b></p></div>`
      : '<div class="card muted">Todavía no tenés partidos validados.</div>';
    h += `<button class="btn alt" data-prof="${S.me}" style="margin:-4px 0 8px">Ver mi ficha completa</button>`;
  }
  const mine = S.matches.filter(m => m.mine && (m.status === 'pending' || m.status === 'rejected')).reverse();
  if (mine.length) h += `<h2>Mis partidos cargados</h2>${mine.map(m => scoreCard(m, `<button class="btn alt small-btn" data-fix="${m.id}">Corregir</button>`)).join('')}`;
  h += `<h2>Último partido</h2>${st.ok.length ? scoreCard(st.ok[st.ok.length - 1]) : '<div class="card muted">Todavía no hay partidos validados. Cargá el primero con el botón +.</div>'}`;
  const lead = st.gen[0];
  if (lead) h += `<div class="card"><h3>Puntero</h3><span class="who-row">${av(lead.id, 36)}<span style="font:400 28px 'Bebas Neue'">${esc(nm(lead.id))}</span></span> <span class="muted">${fmt(lead.pts)} pts · dif ${fmt(lead.dif)}</span></div>`;
  return h;
}

function vRanking() {
  const st = stats(), t = S.rk;
  let h = `<h2>Ranking</h2><div class="seg">${[['general', 'General'], ['equipos', 'Equipos'], ['dif', 'Top 5 diferencia'], ['pica', 'Pica pica']].map(([k, l]) => `<button data-rk="${k}" class="${t === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="card">`;
  const row = (s, i, cells) => `<tr data-pid="${s.id}" class="${s.id === S.me ? 'yo' : ''}"><td class="pos">${i + 1}</td><td><span class="who-row">${av(s.id, 26)}${esc(nm(s.id))}</span></td>${cells}</tr>`;
  if (!st.ok.length) return h + '<p class="muted">Sin partidos validados todavía.</p></div>';
  if (t === 'general') h += `<table><tr><th>#</th><th>Jugador</th><th>PJ</th><th>G</th><th>P</th><th>Afuera</th><th>Dif</th><th>Pts</th></tr>${st.gen.map((s, i) => row(s, i, `<td>${s.pj}</td><td>${s.g}</td><td>${s.p}</td><td>${s.af}</td><td class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</td><td class="pts">${fmt(s.pts)}</td>`)).join('')}</table>
    <p class="muted">Ganado +1 · perdido −1 · ganado dejando al rival afuera +1,5 · perdido durmiendo afuera −1,5. Empate en puntos: desempata la diferencia de tantos.</p>`;
  if (t === 'equipos') h += `<table><tr><th>#</th><th>Equipo de 3</th><th>PJ</th><th>G</th><th>P</th><th>Dif</th><th>Pts</th></tr>${st.teams.slice(0, 15).map((s, i) => `<tr><td class="pos">${i + 1}</td><td>${s.ids.map(nm).map(esc).join(' · ')}</td><td>${s.pj}</td><td>${s.g}</td><td>${s.p}</td><td>${fmt(s.dif)}</td><td class="pts">${fmt(s.pts)}</td></tr>`).join('')}</table><p class="muted">Mismo puntaje que el general, contando a los 3 juntos. Los equipos con un anónimo no cuentan.</p>`;
  if (t === 'dif') {
    const top = [...st.gen].sort((a, b) => b.dif - a.dif).slice(0, 5), mx = Math.max(...top.map(s => Math.abs(s.dif)), 1);
    h += top.map((s, i) => `<div data-pid="${s.id}" style="margin:10px 0;cursor:pointer"><div style="display:flex;justify-content:space-between;font-weight:700"><span class="who-row">${i + 1}. ${av(s.id, 24)}${esc(nm(s.id))}</span><span class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</span></div><div style="height:12px;background:var(--line);border-radius:6px;margin-top:4px"><div style="height:12px;border-radius:6px;background:${s.dif >= 0 ? 'var(--celD)' : 'var(--bad)'};width:${Math.abs(s.dif) / mx * 100}%"></div></div></div>`).join('') + '<p class="muted">Suma de (tantos propios − tantos del rival) en todos los partidos validados.</p>';
  }
  if (t === 'pica') h += `<table><tr><th>#</th><th>Jugador</th><th>Duelos</th><th>G</th><th>E</th><th>P</th><th>Tantos</th></tr>${st.pica.map((s, i) => row(s, i, `<td>${s.d}</td><td>${s.g}</td><td>${s.e}</td><td>${s.p}</td><td>${s.pf}-${s.pc}</td>`)).join('')}</table><p class="muted">Gana el duelo quien suma más tantos en sus manos de pica pica del partido. Ordena por duelos ganados menos perdidos. No cuentan duelos contra anónimos.</p>`;
  return h + '</div>';
}

function vPerfil() {
  const st = stats(), id = S.pid || S.me, s = st.pl[id], k = st.pk[id], P1 = pp(id);
  if (!s) return '<div class="card">Sin datos.</div>';
  const pos = st.gen.findIndex(x => x.id === id) + 1;
  const vs = Object.entries(k.vs);
  const hijo = [...vs].sort((a, b) => b[1].g - a[1].g)[0], padre = [...vs].sort((a, b) => b[1].p - a[1].p)[0];
  const mates = Object.entries(s.mates).filter(([, v]) => v.j >= 2).sort((a, b) => b[1].g / b[1].j - a[1].g / a[1].j || b[1].j - a[1].j);
  const net = s.af - s.dorm, pct = s.pj ? Math.round(s.g / s.pj * 100) : 0, canEd = id === S.me || isAdmin();
  return `<div class="ph-head">${av(id, 72)}<div><h2>${esc(nm(id))}</h2><div class="muted">${esc(P1.a && full(P1) ? full(P1) : '')}${P1.phP ? ' <span class="tag pend">Foto en revisión</span>' : ''}</div></div></div>
  ${canEd ? `<button class="btn alt" data-edit="${id}" style="margin:0 0 12px">${id === S.me ? 'Completar mi ficha' : 'Editar ficha'}</button>` : ''}
  <div class="card"><div class="kpis"><div><b>${pos ? pos + 'º' : '–'}</b><span>Posición</span></div><div><b>${fmt(s.pts)}</b><span>Puntos</span></div><div><b>${pct}%</b><span>Efectividad</span></div><div><b class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</b><span>Dif. tantos</span></div></div></div>
  <div class="card"><h3>Partidos</h3><div class="kpis"><div><b>${s.pj}</b><span>Jugados</span></div><div><b>${s.g}</b><span>Ganados</span></div><div><b>${s.p}</b><span>Perdidos</span></div><div><b style="font-size:22px;line-height:30px">${s.last.slice(-5).reverse().join('') || '–'}</b><span>Últimos 5</span></div></div>
  <p class="muted" style="margin:10px 0 0">Racha actual: <b>${s.run > 0 ? s.run + ' G' : s.run < 0 ? -s.run + ' P' : '–'}</b> · Mejor racha: <b>${s.best} G</b> · Peor racha: <b>${-s.worst} P</b></p></div>
  <div class="card"><h3>Dormidas afuera</h3><div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div><b>${s.af}</b><span>Dejó afuera</span></div><div><b>${s.dorm}</b><span>Durmió afuera</span></div><div><b class="${net >= 0 ? 'pos-v' : 'neg-v'}">${fmt(net)}</b><span>Neto</span></div></div></div>
  <div class="card"><h3>Pica pica</h3><p class="muted" style="margin:0 0 10px">${k.d} duelos · ${k.g} G · ${k.e} E · ${k.p} P · tantos ${k.pf}-${k.pc}</p>
  <div class="duo"><div><span class="muted">Al que más le ganó</span><b>${hijo && hijo[1].g ? esc(nm(hijo[0])) : '–'}</b><span class="muted">${hijo && hijo[1].g ? hijo[1].g + ' duelos' : ''}</span></div><div><span class="muted">El que más le ganó</span><b>${padre && padre[1].p ? esc(nm(padre[0])) : '–'}</b><span class="muted">${padre && padre[1].p ? padre[1].p + ' duelos' : ''}</span></div></div></div>
  <div class="card"><h3>Compañeros</h3>${mates.length ? `<table><tr><th></th><th>Con</th><th>PJ</th><th>G</th><th>%</th></tr>${mates.slice(0, 5).map(([o, v]) => `<tr data-pid="${o}"><td></td><td>${esc(nm(o))}</td><td>${v.j}</td><td>${v.g}</td><td>${Math.round(v.g / v.j * 100)}%</td></tr>`).join('')}</table>` : '<p class="muted">Faltan partidos juntos (mínimo 2).</p>'}</div>`;
}

const SEATPOS = [[50, 10], [84, 31], [84, 69], [50, 90], [16, 69], [16, 31]];
const newDraft = () => ({ id: null, date: today(), seats: [null, null, null, null, null, null], sA: '', sB: '', af: false, pica: true, duels: { 1: { pa: '', pb: '' }, 2: { pa: '', pb: '' }, 3: { pa: '', pb: '' } } });
function draftFrom(m) {
  const d = newDraft(); d.id = m.id; d.date = m.date; d.seats = m.seats.map(x => x || 'anon'); d.sA = String(m.sA); d.sB = String(m.sB); d.af = m.af; d.pica = m.duels.length > 0;
  m.duels.forEach(x => { d.duels[x.pair] = { pa: String(x.pa), pb: String(x.pb) }; });
  return d;
}
function vCargar() {
  const d = S.draft || (S.draft = newDraft()), full6 = d.seats.every(Boolean);
  let h = `<h2>${d.id ? 'Corregir partido' : 'Cargar partido'}</h2><div class="card"><label class="muted" for="fDate">Fecha</label><input type="date" id="fDate" value="${esc(d.date)}"></div>
  <div class="card"><h3>La mesa</h3><p class="muted" style="margin:0">Tocá cada asiento y elegí quién se sentó. Celeste y blanco se alternan.</p>
  <div class="mesa"><div class="tab"></div>${d.seats.map((p, i) => `<button class="seat ${i % 2 ? 'B' : 'A'}" data-seat="${i}" style="left:${SEATPOS[i][0]}%;top:${SEATPOS[i][1]}%">${p ? esc(nm(p)) : '+'}<small>Asiento ${i + 1}</small></button>`).join('')}</div>
  <button class="btn alt" id="repeat">Repetir la mesa del último partido</button></div>
  <div class="card"><h3>Resultado</h3><div class="row2"><div><label class="muted a" for="sA">Celeste</label><input type="number" inputmode="numeric" min="0" id="sA" value="${esc(d.sA)}"></div><div><label class="muted" for="sB">Blanco</label><input type="number" inputmode="numeric" min="0" id="sB" value="${esc(d.sB)}"></div></div>
  <label class="chk"><input type="checkbox" id="af" ${d.af ? 'checked' : ''}> El que perdió durmió afuera (no llegó a las buenas)</label></div>
  <div class="card"><label class="chk" style="margin-top:-6px"><input type="checkbox" id="pica" ${d.pica ? 'checked' : ''}> Anotaron el pica pica</label>`;
  if (d.pica) h += full6 ? [1, 2, 3].map(pr => { const [x, y] = PAIRS[pr]; if (d.seats[x] === 'anon' || d.seats[y] === 'anon') return `<p class="muted" style="margin:10px 0">${esc(nm(d.seats[x]))} vs ${esc(nm(d.seats[y]))}: no se anota (duelo contra anónimo).</p>`; return `<div class="duel" style="margin:10px 0"><div><div class="who a">${esc(nm(d.seats[x]))}</div><input type="number" inputmode="numeric" min="0" data-du="${pr}" data-side="pa" value="${esc(d.duels[pr].pa)}"></div><div class="vs">vs</div><div><div class="who">${esc(nm(d.seats[y]))}</div><input type="number" inputmode="numeric" min="0" data-du="${pr}" data-side="pb" value="${esc(d.duels[pr].pb)}"></div></div>`; }).join('') + '<p class="muted">Cada uno contra el que tiene enfrente. Anotá los tantos que hizo cada uno en todas las manos de pica pica del partido. Si una pareja no lo anotó, dejala vacía.</p>'
    : '<p class="muted">Completá la mesa y aparecen los 3 duelos.</p>';
  return h + `</div><button class="btn" id="send">${d.id ? 'Guardar corrección' : 'Enviar a validación'}</button>${d.id ? '<button class="btn alt" id="cancelFix">Cancelar corrección</button>' : ''}`;
}

function vHist() {
  const st = stats(), f = S.hist;
  const list = st.ok.filter(m => !f || m.seats.includes(f)).reverse();
  const opts = [...S.players].sort((a, b) => nm(a.id).localeCompare(nm(b.id), 'es')).map(p => `<option value="${p.id}" ${f === p.id ? 'selected' : ''}>${esc(nm(p.id))}</option>`).join('');
  return `<h2>Historial</h2><div class="card"><label class="muted" for="hf">Filtrar por jugador</label><select id="hf"><option value="">Todos</option>${opts}</select><p class="muted" style="margin:8px 0 0">${list.length} partidos validados</p></div>
  ${list.map(m => scoreCard(m, isAdmin() ? `<button class="btn alt small-btn" data-reopen="${m.id}">Reabrir para corregir</button>` : '')).join('') || '<div class="card muted">Sin partidos.</div>'}`;
}

function vValidar() {
  const pend = S.matches.filter(m => m.status === 'pending'), fotos = S.players.filter(p => p.phP);
  if (!isAdmin()) return `<h2>Validar</h2><div class="card"><p>Solo los administradores validan partidos. Hay <b>${pend.length}</b> esperando.</p></div>`;
  return `<h2>Validar</h2>${fotos.length ? `<div class="card"><h3>Fotos para aprobar</h3>${fotos.map(p => `<div class="who-row" style="margin:10px 0"><img class="av" src="${esc(p.phP)}" alt="" style="width:64px;height:64px"><b style="flex:1">${esc(nm(p.id))}</b><button class="btn bad" style="width:auto;margin:0;padding:10px 14px" data-phno="${p.id}">No</button><button class="btn ok" style="width:auto;margin:0;padding:10px 14px" data-phok="${p.id}">Aprobar</button></div>`).join('')}</div>` : ''}
  ${pend.map(m => scoreCard(m) + `<div class="actions"><button class="btn bad" data-rej="${m.id}">Rechazar</button><button class="btn alt" data-fix="${m.id}">Corregir</button><button class="btn ok" data-ok="${m.id}">Aprobar</button></div>`).join('') || '<div class="card muted">No hay partidos pendientes.</div>'}`;
}

// ------------------------------------------------------------ render
const ic = {
  inicio: '<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" fill="currentColor"/>',
  ranking: '<path d="M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z" fill="currentColor"/>',
  cargar: '<circle cx="12" cy="12" r="10.5" fill="#8aadd9" stroke="#0c0c0c" stroke-width="1.5"/><path d="M12 6v12M6 12h12" stroke="#0c0c0c" stroke-width="2.5" stroke-linecap="round"/>',
  historial: '<path d="M12 3a9 9 0 1 1-9 9h2a7 7 0 1 0 2-5l2 2H3V3l2.6 2.6A9 9 0 0 1 12 3zm-1 4h2v5l4 2-1 1.7-5-2.7z" fill="currentColor"/>',
  validar: '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" fill="currentColor"/>',
};
const labels = { inicio: 'Inicio', ranking: 'Ranking', cargar: 'Cargar', historial: 'Historial', validar: 'Validar' };
function render() {
  const pend = S.matches.filter(m => m.status === 'pending').length + (isAdmin() ? S.players.filter(p => p.phP).length : 0);
  $('nav').innerHTML = Object.keys(labels).map(k => `<button data-go="${k}" aria-label="${labels[k]}" class="${k === 'cargar' ? 'plus ' : ''}${S.tab === k ? 'on' : ''}"><svg viewBox="0 0 24 24">${ic[k]}</svg>${k === 'cargar' ? '' : labels[k]}${k === 'validar' && pend ? `<span class="badge">${pend}</span>` : ''}</button>`).join('');
  $('meChip').textContent = S.me ? nm(S.me) : (isAdmin() ? 'Admin' : '¿Quién sos?');
  const v = { perfil: vPerfil, inicio: vInicio, ranking: vRanking, cargar: vCargar, historial: vHist, validar: vValidar }[S.tab];
  $('view').innerHTML = v() + (DEMO ? '<p class="proto">Modo demo · datos de ejemplo · nada se guarda</p>' : '');
}
const go = tab => { S.tab = tab; render(); scrollTo(0, 0); };

// ------------------------------------------------------------ eventos
function resizePhoto(file) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const c = document.createElement('canvas'), z = 400, m = Math.min(img.width, img.height); c.width = c.height = z; c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, z, z); URL.revokeObjectURL(url); c.toBlob(b => (b ? res(b) : rej(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.85); };
    img.onerror = () => rej(new Error('No se pudo leer la foto')); img.src = url;
  });
}

document.addEventListener('click', e => {
  const r = e.target.closest('[data-pid]');
  if (r && !e.target.closest('button')) { S.pid = r.dataset.pid; go('perfil'); return; }
  const t = e.target.closest('button'); if (!t) return;
  const ds = t.dataset;
  // ingreso
  if (t.id === 'pinGo') return run(async () => { const ok = await api.joinWithPin($('pin').value.trim()); if (!ok) { $('gateMsg').textContent = 'PIN incorrecto'; return; } await boot(); });
  if (t.id === 'toAdmin') return gate('admin');
  if (t.id === 'toPin') return gate('pin');
  if (t.id === 'mailGo') return run(async () => { const m = $('mail').value.trim().toLowerCase(); if (!m.includes('@')) { $('gateMsg').textContent = 'Revisá el mail'; return; } await api.sendAdminLink(m); if (DEMO) return boot(); $('gateMsg').textContent = ''; $('gate').querySelector('.box').innerHTML = `<p style="font-weight:700">Te mandamos un link a ${esc(m)}.</p><p>Abrilo desde este mismo celular para entrar.</p>`; });
  // navegación
  if (ds.go) { if (ds.go === 'cargar' && S.draft?.id && S.tab !== 'cargar') S.draft = null; return go(ds.go); }
  if (ds.rk) { S.rk = ds.rk; return render(); }
  if (ds.prof) { S.pid = ds.prof; return go('perfil'); }
  if (ds.close !== undefined) return closeSheet();
  if (ds.pp) { const cb = S.pick; closeSheet(); return cb && cb(ds.pp); }
  if (t.id === 'meChip') return sheet(`<h3>${S.me ? esc(nm(S.me)) : 'Sin jugador'}${isAdmin() ? ' <span class="tag">Admin</span>' : ''}</h3><button class="btn alt" id="chg">Cambiar de jugador</button><button class="btn alt" id="refresh">Actualizar datos</button><button class="btn bad" id="logout">Salir</button><button class="btn alt" data-close>Cerrar</button>`);
  if (t.id === 'chg') return askWho(false);
  if (t.id === 'refresh') { closeSheet(); return run(reload, 'Actualizado'); }
  if (t.id === 'logout') return run(async () => { closeSheet(); await api.signOut(); S.me = null; S.role = null; gate(); });
  // carga de partido
  if (ds.seat) { const i = +ds.seat, d = S.draft; return pickPlayer('Asiento ' + (i + 1), d.seats.filter((p, j) => p && p !== 'anon' && j !== i), id => { d.seats[i] = id; render(); }, { extra: true }); }
  if (t.id === 'anon') { const cb = S.pick; closeSheet(); return cb && cb('anon'); }
  if (t.id === 'newP') { const cb = S.pick; sheet(`<h3>Registrar jugador</h3><label class="muted" for="nF">Nombre</label><input class="txt" id="nF"><label class="muted" for="nL">Apellido</label><input class="txt" id="nL"><label class="muted" for="nA">Apodo (opcional)</label><input class="txt" id="nA"><button class="btn" id="nOk">Agregar y sentar</button><button class="btn alt" data-close>Cancelar</button>`); S.pick = cb; return; }
  if (t.id === 'nOk') return run(async () => { const v = x => $(x).value.trim(); if (!v('nF') && !v('nA')) throw new Error('Poné al menos nombre o apodo'); const id = await api.registerPlayer(v('nF'), v('nL'), v('nA')); const cb = S.pick; closeSheet(); await reload(); cb && cb(id); }, 'Jugador registrado');
  if (t.id === 'repeat') { const last = stats().ok.slice(-1)[0]; if (last) { S.draft.seats = last.seats.map(x => x || 'anon'); render(); } return; }
  if (t.id === 'cancelFix') { S.draft = null; return go('inicio'); }
  if (t.id === 'send') return run(async () => {
    const d = S.draft;
    if (!d.seats.every(Boolean)) throw new Error('Faltan jugadores en la mesa');
    if (d.sA === '' || d.sB === '' || +d.sA === +d.sB) throw new Error('Revisá el resultado');
    if (d.seats.every(x => x === 'anon')) throw new Error('Tiene que haber al menos un jugador registrado');
    const duels = d.pica ? [1, 2, 3].filter(p => !PAIRS[p].some(i => d.seats[i] === 'anon') && (d.duels[p].pa !== '' || d.duels[p].pb !== '')).map(p => ({ pair: p, points_a: +d.duels[p].pa || 0, points_b: +d.duels[p].pb || 0 })) : [];
    await api.submitMatch({ id: d.id, played_on: d.date, score_a: +d.sA, score_b: +d.sB, loser_slept_out: d.af, seats: d.seats.map((p, i) => ({ seat: i + 1, player_id: p === 'anon' ? null : p })), duels });
    const wasFix = !!d.id; S.draft = null; await reload(); go(wasFix && isAdmin() ? 'validar' : 'inicio');
    toast(wasFix ? 'Corrección guardada' : 'Enviado. Queda pendiente de validación');
  });
  if (ds.fix) { S.draft = draftFrom(S.matches.find(m => m.id === ds.fix)); return go('cargar'); }
  // validación
  if (ds.ok) return run(async () => { await api.setStatus(ds.ok, 'approved'); await reload(); }, 'Partido aprobado: rankings actualizados');
  if (ds.rej) return sheet(`<h3>Rechazar partido</h3><label class="muted" for="why">Motivo (lo ve quien lo cargó)</label><input class="txt" id="why"><button class="btn bad" data-rejok="${ds.rej}">Rechazar</button><button class="btn alt" data-close>Cancelar</button>`);
  if (ds.rejok) return run(async () => { const w = $('why').value.trim(); if (!w) throw new Error('Poné el motivo'); await api.setStatus(ds.rejok, 'rejected', w); closeSheet(); await reload(); }, 'Partido rechazado');
  if (ds.reopen) return run(async () => { await api.setStatus(ds.reopen, 'pending'); await reload(); go('validar'); }, 'Partido reabierto: ya no cuenta hasta que lo apruebes de nuevo');
  // fichas y fotos
  if (ds.edit) { const p = pp(ds.edit); S.photo = null; return sheet(`<h3>Ficha de ${esc(nm(p.id))}</h3><label class="muted" for="eF">Nombre</label><input class="txt" id="eF" value="${esc(p.f)}"><label class="muted" for="eL">Apellido</label><input class="txt" id="eL" value="${esc(p.l)}"><label class="muted" for="eA">Apodo (es el nombre que se ve en la app)</label><input class="txt" id="eA" value="${esc(p.a)}"><label class="muted" for="phIn">Foto ${isAdmin() ? '' : '(la aprueba un admin)'}</label><input class="txt" type="file" accept="image/*" id="phIn"><div id="phPrev"></div><button class="btn" data-save="${p.id}">Guardar</button><button class="btn alt" data-close>Cancelar</button>`); }
  if (ds.save) return run(async () => {
    const v = x => $(x).value.trim();
    if (!v('eF') && !v('eA')) throw new Error('Poné al menos nombre o apodo');
    await api.updatePlayer(ds.save, v('eF'), v('eL'), v('eA'));
    let msg = 'Ficha guardada';
    if (S.photo) { await api.uploadPhoto(ds.save, S.photo); msg = isAdmin() ? 'Ficha y foto guardadas' : 'Ficha guardada. La foto queda para aprobar'; }
    S.photo = null; closeSheet(); await reload(); toast(msg);
  });
  if (ds.phok) return run(async () => { await api.reviewPhoto(ds.phok, true); await reload(); }, 'Foto aprobada');
  if (ds.phno) return run(async () => { await api.reviewPhoto(ds.phno, false); await reload(); }, 'Foto rechazada');
});

document.addEventListener('change', e => {
  const t = e.target, d = S.draft;
  if (t.id === 'phIn' && t.files[0]) { resizePhoto(t.files[0]).then(b => { S.photo = b; $('phPrev').innerHTML = `<img class="av" src="${URL.createObjectURL(b)}" alt="" style="width:80px;height:80px;margin:4px 0">`; }).catch(err => toast(err.message)); return; }
  if (t.id === 'hf') { S.hist = t.value; return render(); }
  if (!d) return;
  if (t.id === 'fDate') d.date = t.value;
  if (t.id === 'af') d.af = t.checked;
  if (t.id === 'pica') { d.pica = t.checked; render(); }
});
document.addEventListener('input', e => {
  const t = e.target, d = S.draft; if (!d) return;
  if (t.id === 'sA') d.sA = t.value; if (t.id === 'sB') d.sB = t.value;
  if (t.dataset.du) d.duels[t.dataset.du][t.dataset.side] = t.value;
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pin') $('pinGo').click(); if (e.key === 'Enter' && e.target.id === 'mail') $('mailGo').click(); });
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet' && $('sheetBody').querySelector('[data-close]')) closeSheet(); });

if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot().catch(err => { console.error(err); gate('pin', 'No se pudo conectar. Probá de nuevo.'); });
