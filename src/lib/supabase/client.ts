import { createBrowserClient } from "@supabase/ssr";
import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "./env";

let browserClient: SupabaseClient | null = null;

function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * Returns the shared browser-side Supabase client.
 * - On Capacitor native Android, uses localStorage-backed `@supabase/supabase-js`
 *   so sessions persist reliably across Android WebView restarts.
 * - On web, uses `@supabase/ssr` `createBrowserClient` for cookie-synced SSR auth.
 */
export function createClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!browserClient) {
    if (isCapacitorNative() || process.env.NEXT_PUBLIC_CAPACITOR_BUILD === "true") {
      browserClient = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    } else {
      browserClient = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
  }
  return browserClient;
}
