import type { SupabaseClient } from '@supabase/supabase-js';

// Public sharing is intentionally disabled in this local-first release (see README / A08).
// Setting VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY does not activate network sharing.
export const isLiveSupabase = false;
export const supabase: SupabaseClient | null = null;
