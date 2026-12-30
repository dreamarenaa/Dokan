import { createClient } from '@supabase/supabase-js';

declare global {
  interface Window {
    __DREAMARENA_PUBLIC_CONFIG__?: { supabaseUrl: string; supabaseAnonKey: string };
  }
}

const config = window.__DREAMARENA_PUBLIC_CONFIG__;
if (!config?.supabaseUrl || !config.supabaseAnonKey) {
  throw new Error('Required Dream Arena public runtime configuration is unavailable.');
}
const url = new URL(config.supabaseUrl);
if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
  throw new Error('Invalid Dream Arena public runtime configuration.');
}
// The controlled stage is read-only. This is supplemental to isolated staging RLS.
export const supabase = createClient(url.origin, config.supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (input, init) => {
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return Promise.resolve(new Response(JSON.stringify({ message: 'Stage database writes are disabled.' }), {
        status: 403, headers: { 'Content-Type': 'application/json' },
      }));
    }
    return fetch(input, init);
  } },
});
