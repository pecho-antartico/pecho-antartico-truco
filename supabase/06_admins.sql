-- 1) Lo que carga un administrador queda aprobado directamente.
-- 2) admin_players(): cualquier integrante puede ver quiénes son administradores (para mostrar "Aprobó X").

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
    insert into matches (played_on, score_a, score_b, loser_slept_out, created_by, created_by_player, status, validated_by, validated_at)
    values (coalesce((p ->> 'played_on')::date, current_date), (p ->> 'score_a')::int, (p ->> 'score_b')::int,
            least((p ->> 'score_a')::int, (p ->> 'score_b')::int) < 15, auth.uid(), my_player(),  -- durmió afuera: el perdedor no llegó a 15
            case when is_admin() then 'approved' else 'pending' end,           -- lo que carga un admin queda aprobado
            case when is_admin() then auth.uid() end,
            case when is_admin() then now() end)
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



drop function if exists public.admin_players();
create function public.admin_players() returns table (uid uuid, player uuid)
language sql stable security definer set search_path = public as $$
  select user_id, player_id from profiles where role = 'admin' and is_member();
$$;
revoke all on function public.admin_players() from public, anon;
grant execute on function public.admin_players() to authenticated;
