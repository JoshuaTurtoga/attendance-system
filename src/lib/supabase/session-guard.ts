import type { SupabaseClient } from "@supabase/supabase-js";

let refreshInFlight: Promise<boolean> | null = null;

function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * Ensures the Supabase client currently holds a fresh, non-expired JWT before
 * issuing PostgreSQL RLS queries (which silently return 0 rows instead of throwing
 * when an access token is expired or invalid).
 *
 * Uses a module-level in-flight mutex so concurrent loaders share a single refresh.
 */
export async function ensureFreshSupabaseSession(
  supabase: SupabaseClient,
  bufferMs: number = 30_000
): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session ?? null;

    if (session?.access_token) {
      const expiresAtMs = session.expires_at
        ? session.expires_at * 1000
        : null;
      if (expiresAtMs === null || expiresAtMs > Date.now() + bufferMs) {
        return true;
      }
    }

    if (isBrowserOffline()) {
      return false;
    }

    if (refreshInFlight) {
      return refreshInFlight;
    }

    refreshInFlight = (async () => {
      try {
        const refreshed = await supabase.auth.refreshSession();
        return Boolean(refreshed?.data?.session?.access_token);
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();

    return await refreshInFlight;
  } catch {
    return false;
  }
}

export type EmptyReadVerification = "confirmed_empty" | "retry" | "invalid";

/**
 * Called only when an RLS-protected query unexpectedly returns 0 rows.
 * Verifies with Supabase Auth whether the active JWT is genuinely valid:
 * - `"confirmed_empty"`: Auth server confirmed the user, so 0 rows is real data.
 * - `"retry"`: JWT was stale and just refreshed cleanly; caller should re-query once.
 * - `"invalid"`: Offline or session unrecoverable; caller MUST NOT overwrite caches with `[]`.
 */
export async function verifyActiveSessionOnEmptyRead(
  supabase: SupabaseClient
): Promise<EmptyReadVerification> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data?.user) {
      return "confirmed_empty";
    }
  } catch {
    // Fall through to offline / forced refresh check
  }

  if (isBrowserOffline()) {
    return "invalid";
  }

  const refreshed = await ensureFreshSupabaseSession(
    supabase,
    Number.MAX_SAFE_INTEGER
  );
  return refreshed ? "retry" : "invalid";
}
