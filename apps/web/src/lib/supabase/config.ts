export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Sign-in is unavailable. Configure the Supabase URL and publishable key, then restart the app.",
    );
  }
  if (!key.startsWith("sb_publishable_")) {
    throw new Error("Sign-in requires a Supabase publishable API key.");
  }
  return { url, key };
}
