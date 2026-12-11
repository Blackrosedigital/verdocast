import { NextResponse } from "next/server";
import { createClient } from "@/lib/db";
import { safeNextPath } from "@/lib/safe-redirect";

/**
 * Magic-link callback. Exchanges the PKCE `code` from the email link for a
 * session (cookies set via the SSR client) and redirects onward.
 *
 * `next` is attacker-controllable, so it is restricted to same-site paths:
 * `${origin}${next}` with next="@evil.example" would otherwise send a freshly
 * signed-in user to https://verdocast.com@evil.example — another host.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  return NextResponse.redirect(new URL("/login?error=auth", origin));
}
