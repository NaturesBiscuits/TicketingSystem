import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./config";

export function getSupabaseBrowserClient() {
  const { url, key } = getSupabaseConfig();
  // The SSR package shares a single browser client and persists sessions in cookies.
  return createBrowserClient(url, key);
}
