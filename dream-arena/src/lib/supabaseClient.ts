import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder';

if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
  console.warn('[Supabase] WARNING: VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is not defined. Using placeholder values to prevent startup crash.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

