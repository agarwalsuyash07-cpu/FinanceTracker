import { createClient } from "@supabase/supabase-js";

// Publishable key is browser-safe; RLS limits every table to the owner.
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});
