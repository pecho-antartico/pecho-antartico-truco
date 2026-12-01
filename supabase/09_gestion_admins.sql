-- Los administradores pueden agregar y sacar administradores desde la app (Perfil).
-- Se agrega el MAIL; la persona entra con "Soy administrador" → "Primera vez: crear contraseña".

create or replace function public.list_admin_emails() returns table (email text, uid uuid, player uuid, active boolean)
language sql stable security definer set search_path = public as $$
  select a.email, u.id, p.player_id, coalesce(p.role = 'admin', false)
  from admin_emails a
  left join auth.users u on lower(u.email) = a.email
  left join profiles p on p.user_id = u.id
  where is_admin()
  order by a.email;
$$;

create or replace function public.add_admin_email(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare e text := lower(btrim(p_email));
begin
  if not is_admin() then raise exception 'Solo un administrador puede agregar administradores'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Ese mail no parece válido'; end if;
  insert into admin_emails (email) values (e) on conflict do nothing;
  -- si ya tenía cuenta con ese mail, queda admin al toque
  update profiles set role = 'admin' where user_id in (select id from auth.users where lower(email) = e);
end $$;

create or replace function public.remove_admin_email(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare e text := lower(btrim(p_email));
begin
  if not is_admin() then raise exception 'Solo un administrador puede sacar administradores'; end if;
  if e = lower(auth.jwt() ->> 'email') then raise exception 'No te podés sacar a vos mismo'; end if;
  if (select count(*) from admin_emails) <= 1 then raise exception 'Tiene que quedar al menos un administrador'; end if;
  delete from admin_emails where email = e;
  update profiles set role = 'member' where user_id in (select id from auth.users where lower(email) = e);
end $$;

revoke all on function public.list_admin_emails(), public.add_admin_email(text), public.remove_admin_email(text) from public, anon;
grant execute on function public.list_admin_emails(), public.add_admin_email(text), public.remove_admin_email(text) to authenticated;
