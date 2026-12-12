/**
 * Servicio Integral PV C.A. — Configuración de Supabase
 *
 * Pasos para activar el Login y Panel (toma 2 minutos, 100% gratis):
 * 1. Crea una cuenta y proyecto gratis en https://supabase.com
 * 2. En SQL Editor, pega y ejecuta el archivo: supabase/schema.sql
 * 3. En Project Settings -> API, copia:
 *    - Project URL  -> pégala en SUPABASE_URL
 *    - anon public  -> pégala en SUPABASE_ANON_KEY
 *    (La clave 'anon' es pública por diseño; la seguridad la aplica RLS en PostgreSQL).
 */
const SUPABASE_CONFIG = {
  url: "https://jcjjgsgccwekxyowrcmf.supabase.co",
  anonKey: "sb_publishable_QrB_Zgyq2ulMuNYrSuYLgA_o6NZmxfS",
};

function isSupabaseConfigured() {
  return Boolean(
    SUPABASE_CONFIG.url &&
    SUPABASE_CONFIG.anonKey &&
    SUPABASE_CONFIG.url.startsWith("https://")
  );
}

let _supabaseClient = null;

function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    return null;
  }
  if (!_supabaseClient) {
    _supabaseClient = window.supabase.createClient(
      SUPABASE_CONFIG.url,
      SUPABASE_CONFIG.anonKey
    );
  }
  return _supabaseClient;
}
