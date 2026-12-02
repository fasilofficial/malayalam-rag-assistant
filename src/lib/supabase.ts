import { createClient, SupabaseClient } from "@supabase/supabase-js";

const globalForSupabase = globalThis as unknown as {
  __supabaseClient?: SupabaseClient;
};

export function getSupabase(): SupabaseClient {
  if (globalForSupabase.__supabaseClient) {
    return globalForSupabase.__supabaseClient;
  }

  const url = (process.env.SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in environment variables."
    );
  }

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  globalForSupabase.__supabaseClient = client;
  return client;
}
