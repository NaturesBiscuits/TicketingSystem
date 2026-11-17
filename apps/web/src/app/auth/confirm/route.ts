import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseRouteClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const token_hash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type");
  const destination = type === "recovery" ? "/reset-password" : "/profile";
  const response = NextResponse.redirect(new URL(destination, request.url));
  response.headers.set("Cache-Control", "private, no-store");
  if (
    token_hash &&
    (type === "email" || type === "signup" || type === "recovery")
  ) {
    try {
      const { error } = await createSupabaseRouteClient(
        request,
        response,
      ).auth.verifyOtp({ token_hash, type });
      if (!error) return response;
    } catch {
      // Render a useful message without exposing tokens or backend details.
    }
  }
  response.headers.set(
    "Location",
    new URL("/login?error=auth_link", request.url).toString(),
  );
  return response;
}
