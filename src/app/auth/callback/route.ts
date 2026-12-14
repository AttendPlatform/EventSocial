
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeAuthRedirect } from "@/lib/auth/redirect";

const ALLOWED_SIGNUP_REASONS = [
  "discover_events",
  "create_events",
  "create_campaigns",
  "connect_communities",
] as const;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeAuthRedirect(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(
      new URL("/login?error=missing_code", url.origin)
    );
  }

  const supabase = await createClient();

  const { error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    return NextResponse.redirect(
      new URL("/login?error=oauth_callback", url.origin)
    );
  }

  const rawReasons = url.searchParams.get("signup_reasons");
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (rawReasons && !userError && user) {
    try {
      const parsedReasons: unknown = JSON.parse(rawReasons);

      if (Array.isArray(parsedReasons)) {
        const signupReasons = parsedReasons.filter(
          (reason): reason is (typeof ALLOWED_SIGNUP_REASONS)[number] =>
            typeof reason === "string" &&
            ALLOWED_SIGNUP_REASONS.includes(
              reason as (typeof ALLOWED_SIGNUP_REASONS)[number]
            )
        );

        if (signupReasons.length > 0) {
          await supabase.auth.updateUser({
            data: {
              ...user.user_metadata,
              signup_reasons: signupReasons,
            },
          });
        }
      }
    } catch {
      // Ignore malformed optional signup reasons.
    }
  }

  const needsPhoneOnboarding =
    !userError &&
    user &&
    !user.phone_confirmed_at &&
    !user.user_metadata?.phone_onboarding_completed &&
    !next.startsWith("/onboarding") &&
    next !== "/reset-password";

  const destination = needsPhoneOnboarding
    ? `/onboarding?next=${encodeURIComponent(next)}`
    : next;

  return NextResponse.redirect(new URL(destination, url.origin));
}
