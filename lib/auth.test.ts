import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => {
  throw new Error(`redirect:${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

const getUserMock = vi.fn();
vi.mock("@/lib/db", () => ({
  createClient: async () => ({ auth: { getUser: getUserMock } }),
}));

const auth = await import("@/lib/auth");

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe("auth", () => {
  it("exposes no way to mint a session for an unproven email", () => {
    // The old signInWithEmail let onboarding sign in whoever owned the
    // unverified Stripe Checkout email. It must not come back.
    expect(Object.keys(auth).sort()).toEqual(
      ["getUser", "isSuperAdmin", "requireAdmin", "requireUser"].sort(),
    );
  });

  it("getUser returns the session user or null", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u1" } } });
    expect(await auth.getUser()).toEqual({ id: "u1" });
    getUserMock.mockResolvedValueOnce({ data: { user: null } });
    expect(await auth.getUser()).toBeNull();
  });

  it("requireUser returns the user when signed in", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "u1" } } });
    await expect(auth.requireUser("/x")).resolves.toEqual({ id: "u1" });
    await expect(auth.requireAdmin()).resolves.toEqual({ id: "u1" });
  });

  it("requireUser sends signed-out callers to login with next, or home", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    await expect(auth.requireUser("/admin?a=1")).rejects.toThrow(
      `redirect:/login?next=${encodeURIComponent("/admin?a=1")}`,
    );
    await expect(auth.requireUser()).rejects.toThrow("redirect:/");
  });

  it("isSuperAdmin only matches the configured list, case-insensitively", () => {
    vi.stubEnv("SUPERADMIN_EMAILS", " Boss@Example.com , ,ops@example.com");
    expect(auth.isSuperAdmin("boss@example.COM")).toBe(true);
    expect(auth.isSuperAdmin("ops@example.com")).toBe(true);
    expect(auth.isSuperAdmin("nobody@example.com")).toBe(false);
    expect(auth.isSuperAdmin(null)).toBe(false);
    vi.stubEnv("SUPERADMIN_EMAILS", "");
    expect(auth.isSuperAdmin("boss@example.com")).toBe(false);
  });

  it("nobody is a super-admin when the variable is unset", () => {
    delete process.env.SUPERADMIN_EMAILS;
    expect(auth.isSuperAdmin("boss@example.com")).toBe(false);
  });
});
