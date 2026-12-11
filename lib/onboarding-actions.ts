"use server";

import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/db";
import { generateJoinCode, slugify } from "@/lib/join-codes";
import { resolveOnboarding } from "@/lib/onboarding";
import type { Database, Tables } from "@/types/db";

/** Standard action result shape (CLAUDE.md API conventions). */
export type OnboardingActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string };

/**
 * The league is created; the buyer still has to prove they own the checkout
 * email before they get a session. A code and a magic link are on their way.
 */
export type VerifyEmailPending = { status: "verify_email" };

export type CompleteOnboardingResult = OnboardingActionResult<VerifyEmailPending>;

const Schema = z.object({
  sessionId: z.string().min(1),
  orgName: z.string().trim().min(1, "Enter your company name").max(120),
  leagueName: z.string().trim().min(1, "Enter a league name").max(120),
});

const VerifySchema = z.object({
  sessionId: z.string().min(1),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from your email."),
});

const SessionSchema = z.object({ sessionId: z.string().min(1) });

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

function adminLeaguePath(league: Tables<"leagues">): string {
  return `/admin/league/${league.slug}?welcome=${encodeURIComponent(league.join_code)}`;
}

function sameEmail(a: string | null | undefined, b: string): boolean {
  return !!a && a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Email the buyer a one-time code (and a magic link back to their league).
 *
 * The checkout email is whatever the buyer typed into Stripe Checkout: Stripe
 * does not verify it. So paying is NOT proof of owning that inbox, and we never
 * sign anyone in on the strength of it. This is the same proof the login form
 * asks for. `shouldCreateUser` because a first-time buyer has no auth user yet.
 */
async function sendBuyerCode(email: string, next: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: {
      shouldCreateUser: true,
      emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  return !error;
}

async function createLeague(
  admin: SupabaseClient<Database>,
  {
    org,
    license,
    leagueName,
    email,
  }: {
    org: Tables<"organizations">;
    license: Tables<"licenses">;
    leagueName: string;
    email: string;
  },
): Promise<Tables<"leagues"> | null> {
  const baseSlug = slugify(leagueName);
  // Retry on unique-constraint conflicts (join_code or (org, slug)).
  for (let attempt = 0; attempt < 6; attempt++) {
    const slug =
      attempt === 0
        ? baseSlug
        : `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
    const { data, error } = await admin
      .from("leagues")
      .insert({
        organization_id: org.id,
        license_id: license.id,
        name: leagueName,
        slug,
        join_code: generateJoinCode(),
        created_by_email: email,
      })
      .select()
      .single();
    if (!error && data) return data;
  }
  return null;
}

/**
 * Finish onboarding: re-verify the Checkout Session server-side (never trust the
 * client), set the org name and create the first league.
 *
 * It never signs anyone in. If the caller already holds a session for the
 * checkout email they go straight to their league; otherwise we email a code to
 * the checkout address and the wizard asks for it (`verifyOnboardingCode`).
 * Returns on failure or when verification is pending; otherwise redirects.
 */
export async function completeOnboarding(input: {
  sessionId: string;
  orgName: string;
  leagueName: string;
}): Promise<CompleteOnboardingResult> {
  const parsed = Schema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input.",
      code: "invalid_input",
    };
  }
  const { sessionId, orgName, leagueName } = parsed.data;

  const resolution = await resolveOnboarding(sessionId);
  if (resolution.status !== "ok") {
    return {
      ok: false,
      error: "Your checkout session could not be verified.",
      code: "invalid_session",
    };
  }

  const { org, license, email, existingLeague } = resolution;

  // Onboarding already finished for this checkout. Anyone replaying the
  // session id (a leaked success URL) can't rename the org: send them to the
  // normal email sign-in instead.
  if (existingLeague) {
    redirect(`/login?next=${encodeURIComponent(`/admin/league/${existingLeague.slug}`)}`);
  }

  const admin = createAdminClient();

  await admin
    .from("organizations")
    .update({ name: orgName, updated_at: new Date().toISOString() })
    .eq("id", org.id);

  const league = await createLeague(admin, { org, license, leagueName, email });
  if (!league) {
    return {
      ok: false,
      error: "Could not create your league. Please try again.",
      code: "league_create_failed",
    };
  }

  const next = adminLeaguePath(league);

  // Already signed in as the buyer (they proved this inbox earlier): carry on.
  const user = await getUser();
  if (sameEmail(user?.email, email)) redirect(next);

  if (!(await sendBuyerCode(email, next))) {
    // Couldn't send the code (e.g. rate limited). The league exists; they can
    // sign in the normal way and land on it.
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  return { ok: true, data: { status: "verify_email" } };
}

/**
 * Second half of onboarding: check the code emailed to the checkout address
 * and, if it is right, sign the buyer in and take them to their league. The
 * email is looked up server-side from the Checkout Session, so a leaked
 * success URL reveals nothing and the caller can only verify that one address.
 */
export async function verifyOnboardingCode(input: {
  sessionId: string;
  code: string;
}): Promise<OnboardingActionResult<never>> {
  const parsed = VerifySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input.",
      code: "invalid_input",
    };
  }
  const { sessionId, code } = parsed.data;

  const resolution = await resolveOnboarding(sessionId);
  if (resolution.status !== "ok" || !resolution.existingLeague) {
    return {
      ok: false,
      error: "Your checkout session could not be verified.",
      code: "invalid_session",
    };
  }
  const { email, existingLeague } = resolution;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code,
    type: "email",
  });
  if (error || !sameEmail(data.user?.email, email)) {
    return {
      ok: false,
      error: "That code is invalid or has expired.",
      code: "invalid_code",
    };
  }

  redirect(adminLeaguePath(existingLeague));
}

/** Send the buyer a fresh code, e.g. when the first one expired. */
export async function resendOnboardingCode(input: {
  sessionId: string;
}): Promise<OnboardingActionResult<VerifyEmailPending>> {
  const parsed = SessionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Invalid input.", code: "invalid_input" };
  }

  const resolution = await resolveOnboarding(parsed.data.sessionId);
  if (resolution.status !== "ok" || !resolution.existingLeague) {
    return {
      ok: false,
      error: "Your checkout session could not be verified.",
      code: "invalid_session",
    };
  }

  const sent = await sendBuyerCode(
    resolution.email,
    adminLeaguePath(resolution.existingLeague),
  );
  if (!sent) {
    return {
      ok: false,
      error: "Couldn’t send a new code. Wait a minute and try again.",
      code: "send_failed",
    };
  }
  return { ok: true, data: { status: "verify_email" } };
}
