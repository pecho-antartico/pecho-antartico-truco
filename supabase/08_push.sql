-- Notificaciones push.
--  * Se carga un partido (pendiente)  -> aviso a los administradores para validarlo.
--  * Se aprueba un partido             -> aviso a los 6 jugadores: ganaste / perdiste.
-- La base solo "toca el timbre" de la función notify (Edge Function); la función decide
-- a quién mandar y marca el partido como notificado para no repetir.

create extension if not exists pg_net with schema extensions;

-- Suscripciones de cada celular (las escribe solo la función save_push)
create table if not exists public.push_subs (
  endpoint   text primary key,
  user_id    uuid not null,
  p256dh     text not null,
  auth       text not null,
  ua         text,
  created_at timestamptz not null default now()
);
-- Claves VAPID: las genera la función notify la primera vez. Nadie las puede leer desde la app.
create table if not exists public.push_config (
  id          int primary key default 1 check (id = 1),
  public_key  text,
  private_key text
);
alter table public.push_subs   enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_subs, public.push_config from anon, authenticated;

alter table public.matches add column if not exists notified_admins_at  timestamptz;
alter table public.matches add column if not exists notified_players_at timestamptz;
-- Los partidos que ya existen no se notifican
update public.matches set notified_admins_at = coalesce(notified_admins_at, now()), notified_players_at = coalesce(notified_players_at, now());

create or replace function public.save_push(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member() then raise exception 'No autorizado'; end if;
  if coalesce(p ->> 'endpoint', '') !~ '^https://' then raise exception 'Suscripción inválida'; end if;
  insert into push_subs (endpoint, user_id, p256dh, auth, ua)
  values (p ->> 'endpoint', auth.uid(), p -> 'keys' ->> 'p256dh', p -> 'keys' ->> 'auth', left(p ->> 'ua', 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua;
end $$;

create or replace function public.delete_push(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint and user_id = auth.uid();
$$;

create or replace function public.vapid_public_key() returns text
language sql stable security definer set search_path = public as $$
  select public_key from push_config where id = 1 and is_member();
$$;

revoke all on function public.save_push(jsonb), public.delete_push(text), public.vapid_public_key() from public, anon;
grant execute on function public.save_push(jsonb), public.delete_push(text), public.vapid_public_key() to authenticated;

-- Timbre: cuando un partido queda pendiente o aprobado, llama a la función notify.
-- pg_net manda el pedido recién cuando se confirma la transacción (ya con los asientos cargados).
create or replace function public.ring_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if (new.status = 'pending'  and new.notified_admins_at  is null)
  or (new.status = 'approved' and new.notified_players_at is null) then
    perform net.http_post(
      url     := 'https://xbaimfhnqsewpijwudjk.supabase.co/functions/v1/notify',
      body    := jsonb_build_object('match_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end if;
  return new;
end $$;

drop trigger if exists matches_ring_notify on public.matches;
create trigger matches_ring_notify after insert or update of status on public.matches
  for each row execute function public.ring_notify();
