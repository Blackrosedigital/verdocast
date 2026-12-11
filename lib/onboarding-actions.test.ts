import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OnboardingResolution } from "@/lib/onboarding";
import type { Tables } from "@/types/db";

/**
 * Account takeover regression tests. The Stripe Checkout email is typed by the
 * buyer and never verified, so onboarding must never hand out a session for
 * it: anyone could buy the cheapest plan with an admin's address.
 */

// redirect() throws in Next; mirror that so code after it never runs.
class Redirect extends Error {
  constructor(public readonly to: string) {
    super(`redirect:${to}`);
  }
}
const redirect = vi.fn((to: string) => {
  throw new Redirect(to);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

const resolveOnboarding = vi.fn<(id: string) => Promise<OnboardingResolution>>();
vi.mock("@/lib/onboarding", () => ({
  resolveOnboarding: (id: string) => resolveOnboarding(id),
}));

const getUser = vi.fn();
vi.mock("@/lib/auth", () => ({ getUser: () => getUser() }));

// Service-role client: org rename + league insert.
const orgUpdate = vi.fn();
const leagueInsert = vi.fn();
const adminAuth = { admin: { createUser: vi.fn(), generateLink: vi.fn() } };
function adminClient() {
  return {
    auth: adminAuth,
    from(table: string) {
      if (table === "organizations") {
        return {
          update: (values: unknown) => ({
            eq: async (col: string, val: string) => orgUpdate(values, col, val),
          }),
        };
      }
      return {
        insert: (row: Record<string, unknown>) => ({
          select: () => ({ single: async () => leagueInsert(row) }),
        }),
      };
    },
  };
}

// Cookie client: the only place a session can be created.
const signInWithOtp = vi.fn();
const verifyOtp = vi.fn();
vi.mock("@/lib/db", () => ({
  createAdminClient: () => adminClient(),
  createClient: async () => ({ auth: { signInWithOtp, verifyOtp } }),
}));

const { completeOnboarding, verifyOnboardingCode, resendOnboardingCode } =
  await import("@/lib/onboarding-actions");

const VICTIM = "Admin@Victim.example";
const org = { id: "org-1", name: "Victim", owner_email: VICTIM } as Tables<"organizations">;
const license = { id: "lic-1" } as Tables<"licenses">;
const league = {
  id: "lg-1",
  slug: "office-cup",
  join_code: "MIGHTY-LIONS",
} as Tables<"leagues">;

function paid(existingLeague: Tables<"leagues"> | null = null): OnboardingResolution {
  return { status: "ok", org, license, email: VICTIM, existingLeague };
}

const input = { sessionId: "cs_test_1", orgName: " Acme ", leagueName: " Office Cup " };
const NEXT = "/admin/league/office-cup?welcome=MIGHTY-LIONS";

async function caught(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    if (e instanceof Redirect) return e.to;
    throw e;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue(null);
  leagueInsert.mockResolvedValue({ data: league, error: null });
  signInWithOtp.mockResolvedValue({ error: null });
  resolveOnboarding.mockResolvedValue(paid());
  process.env.NEXT_PUBLIC_SITE_URL = "https://verdocast.test";
});

describe("completeOnboarding", () => {
  it("never signs in the checkout email: it emails a code and waits", async () => {
    const result = await completeOnboarding(input);

    expect(result).toEqual({ ok: true, data: { status: "verify_email" } });
    expect(redirect).not.toHaveBeenCalled();
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(adminAuth.admin.generateLink).not.toHaveBeenCalled();
    expect(adminAuth.admin.createUser).not.toHaveBeenCalled();
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "admin@victim.example",
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `https://verdocast.test/auth/callback?next=${encodeURIComponent(NEXT)}`,
      },
    });
  });

  it("renames the org and creates the league before asking for the code", async () => {
    await completeOnboarding(input);
    expect(orgUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Acme" }),
      "id",
      "org-1",
    );
    expect(leagueInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        organization_id: "org-1",
        license_id: "lic-1",
        name: "Office Cup",
        slug: "office-cup",
        created_by_email: VICTIM,
      }),
    );
  });

  it("goes straight to the league when already signed in as the buyer", async () => {
    getUser.mockResolvedValue({ email: "admin@victim.example" });
    expect(await caught(completeOnboarding(input))).toBe(NEXT);
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("asks for the code when signed in as someone else", async () => {
    getUser.mockResolvedValue({ email: "attacker@evil.example" });
    const result = await completeOnboarding(input);
    expect(result).toEqual({ ok: true, data: { status: "verify_email" } });
    expect(signInWithOtp).toHaveBeenCalledOnce();
  });

  it("falls back to normal sign-in when the code can't be sent", async () => {
    signInWithOtp.mockResolvedValue({ error: new Error("rate limited") });
    expect(await caught(completeOnboarding(input))).toBe(
      `/login?next=${encodeURIComponent(NEXT)}`,
    );
  });

  it("uses localhost when no site URL is configured", async () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    await completeOnboarding(input);
    expect(signInWithOtp.mock.calls[0]?.[0].options.emailRedirectTo).toMatch(
      /^http:\/\/localhost:3000\/auth\/callback\?next=/,
    );
  });

  it("sends a replayed session id to email sign-in", async () => {
    resolveOnboarding.mockResolvedValue(paid(league));
    expect(await caught(completeOnboarding(input))).toBe(
      `/login?next=${encodeURIComponent("/admin/league/office-cup")}`,
    );
    expect(orgUpdate).not.toHaveBeenCalled();
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("rejects invalid input", async () => {
    const result = await completeOnboarding({ ...input, leagueName: "  " });
    expect(result).toEqual({ ok: false, error: "Enter a league name", code: "invalid_input" });
    expect(resolveOnboarding).not.toHaveBeenCalled();
  });

  it("rejects an unpaid or unknown checkout session", async () => {
    resolveOnboarding.mockResolvedValue({ status: "unpaid" });
    expect(await completeOnboarding(input)).toMatchObject({ ok: false, code: "invalid_session" });
  });

  it("retries the slug on conflict, then gives up", async () => {
    leagueInsert.mockResolvedValue({ data: null, error: { code: "23505" } });
    const result = await completeOnboarding(input);
    expect(result).toMatchObject({ ok: false, code: "league_create_failed" });
    expect(leagueInsert).toHaveBeenCalledTimes(6);
    expect(leagueInsert.mock.calls[1]?.[0].slug).toMatch(/^office-cup-\d{4}$/);
    expect(signInWithOtp).not.toHaveBeenCalled();
  });
});

describe("verifyOnboardingCode", () => {
  beforeEach(() => resolveOnboarding.mockResolvedValue(paid(league)));

  it("signs in with a valid code for the checkout email, then opens the league", async () => {
    verifyOtp.mockResolvedValue({ data: { user: { email: "admin@victim.example" } }, error: null });
    expect(await caught(verifyOnboardingCode({ sessionId: "cs_test_1", code: " 123456 " }))).toBe(NEXT);
    expect(verifyOtp).toHaveBeenCalledWith({
      email: "admin@victim.example",
      token: "123456",
      type: "email",
    });
  });

  it("rejects a wrong or expired code", async () => {
    verifyOtp.mockResolvedValue({ data: { user: null }, error: new Error("expired") });
    expect(await verifyOnboardingCode({ sessionId: "cs_test_1", code: "000000" })).toEqual({
      ok: false,
      error: "That code is invalid or has expired.",
      code: "invalid_code",
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("rejects a session for a different email", async () => {
    verifyOtp.mockResolvedValue({ data: { user: { email: "other@x.example" } }, error: null });
    expect(await verifyOnboardingCode({ sessionId: "cs_test_1", code: "123456" })).toMatchObject({
      code: "invalid_code",
    });
  });

  it("rejects a malformed code without calling Supabase", async () => {
    expect(await verifyOnboardingCode({ sessionId: "cs_test_1", code: "12ab" })).toMatchObject({
      ok: false,
      code: "invalid_input",
    });
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("rejects before onboarding has created a league", async () => {
    resolveOnboarding.mockResolvedValue(paid(null));
    expect(await verifyOnboardingCode({ sessionId: "cs_test_1", code: "123456" })).toMatchObject({
      code: "invalid_session",
    });
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});

describe("resendOnboardingCode", () => {
  beforeEach(() => resolveOnboarding.mockResolvedValue(paid(league)));

  it("emails a new code to the checkout address", async () => {
    expect(await resendOnboardingCode({ sessionId: "cs_test_1" })).toEqual({
      ok: true,
      data: { status: "verify_email" },
    });
    expect(signInWithOtp.mock.calls[0]?.[0].email).toBe("admin@victim.example");
  });

  it("reports a send failure", async () => {
    signInWithOtp.mockResolvedValue({ error: new Error("rate limited") });
    expect(await resendOnboardingCode({ sessionId: "cs_test_1" })).toMatchObject({
      ok: false,
      code: "send_failed",
    });
  });

  it("rejects missing input and unknown sessions", async () => {
    expect(await resendOnboardingCode({ sessionId: "" })).toMatchObject({ code: "invalid_input" });
    resolveOnboarding.mockResolvedValue({ status: "error" });
    expect(await resendOnboardingCode({ sessionId: "cs_x" })).toMatchObject({
      code: "invalid_session",
    });
  });
});
