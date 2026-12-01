// Edge Function "notify" — manda las notificaciones push de Pecho Antártico Truco.
// La llama la base (trigger) con { match_id } cuando un partido queda pendiente o aprobado.
// GET ?key=1 devuelve la clave pública VAPID (la genera la primera vez y la guarda en push_config).
// Es segura de llamar varias veces: cada partido se marca como notificado y no se repite.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

// La clave de servicio la inyecta Supabase en la función (nunca está en la app ni en el repo).
const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SECRET_KEY') ||
  (() => { try { return Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'))[0] as string; } catch { return ''; } })();
const sb = createClient(Deno.env.get('SUPABASE_URL')!, secretKey!);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function vapid() {
  const { data } = await sb.from('push_config').select('public_key, private_key').eq('id', 1).maybeSingle();
  if (data?.public_key && data?.private_key) return data;
  const k = webpush.generateVAPIDKeys();
  await sb.from('push_config').upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey });
  const { data: again } = await sb.from('push_config').select('public_key, private_key').eq('id', 1).single();
  return again!;
}

const short = (p?: { first_name: string; last_name: string; nickname: string }) =>
  !p ? 'Anónimo' : p.nickname || `${p.first_name} ${(p.last_name || '').charAt(0)}.`.trim();

async function sendTo(userIds: string[], payload: Record<string, unknown>) {
  if (!userIds.length) return 0;
  const { data: subs } = await sb.from('push_subs').select('endpoint, p256dh, auth').in('user_id', [...new Set(userIds)]);
  let ok = 0;
  await Promise.all((subs || []).map(async s => {
    try {
      const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 24, urgency: 'high' });
      console.log('push ok', new URL(s.endpoint).host, r.statusCode, String(payload.title));
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from('push_subs').delete().eq('endpoint', s.endpoint); // celular que ya no existe
      else console.error('push error', code, (e as Error).message);
    }
  }));
  return ok;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const k = await vapid();
  if (new URL(req.url).searchParams.has('key')) return json({ key: k.public_key });

  const body = await req.json().catch(() => ({}));
  webpush.setVapidDetails('mailto:dcasarotti@inti-tea.com', k.public_key, k.private_key);

  // Prueba: el usuario que la pide (con su sesión) recibe un aviso en sus propios dispositivos
  if (body.test) {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data } = await sb.auth.getUser(token);
    if (!data?.user) return json({ error: 'sin sesión' }, 401);
    const sent = await sendTo([data.user.id], { title: '¡Funciona! 🔔', body: 'Así te van a llegar los avisos de Pecho Antártico Truco 🃏', url: '/', tag: 'prueba' });
    return json({ sent });
  }

  const { match_id } = body;
  if (!match_id) return json({ error: 'falta match_id' }, 400);

  const { data: m } = await sb.from('matches').select('id, status, score_a, score_b, created_by, created_by_player, notified_admins_at, notified_players_at, match_seats(seat, player_id)').eq('id', match_id).maybeSingle();
  if (!m) return json({ error: 'no existe' }, 404);
  const seats: (string | null)[] = [null, null, null, null, null, null];
  m.match_seats.forEach((x: { seat: number; player_id: string | null }) => { seats[x.seat - 1] = x.player_id; });
  const ids = [...seats, m.created_by_player].filter(Boolean) as string[];
  const { data: pl } = await sb.from('players').select('id, first_name, last_name, nickname').in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  const P = Object.fromEntries((pl || []).map(p => [p.id, p]));
  const teamA = [0, 2, 4].map(i => seats[i]), teamB = [1, 3, 5].map(i => seats[i]);
  const lo = Math.min(m.score_a, m.score_b), af = lo < 15;

  // Partido pendiente -> administradores
  if (m.status === 'pending') {
    const { data: claim } = await sb.from('matches').update({ notified_admins_at: new Date().toISOString() }).eq('id', m.id).is('notified_admins_at', null).select('id');
    if (!claim?.length) return json({ skipped: 'ya avisado' });
    const { data: adm } = await sb.from('profiles').select('user_id').eq('role', 'admin');
    const to = (adm || []).map(a => a.user_id).filter(u => u !== m.created_by);
    const sent = await sendTo(to, {
      title: 'Partido para validar 🃏',
      body: `Cargó ${short(P[m.created_by_player])}: Celeste ${m.score_a} – ${m.score_b} Blanco`,
      url: '/?go=validar', tag: 'validar-' + m.id,
    });
    return json({ sent });
  }

  // Partido aprobado -> los jugadores de la mesa
  if (m.status === 'approved') {
    const { data: claim } = await sb.from('matches').update({ notified_players_at: new Date().toISOString(), notified_admins_at: new Date().toISOString() }).eq('id', m.id).is('notified_players_at', null).select('id');
    if (!claim?.length) return json({ skipped: 'ya avisado' });
    const playing = seats.filter(Boolean) as string[];
    const { data: prof } = await sb.from('profiles').select('user_id, player_id').in('player_id', playing.length ? playing : ['00000000-0000-0000-0000-000000000000']);
    const winA = m.score_a > m.score_b;
    let sent = 0;
    for (const pr of prof || []) {
      const inA = teamA.includes(pr.player_id), won = inA === winA;
      const mates = (inA ? teamA : teamB).filter(x => x && x !== pr.player_id).map(x => short(P[x!])).join(' y ');
      const mine = inA ? m.score_a : m.score_b, theirs = inA ? m.score_b : m.score_a;
      const body = won
        ? `${mine} a ${theirs}${mates ? ` con ${mates}` : ''}.${af ? ' Los dejaron durmiendo afuera 🛏️😂' : ''}`
        : `${mine} a ${theirs}${mates ? ` con ${mates}` : ''}.${af ? ' Durmieron afuera 🛏️ Se viene la gastada…' : ' Habrá revancha.'}`;
      sent += await sendTo([pr.user_id], { title: won ? '¡Ganaste! 🏆' : 'Perdiste 😩', body, url: '/?m=' + m.id, tag: 'partido-' + m.id });
    }
    return json({ sent });
  }
  return json({ skipped: m.status });
});
