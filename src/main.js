import './style.css';
import { api, DEMO } from './data.js';
import { computeStats, team, winner, PAIRS } from './stats.js';
import { computeExtras, achievements, headToHead, clasicos, monthAwards, expected, ELO0 } from './extras.js';
import logo from './logo.png';

// ------------------------------------------------------------ estado y utilidades
const S = { recover: /type=recovery/.test(location.hash), players: [], matches: [], me: null, role: null, tab: 'inicio', rk: 'general', stt: 'mias', hist: '', pid: null, draft: null, pick: null, busy: false, admins: [] };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isAdmin = () => S.role === 'admin';
const pp = id => S.players.find(p => p.id === id);
const full = p => ((p?.f || '') + ' ' + (p?.l || '')).trim();
const nm = id => { if (!id || id === 'anon') return 'Anónimo'; const p = pp(id); return p ? (p.a || full(p)) : '?'; };
const short = id => { if (!id || id === 'anon') return 'Anónimo'; const p = pp(id); if (!p) return '?'; return p.a || (p.f ? p.f + (p.l ? ' ' + p.l[0] + '.' : '') : p.l); };
const fmt = x => (x > 0 ? '+' : '') + String(x).replace('.', ',');
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const isAdm = id => S.admins.includes(id);
const fdate = d => { const [y, m, dd] = d.split('-'); return `${+dd} ${MES[+m - 1]} ${y}`; };
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const av = (id, z = 36) => {
  const p = pp(id);
  if (p?.ph) return `<img class="av" src="${esc(p.ph)}" alt="" style="width:${z}px;height:${z}px">`;
  const t = id === 'anon' ? '?' : nm(id).split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase();
  return `<span class="av" style="width:${z}px;height:${z}px;font-size:${Math.round(z * 0.38)}px">${esc(t)}</span>`;
};
const stats = (pre = '') => computeStats(S.players, pre ? S.matches.filter(m => m.date.startsWith(pre)) : S.matches);
const extras = st => computeExtras(st, today());
const ym = () => today().slice(0, 7);
// Mini gráfico de evolución (nivel a lo largo de los partidos)
function spark(vals, w = 120, h = 34) {
  if (!vals || vals.length < 2) return '';
  const v = vals.slice(-30), mn = Math.min(...v), mx = Math.max(...v), r = mx - mn || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1) * w).toFixed(1)},${(h - 3 - (x - mn) / r * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
const pbar = (v, goal) => `<div class="pbar"><i style="width:${Math.round(v / goal * 100)}%"></i></div>`;
function nextBadge(id, st, ex) {
  const l = achievements(id, st, ex).filter(a => !a.have).sort((a, b) => b.v / b.goal - a.v / a.goal);
  return l[0] || null;
}
// Regla del grupo: se juega a 30 y las buenas empiezan en 15. Si el que perdió terminó con menos de 15, durmió afuera.
const MAX = 30;
const scoreError = (a, b) => { if (a === '' || b === '') return 'Completá el resultado'; a = +a; b = +b; if (a > MAX || b > MAX) return 'Se juega a 30: nadie puede tener más de 30'; if (Math.max(a, b) !== MAX || a === b) return 'El ganador tiene que llegar a 30'; return ''; };
const sleptOut = (a, b) => a !== '' && b !== '' && +a !== +b && Math.min(+a, +b) < 15;
// Frases con picardía según cómo terminó el partido. {L} = perdedores, {W} = ganadores.
const FRASES = {
  cero: ['{L} se fueron en blanco: durmieron afuera y sin un punto 😂', 'Cero. {L} durmieron afuera y jugaron con las cartas al revés 🙃', 'Histórico: {L} durmieron afuera sin anotar ni uno 🫥'],
  paliza: ['{L} durmieron afuera, con frazada y todo 🛏️😂', 'Baile: {L} durmieron afuera y {W} los pasearon toda la noche 💃', 'A {L} no los salvaba ni el ancho de espadas: durmieron afuera 🗡️😂'],
  afuera: ['😂 {L} durmieron afuera', '{L} durmieron afuera, mirando las buenas desde la vereda 😂', 'Por poquito, pero {L} durmieron afuera igual 😴😂'],
  tramite: ['{W} ganaron sin despeinarse 😎', 'Trámite: {W} lo resolvieron con el mate en la mano 🧉', '{L} llegaron a las buenas, pero no les alcanzó 🤷'],
  infarto: ['Final de infarto: {W} lo ganaron en la última 😮‍💨', '{L} quedaron a una mano. Esta noche no duermen 😬', 'Para alquilar balcones: se definió en las últimas 🍿'],
};
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
function frase(key, lose, w, l) {
  const k = lose === 0 ? 'cero' : lose < 10 ? 'paliza' : lose < 15 ? 'afuera' : lose < 25 ? 'tramite' : 'infarto';
  const list = FRASES[k], txt = list[hash(key) % list.length].replace('{L}', l).replace('{W}', w);
  return `<p class="${lose < 15 ? 'afuera' : 'frase'}">${txt}</p>`;
}
const icon = {
  inicio: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  ranking: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  cargar: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  stats: '<path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M15 3.8A8.5 8.5 0 0 1 20.2 9H15z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  cuenta: '<circle cx="12" cy="8.5" r="3.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  validar: '<path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${icon[k]}</svg>`;

function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }
function sheet(html) { $('sheetBody').innerHTML = html; $('sheet').classList.add('on'); }
function closeSheet() { $('sheet').classList.remove('on'); S.pick = null; S.openM = null; }
async function run(fn, okMsg) {
  if (S.busy) return; S.busy = true;
  try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(e.message || 'Error'); console.error(e); }
  finally { S.busy = false; }
}
async function reload() { const d = await api.loadAll(); S.players = d.players; S.matches = d.matches; S.admins = d.admins || []; if (isAdmin()) S.adminList = await api.listAdmins().catch(() => null); render(); }

// ------------------------------------------------------------ ingreso
function gate(mode = 'pin', msg = '') {
  const g = $('gate'); g.style.display = 'flex';
  const pw = (id, ph, ac) => `<input class="txt pw" type="password" id="${id}" placeholder="${ph}" autocomplete="${ac}" aria-label="${ph}">`;
  const mail = '<input class="txt pw" type="email" id="mail" placeholder="Mail" autocomplete="email" aria-label="Mail">';
  const forms = {
    pin: `<input class="txt" type="password" inputmode="text" id="pin" placeholder="PIN del grupo" autocomplete="current-password" aria-label="PIN del grupo"><button class="btn" id="pinGo">Entrar</button><button class="link" data-gate="admin">Soy administrador</button>`,
    admin: `${mail}${pw('pass', 'Contraseña', 'current-password')}<button class="btn" id="passGo">Entrar</button><div class="links"><button class="link" data-gate="signup">Primera vez: crear contraseña</button><button class="link" data-gate="forgot">Me olvidé la contraseña</button><button class="link" data-gate="pin">Volver</button></div>`,
    signup: `<p class="gtitle">Crear contraseña de administrador</p>${mail}${pw('pass', 'Contraseña (mínimo 8)', 'new-password')}${pw('pass2', 'Repetir contraseña', 'new-password')}<button class="btn" id="signGo">Crear</button><button class="link" data-gate="admin">Volver</button>`,
    forgot: `<p class="gtitle">Te mandamos un mail para elegir una nueva</p>${mail}<button class="btn" id="forgotGo">Mandar mail</button><button class="link" data-gate="admin">Volver</button>`,
    newpass: `<p class="gtitle">Elegí tu nueva contraseña</p>${pw('pass', 'Contraseña (mínimo 8)', 'new-password')}${pw('pass2', 'Repetir contraseña', 'new-password')}<button class="btn" id="newPassGo">Guardar y entrar</button>`,
  };
  g.innerHTML = `<img src="${logo}" alt="Escudo Pecho Antártico"><h1>Pecho Antártico</h1><p class="sub">Truco · el histórico del grupo</p>
  <div class="box">${forms[mode]}<p class="msg" id="gateMsg">${esc(msg)}</p>
  ${DEMO ? '<p class="demo">Modo demo · PIN pecho2026 · nada se guarda</p>' : ''}</div>`;
}
const gateDone = html => { $('gate').querySelector('.box').innerHTML = html + '<button class="link" data-gate="admin">Volver</button>'; };
const newPassErr = () => { const a = $('pass').value, b = $('pass2').value; return a.length < 8 ? 'La contraseña tiene que tener al menos 8 caracteres' : a !== b ? 'Las contraseñas no coinciden' : ''; };
function hideGate() { $('gate').style.display = 'none'; }

function pickPlayer(title, exclude, cb, opts = {}) {
  S.pick = cb;
  const list = S.players.filter(p => p.active).sort((a, b) => nm(a.id).localeCompare(nm(b.id), 'es'));
  sheet(`<h3>${esc(title)}</h3><input class="txt" id="pSearch" placeholder="Buscar" autocomplete="off" aria-label="Buscar jugador">
  <div class="plist" id="plist">${list.map(p => `<button data-pp="${p.id}" data-q="${esc(nm(p.id).toLowerCase() + ' ' + full(p).toLowerCase())}" ${exclude.includes(p.id) ? 'disabled' : ''}>${av(p.id, 36)}<span>${esc(nm(p.id))}</span></button>`).join('')}</div>
  ${opts.extra ? `<div class="extra"><button class="btn alt" id="anon">Anónimo</button><button class="btn alt" id="newP">Registrar nuevo</button></div><p class="hint">Un anónimo no suma en ningún ranking, ni su equipo de 3, ni el duelo de pica pica contra él.</p>` : ''}
  ${opts.locked ? '' : '<button class="btn ghost" data-close>Cancelar</button>'}`);
}

async function boot() {
  $('view').innerHTML = '<p class="loading">Cargando…</p>';
  const s = await api.session();
  if (!s) return gate();
  if (S.recover) return gate('newpass');
  let prof = await api.profile();
  if (s.email && (!prof || prof.role !== 'admin')) { await api.claimAdmin(); prof = await api.profile(); }
  if (!prof) { await api.signOut(); return gate(s.email ? 'admin' : 'pin', s.email ? 'Ese mail no está habilitado como administrador.' : ''); }
  hideGate(); S.role = prof.role; S.me = prof.player;
  await reload();
  checkPush();
  const q = new URLSearchParams(location.search);
  if (q.get('go') === 'validar' && isAdmin()) go('validar');
  if (q.get('m')) openMatch(q.get('m'));
  if (q.has('go') || q.has('m')) history.replaceState(null, '', location.pathname + (DEMO ? '?demo' : ''));
  if (!S.me) askWho(true); else celebrate();
}

// ------------------------------------------------------------ notificaciones push
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function checkPush() {
  try {
    if (DEMO) S.push = 'off';
    else if (isIOS && !standalone) S.push = 'install';
    else if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) S.push = 'unsupported';
    else if (Notification.permission === 'denied') S.push = 'denied';
    else { const reg = await navigator.serviceWorker.ready; S.push = (await reg.pushManager.getSubscription()) && Notification.permission === 'granted' ? 'on' : 'off'; }
  } catch { S.push = 'unsupported'; }
  render();
}
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
async function enablePush() {
  if (S.push === 'install') return sheet(`<h3>Primero instalá la app</h3><p class="muted">En iPhone las notificaciones solo funcionan con la app agregada a la pantalla de inicio:</p><ol class="steps"><li>Abrí este link en <b>Safari</b></li><li>Tocá <b>Compartir</b> (cuadrado con flecha)</li><li>Elegí <b>Agregar a inicio</b></li><li>Abrí la app desde el ícono y volvé a tocar <b>Activar notificaciones</b></li></ol><button class="btn" data-close>Entendido</button>`);
  if (S.push === 'denied') return sheet(`<h3>Las notificaciones están bloqueadas</h3><p class="muted">Las bloqueaste en algún momento. Para activarlas: <b>Ajustes del celular → Notificaciones → PA Truco</b> (en Android: mantené apretado el ícono → Información de la app → Notificaciones). Después volvé acá.</p><button class="btn" data-close>Listo</button>`);
  if (S.push === 'unsupported') return toast('Este navegador no permite notificaciones');
  await run(async () => {
    if (await Notification.requestPermission() !== 'granted') { S.push = 'denied'; throw new Error('No diste permiso para notificaciones'); }
    const reg = await navigator.serviceWorker.ready, key = await api.pushKey();
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
    await api.savePush({ ...sub.toJSON(), ua: navigator.userAgent.slice(0, 200) });
    S.push = 'on'; render();
  }, isAdmin() ? 'Listo: te aviso cuando haya partidos para validar y cuando juegues 🔔' : 'Listo: te aviso cuando se apruebe un partido tuyo 🔔');
}
async function disablePush() {
  await run(async () => { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) { await api.deletePush(sub.endpoint).catch(() => {}); await sub.unsubscribe(); } S.push = 'off'; render(); }, 'Notificaciones apagadas');
}
// Festejo de logros nuevos: compara con lo que ya vio en este celular.
const confirmDel = m => S._del === m ? (S._del = null, true) : (S._del = m, toast('Tocá × de nuevo para confirmar'), false);
function admMgr() {
  const L = S.adminList, sup = !!L?.some(a => a.mine && a.super);
  return `${sec('Administradores')}<div class="list">${L ? L.map(a => `<div class="row">${a.player ? av(a.player, 36) : '<span class="av" style="width:36px;height:36px">@</span>'}<div class="rn"><b>${a.player ? esc(nm(a.player)) : esc(a.email)}</b><small>${a.player ? esc(a.email) + ' · ' : ''}${a.active ? 'Activo' : 'Todavía no entró'}</small></div>${a.super ? '<span class="tag adm">Súper admin</span>' : sup ? `<button class="cm-del" data-admdel="${esc(a.email)}" aria-label="Sacar administrador">×</button>` : ''}</div>`).join('') : '<div class="row"><div class="rn"><small>No pude cargar la lista.</small></div></div>'}</div>
  ${sup ? `<div class="adm-add"><input class="txt" type="email" id="admMail" placeholder="Mail del nuevo admin" autocomplete="off"><button class="btn" id="admAdd">Agregar</button></div>
  <p class="note">El nuevo admin entra con “Soy administrador” → “Primera vez: crear contraseña”, usando ese mismo mail. Los admins validan partidos y fotos.</p>` : '<p class="note">Solo el súper admin agrega o saca administradores.</p>'}`;
}
function celebrate() {
  try {
    const st = stats(); if (!st.pl[S.me]?.pj) return;
    const got = achievements(S.me, st, extras(st)).filter(a => a.have), key = 'pa_logros_' + S.me;
    const seen = JSON.parse(localStorage.getItem(key) || 'null');
    localStorage.setItem(key, JSON.stringify(got.map(a => a.name)));
    if (!seen) return; // primera vez en este celular: no festejamos todo junto
    const nuevos = got.filter(a => !seen.includes(a.name)); if (!nuevos.length) return;
    sheet(`<div class="cele"><div class="cele-ic" style="font-size:${nuevos.length > 2 ? 34 : 54}px">${nuevos.map(a => a.ic).join(' ')}</div><h3>${nuevos.length === 1 ? '¡Logro desbloqueado!' : `¡${nuevos.length} logros nuevos!`}</h3>${nuevos.map(a => `<p><b>${esc(a.name)}</b><br><span>${esc(a.how)}</span></p>`).join('')}</div><button class="btn" data-close>Vamos todavía 🙌</button><button class="btn ghost" data-close data-go="stats:mias">Ver mis logros</button>`);
  } catch (e) { /* sin almacenamiento local: no pasa nada */ }
}
function askWho(locked) {
  pickPlayer('¿Quién sos?', [], id => run(async () => { await api.setMyPlayer(id); S.me = id; render(); celebrate(); }, 'Hola, ' + short(id)), { locked });
}

// ------------------------------------------------------------ piezas
const stack = (ids, z = 30) => `<span class="stack">${ids.map(id => av(id || 'anon', z)).join('')}</span>`;
const sec = (title, link = '', go = '') => `<div class="sec"><h4>${title}</h4>${link ? `<button data-go="${go}">${link}</button>` : ''}</div>`;
const EMOJIS = ['😂', '🔥', '🛏️', '👏', '🤡', '😱'];
const ago = iso => { const d = (Date.now() - new Date(iso)) / 6e4; return d < 1 ? 'recién' : d < 60 ? `hace ${Math.floor(d)} min` : d < 1440 ? `hace ${Math.floor(d / 60)} h` : fdate(iso.slice(0, 10)); };
function rxBar(m) {
  if (m.status !== 'approved' || !m.rx) return '';
  const on = EMOJIS.filter(e => m.rx[e]?.length), open = S.pickRx === m.id;
  const chips = (open ? EMOJIS : on).map(e => { const l = m.rx[e] || []; return `<button class="rxc ${l.some(r => r.me) ? 'me' : ''}" data-rx="${m.id}" data-e="${e}" title="${esc(l.map(r => short(r.pid)).join(', '))}" aria-label="Reaccionar ${e}">${e}${l.length ? `<b>${l.length}</b>` : ''}</button>`; }).join('');
  return `<div class="rx">${chips}${open ? '' : `<button class="rxc add" data-rxpick="${m.id}" aria-label="Agregar reacción">${on.length ? '+' : '😀 Reaccionar'}</button>`}<button class="rxc cm" data-m="${m.id}" aria-label="Comentarios">💬${m.cm?.length ? `<b>${m.cm.length}</b>` : ''}</button></div>`;
}
function comments(m) {
  if (m.status !== 'approved') return '';
  return `<div class="cms"><h3>Comentarios${m.cm.length ? ` <small>${m.cm.length}</small>` : ''}</h3>${m.cm.length ? m.cm.map(c => `<div class="cmt">${av(c.pid || 'anon', 30)}<div><p><b>${esc(short(c.pid))}</b> <small>${ago(c.at)}</small></p><p>${esc(c.body)}</p></div>${c.me || isAdmin() ? `<button class="cm-del" data-cmdel="${c.id}" aria-label="Borrar comentario">×</button>` : ''}</div>`).join('') : '<p class="muted">Nadie dijo nada todavía. Arrancá la gastada 😏</p>'}
  ${S.me ? `<div class="cm-in"><input class="txt" id="cmIn" maxlength="200" placeholder="Escribí algo…" autocomplete="off"><button class="btn" id="cmSend" data-mid="${m.id}" aria-label="Enviar">↑</button></div>` : ''}</div>`;
}
function openMatch(id) { const m = S.matches.find(x => x.id === id); if (!m) return; S.openM = id; sheet(matchCard(m) + comments(m) + `<button class="btn alt" data-share="${m.id}">Compartir en el grupo</button><button class="btn ghost" data-close>Cerrar</button>`); }
const refresh = () => (S.openM && $('sheet').classList.contains('on') ? openMatch(S.openM) : render());
function matchCard(m, actions = '', dark = false) {
  const w = winner(m), loser = w === 'A' ? 'B' : 'A';
  const tags = [m.status === 'pending' ? '<span class="tag pend">Pendiente</span>' : '', m.status === 'rejected' ? '<span class="tag rej">Rechazado</span>' : ''].join('');
  const names = t => team(m, t).map(short).map(esc).join(' · ');
  const tr = t => `<div class="team ${w === t ? 'win' : 'lose'}">${stack(team(m, t), 30)}<div class="tn"><small><i class="dot ${t}"></i>${t === 'A' ? 'Celeste' : 'Blanco'}</small><span>${names(t)}</span></div><b class="sc">${t === 'A' ? m.sA : m.sB}</b></div>`;
  const pA = m.duels.reduce((a, d) => a + d.pa, 0), pB = m.duels.reduce((a, d) => a + d.pb, 0);
  const pica = m.duels.length ? `<div class="pica"><div class="pica-h"><span>Pica pica</span><span>aportó <b>${pA}</b> a celeste · <b>${pB}</b> a blanco</span></div>${m.duels.map(d => { const [x, y] = PAIRS[d.pair]; return `<div class="pp"><span>${esc(short(m.seats[x]))}</span><b class="${d.pa > d.pb ? 'w' : ''}">${d.pa}</b><em>–</em><b class="${d.pb > d.pa ? 'w' : ''}">${d.pb}</b><span>${esc(short(m.seats[y]))}</span></div>`; }).join('')}</div>` : '';
  return `<article class="match ${dark ? 'dark' : ''}"><div class="m-top"><span>${dark ? 'Último partido · ' : ''}${esc(fdate(m.date))}</span><span class="tags">${tags}</span></div>${tr('A')}${tr('B')}${frase(m.id, Math.min(m.sA, m.sB), names(w), names(loser))}${pica}
  ${rxBar(m)}${m.by || m.val ? `<div class="m-foot">${[m.by ? 'Cargó ' + esc(short(m.by)) : '', m.val && m.status !== 'pending' ? (m.status === 'rejected' ? 'Rechazó ' : 'Aprobó ') + esc(short(m.val)) : ''].filter(Boolean).join(' · ')}</div>` : ''}${m.reason ? `<div class="reason">${esc(m.reason)}</div>` : ''}${actions}</article>`;
}
// Fila compacta de partido (listas del inicio). Al tocarla abre el detalle.
function mrow(m) {
  const w = winner(m), my = S.me && m.seats.includes(S.me) ? (team(m, 'A').includes(S.me) ? 'A' : 'B') : null, [, mm, dd] = m.date.split('-');
  const ln = t => `<span class="${w === t ? 'win' : ''}"><i class="dot ${t}"></i><em>${team(m, t).map(short).map(esc).join(' · ')}</em><b>${t === 'A' ? m.sA : m.sB}</b></span>`;
  return `<button class="mrow" data-m="${m.id}"><span class="dt"><b>${+dd}</b><small>${MES[+mm - 1]}</small></span><span class="ts">${ln('A')}${ln('B')}</span>${my ? `<span class="res ${my === w ? 'G' : 'P'}">${my === w ? 'G' : 'P'}</span>` : ''}</button>`;
}
function podium(arr, val) {
  return `<div class="podium">${[1, 0, 2].filter(i => arr[i]).map(i => { const s = arr[i]; return `<div class="pod p${i + 1} ${s.id === S.me ? 'me' : ''}" data-pid="${s.id}"><div class="pav">${av(s.id, i ? 56 : 72)}<span class="medal">${i + 1}</span></div><b>${esc(short(s.id))}</b><small>${val(s)}</small></div>`; }).join('')}</div>`;
}
const rankRow = (id, i, sub, main, mainSub = '') => `<div class="row ${id === S.me ? 'me' : ''}" data-pid="${id}"><span class="pos">${i + 1}</span>${av(id, 36)}<div class="rn"><b>${esc(nm(id))}</b><small>${sub}</small></div><div class="rp"><b>${main}</b>${mainSub}</div></div>`;

// ------------------------------------------------------------ vistas
function vInicio() {
  const st = stats(), now = new Date(), P1 = pp(S.me); let h = '';
  h += `<div class="greet"><small>${DIAS[now.getDay()]} ${now.getDate()} de ${MESL[now.getMonth()]}</small>${P1 ? `<h1>${esc(P1.a || P1.f || nm(S.me))}</h1>` : ''}</div>`;
  if (S.me) {
    const i = st.gen.findIndex(s => s.id === S.me), s = st.gen[i], pl = st.pl[S.me];
    const ex = extras(st), wk = ex.ws[S.me];
    const racha = pl && pl.run > 1 ? `${pl.run} ganados al hilo 🔥` : pl && pl.run < -1 ? `${-pl.run} perdidos al hilo 🥶` : wk && wk.cur > 1 ? `${wk.cur} semanas seguidas en la mesa 📅` : '';
    S._ex = ex;
    h += s ? `<button class="season" data-go="stats:mias"><div class="s-pos"><b>${i + 1}<sup>º</sup></b><span>de ${st.gen.length}</span></div>
      <div class="s-kpi"><div><b>${fmt(s.pts)}</b><span>Puntos</span></div><div><b>${s.g}–${s.p}</b><span>G–P</span></div><div><b class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</b><span>Dif.</span></div></div>
      <div class="s-form"><span class="dots">${pl.last.slice(-5).map(x => `<i class="dot ${x}"></i>`).join('')}</span><span>${racha || 'Últimos 5'}</span><em>›</em></div></button>`
      : '<div class="season none">Todavía no tenés partidos validados.<br>A la mesa 🃏</div>';
  }
  const pend = S.matches.filter(m => m.status === 'pending').length + S.players.filter(p => p.phP).length;
  if (isAdmin() && pend) h += `<button class="banner" data-go="validar"><span class="b-ic">${svg('validar')}</span><span><b>${pend} ${pend === 1 ? 'cosa' : 'cosas'} para validar</b><small>Partidos y fotos pendientes</small></span><em>›</em></button>`;
  if (S.me && ['off', 'install'].includes(S.push)) h += `<button class="banner bell" id="pushOn"><span class="b-ic">🔔</span><span><b>Activá las notificaciones</b><small>${isAdmin() ? 'Te aviso cuando haya partidos para validar' : 'Te aviso cuando ganás (y cuando perdés 😏)'}</small></span><em>›</em></button>`;
  const mine = S.matches.filter(m => m.mine && (m.status === 'pending' || m.status === 'rejected')).reverse();
  if (mine.length) h += sec('Esperando validación') + mine.map(m => matchCard(m, `<div class="m-actions"><button class="btn alt" data-fix="${m.id}">Corregir</button></div>`)).join('');
  if (!st.ok.length) return h + '<div class="card empty">Todavía no hay partidos validados.<br>Cargá el primero con el botón +.</div>';
  h += matchCard(st.ok[st.ok.length - 1], `<div class="m-actions"><button class="btn share" data-share="${st.ok[st.ok.length - 1].id}">Compartir en el grupo</button></div>`, true);
  if (S.me && st.pl[S.me]?.pj) {
    const ex = S._ex || extras(st), nb = nextBadge(S.me, st, ex), wk = ex.ws[S.me];
    h += `<div class="duo">`;
    h += nb ? `<button class="mini-card" data-go="stats:mias"><small>Próximo logro</small><span class="bi">${nb.ic}</span><b>${esc(nb.name)}</b><span class="hw">${esc(nb.how)}</span>${pbar(nb.v, nb.goal)}<em>${nb.v} de ${nb.goal}</em></button>` : '';
    h += `<div class="mini-card"><small>Semanas seguidas</small><span class="big">${wk ? wk.cur : 0}</span><span class="hw">${wk && wk.thisWeek ? 'Esta semana ya jugaste ✅' : wk && wk.cur ? 'Jugá esta semana para no cortarla' : 'Jugá esta semana y arrancás la racha'}</span><em>Récord: ${wk ? wk.best : 0}</em></div></div>`;
  }
  const aw = monthAwards(S.players, S.matches, ym());
  if (aw) {
    const it = (ic, t, id, v) => id ? `<div class="row" data-pid="${id}"><span class="aw-ic">${ic}</span>${av(id, 32)}<div class="rn"><small>${t}</small><b>${esc(nm(id))}</b></div><div class="rp"><b>${v}</b></div></div>` : '';
    h += sec(`${MESL[+ym().slice(5) - 1][0].toUpperCase() + MESL[+ym().slice(5) - 1].slice(1)} en la mesa`, 'Ranking del mes', 'ranking:mes') + `<div class="list">
      ${it('👑', 'Figura del mes', aw.mvp?.id, aw.mvp ? fmt(aw.mvp.pts) + ' pts' : '')}
      ${it('🪑', 'Más partidos', aw.jugador?.id, aw.jugador ? aw.jugador.pj + ' PJ' : '')}
      ${it('🌶️', 'Rey del pica pica', aw.pica?.id, aw.pica ? aw.pica.g + '-' + aw.pica.p : '')}
      ${it('✍️', 'Escribano del mes', aw.escribano?.id, aw.escribano ? aw.escribano.n + (aw.escribano.n === 1 ? ' cargado' : ' cargados') : '')}
      ${it('🛏️', 'Mufa del mes', aw.mufa?.id, aw.mufa ? aw.mufa.dorm + (aw.mufa.dorm === 1 ? ' dormida' : ' dormidas') : '')}
    </div><p class="note">${aw.n} ${aw.n === 1 ? 'partido validado' : 'partidos validados'} este mes. El que carga los partidos se lleva el título de Escribano ✍️</p>`;
  }
  const rest = st.ok.slice(-6, -1).reverse();
  if (rest.length) h += sec('Últimos partidos', 'Ver todos', 'stats:partidos') + `<div class="list">${rest.map(mrow).join('')}</div>`;
  if (S.me) { const my = st.ok.filter(m => m.seats.includes(S.me)).slice(-5).reverse(); if (my.length) h += sec('Tus partidos', 'Ver todos', 'stats:partidos:me') + `<div class="list">${my.map(mrow).join('')}</div>`; }
  if (st.gen.length) h += sec('La tabla', 'Ranking', 'ranking') + podium(st.gen.slice(0, 3), s => fmt(s.pts) + ' pts');
  return h;
}

function vRanking() {
  const per = S.per || 'todo', y = today().slice(0, 4), pre = per === 'mes' ? ym() : per === 'anio' ? y : '';
  const st = stats(pre), t = S.rk, mesN = MESL[+ym().slice(5) - 1];
  let h = `<h1 class="title">Ranking</h1><div class="chips">${[['todo', 'Histórico'], ['anio', y], ['mes', mesN[0].toUpperCase() + mesN.slice(1)]].map(([k, l]) => `<button data-per="${k}" class="${per === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="seg" role="tablist">${[['general', 'General'], ['nivel', 'Nivel'], ['equipos', 'Equipos'], ['dif', 'Diferencia'], ['pica', 'Pica pica']].map(([k, l]) => `<button role="tab" data-rk="${k}" class="${t === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (!st.ok.length) return h + `<div class="card empty">${pre ? 'Todavía no hay partidos validados en este período.<br>¡A cargar! 🃏' : 'Sin partidos validados todavía.'}</div>`;
  if (t === 'nivel') {
    const all = stats(), ex = extras(all), ids = all.gen.map(s => s.id).filter(id => !pre || st.pl[id]?.pj).sort((a, b) => ex.elo.get(b) - ex.elo.get(a));
    h += `<div class="list">${ids.map((id, i) => { const hs = ex.elo.hist[id] || [], prev = hs.length > 5 ? hs[hs.length - 6] : ELO0, dv = Math.round(ex.elo.get(id) - prev); return `<div class="row ${id === S.me ? 'me' : ''}" data-pid="${id}"><span class="pos">${i + 1}</span>${av(id, 36)}<div class="rn"><b>${esc(nm(id))}</b><small class="${dv >= 0 ? 'pos-v' : 'neg-v'}">${dv >= 0 ? '▲' : '▼'} ${Math.abs(dv)} últ. 5 PJ</small></div><div class="rp nv">${spark(hs, 56, 24)}<b>${Math.round(ex.elo.get(id))}</b></div></div>`; }).join('')}</div>
    <p class="note">Nivel tipo Elo (como en el ajedrez): todos arrancan en 1000. Ganarle a un equipo de más nivel suma más; perder con uno de menos nivel resta más. Dejar durmiendo afuera pesa un 25% extra. Se calcula siempre con todo el histórico.</p>`;
    return h;
  }
  if (t === 'general') h += podium(st.gen.slice(0, 3), s => `${fmt(s.pts)} pts · ${s.g}-${s.p}`) + `<div class="list">${st.gen.map((s, i) => i < 3 ? '' : rankRow(s.id, i, `${s.pj} PJ · ${s.g}G ${s.p}P${s.af ? ` · ${s.af} afuera` : ''}`, fmt(s.pts), `<small class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</small>`)).join('')}</div>
    <p class="note">Ganado +1 · perdido −1 · con dormida afuera ±1,5. A igualdad de puntos desempata la diferencia de tantos.</p>`;
  if (t === 'equipos') h += st.teams.length ? `<div class="list">${st.teams.slice(0, 15).map((s, i) => `<div class="row"><span class="pos">${i + 1}</span><div class="rn"><b>${s.ids.map(short).map(esc).join(' · ')}</b><small>${s.pj} PJ · ${s.g}G ${s.p}P · dif ${fmt(s.dif)}</small></div><div class="rp"><b>${fmt(s.pts)}</b></div></div>`).join('')}</div><p class="note">Los mismos 3 jugando juntos. Los equipos con un anónimo no cuentan.</p>` : '<div class="card empty">Todavía no hay equipos.</div>';
  if (t === 'dif') {
    const top = [...st.gen].sort((a, b) => b.dif - a.dif).slice(0, 5), mx = Math.max(...top.map(s => Math.abs(s.dif)), 1);
    h += `<div class="list">${top.map((s, i) => `<div class="row" data-pid="${s.id}"><span class="pos">${i + 1}</span>${av(s.id, 36)}<div class="rn"><b>${esc(nm(s.id))}</b><div class="meter"><i class="${s.dif < 0 ? 'neg' : ''}" style="width:${Math.abs(s.dif) / mx * 100}%"></i></div></div><div class="rp"><b class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</b></div></div>`).join('')}</div><p class="note">Top 5 por diferencia de tantos (propios menos del rival) en partidos validados.</p>`;
  }
  if (t === 'pica') h += st.pica.length ? `<div class="list">${st.pica.map((s, i) => rankRow(s.id, i, `${s.d} duelos · tantos ${s.pf}-${s.pc}`, `${s.g}-${s.p}`, s.e ? `<small class="muted">${s.e} emp.</small>` : '')).join('')}</div><p class="note">Gana el duelo quien suma más tantos en sus manos de pica pica. Ordena por ganados menos perdidos.</p>` : '<div class="card empty">Todavía no hay duelos de pica pica anotados.</div>';
  return h;
}

function vPerfil(only) {
  const st = stats(), id = only || S.pid || S.me, s = st.pl[id], k = st.pk[id], P1 = pp(id);
  if (!s) return '<div class="card empty">Sin datos.</div>';
  const pos = st.gen.findIndex(x => x.id === id) + 1;
  const vs = Object.entries(k.vs);
  const hijo = [...vs].sort((a, b) => b[1].g - a[1].g)[0], padre = [...vs].sort((a, b) => b[1].p - a[1].p)[0];
  const mates = Object.entries(s.mates).filter(([, v]) => v.j >= 2).sort((a, b) => b[1].g / b[1].j - a[1].g / a[1].j || b[1].j - a[1].j);
  const net = s.af - s.dorm, pct = s.pj ? Math.round(s.g / s.pj * 100) : 0, canEd = id === S.me || isAdmin();
  const ex = extras(st), elo = Math.round(ex.elo.get(id)), wk = ex.ws[id] || { cur: 0, best: 0 }, ach = achievements(id, st, ex), nAch = ach.filter(a => a.have).length;
  const eloRank = st.gen.map(x => x.id).sort((a, b) => ex.elo.get(b) - ex.elo.get(a)).indexOf(id) + 1;
  let cara = '';
  if (S.me && id !== S.me && st.pl[S.me]) {
    const hh = headToHead(st.ok, S.me, id), dom = hh.vs.g > hh.vs.p ? `Le tenés la mano 😎` : hh.vs.g < hh.vs.p ? `Es tu papá 👴` : hh.vs.j ? 'Parejito' : '';
    cara = `<p class="label">Vos vs ${esc(short(id))} <span>${dom}</span></p><div class="h2h"><div class="h2h-top">${av(S.me, 44)}<div class="h2h-sc"><b>${hh.vs.g}</b><em>–</em><b>${hh.vs.p}</b><small>${hh.vs.j} ${hh.vs.j === 1 ? 'partido' : 'partidos'} en contra</small></div>${av(id, 44)}</div>
    <div class="line"><span>Pica pica entre ustedes</span><span>${hh.du.g} – ${hh.du.p}${hh.du.e ? ` · ${hh.du.e} emp.` : ''}</span></div>
    <div class="line"><span>Juntos en el mismo equipo</span><span>${hh.jun.j ? `${hh.jun.g} de ${hh.jun.j} ganados` : 'Nunca'}</span></div></div>`;
  }
  const nivel = `<div class="lvl"><div><small>Nivel</small><b>${elo}</b><span>${eloRank ? eloRank + 'º del grupo' : 'Sin partidos'}</span></div><div class="lvl-sp">${spark(ex.elo.hist[id], 130, 40)}</div><div><small>Semanas seguidas</small><b>${wk.cur}</b><span>récord ${wk.best}</span></div></div>`;
  const logros = `<p class="label">Logros <span>${nAch} de ${ach.length}</span></p><div class="badges">${ach.map(a => `<div class="badge-c ${a.have ? 'on' : ''}" title="${esc(a.how)}"><span class="bi">${a.ic}</span><b>${esc(a.name)}</b><small>${a.have ? esc(a.how) : `${a.v} de ${a.goal}`}</small>${a.have ? '' : pbar(a.v, a.goal)}</div>`).join('')}</div>`;
  const head = only ? '' : `<div class="ph-head">${av(id, 84)}<h2>${esc(nm(id))}</h2>${P1.a && full(P1) ? `<div class="muted">${esc(full(P1))}</div>` : ''}
  <div class="tags">${id === S.me ? '<span class="tag af">Vos</span>' : ''}${isAdm(id) ? '<span class="tag adm">Admin</span>' : ''}${P1.phP ? '<span class="tag pend">Foto en revisión</span>' : ''}</div>
  ${canEd ? `<button class="link-btn" data-edit="${id}">${id === S.me ? 'Editar mi ficha' : 'Editar ficha'}</button>` : ''}</div>`;
  return `${head}<div class="tiles"><div class="tile"><b>${pos ? pos + 'º' : '–'}</b><span>Posición</span></div><div class="tile"><b>${fmt(s.pts)}</b><span>Puntos</span></div><div class="tile"><b>${pct}%</b><span>Efectividad</span></div><div class="tile"><b class="${s.dif >= 0 ? 'pos-v' : 'neg-v'}">${fmt(s.dif)}</b><span>Dif.</span></div></div>
  ${nivel}${cara}
  <p class="label">Partidos</p><div class="card">
    <div class="line"><span>Jugados</span><span>${s.pj}</span></div>
    <div class="line"><span>Ganados · perdidos</span><span>${s.g} · ${s.p}</span></div>
    <div class="line"><span>Últimos 5</span><span class="dots">${s.last.slice(-5).map(x => `<i class="dot ${x}" title="${x === 'G' ? 'Ganado' : 'Perdido'}"></i>`).join('') || '–'}</span></div>
    <div class="line"><span>Racha actual</span><span>${s.run > 0 ? s.run + ' ganados' : s.run < 0 ? -s.run + ' perdidos' : '–'}</span></div>
    <div class="line"><span>Mejor · peor racha</span><span>${s.best} G · ${-s.worst} P</span></div></div>
  <p class="label">Dormidas afuera</p><div class="tiles t3"><div class="tile"><b>${s.af}</b><span>Dejó afuera</span></div><div class="tile"><b>${s.dorm}</b><span>Durmió</span></div><div class="tile"><b class="${net >= 0 ? 'pos-v' : 'neg-v'}">${fmt(net)}</b><span>Neto</span></div></div>
  <p class="label">Pica pica <span>${k.d} duelos · ${k.g}-${k.p}${k.e ? ` · ${k.e} emp.` : ''}</span></p>
  <div class="tiles t2"><div class="tile name"><span>Al que más le ganó</span><b>${hijo && hijo[1].g ? esc(nm(hijo[0])) : '–'}</b><span>${hijo && hijo[1].g ? hijo[1].g + (hijo[1].g === 1 ? ' duelo' : ' duelos') : ''}</span></div><div class="tile name"><span>El que más le ganó</span><b>${padre && padre[1].p ? esc(nm(padre[0])) : '–'}</b><span>${padre && padre[1].p ? padre[1].p + (padre[1].p === 1 ? ' duelo' : ' duelos') : ''}</span></div></div>
  <p class="label">Mejores compañeros</p>${mates.length ? `<div class="list">${mates.slice(0, 5).map(([o, v]) => `<div class="row" data-pid="${o}">${av(o, 32)}<div class="rn"><b>${esc(nm(o))}</b><small>${v.j} juntos · ${v.g} ganados</small></div><div class="rp"><b>${Math.round(v.g / v.j * 100)}%</b></div></div>`).join('')}</div>` : '<div class="card empty">Faltan partidos juntos (mínimo 2).</div>'}${logros}`;
}

const SEATPOS = [[50, 11], [85, 31], [85, 69], [50, 89], [15, 69], [15, 31]];
const newDraft = () => ({ id: null, date: today(), seats: [null, null, null, null, null, null], sA: '', sB: '', af: false, pica: true, duels: { 1: { pa: '', pb: '' }, 2: { pa: '', pb: '' }, 3: { pa: '', pb: '' } } });
function draftFrom(m) {
  const d = newDraft(); d.id = m.id; d.date = m.date; d.seats = m.seats.map(x => x || 'anon'); d.sA = String(m.sA); d.sB = String(m.sB); d.af = m.af; d.pica = m.duels.length > 0;
  m.duels.forEach(x => { d.duels[x.pair] = { pa: String(x.pa), pb: String(x.pb) }; });
  return d;
}
function forecast(d) {
  if (!d.seats.every(Boolean) || d.id) return '';
  const ex = extras(stats()), g = id => (id === 'anon' ? ELO0 : ex.elo.get(id));
  const ra = [0, 2, 4].reduce((t, i) => t + g(d.seats[i]), 0) / 3, rb = [1, 3, 5].reduce((t, i) => t + g(d.seats[i]), 0) / 3;
  const pa = Math.round(expected(ra, rb) * 100), pb = 100 - pa;
  const txt = Math.abs(pa - pb) <= 8 ? 'Partido parejo: se define en las cartas 🃏' : pa > pb ? (pa >= 65 ? 'Celeste llega de candidato. Blanco, a remarla 😏' : 'Celeste llega un poquito de favorito') : (pb >= 65 ? 'Blanco llega de candidato. Celeste, a remarla 😏' : 'Blanco llega un poquito de favorito');
  return `<div class="fc"><div class="fc-h"><span><i class="dot A"></i>Celeste ${pa}%</span><small>Pronóstico</small><span>${pb}% Blanco<i class="dot B"></i></span></div><div class="fc-bar"><i style="width:${pa}%"></i></div><p>${txt}</p></div>`;
}
function shareText(m) {
  const w = winner(m), names = t => team(m, t).map(short).join(', '), lo = Math.min(m.sA, m.sB);
  return `🃏 Pecho Antártico · ${fdate(m.date)}\n${w === 'A' ? '🏆 ' : ''}Celeste (${names('A')}) ${m.sA}\n${w === 'B' ? '🏆 ' : ''}Blanco (${names('B')}) ${m.sB}${lo < 15 ? '\n😂 Durmieron afuera' : ''}${m.duels.length ? '\nPica pica: ' + m.duels.map(x => { const [a, b] = PAIRS[x.pair]; return `${short(m.seats[a])} ${x.pa}-${x.pb} ${short(m.seats[b])}`; }).join(' · ') : ''}\n${location.origin}`;
}
function picaSum(d) {
  const pairs = [1, 2, 3].filter(p => !PAIRS[p].some(i => d.seats[i] === 'anon'));
  const a = pairs.reduce((t, p) => t + (+d.duels[p].pa || 0), 0), b = pairs.reduce((t, p) => t + (+d.duels[p].pb || 0), 0);
  if (!a && !b) return '';
  const over = (d.sA !== '' && a > +d.sA) || (d.sB !== '' && b > +d.sB);
  return `<p class="frase" style="display:flex;justify-content:space-between"><span><i class="dot A"></i> Celeste <b>${a}</b></span><span>Pica pica</span><span>Blanco <b>${b}</b> <i class="dot B"></i></span></p>${over ? '<p class="note" style="color:var(--warn);margin:6px 2px 0">Ojo: el pica pica de un equipo suma más que su resultado. Revisá los números.</p>' : ''}`;
}
function afLive(d) {
  if (scoreError(d.sA, d.sB)) return '';
  const wA = +d.sA > +d.sB, idx = t => (t === 'A' ? [0, 2, 4] : [1, 3, 5]);
  const names = t => d.seats.every(Boolean) ? idx(t).map(i => esc(short(d.seats[i]))).join(' · ') : (t === 'A' ? 'Celeste' : 'Blanco');
  return frase(d.seats.join() + d.date, Math.min(+d.sA, +d.sB), names(wA ? 'A' : 'B'), names(wA ? 'B' : 'A'));
}
function vCargar() {
  const d = S.draft || (S.draft = newDraft()), full6 = d.seats.every(Boolean), n = d.seats.filter(Boolean).length;
  const stepper = (id, t, label) => `<div class="stepper"><label for="${id}"><i class="dot ${t}"></i>${label}</label><div class="ctl"><button data-step="${id}" data-d="-1" aria-label="Restar">−</button><input type="number" inputmode="numeric" min="0" max="30" id="${id}" value="${esc(d[id])}" placeholder="0"><button data-step="${id}" data-d="1" aria-label="Sumar">+</button></div></div>`;
  let h = `<h1 class="title">${d.id ? 'Corregir partido' : 'Nuevo partido'}</h1>
  <div class="step"><label class="f" for="fDate">Fecha</label><input type="date" id="fDate" value="${esc(d.date)}"></div>
  <div class="step"><h3>La mesa <small>${n}/6</small></h3>
  <div class="mesa"><div class="tab"><img src="${logo}" alt=""></div>${d.seats.map((p, i) => `<button class="seat ${i % 2 ? 'B' : 'A'} ${p ? '' : 'empty'}" data-seat="${i}" style="left:${SEATPOS[i][0]}%;top:${SEATPOS[i][1]}%">${p ? `${av(p === 'anon' ? 'anon' : p, 34)}<span class="nm">${esc(short(p))}</span>` : `<span>+</span><small><i class="dot ${i % 2 ? 'B' : 'A'}"></i>${i + 1}</small>`}</button>`).join('')}</div>
  <p class="mesa-hint"><i class="dot A"></i> Celeste y <i class="dot B"></i> blanco se alternan alrededor de la mesa</p>${forecast(d)}<button class="btn ghost" id="repeat">Repetir la mesa del último partido</button></div>
  <div class="step"><h3>Resultado</h3><div class="score-in">${stepper('sA', 'A', 'Celeste')}${stepper('sB', 'B', 'Blanco')}</div><p class="note" style="margin:10px 2px 0">Se juega a 30: el ganador llega a 30 y nadie pasa de ahí.</p><div id="afLive">${afLive(d)}</div></div>
  <div class="step"><label class="switch" style="margin-top:-6px"><span>Pica pica<small>Tantos de cada uno en sus manos de pica pica</small></span><input type="checkbox" id="pica" ${d.pica ? 'checked' : ''}></label>`;
  if (d.pica) h += full6 ? [1, 2, 3].map(pr => { const [x, y] = PAIRS[pr], anon = d.seats[x] === 'anon' || d.seats[y] === 'anon';
    const mini = (side, who) => `<div class="mini"><button data-dstep="${pr}" data-side="${side}" data-d="-1" aria-label="Restar a ${esc(short(who))}">−</button><input type="number" inputmode="numeric" min="0" placeholder="0" aria-label="Tantos de ${esc(short(who))}" data-du="${pr}" data-side="${side}" value="${esc(d.duels[pr][side])}"><button data-dstep="${pr}" data-side="${side}" data-d="1" aria-label="Sumar a ${esc(short(who))}">+</button></div>`;
    return `<div class="duel-in"><div class="dn"><span>${esc(short(d.seats[x]))}</span><em>vs</em><span>${esc(short(d.seats[y]))}</span></div>${anon ? '<p class="off">No cuenta (hay un anónimo)</p>' : `<div class="dc">${mini('pa', d.seats[x])}${mini('pb', d.seats[y])}</div>`}</div>`; }).join('') + `<div id="picaSum">${picaSum(d)}</div>` + '<p class="note" style="margin:8px 0 0">Los tantos del pica pica ya están incluidos en el resultado de cada equipo. Si una pareja no lo anotó, dejala vacía.</p>'
    : '<p class="note" style="margin:6px 0 0">Completá la mesa y aparecen los 3 duelos.</p>';
  return h + `</div><button class="btn" id="send">${d.id ? 'Guardar corrección' : isAdmin() ? 'Guardar partido' : 'Enviar a validación'}</button>${d.id ? '<button class="btn ghost" id="cancelFix">Cancelar</button>' : ''}`;
}

function vHist() {
  const st = stats(), f = S.hist;
  const list = st.ok.filter(m => !f || m.seats.includes(f)).reverse();
  const opts = [...S.players].sort((a, b) => nm(a.id).localeCompare(nm(b.id), 'es')).map(p => `<option value="${p.id}" ${f === p.id ? 'selected' : ''}>${esc(nm(p.id))}</option>`).join('');
  return `<select id="hf" aria-label="Filtrar por jugador"><option value="">Todos los jugadores</option>${opts}</select>
  <p class="label">${list.length} partidos validados</p>
  ${list.map(m => matchCard(m, isAdmin() ? `<div class="m-actions"><button class="btn alt" data-reopen="${m.id}">Reabrir para corregir</button></div>` : '')).join('') || '<div class="card empty">Sin partidos.</div>'}`;
}

function vGrupo() {
  const st = stats();
  if (!st.ok.length) return '<div class="card empty">Todavía no hay partidos validados.</div>';
  const n = st.ok.length, afuera = st.ok.filter(m => m.af).length, duelos = st.pica.reduce((a, x) => a + x.d, 0) / 2;
  const paliza = [...st.ok].sort((a, b) => Math.min(a.sA, a.sB) - Math.min(b.sA, b.sB))[0];
  const top = (arr, f) => [...arr].sort((a, b) => f(b) - f(a))[0];
  const racha = top(st.gen, s => s.best), jugador = top(st.gen, s => s.pj), mufa = top(st.gen, s => s.dorm);
  const efect = top(st.gen.filter(s => s.pj >= 5), s => s.g / s.pj);
  const rey = st.pica[0];
  const ex = extras(st), fiel = Object.entries(ex.ws).filter(([id]) => st.pl[id]).sort((a, b) => b[1].best - a[1].best)[0];
  const escr = Object.entries(ex.pp).filter(([id, v]) => st.pl[id] && v.load).sort((a, b) => b[1].load - a[1].load).map(([id, v]) => [id, v.load])[0];
  const nivelTop = st.gen.map(x => x.id).sort((a, b) => ex.elo.get(b) - ex.elo.get(a))[0];
  const cl = clasicos(st.ok).find(c => c.n >= 2), clh = cl ? headToHead(st.ok, cl.ids[0], cl.ids[1]) : null;
  const pairs = {}; Object.values(st.pl).forEach(s => Object.entries(s.mates).forEach(([o, v]) => { const k = [s.id, o].sort().join('|'); if (!pairs[k]) pairs[k] = { ids: k.split('|'), ...v }; }));
  const duplas = Object.values(pairs).filter(x => x.j >= 3).sort((a, b) => b.g / b.j - a.g / a.j || b.j - a.j).slice(0, 5);
  const rec = (title, id, val) => id ? `<div class="row" data-pid="${id}">${av(id, 36)}<div class="rn"><small>${title}</small><b>${esc(nm(id))}</b></div><div class="rp"><b>${val}</b></div></div>` : '';
  return `<div class="tiles t3"><div class="tile"><b>${n}</b><span>Partidos</span></div><div class="tile"><b>${Math.round(afuera / n * 100)}%</b><span>Con dormida</span></div><div class="tile"><b>${duelos}</b><span>Duelos pica</span></div></div>
  <p class="label">Récords</p><div class="list">
    ${rec('Mejor racha', racha?.id, racha?.best + ' G')}
    ${efect ? rec('Mejor efectividad (5+ PJ)', efect.id, Math.round(efect.g / efect.pj * 100) + '%') : ''}
    ${rec('Rey del pica pica', rey?.id, rey ? rey.g + '-' + rey.p : '')}
    ${rec('Más partidos jugados', jugador?.id, jugador?.pj)}
    ${mufa?.dorm ? rec('Más veces durmió afuera', mufa.id, mufa.dorm + ' 🛏️') : ''}
    ${fiel ? rec('Más semanas seguidas jugando', fiel[0], fiel[1].best + ' sem.') : ''}
    ${escr ? rec('Escribano histórico (más partidos cargados)', escr[0], escr[1] + ' ✍️') : ''}
    ${nivelTop ? rec('Mejor nivel', nivelTop, Math.round(ex.elo.get(nivelTop))) : ''}
  </div>
  ${cl ? `<p class="label">El clásico</p><div class="h2h"><div class="h2h-top" >${av(cl.ids[0], 44)}<div class="h2h-sc"><b>${clh.vs.g}</b><em>–</em><b>${clh.vs.p}</b><small>${esc(short(cl.ids[0]))} vs ${esc(short(cl.ids[1]))} · ${cl.n} cruces</small></div>${av(cl.ids[1], 44)}</div></div><p class="note">Los dos que más veces se enfrentaron en equipos contrarios.</p>` : ''}
  ${paliza ? `<p class="label">La paliza más grande</p>${matchCard(paliza)}` : ''}
  <p class="label">Mejores duplas</p>${duplas.length ? `<div class="list">${duplas.map((x, i) => `<div class="row"><span class="pos">${i + 1}</span><div class="rn"><b>${x.ids.map(short).map(esc).join(' + ')}</b><small>${x.j} juntos · ${x.g} ganados</small></div><div class="rp"><b>${Math.round(x.g / x.j * 100)}%</b></div></div>`).join('')}</div><p class="note">Dos jugadores en el mismo equipo, mínimo 3 partidos juntos.</p>` : '<div class="card empty">Faltan partidos (mínimo 3 juntos).</div>'}`;
}

function vStats() {
  const t = S.stt;
  let h = `<h1 class="title">Estadísticas</h1><div class="seg" role="tablist">${[['mias', 'Mías'], ['grupo', 'Grupo'], ['partidos', 'Partidos']].map(([k, l]) => `<button role="tab" data-stt="${k}" class="${t === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (t === 'mias') h += S.me ? vPerfil(S.me) : '<div class="card empty">Elegí quién sos desde Perfil.</div>';
  if (t === 'grupo') h += vGrupo();
  if (t === 'partidos') h += vHist();
  return h;
}

function vCuenta() {
  const pend = S.matches.filter(m => m.status === 'pending').length + S.players.filter(p => p.phP).length;
  const P1 = pp(S.me);
  return `<div class="ph-head">${S.me ? av(S.me, 84) : ''}<h2>${S.me ? esc(nm(S.me)) : 'Sin jugador'}</h2>${P1 && P1.a && full(P1) ? `<div class="muted">${esc(full(P1))}</div>` : ''}<div class="tags">${isAdmin() ? '<span class="tag af">Admin</span>' : ''}${P1?.phP ? '<span class="tag pend">Foto en revisión</span>' : ''}</div></div>
  <div class="list menu">
    ${S.me ? `<button class="row" data-edit="${S.me}">Editar mi ficha y foto<span>›</span></button><button class="row" data-go="stats:mias">Mis estadísticas<span>›</span></button>` : ''}
    ${isAdmin() ? `<button class="row" data-go="validar">Validar partidos y fotos${pend ? `<em class="badge-in">${pend}</em>` : '<span>›</span>'}</button>` : ''}
    ${isAdmin() ? '<button class="row" id="newP">Agregar jugador<span>+</span></button>' : ''}
    <button class="row" id="chg">Cambiar de jugador<span>›</span></button>
    ${isAdmin() ? '<button class="row" id="chgPass">Crear o cambiar mi contraseña<span>›</span></button>' : ''}
    <button class="row" id="${S.push === 'on' ? 'pushOff' : 'pushOn'}">Notificaciones<span class="st ${S.push === 'on' ? 'on' : ''}">${S.push === 'on' ? 'Activadas' : 'Activar'}</span></button>
    <button class="row" id="refresh">Actualizar datos<span>›</span></button>
  </div>
  ${isAdmin() ? admMgr() : ''}${isAdmin() ? '' : sec('Administradores')}${isAdmin() ? '' : `<div class="list">${S.admins.length ? S.admins.map(id => `<div class="row" data-pid="${id}">${av(id, 36)}<div class="rn"><b>${esc(nm(id))}</b><small>Valida partidos y fotos</small></div></div>`).join('') : '<div class="row"><div class="rn"><small>Todavía no hay admins con jugador asignado.</small></div></div>'}</div>`}
  ${isAdmin() ? '' : '<p class="note">Admin es quien entra con su mail y contraseña desde “Soy administrador”. Con el PIN se entra como integrante.</p>'}
  <button class="btn bad" id="logout" style="margin-top:18px">Salir</button>
  <p class="note" style="text-align:center">Pecho Antártico · Truco</p>`;
}

function vValidar() {
  const pend = S.matches.filter(m => m.status === 'pending'), fotos = S.players.filter(p => p.phP);
  if (!isAdmin()) return `<h1 class="title">Validar</h1><div class="card empty">Solo los administradores validan partidos.<br>Hay ${pend.length} esperando.</div>`;
  return `<h1 class="title">Validar</h1>${fotos.length ? `<p class="label">Fotos para aprobar</p><div class="list">${fotos.map(p => `<div class="row"><img class="av" src="${esc(p.phP)}" alt="" style="width:52px;height:52px"><div class="rn"><b>${esc(nm(p.id))}</b></div><button class="btn bad" style="width:auto;margin:0;min-height:40px" data-phno="${p.id}">No</button><button class="btn ok" style="width:auto;margin:0;min-height:40px" data-phok="${p.id}">Aprobar</button></div>`).join('')}</div>` : ''}
  <p class="label">${pend.length ? pend.length + ' partidos pendientes' : 'Partidos'}</p>
  ${pend.map(m => matchCard(m, `<div class="m-actions"><button class="btn bad" data-rej="${m.id}">Rechazar</button><button class="btn alt" data-fix="${m.id}">Corregir</button><button class="btn ok" data-ok="${m.id}">Aprobar</button></div>`)).join('') || '<div class="card empty">No hay nada pendiente.</div>'}`;
}

// ------------------------------------------------------------ render
const labels = { inicio: 'Inicio', ranking: 'Ranking', cargar: 'Cargar', stats: 'Estadísticas', cuenta: 'Perfil' };
function render() {
  const pend = S.matches.filter(m => m.status === 'pending').length + (isAdmin() ? S.players.filter(p => p.phP).length : 0);
  $('nav').innerHTML = Object.keys(labels).map(k => k === 'cargar'
    ? `<button data-go="cargar" aria-label="Cargar partido" class="plus"><span>${svg('cargar')}</span></button>`
    : `<button data-go="${k}" class="${S.tab === k || (k === 'cuenta' && S.tab === 'validar') ? 'on' : ''}">${svg(k)}${labels[k]}${k === 'cuenta' && pend && isAdmin() ? `<span class="badge">${pend}</span>` : ''}</button>`).join('');
  document.body.classList.toggle('is-admin', isAdmin());
  $('meChip').innerHTML = S.me ? `${av(S.me, 34)}` : `<span>${isAdmin() ? 'Admin' : '¿Quién sos?'}</span>`;
  const v = { perfil: () => vPerfil(), inicio: vInicio, ranking: vRanking, cargar: vCargar, stats: vStats, cuenta: vCuenta, validar: vValidar }[S.tab];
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
const field = (id, label, val = '', extra = '') => `<label class="f" for="${id}">${label}</label><input class="txt" id="${id}" value="${esc(val)}" ${extra}>`;

document.addEventListener('click', e => {
  const r = e.target.closest('[data-pid]');
  if (r && !e.target.closest('button')) { S.pid = r.dataset.pid; go('perfil'); return; }
  const t = e.target.closest('button'); if (!t) return;
  const ds = t.dataset;
  // ingreso
  if (t.id === 'pinGo') return run(async () => { const ok = await api.joinWithPin($('pin').value.trim()); if (!ok) { $('gateMsg').textContent = 'PIN incorrecto'; return; } await boot(); });
  if (ds.gate) return gate(ds.gate);
  const gmail = () => { const m = $('mail').value.trim().toLowerCase(); if (!m.includes('@')) { $('gateMsg').textContent = 'Revisá el mail'; return ''; } return m; };
  const gerr = fn => run(async () => { try { await fn(); } catch (err) { $('gateMsg').textContent = err.message; } });
  if (t.id === 'passGo') return gerr(async () => { const m = gmail(); if (!m) return; await api.signInPassword(m, $('pass').value); await boot(); });
  if (t.id === 'signGo') return gerr(async () => { const m = gmail(); if (!m) return; const e = newPassErr(); if (e) { $('gateMsg').textContent = e; return; } const in_ = await api.signUpAdmin(m, $('pass').value); if (in_) return boot(); gateDone(`<p class="gtitle">Confirmá tu mail</p><p class="sub" style="margin:0 0 6px">Te mandamos un mail a ${esc(m)}. Tocá el link una sola vez para confirmar. Después entrás siempre con mail y contraseña.</p>`); });
  if (t.id === 'forgotGo') return gerr(async () => { const m = gmail(); if (!m) return; await api.resetPassword(m); gateDone(`<p class="gtitle">Revisá tu mail</p><p class="sub" style="margin:0 0 6px">Si ${esc(m)} es de un administrador, te llega un link para elegir una contraseña nueva.</p>`); });
  if (t.id === 'newPassGo') return gerr(async () => { const e = newPassErr(); if (e) { $('gateMsg').textContent = e; return; } await api.setPassword($('pass').value); S.recover = false; history.replaceState(null, '', location.pathname); await boot(); toast('Contraseña guardada'); });
  if (t.id === 'chgPass') return sheet(`<h3>${'Contraseña de administrador'}</h3><p class="muted" style="margin:-6px 0 12px">Elegila vos. No la mandes por WhatsApp ni la compartas.</p><input class="txt" type="password" id="pass" placeholder="Nueva contraseña (mínimo 8)" autocomplete="new-password"><input class="txt" type="password" id="pass2" placeholder="Repetir contraseña" autocomplete="new-password"><button class="btn" id="savePass">Guardar</button><button class="btn ghost" data-close>Cancelar</button>`);
  if (t.id === 'savePass') return run(async () => { const e = newPassErr(); if (e) throw new Error(e); await api.setPassword($('pass').value); closeSheet(); }, 'Contraseña guardada. Ya podés entrar con mail y contraseña');
  // navegación
  if (ds.go) { if ($('sheet').classList.contains('on')) closeSheet(); const [tab, sub, who] = ds.go.split(':'); if (tab === 'ranking' && sub) { S.per = sub; return go('ranking'); } if (sub) S.stt = sub; if (sub === 'partidos') S.hist = who === 'me' ? S.me : ''; if (tab === 'cargar' && S.draft?.id && S.tab !== 'cargar') S.draft = null; return go(tab); }
  if (ds.rxpick) { S.pickRx = ds.rxpick; return refresh(); }
  if (ds.rx) {
    const m = S.matches.find(x => x.id === ds.rx), l = (m.rx[ds.e] = m.rx[ds.e] || []), i = l.findIndex(r => r.me);
    if (i >= 0) l.splice(i, 1); else l.push({ pid: S.me, me: true });
    S.pickRx = null; refresh();
    api.toggleReaction(m.id, ds.e).catch(err => { toast(err.message || 'No se pudo reaccionar'); reload(); });
    return;
  }
  if (ds.cmdel) return run(async () => { await api.deleteComment(ds.cmdel); await reload(); refresh(); }, 'Comentario borrado');
  if (t.id === 'admAdd') return run(async () => { const m = $('admMail').value.trim(); if (!m.includes('@')) throw new Error('Escribí el mail'); await api.addAdmin(m); await reload(); }, 'Admin agregado. Avisale que entre con “Soy administrador”');
  if (ds.admdel) { if (!confirmDel(ds.admdel)) return; return run(async () => { await api.removeAdmin(ds.admdel); await reload(); }, 'Ya no es administrador'); }
  if (t.id === 'pushOn') return enablePush();
  if (t.id === 'pushOff') return disablePush();
  if (t.id === 'pushTest') return run(async () => { const n = await api.testPush(); if (!n) throw new Error('No encontré este celular registrado. Desactivá y volvé a activar las notificaciones.'); }, 'Enviada. Te tiene que llegar en unos segundos 🔔');
  if (t.id === 'cmSend') { const b = $('cmIn').value.trim(); if (!b) return; return run(async () => { await api.addComment(t.dataset.mid, b); await reload(); openMatch(t.dataset.mid); }); }
  if (ds.m) return openMatch(ds.m);
  if (ds.share) { const m = S.matches.find(x => x.id === ds.share), text = shareText(m); if (navigator.share) { navigator.share({ text }).catch(() => {}); } else { navigator.clipboard?.writeText(text).then(() => toast('Copiado. Pegalo en el grupo')); } return; }
  if (ds.rk) { S.rk = ds.rk; return render(); }
  if (ds.per) { S.per = ds.per; return render(); }
  if (ds.stt) { S.stt = ds.stt; return render(); }
  if (ds.prof) { S.pid = ds.prof; return go('perfil'); }
  if (ds.close !== undefined) return closeSheet();
  if (ds.pp) { const cb = S.pick; closeSheet(); return cb && cb(ds.pp); }
  if (t.id === 'meChip') return go('cuenta');
  if (t.id === 'chg') return askWho(false);
  if (t.id === 'refresh') return run(reload, 'Actualizado');
  if (t.id === 'logout') return run(async () => { await api.signOut(); S.tab = 'inicio'; S.me = null; S.role = null; gate(); });
  // carga de partido
  if (ds.seat) { const i = +ds.seat, d = S.draft; return pickPlayer('Asiento ' + (i + 1) + (i % 2 ? ' · Blanco' : ' · Celeste'), d.seats.filter((p, j) => p && p !== 'anon' && j !== i), id => { d.seats[i] = id; render(); }, { extra: true }); }
  if (t.id === 'anon') { const cb = S.pick; closeSheet(); return cb && cb('anon'); }
  if (t.id === 'newP') { const cb = S.pick; sheet(`<h3>Registrar jugador</h3>${field('nF', 'Nombre')}${field('nL', 'Apellido')}${field('nA', 'Apodo (opcional)')}<button class="btn" id="nOk">${cb ? 'Agregar y sentar' : 'Agregar jugador'}</button><button class="btn ghost" data-close>Cancelar</button>`); S.pick = cb; return; }
  if (t.id === 'nOk') return run(async () => { const v = x => $(x).value.trim(); if (!v('nF') && !v('nA')) throw new Error('Poné al menos nombre o apodo'); const id = await api.registerPlayer(v('nF'), v('nL'), v('nA')); const cb = S.pick; closeSheet(); await reload(); if (cb) cb(id); else { S.pid = id; go('perfil'); } }, 'Jugador registrado');
  if (ds.step) { const d = S.draft, k = ds.step; d[k] = String(Math.min(MAX, Math.max(0, (+d[k] || 0) + +ds.d))); $(k).value = d[k]; $('afLive').innerHTML = afLive(d); return; }
  if (ds.dstep) { const du = S.draft.duels[ds.dstep], k = ds.side; du[k] = String(Math.min(MAX, Math.max(0, (+du[k] || 0) + +ds.d))); const inp = document.querySelector(`input[data-du="${ds.dstep}"][data-side="${k}"]`); if (inp) inp.value = du[k]; const ps = $('picaSum'); if (ps) ps.innerHTML = picaSum(S.draft); return; }
  if (t.id === 'repeat') { const last = stats().ok.slice(-1)[0]; if (last) { S.draft.seats = last.seats.map(x => x || 'anon'); render(); } else toast('Todavía no hay partidos validados'); return; }
  if (t.id === 'cancelFix') { S.draft = null; return go('inicio'); }
  if (t.id === 'send') return run(async () => {
    const d = S.draft;
    if (!d.seats.every(Boolean)) throw new Error('Faltan jugadores en la mesa');
    const se = scoreError(d.sA, d.sB); if (se) throw new Error(se);
    if (d.seats.every(x => x === 'anon')) throw new Error('Tiene que haber al menos un jugador registrado');
    const duels = d.pica ? [1, 2, 3].filter(p => !PAIRS[p].some(i => d.seats[i] === 'anon') && (d.duels[p].pa !== '' || d.duels[p].pb !== '')).map(p => ({ pair: p, points_a: +d.duels[p].pa || 0, points_b: +d.duels[p].pb || 0 })) : [];
    await api.submitMatch({ id: d.id, played_on: d.date, score_a: +d.sA, score_b: +d.sB, loser_slept_out: sleptOut(d.sA, d.sB), seats: d.seats.map((p, i) => ({ seat: i + 1, player_id: p === 'anon' ? null : p })), duels });
    const wasFix = !!d.id; S.draft = null; await reload(); go(wasFix && isAdmin() ? 'validar' : 'inicio');
    toast(wasFix ? 'Corrección guardada' : isAdmin() ? 'Partido cargado y aprobado' : 'Enviado. Queda pendiente de validación');
  });
  if (ds.fix) { S.draft = draftFrom(S.matches.find(m => m.id === ds.fix)); return go('cargar'); }
  // validación
  if (ds.ok) return run(async () => { await api.setStatus(ds.ok, 'approved'); await reload(); }, 'Aprobado. Rankings actualizados');
  if (ds.rej) return sheet(`<h3>Rechazar partido</h3>${field('why', 'Motivo (lo ve quien lo cargó)')}<button class="btn bad" data-rejok="${ds.rej}">Rechazar</button><button class="btn ghost" data-close>Cancelar</button>`);
  if (ds.rejok) return run(async () => { const w = $('why').value.trim(); if (!w) throw new Error('Poné el motivo'); await api.setStatus(ds.rejok, 'rejected', w); closeSheet(); await reload(); }, 'Partido rechazado');
  if (ds.reopen) return run(async () => { await api.setStatus(ds.reopen, 'pending'); await reload(); go('validar'); }, 'Reabierto: no cuenta hasta que lo apruebes de nuevo');
  // fichas y fotos
  if (ds.edit) { const p = pp(ds.edit); S.photo = null; return sheet(`<h3>Ficha de ${esc(nm(p.id))}</h3>${field('eF', 'Nombre', p.f)}${field('eL', 'Apellido', p.l)}${field('eA', 'Apodo · es el nombre que se ve en la app', p.a)}<label class="f" for="phIn">Foto${isAdmin() ? '' : ' · la aprueba un admin'}</label><input class="txt" type="file" accept="image/*" id="phIn"><div id="phPrev"></div><button class="btn" data-save="${p.id}">Guardar</button><button class="btn ghost" data-close>Cancelar</button>`); }
  if (ds.save) return run(async () => {
    const v = x => $(x).value.trim();
    if (!v('eF') && !v('eA')) throw new Error('Poné al menos nombre o apodo');
    await api.updatePlayer(ds.save, v('eF'), v('eL'), v('eA'));
    let msg = 'Ficha guardada';
    if (S.photo) { await api.uploadPhoto(ds.save, S.photo); msg = isAdmin() ? 'Ficha y foto guardadas' : 'Guardado. La foto queda para aprobar'; }
    S.photo = null; closeSheet(); await reload(); toast(msg);
  });
  if (ds.phok) return run(async () => { await api.reviewPhoto(ds.phok, true); await reload(); }, 'Foto aprobada');
  if (ds.phno) return run(async () => { await api.reviewPhoto(ds.phno, false); await reload(); }, 'Foto rechazada');
});
document.addEventListener('click', e => { if (e.target.closest('[data-closeafter]')) closeSheet(); });

document.addEventListener('change', e => {
  const t = e.target, d = S.draft;
  if (t.id === 'phIn' && t.files[0]) { resizePhoto(t.files[0]).then(b => { S.photo = b; $('phPrev').innerHTML = `<img class="av" src="${URL.createObjectURL(b)}" alt="" style="width:72px;height:72px;margin:0 0 6px">`; }).catch(err => toast(err.message)); return; }
  if (t.id === 'hf') { S.hist = t.value; return render(); }
  if (!d) return;
  if (t.id === 'fDate') d.date = t.value;
  if (t.id === 'pica') { d.pica = t.checked; render(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'pSearch') { const q = t.value.trim().toLowerCase(); document.querySelectorAll('#plist [data-q]').forEach(b => { b.style.display = !q || b.dataset.q.includes(q) ? '' : 'none'; }); return; }
  const d = S.draft; if (!d) return;
  if (t.id === 'sA' || t.id === 'sB') { d[t.id] = t.value; $('afLive').innerHTML = afLive(d); const ps = $('picaSum'); if (ps) ps.innerHTML = picaSum(d); }
  if (t.dataset.du) { d.duels[t.dataset.du][t.dataset.side] = t.value; const ps = $('picaSum'); if (ps) ps.innerHTML = picaSum(d); }
});
document.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.target.id === 'cmIn') return $('cmSend').click(); if (e.target.id === 'pin') $('pinGo').click(); if (e.target.id === 'pass' && $('passGo')) $('passGo').click(); });
// Link de "me olvidé la contraseña": Supabase abre la app en modo recuperación
api.onAuth(ev => { if (ev === 'PASSWORD_RECOVERY') { S.recover = true; gate('newpass'); } });
$('sheet').addEventListener('click', e => { if (e.target.id === 'sheet' && $('sheetBody').querySelector('[data-close]')) closeSheet(); });

if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('/sw.js').catch(() => {});
boot().catch(err => { console.error(err); gate('pin', 'No se pudo conectar. Probá de nuevo.'); });
