// Datos públicos del proyecto de Supabase. Se cargan como variables de entorno
// en Vercel (Settings → Environment Variables):
//   VITE_SUPABASE_URL       → Project URL
//   VITE_SUPABASE_ANON_KEY  → anon / public key
// La anon key es pública por diseño: la seguridad está en la base de datos.
// NUNCA uses la service_role key en la app.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
