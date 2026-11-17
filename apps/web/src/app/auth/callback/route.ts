import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseRouteClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const destination =
    request.nextUrl.searchParams.get("next") === "/reset-password"
      ? "/reset-password"
      : "/profile";
  const response = NextResponse.redirect(new URL(destination, request.url));
  response.headers.set("Cache-Control", "private, no-store");
  if (code) {
    try {
      const { error } = await createSupabaseRouteClient(
        request,
        response,
      ).auth.exchangeCodeForSession(code);
      if (!error) return response;
    } catch {
      // Keep configuration details and tokens out of redirect URLs.
    }
  }
  response.headers.set(
    "Location",
    new URL("/login?error=auth_link", request.url).toString(),
  );
  return response;
}
