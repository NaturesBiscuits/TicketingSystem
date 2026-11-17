// SERVER ONLY. Import this module only from Route Handlers. The secret key has
// no NEXT_PUBLIC_ prefix, so Next.js never inlines it into browser bundles.
import { createClient } from "@supabase/supabase-js";

export function getSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (typeof window !== "undefined")
    throw new Error("The Supabase admin client is server-only.");
  if (!url || !key)
    throw new Error(
      "The payment simulator needs SUPABASE_SECRET_KEY in apps/web/.env.local (server-only).",
    );
  if (key.startsWith("sb_publishable_"))
    throw new Error(
      "SUPABASE_SECRET_KEY must be a secret key, not a publishable key.",
    );
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
