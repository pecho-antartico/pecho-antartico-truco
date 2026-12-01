-- El SÚPER ADMIN (Diego) agrega y saca administradores desde la app (Perfil).
-- Los demás admins ven la lista pero no la pueden cambiar.
-- Se agrega el MAIL; la persona entra con "Soy administrador" → "Primera vez: crear contraseña".

alter table public.admin_emails add column if not exists super boolean not null default false;
update public.admin_emails set super = true where email = 'dcasarotti@inti-tea.com';

create or replace function public.is_super() returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() and exists (select 1 from admin_emails where email = lower(auth.jwt() ->> 'email') and super);
$$;

drop function if exists public.list_admin_emails();
create function public.list_admin_emails() returns table (email text, uid uuid, player uuid, active boolean, super boolean)
language sql stable security definer set search_path = public as $$
  select a.email, u.id, p.player_id, coalesce(p.role = 'admin', false), a.super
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
  if not is_super() then raise exception 'Solo el súper admin puede agregar administradores'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Ese mail no parece válido'; end if;
  insert into admin_emails (email) values (e) on conflict do nothing;
  -- si ya tenía cuenta con ese mail, queda admin al toque
  update profiles set role = 'admin' where user_id in (select id from auth.users where lower(email) = e);
end $$;

create or replace function public.remove_admin_email(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare e text := lower(btrim(p_email));
begin
  if not is_super() then raise exception 'Solo el súper admin puede sacar administradores'; end if;
  if exists (select 1 from admin_emails where email = e and super) then raise exception 'Al súper admin no se lo puede sacar'; end if;
  delete from admin_emails where email = e;
  update profiles set role = 'member' where user_id in (select id from auth.users where lower(email) = e);
end $$;

revoke all on function public.is_super(), public.list_admin_emails(), public.add_admin_email(text), public.remove_admin_email(text) from public, anon;
grant execute on function public.is_super(), public.list_admin_emails(), public.add_admin_email(text), public.remove_admin_email(text) to authenticated;
