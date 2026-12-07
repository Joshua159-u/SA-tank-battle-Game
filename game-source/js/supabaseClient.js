const SUPABASE_URL = 'https://wezywnkrieghpunvloal.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_19pmpkSbQtWidqCwFX4Yyw_im2reN5Q';

const createClient = globalThis.supabase?.createClient;
if (typeof createClient !== 'function') {
  throw new Error('Supabase JS did not load. Check your internet connection and reload SA Tank Battle.');
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    storageKey: 'sa-tank-battle-cloud-auth-v1'
  }
});
