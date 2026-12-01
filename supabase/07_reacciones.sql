-- Reacciones y comentarios en cada partido aprobado.
-- Se escriben solo por funciones (como todo lo demás); los integrantes pueden leer.

create table if not exists public.match_reactions (
  match_id   uuid not null references public.matches(id) on delete cascade,
  user_id    uuid not null,
  player_id  uuid references public.players(id),
  emoji      text not null check (emoji in ('😂', '🔥', '🛏️', '👏', '🤡', '😱')),
  created_at timestamptz not null default now(),
  primary key (match_id, user_id, emoji)
);

create table if not exists public.match_comments (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  user_id    uuid not null,
  player_id  uuid references public.players(id),
  body       text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists match_comments_match on public.match_comments (match_id, created_at);

alter table public.match_reactions enable row level security;
alter table public.match_comments  enable row level security;
drop policy if exists reactions_read on public.match_reactions;
drop policy if exists comments_read  on public.match_comments;
create policy reactions_read on public.match_reactions for select to authenticated using (public.is_member());
create policy comments_read  on public.match_comments  for select to authenticated using (public.is_member());
grant select on public.match_reactions, public.match_comments to authenticated;

-- Pone o saca una reacción. Devuelve true si quedó puesta.
create or replace function public.toggle_reaction(p_match uuid, p_emoji text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_member() then raise exception 'No autorizado'; end if;
  if not exists (select 1 from matches where id = p_match and status = 'approved') then raise exception 'Solo se reacciona a partidos aprobados'; end if;
  delete from match_reactions where match_id = p_match and user_id = auth.uid() and emoji = p_emoji;
  if found then return false; end if;
  insert into match_reactions (match_id, user_id, player_id, emoji) values (p_match, auth.uid(), my_player(), p_emoji);
  return true;
end $$;

create or replace function public.add_comment(p_match uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not is_member() then raise exception 'No autorizado'; end if;
  if my_player() is null then raise exception 'Elegí quién sos antes de comentar'; end if;
  if not exists (select 1 from matches where id = p_match and status = 'approved') then raise exception 'Solo se comenta en partidos aprobados'; end if;
  if (select count(*) from match_comments where user_id = auth.uid() and created_at > now() - interval '1 minute') >= 5 then raise exception 'Pará un poco 😅'; end if;
  insert into match_comments (match_id, user_id, player_id, body) values (p_match, auth.uid(), my_player(), btrim(p_body)) returning id into v;
  return v;
end $$;

-- Borra un comentario: el que lo escribió o un admin.
create or replace function public.delete_comment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from match_comments where id = p_id and (user_id = auth.uid() or is_admin());
  if not found then raise exception 'No podés borrar este comentario'; end if;
end $$;

revoke all on function public.toggle_reaction(uuid, text), public.add_comment(uuid, text), public.delete_comment(uuid) from public, anon;
grant execute on function public.toggle_reaction(uuid, text), public.add_comment(uuid, text), public.delete_comment(uuid) to authenticated;
