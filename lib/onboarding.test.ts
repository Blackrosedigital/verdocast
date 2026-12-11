import { beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

/**
 * A tiny stand-in for the service-role client. Each `from(table)` call takes
 * the next queued result for that table, whichever terminal method is used.
 */
type Result = { data: unknown; error: unknown };
const queues: Record<string, Result[]> = {};
const inserts: Record<string, unknown[]> = {};
function queue(table: string, ...results: Result[]) {
  (queues[table] ??= []).push(...results);
}
function builder(table: string) {
  const next = async () => queues[table]?.shift() ?? { data: null, error: null };
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "order", "update"]) b[m] = () => b;
  b.insert = (row: unknown) => {
    (inserts[table] ??= []).push(row);
    return b;
  };
  b.maybeSingle = next;
  b.single = next;
  b.limit = next;
  return b;
}
vi.mock("@/lib/db", () => ({
  createAdminClient: () => ({ from: (t: string) => builder(t) }),
}));

const retrieve = vi.fn();
vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({ checkout: { sessions: { retrieve } } }),
}));

const { resolveOnboarding, ensureOrgAndLicense } = await import("@/lib/onboarding");

function session(overrides: Partial<Stripe.Checkout.Session> = {}): Stripe.Checkout.Session {
  return {
    id: "cs_1",
    payment_status: "paid",
    customer: "cus_1",
    customer_details: { email: "buyer@acme.com" },
    customer_email: null,
    metadata: { tier_id: "starter", max_members: "25" },
    amount_total: 4900,
    currency: "gbp",
    payment_intent: "pi_1",
    created: 1_700_000_000,
    ...overrides,
  } as unknown as Stripe.Checkout.Session;
}

const org = { id: "org-1", name: "Acme" };
const license = { id: "lic-1" };

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(queues)) delete queues[k];
  for (const k of Object.keys(inserts)) delete inserts[k];
});

describe("resolveOnboarding", () => {
  it("is an error when Stripe can't find the session", async () => {
    retrieve.mockRejectedValue(new Error("No such session"));
    expect(await resolveOnboarding("cs_x")).toEqual({ status: "error" });
  });

  it("is unpaid until Stripe says paid", async () => {
    retrieve.mockResolvedValue(session({ payment_status: "unpaid" }));
    expect(await resolveOnboarding("cs_1")).toEqual({ status: "unpaid" });
  });

  it("is an error when provisioning fails", async () => {
    retrieve.mockResolvedValue(session({ customer: null }));
    expect(await resolveOnboarding("cs_1")).toEqual({ status: "error" });
  });

  it("returns the org, license, checkout email and first league", async () => {
    retrieve.mockResolvedValue(session());
    queue("organizations", { data: org, error: null });
    queue("licenses", { data: license, error: null });
    queue("leagues", { data: [{ id: "lg-1" }], error: null });
    expect(await resolveOnboarding("cs_1")).toEqual({
      status: "ok",
      org,
      license,
      email: "buyer@acme.com",
      existingLeague: { id: "lg-1" },
    });
  });

  it("has no existing league before onboarding finishes", async () => {
    retrieve.mockResolvedValue(session());
    queue("organizations", { data: org, error: null });
    queue("licenses", { data: license, error: null });
    queue("leagues", { data: null, error: null });
    expect(await resolveOnboarding("cs_1")).toMatchObject({ existingLeague: null });
  });
});

describe("ensureOrgAndLicense", () => {
  it("needs both an email and a customer", async () => {
    expect(await ensureOrgAndLicense(session({ customer_details: null }))).toBeNull();
    expect(await ensureOrgAndLicense(session({ customer: null }))).toBeNull();
  });

  it("creates the org and license, naming the org from a company domain", async () => {
    queue("organizations", { data: null, error: null }, { data: org, error: null });
    queue("licenses", { data: null, error: null }, { data: license, error: null });
    const out = await ensureOrgAndLicense(
      session({ customer: { id: "cus_1" } as Stripe.Customer, payment_intent: { id: "pi_2" } as Stripe.PaymentIntent }),
    );
    expect(out).toEqual({ org, license, email: "buyer@acme.com" });
    expect(inserts.organizations?.[0]).toMatchObject({
      name: "Acme",
      owner_email: "buyer@acme.com",
      stripe_customer_id: "cus_1",
    });
    expect(inserts.licenses?.[0]).toMatchObject({
      organization_id: "org-1",
      tier: "starter",
      max_members: 25,
      amount_paid_pence: 4900,
      stripe_payment_intent: "pi_2",
    });
  });

  it("uses a generic org name for webmail and falls back to customer_email", async () => {
    queue("organizations", { data: null, error: null }, { data: org, error: null });
    queue("licenses", { data: license, error: null });
    await ensureOrgAndLicense(
      session({
        customer_details: null,
        customer_email: "me@gmail.com",
        payment_intent: null,
        amount_total: null,
        currency: null,
      }),
    );
    expect(inserts.organizations?.[0]).toMatchObject({ name: "My organization" });
  });

  it("refetches the winner when it loses an insert race", async () => {
    queue(
      "organizations",
      { data: null, error: null },
      { data: null, error: { code: "23505" } },
      { data: org, error: null },
    );
    queue(
      "licenses",
      { data: null, error: null },
      { data: null, error: { code: "23505" } },
      { data: license, error: null },
    );
    expect(await ensureOrgAndLicense(session())).toEqual({
      org,
      license,
      email: "buyer@acme.com",
    });
  });

  it("gives up when the org or license can't be found or made", async () => {
    queue("organizations", { data: null, error: null }, { data: null, error: { code: "x" } });
    expect(await ensureOrgAndLicense(session())).toBeNull();

    queue("organizations", { data: org, error: null });
    queue("licenses", { data: null, error: null }, { data: null, error: { code: "x" } });
    expect(await ensureOrgAndLicense(session())).toBeNull();
  });

  it("refuses a session without valid tier metadata", async () => {
    queue("organizations", { data: org, error: null });
    queue("licenses", { data: null, error: null });
    expect(
      await ensureOrgAndLicense(session({ metadata: { tier_id: "starter", max_members: "0" } })),
    ).toBeNull();
    queue("organizations", { data: org, error: null });
    queue("licenses", { data: null, error: null });
    expect(await ensureOrgAndLicense(session({ metadata: {} }))).toBeNull();
    expect(inserts.licenses).toBeUndefined();
  });
});
