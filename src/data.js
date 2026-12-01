// Capa de datos. Dos modos con la misma interfaz:
//  - Supabase (real), si hay URL y clave configuradas.
//  - Demo en memoria (?demo en la URL o sin configuración), para probar sin base de datos.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const wantDemo = new URLSearchParams(location.search).has('demo') || !SUPABASE_URL || !SUPABASE_ANON_KEY;
export const DEMO = wantDemo;

// ---------------------------------------------------------------- Supabase
function supabaseApi() {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
  const photoUrl = path => (path ? sb.storage.from('photos').getPublicUrl(path).data.publicUrl : null);
  const fail = error => { if (error) throw new Error(error.message); };
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); fail(error); return data; };

  return {
    async session() { const { data } = await sb.auth.getSession(); const u = data.session?.user; return u ? { uid: u.id, email: u.email || null } : null; },
    onAuth(cb) { sb.auth.onAuthStateChange(ev => cb(ev)); },
    async signInPassword(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'Mail o contraseña incorrectos' : /not confirmed/i.test(error.message) ? 'Primero confirmá tu mail con el link que te mandamos' : error.message);
    },
    async signUpAdmin(email, password) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }); fail(error);
      return !!data.session; // true si no hace falta confirmar el mail
    },
    async resetPassword(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); fail(error); },
    async setPassword(password) { const { error } = await sb.auth.updateUser({ password }); fail(error); },
    async joinWithPin(pin) {
      let s = await this.session();
      if (!s) { const { error } = await sb.auth.signInAnonymously(); fail(error); }
      const ok = await rpc('join_group', { p_pin: pin });
      if (!ok) await sb.auth.signOut({ scope: 'local' });
      return ok;
    },
    async sendAdminLink(email) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
      fail(error);
    },
    claimAdmin: () => rpc('claim_admin'),
    async profile() {
      const s = await this.session(); if (!s) return null;
      const { data, error } = await sb.from('profiles').select('role, player_id').eq('user_id', s.uid).maybeSingle(); fail(error);
      return data ? { role: data.role, player: data.player_id, uid: s.uid } : null;
    },
    async loadAll() {
      const [p, m] = await Promise.all([
        sb.from('players').select('*').order('created_at'),
        sb.from('matches').select('*, match_seats(seat, player_id), pica_duels(pair, points_a, points_b)').order('played_on'),
      ]);
      fail(p.error); fail(m.error);
      const s = await this.session();
      const ad = await sb.rpc('admin_players'); // si la función todavía no existe, no muestra admins
      const [rx, cm] = await Promise.all([
        sb.from('match_reactions').select('match_id, user_id, player_id, emoji'),
        sb.from('match_comments').select('id, match_id, user_id, player_id, body, created_at').order('created_at'),
      ]); // si las tablas todavía no existen, la app sigue sin reacciones
      const social = {};
      const so = id => (social[id] = social[id] || { rx: {}, cm: [] });
      (rx.error ? [] : rx.data).forEach(r => { const x = so(r.match_id).rx; (x[r.emoji] = x[r.emoji] || []).push({ pid: r.player_id, me: s && r.user_id === s.uid }); });
      (cm.error ? [] : cm.data).forEach(c => so(c.match_id).cm.push({ id: c.id, pid: c.player_id, body: c.body, at: c.created_at, me: s && c.user_id === s.uid }));
      const adm = ad.error ? [] : ad.data || [], byUid = Object.fromEntries(adm.map(x => [x.uid, x.player]));
      return {
        admins: adm.map(x => x.player).filter(Boolean),
        players: p.data.map(r => ({ id: r.id, f: r.first_name, l: r.last_name, a: r.nickname, ph: photoUrl(r.photo_path), phP: photoUrl(r.photo_pending_path), active: r.active })),
        matches: m.data.map(r => {
          const seats = [null, null, null, null, null, null];
          r.match_seats.forEach(x => { seats[x.seat - 1] = x.player_id; });
          return {
            id: r.id, date: r.played_on, created: r.created_at, seats, sA: r.score_a, sB: r.score_b, af: r.loser_slept_out,
            duels: r.pica_duels.map(d => ({ pair: d.pair, pa: d.points_a, pb: d.points_b })).sort((a, b) => a.pair - b.pair),
            status: r.status, by: r.created_by_player, val: byUid[r.validated_by] || null, mine: s && r.created_by === s.uid, reason: r.reject_reason, rx: social[r.id]?.rx || {}, cm: social[r.id]?.cm || [],
          };
        }),
      };
    },
    setMyPlayer: id => rpc('set_my_player', { p_player: id }),
    toggleReaction: (m, e) => rpc('toggle_reaction', { p_match: m, p_emoji: e }),
    async pushKey() {
      const k = await rpc('vapid_public_key', {}); if (k) return k;
      const r = await fetch(`${SUPABASE_URL}/functions/v1/notify?key=1`); // la primera vez genera las claves
      if (!r.ok) throw new Error('Las notificaciones todavía no están listas'); return (await r.json()).key;
    },
    savePush: sub => rpc('save_push', { p: sub }),
    async listAdmins() { const s = await this.session(); return (await rpc('list_admin_emails', {})).map(r => ({ email: r.email, player: r.player, active: r.active, super: r.super, mine: s && r.uid === s.uid })); },
    addAdmin: email => rpc('add_admin_email', { p_email: email }),
    removeAdmin: email => rpc('remove_admin_email', { p_email: email }),
    async testPush() { const { data, error } = await sb.functions.invoke('notify', { body: { test: true } }); fail(error); return data?.sent || 0; },
    deletePush: endpoint => rpc('delete_push', { p_endpoint: endpoint }),
    addComment: (m, b) => rpc('add_comment', { p_match: m, p_body: b }),
    deleteComment: id => rpc('delete_comment', { p_id: id }),
    registerPlayer: (f, l, a) => rpc('register_player', { p_first: f, p_last: l, p_nick: a }),
    updatePlayer: (id, f, l, a) => rpc('update_player', { p_id: id, p_first: f, p_last: l, p_nick: a }),
    async uploadPhoto(id, blob) {
      const path = `${id}/${Date.now()}.jpg`;
      const { error } = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' }); fail(error);
      await rpc('set_player_photo', { p_id: id, p_path: path });
    },
    reviewPhoto: (id, ok) => rpc('review_photo', { p_id: id, p_approve: ok }),
    submitMatch: payload => rpc('submit_match', { p: payload }),
    setStatus: (id, status, reason) => rpc('set_match_status', { p_id: id, p_status: status, p_reason: reason || null }),
    signOut: () => sb.auth.signOut({ scope: 'local' }), // salir solo en este dispositivo
  };
}

// ---------------------------------------------------------------- Demo
function demoApi() {
  const names = ['Diego Casarotti', 'Galgo', 'Manu Orlando', 'Nacho Villar', 'Joaquín Mateos', 'Joachim Del Piano', 'Diego Villar', 'Francisco Dodds', 'Alan Mac Carthy', 'José Silveira', 'Agustín Ferrer', 'Floro Alemán', 'Joaquín Vallejo', 'Guido Abadie', 'Juan Pedro Errecart', 'Kevin Waller', 'Manuel Ocampo', 'Manuel Oubiña', 'Nicolás Fronzo', 'Nicolás Antonini', 'Paule', 'Tanke', 'Mauro', 'Tobi Lacruz', 'Tomás Eurnekian'];
  const players = names.map((n, i) => {
    const w = n.split(' ');
    if (w.length === 1) return { id: 'p' + i, f: '', l: '', a: n, ph: null, phP: null, active: true };
    const k = ['Mac', 'Del'].includes(w[w.length - 2]) ? 2 : 1;
    return { id: 'p' + i, f: w.slice(0, -k).join(' '), l: w.slice(-k).join(' '), a: '', ph: null, phP: null, active: true };
  });
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const matches = [];
  for (let i = 0; i < 40; i++) {
    const seats = [...players].sort(() => rnd() - 0.5).slice(0, 6).map(p => p.id);
    if (i === 5 || i === 21) seats[5] = null;
    const aWin = rnd() > 0.5, lose = Math.floor(rnd() * 28);
    const d = new Date(2026, 4, 3 + i * 5).toISOString().slice(0, 10);
    matches.push({ id: 'm' + i, date: d, created: d, seats, sA: aWin ? 30 : lose, sB: aWin ? lose : 30, af: lose < 15,
      duels: [1, 2, 3].map(pair => ({ pair, pa: Math.floor(rnd() * 6), pb: Math.floor(rnd() * 6) })),
      status: i > 37 ? 'pending' : 'approved', by: seats[0], val: i > 37 ? null : ['p0', 'p1', 'p2'][i % 3], mine: false, reason: null, rx: {}, cm: [] });
  }
  // un poco de vida social en el último partido aprobado del demo
  const lastOk = matches[37]; lastOk.rx = { '😂': [{ pid: 'p3' }, { pid: 'p5' }, { pid: 'p8' }], '🛏️': [{ pid: 'p2' }], '🔥': [{ pid: 'p1' }] };
  lastOk.cm = [{ id: 'c1', pid: 'p2', body: 'Durmieron con frazada y todo 😂', at: '2026-11-04T23:10:00Z' }, { id: 'c2', pid: 'p8', body: 'Revancha el jueves, no se escapen', at: '2026-11-04T23:14:00Z' }];
  let sess = null, prof = null, n = 0;
  const admList = [{ email: 'diego@demo.com', player: 'p0', active: true, mine: true, super: true }, { email: 'galgo@demo.com', player: 'p1', active: true }, { email: 'manu@demo.com', player: null, active: false }];
  const me = () => prof;
  const clone = o => JSON.parse(JSON.stringify(o));
  return {
    async session() { return sess; },
    onAuth() {},
    async signInPassword(email, pw) { if (pw.length < 8) throw new Error('Mail o contraseña incorrectos'); sess = { uid: 'u2', email }; },
    async signUpAdmin(email) { sess = { uid: 'u2', email }; return true; },
    async resetPassword() {},
    async setPassword() {},
    async joinWithPin(pin) { if (pin !== 'pecho2026') return false; sess = { uid: 'u1' }; prof = { role: 'member', player: null, uid: 'u1' }; return true; },
    async sendAdminLink(email) { sess = { uid: 'u2', email }; },
    async claimAdmin() { prof = { role: 'admin', player: prof?.player || null, uid: sess.uid }; return true; },
    async profile() { return me(); },
    async loadAll() { return { admins: ['p0', 'p1', 'p2'], players: clone(players), matches: clone(matches) }; },
    async setMyPlayer(id) { prof.player = id; },
    async pushKey() { throw new Error('En el demo no hay notificaciones'); },
    async savePush() {},
    async listAdmins() { return admList; },
    async addAdmin(e) { admList.push({ email: e.toLowerCase(), player: null, active: false }); },
    async removeAdmin(e) { const i = admList.findIndex(a => a.email === e); if (i >= 0) admList.splice(i, 1); },
    async testPush() { return 0; },
    async deletePush() {},
    async toggleReaction(mid, e) { const m = matches.find(x => x.id === mid), l = (m.rx[e] = m.rx[e] || []), i = l.findIndex(r => r.me); if (i >= 0) l.splice(i, 1); else l.push({ pid: prof.player, me: true }); },
    async addComment(mid, b) { matches.find(x => x.id === mid).cm.push({ id: 'c' + Date.now(), pid: prof.player, body: b.trim(), at: new Date().toISOString(), me: true }); },
    async deleteComment(id) { matches.forEach(m => { m.cm = m.cm.filter(c => c.id !== id); }); },
    async registerPlayer(f, l, a) { const id = 'n' + (++n); players.push({ id, f, l, a, ph: null, phP: null, active: true }); return id; },
    async updatePlayer(id, f, l, a) { Object.assign(players.find(p => p.id === id), { f, l, a }); },
    async uploadPhoto(id, blob) {
      const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      const p = players.find(x => x.id === id); if (prof.role === 'admin') { p.ph = url; p.phP = null; } else p.phP = url;
    },
    async reviewPhoto(id, ok) { const p = players.find(x => x.id === id); if (ok) p.ph = p.phP; p.phP = null; },
    async submitMatch(x) {
      if (x.score_a === x.score_b) throw new Error('El resultado no puede ser empate');
      const row = { id: x.id || 'm' + Date.now(), date: x.played_on, created: new Date().toISOString(), seats: x.seats.map(s => s.player_id), sA: x.score_a, sB: x.score_b, af: x.loser_slept_out,
        duels: x.duels.map(d => ({ pair: d.pair, pa: d.points_a, pb: d.points_b })), by: prof.player, val: prof.role === 'admin' ? prof.player : null, mine: true, reason: null, rx: {}, cm: [] };
      const old = matches.find(m => m.id === x.id);
      if (old) Object.assign(old, row, { status: prof.role === 'admin' ? old.status : 'pending' }); else matches.push({ ...row, status: prof.role === 'admin' ? 'approved' : 'pending' });
    },
    async setStatus(id, status, reason) {
      if (prof.role !== 'admin') throw new Error('Solo los admins validan partidos');
      if (status === 'rejected' && !reason) throw new Error('Poné el motivo del rechazo');
      Object.assign(matches.find(m => m.id === id), { status, reason: status === 'rejected' ? reason : null, val: status === 'pending' ? null : prof.player });
    },
    async signOut() { sess = null; prof = null; },
  };
}

export const api = DEMO ? demoApi() : supabaseApi();
