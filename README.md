# Pecho Antártico Truco

App privada del grupo para registrar los partidos de truco de a 6, el pica pica,
rankings e histórico. Web instalable en el celular (PWA).

- **App:** Vite + JavaScript, publicada en Vercel.
- **Base de datos y login:** Supabase (PostgreSQL).
- **Modo demo:** agregando `?demo` a la dirección se prueba con datos de ejemplo (PIN `pecho2026`).

## Puesta en marcha (una sola vez)

### 1. Supabase
1. SQL Editor → New query → pegar `supabase/01_schema.sql` → Run.
2. Nueva query → `supabase/02_seed.sql` → Run (carga los integrantes).
3. Nueva query → `supabase/03_storage.sql` → Run (fotos).
4. Abrir `supabase/04_config.sql`, completar PIN y mails de admins, pegarlo y Run.
5. Authentication → Sign In / Providers → activar **Allow anonymous sign-ins**.
6. Authentication → URL Configuration → Site URL = la dirección de Vercel
   (ej. `https://pecho-antartico-truco.vercel.app`) y agregarla también en Redirect URLs.

### 2. Vercel
1. Add New → Project → importar el repo `pecho-antartico/pecho-antartico-truco`.
2. Antes de Deploy, en Environment Variables cargar:
   - `VITE_SUPABASE_URL` = Project URL de Supabase
   - `VITE_SUPABASE_ANON_KEY` = anon / public key
3. Deploy.

## Reglas cargadas
- Ganado +1 · perdido −1 · ganado dejando al rival afuera +1,5 · perdido durmiendo afuera −1,5.
  Dormir afuera = el que perdió terminó con menos de 15 (se juega a 30); la app lo calcula sola.
  Empate en puntos: desempata la diferencia de tantos.
- Pica pica: los enfrentados (asientos 1-4, 3-6, 5-2) anotan los tantos acumulados del
  partido; gana el duelo quien suma más. Es opcional.
- Anónimo: no suma en ningún ranking, ni su equipo de 3, ni el duelo contra él.
- Solo cuentan los partidos aprobados por un admin.

## Estructura
- `supabase/` — base de datos: tablas, permisos (RLS), funciones y auditoría.
- `src/stats.js` — cálculo de rankings y estadísticas.
- `src/data.js` — conexión con Supabase (y modo demo).
- `src/main.js` — pantallas.
