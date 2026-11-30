-- Completá y corré esto vos en el SQL Editor. No compartas el PIN por mail.
-- 1) PIN del grupo (mínimo 6 caracteres; mejor una palabra o frase que se acuerden)
select public.set_pin('CAMBIAR-ESTE-PIN');

-- 2) Mails de los administradores (en minúscula)
insert into public.admin_emails (email) values
  ('mail-de-diego@ejemplo.com'),
  ('mail-de-galgo@ejemplo.com'),
  ('mail-de-manu@ejemplo.com');
