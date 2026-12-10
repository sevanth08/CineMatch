import { createClient } from "@supabase/supabase-js";

const config = window.CINEMATCH_CONFIG || {};
const url = String(config.SUPABASE_URL || "").trim();
const key = String(config.SUPABASE_PUBLISHABLE_KEY || "").trim();

export const supabaseReady = Boolean(url && key && /^https:\/\//i.test(url));
export const supabase = supabaseReady
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce"
      }
    })
  : null;