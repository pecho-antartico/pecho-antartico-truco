-- =====================================================================
-- Truco Club · Pecho Antártico — esquema de base de datos (Supabase)
-- Pegar completo en Supabase → SQL Editor → Run. Se puede correr una sola vez.
-- Principio: se guardan solo hechos (quién jugó, dónde se sentó, cuántos
-- tantos hizo). Rankings y estadísticas se calculan siempre a partir de los
-- partidos APROBADOS. Toda escritura pasa por funciones que validan permisos.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Configuración del grupo (PIN) ----------------------------
create table public.settings (
  id        int primary key default 1 check (id = 1),
  pin_hash  text,
  group_name text not null default 'Pecho Antártico'
);
insert into public.settings (id) values (1);

create table public.pin_failures (
  id bigserial primary key,
  user_id uuid,
  at timestamptz not null default now()
);

-- Mails que, al entrar con link mágico, quedan como administradores
create table public.admin_emails (
  email text primary key check (email = lower(email))
);

-- ---------- Jugadores -------------------------------------------------
create table public.players (
  id                 uuid primary key default gen_random_uuid(),
  first_name         text not null default '',
  last_name          text not null default '',
  nickname           text not null default '',
  photo_path         text,
  photo_pending_path text,
  active             boolean not null default true,
  created_at         timestamptz not null default now(),
  created_by         uuid,
  check (length(trim(first_name || last_name || nickname)) > 0)
);

-- Usuario de la app (integrante con PIN o admin con mail) → jugador ("soy yo")
create table public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null default 'member' check (role in ('member', 'admin')),
  player_id  uuid references public.players (id),
  created_at timestamptz not null default now()
);

-- ---------- Partidos --------------------------------------------------
create table public.matches (
  id                uuid primary key default gen_random_uuid(),
  played_on         date not null default current_date,
  score_a           int  not null check (score_a >= 0),   -- equipo Celeste (asientos 1,3,5)
  score_b           int  not null check (score_b >= 0),   -- equipo Blanco  (asientos 2,4,6)
  loser_slept_out   boolean not null default false,       -- el perdedor no llegó a las buenas
  status            text not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected', 'void')),
  created_by        uuid not null,
  created_by_player uuid references public.players (id),
  validated_by      uuid,
  validated_at      timestamptz,
  reject_reason     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (score_a <> score_b),
  check (score_a <= 30 and score_b <= 30 and greatest(score_a, score_b) = 30)
);
create index matches_status_date on public.matches (status, played_on);

-- Los 6 asientos. player_id NULL = anónimo (no suma en ningún ranking)
create table public.match_seats (
  match_id  uuid not null references public.matches (id) on delete cascade,
  seat      smallint not null check (seat between 1 and 6),
  player_id uuid references public.players (id),
  team      char(1) generated always as (case when seat % 2 = 1 then 'A' else 'B' end) stored,
  primary key (match_id, seat),
  unique (match_id, player_id)
);
create index match_seats_player on public.match_seats (player_id);

-- Pica pica: 3 duelos entre enfrentados. Tantos acumulados en el partido.
-- pair 1 = asiento 1 vs 4 · pair 2 = 3 vs 6 · pair 3 = 5 vs 2
create table public.pica_duels (
  match_id  uuid not null references public.matches (id) on delete cascade,
  pair      smallint not null check (pair between 1 and 3),
  seat_a    smallint generated always as (case pair when 1 then 1 when 2 then 3 else 5 end) stored,
  seat_b    smallint generated always as (case pair when 1 then 4 when 2 then 6 else 2 end) stored,
  points_a  int not null check (points_a >= 0),
  points_b  int not null check (points_b >= 0),
  primary key (match_id, pair)
);

-- ---------- Auditoría -------------------------------------------------
create table public.audit_log (
  id         bigserial primary key,
  table_name text not null,
  row_key    text,
  action     text not null,
  old_data   jsonb,
  new_data   jsonb,
  by_user    uuid,
  at         timestamptz not null default now()
);

create or replace function public.tg_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into audit_log (table_name, row_key, action, old_data, new_data, by_user)
  values (tg_table_name,
          coalesce(r->>'id', r->>'match_id', r->>'user_id'),
          tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          auth.uid());
  return coalesce(new, old);
end $$;

create trigger audit_players  after insert or update or delete on public.players      for each row execute function public.tg_audit();
create trigger audit_profiles after insert or update or delete on public.profiles     for each row execute function public.tg_audit();
create trigger audit_matches  after insert or update or delete on public.matches      for each row execute function public.tg_audit();
create trigger audit_seats    after insert or update or delete on public.match_seats  for each row execute function public.tg_audit();
create trigger audit_duels    after insert or update or delete on public.pica_duels   for each row execute function public.tg_audit();

create or replace function public.tg_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch_matches before update on public.matches for each row execute function public.tg_touch();

-- ---------- Helpers de permisos ---------------------------------------
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid());
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_player() returns uuid
language sql stable security definer set search_path = public as $$
  select player_id from profiles where user_id = auth.uid();
$$;

-- ---------- Acceso ----------------------------------------------------
-- Solo lo corre el dueño desde el SQL Editor (no está expuesto a la app)
create or replace function public.set_pin(p_pin text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(coalesce(p_pin, '')) < 6 then raise exception 'El PIN debe tener al menos 6 caracteres'; end if;
  update settings set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')) where id = 1;
end $$;

-- Integrante: entra con sesión anónima + PIN del grupo
create or replace function public.join_group(p_pin text) returns boolean
language plpgsql security definer set search_path = public as $$
declare h text;
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  if (select count(*) from pin_failures where at > now() - interval '10 minutes') >= 30 then
    raise exception 'Demasiados intentos. Probá de nuevo en 10 minutos.';
  end if;
  select pin_hash into h from settings where id = 1;
  if h is null or extensions.crypt(coalesce(p_pin, ''), h) <> h then
    insert into pin_failures (user_id) values (auth.uid());
    return false;
  end if;
  insert into profiles (user_id, role) values (auth.uid(), 'member')
  on conflict (user_id) do nothing;
  return true;
end $$;

-- Admin: entra con link mágico; si su mail está habilitado queda como admin
create or replace function public.claim_admin() returns boolean
language plpgsql security definer set search_path = public as $$
declare e text := lower(auth.jwt() ->> 'email');
begin
  if auth.uid() is null or e is null or not exists (select 1 from admin_emails where email = e) then
    return false;
  end if;
  insert into profiles (user_id, role) values (auth.uid(), 'admin')
  on conflict (user_id) do update set role = 'admin';
  return true;
end $$;

-- "Este jugador soy yo"
create or replace function public.set_my_player(p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member() then raise exception 'No autorizado'; end if;
  if not exists (select 1 from players where id = p_player and active) then raise exception 'Jugador inexistente'; end if;
  update profiles set player_id = p_player where user_id = auth.uid();
end $$;

-- ---------- Jugadores -------------------------------------------------
create or replace function public.register_player(p_first text, p_last text, p_nick text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not is_member() then raise exception 'No autorizado'; end if;
  insert into players (first_name, last_name, nickname, created_by)
  values (trim(coalesce(p_first, '')), trim(coalesce(p_last, '')), trim(coalesce(p_nick, '')), auth.uid())
  returning id into v;
  return v;
end $$;

create or replace function public.update_player(p_id uuid, p_first text, p_last text, p_nick text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() or (is_member() and my_player() = p_id)) then raise exception 'Solo podés editar tu propia ficha'; end if;
  update players set first_name = trim(coalesce(p_first, '')), last_name = trim(coalesce(p_last, '')),
                     nickname = trim(coalesce(p_nick, ''))
  where id = p_id;
end $$;

-- Foto: si la sube un admin queda publicada; si la sube el jugador, queda para aprobar
create or replace function public.set_player_photo(p_id uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if is_admin() then
    update players set photo_path = p_path, photo_pending_path = null where id = p_id;
  elsif is_member() and my_player() = p_id then
    update players set photo_pending_path = p_path where id = p_id;
  else
    raise exception 'Solo podés cambiar tu propia foto';
  end if;
end $$;

create or replace function public.review_photo(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo admins'; end if;
  update players
     set photo_path = case when p_approve then photo_pending_path else photo_path end,
         photo_pending_path = null
   where id = p_id;
end $$;

create or replace function public.set_player_active(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo admins'; end if;
  update players set active = p_active where id = p_id;
end $$;

-- ---------- Partidos --------------------------------------------------
-- p = {id?, played_on, score_a, score_b, loser_slept_out,
--      seats:[{seat:1..6, player_id|null}], duels:[{pair:1..3, points_a, points_b}]}
create or replace function public.submit_match(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  m matches%rowtype;
  n_seats int; n_distinct_seats int; n_players int; n_distinct_players int;
begin
  if not is_member() then raise exception 'No autorizado'; end if;

  select count(*), count(distinct (s ->> 'seat')::int),
         count(nullif(s ->> 'player_id', '')), count(distinct nullif(s ->> 'player_id', ''))
    into n_seats, n_distinct_seats, n_players, n_distinct_players
    from jsonb_array_elements(p -> 'seats') s;
  if n_seats <> 6 or n_distinct_seats <> 6 then raise exception 'Tienen que estar los 6 asientos'; end if;
  if n_players <> n_distinct_players then raise exception 'Hay un jugador repetido en la mesa'; end if;
  if n_players = 0 then raise exception 'Tiene que haber al menos un jugador registrado'; end if;
  if (p ->> 'score_a')::int = (p ->> 'score_b')::int then raise exception 'El resultado no puede ser empate'; end if;
  if (p ->> 'score_a')::int > 30 or (p ->> 'score_b')::int > 30 then raise exception 'Se juega a 30: nadie puede tener más de 30'; end if;
  if greatest((p ->> 'score_a')::int, (p ->> 'score_b')::int) <> 30 then raise exception 'El ganador tiene que llegar a 30'; end if;

  if v_id is null then
    insert into matches (played_on, score_a, score_b, loser_slept_out, created_by, created_by_player)
    values (coalesce((p ->> 'played_on')::date, current_date), (p ->> 'score_a')::int, (p ->> 'score_b')::int,
            least((p ->> 'score_a')::int, (p ->> 'score_b')::int) < 15, auth.uid(), my_player())  -- durmió afuera: el perdedor no llegó a 15
    returning id into v_id;
  else
    select * into m from matches where id = v_id for update;
    if not found then raise exception 'Partido inexistente'; end if;
    if not (is_admin() or (m.created_by = auth.uid() and m.status in ('pending', 'rejected'))) then
      raise exception 'No podés editar este partido';
    end if;
    update matches set played_on = coalesce((p ->> 'played_on')::date, played_on),
                       score_a = (p ->> 'score_a')::int, score_b = (p ->> 'score_b')::int,
                       loser_slept_out = least((p ->> 'score_a')::int, (p ->> 'score_b')::int) < 15,
                       status = case when is_admin() then status else 'pending' end,
                       reject_reason = case when is_admin() then reject_reason else null end
     where id = v_id;
    delete from match_seats where match_id = v_id;
    delete from pica_duels  where match_id = v_id;
  end if;

  insert into match_seats (match_id, seat, player_id)
  select v_id, (s ->> 'seat')::smallint, nullif(s ->> 'player_id', '')::uuid
    from jsonb_array_elements(p -> 'seats') s;

  insert into pica_duels (match_id, pair, points_a, points_b)
  select v_id, (d ->> 'pair')::smallint, (d ->> 'points_a')::int, (d ->> 'points_b')::int
    from jsonb_array_elements(coalesce(p -> 'duels', '[]'::jsonb)) d;

  return v_id;
end $$;

create or replace function public.set_match_status(p_id uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo los admins validan partidos'; end if;
  if p_status not in ('approved', 'rejected', 'void', 'pending') then raise exception 'Estado inválido'; end if;
  if p_status = 'rejected' and coalesce(trim(p_reason), '') = '' then raise exception 'Poné el motivo del rechazo'; end if;
  update matches
     set status = p_status,
         reject_reason = case when p_status = 'rejected' then p_reason else null end,
         validated_by = case when p_status = 'pending' then null else auth.uid() end,
         validated_at = case when p_status = 'pending' then null else now() end
   where id = p_id;
  if not found then raise exception 'Partido inexistente'; end if;
end $$;

-- ---------- Seguridad (RLS): lectura para integrantes, escritura solo por funciones
alter table public.settings     enable row level security;
alter table public.pin_failures enable row level security;
alter table public.admin_emails enable row level security;
alter table public.players      enable row level security;
alter table public.profiles     enable row level security;
alter table public.matches      enable row level security;
alter table public.match_seats  enable row level security;
alter table public.pica_duels   enable row level security;
alter table public.audit_log    enable row level security;

create policy players_read  on public.players     for select to authenticated using (public.is_member());
create policy matches_read  on public.matches     for select to authenticated using (public.is_member());
create policy seats_read    on public.match_seats for select to authenticated using (public.is_member());
create policy duels_read    on public.pica_duels  for select to authenticated using (public.is_member());
create policy profiles_read on public.profiles    for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy admins_read   on public.admin_emails for select to authenticated using (public.is_admin());
create policy audit_read    on public.audit_log   for select to authenticated using (public.is_admin());

grant select on public.players, public.matches, public.match_seats, public.pica_duels,
                public.profiles, public.admin_emails, public.audit_log to authenticated;

-- Funciones: solo usuarios con sesión; set_pin solo desde el SQL Editor
revoke execute on all functions in schema public from public;
revoke execute on all functions in schema public from anon;
revoke execute on all functions in schema public from authenticated;
grant execute on function
  public.is_member(), public.is_admin(), public.my_player(),
  public.join_group(text), public.claim_admin(), public.set_my_player(uuid),
  public.register_player(text, text, text), public.update_player(uuid, text, text, text),
  public.set_player_photo(uuid, text), public.review_photo(uuid, boolean), public.set_player_active(uuid, boolean),
  public.submit_match(jsonb), public.set_match_status(uuid, text, text)
to authenticated;
