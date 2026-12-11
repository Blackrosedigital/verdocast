import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const completeOnboarding = vi.fn();
const verifyOnboardingCode = vi.fn();
const resendOnboardingCode = vi.fn();
vi.mock("@/lib/onboarding-actions", () => ({
  completeOnboarding: (i: unknown) => completeOnboarding(i),
  verifyOnboardingCode: (i: unknown) => verifyOnboardingCode(i),
  resendOnboardingCode: (i: unknown) => resendOnboardingCode(i),
}));

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

const { OnboardingWizard } = await import("@/components/onboarding/onboarding-wizard");

function setup() {
  render(<OnboardingWizard sessionId="cs_1" defaultOrgName="Acme" />);
}

async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

function type(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function toLeagueStep() {
  setup();
  await click("Continue");
  type("League name", "Office Cup");
}

async function toCodeStep() {
  completeOnboarding.mockResolvedValue({ ok: true, data: { status: "verify_email" } });
  await toLeagueStep();
  await click("Create league");
}

beforeEach(() => vi.clearAllMocks());

describe("OnboardingWizard", () => {
  it("needs a company name before step 2", async () => {
    setup();
    type("Company name", " ");
    await click("Continue");
    expect(toast).toHaveBeenCalledWith({ title: "Add your company name to continue." });
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  });

  it("needs a league name before submitting", async () => {
    setup();
    fireEvent.keyDown(screen.getByLabelText("Company name"), { key: "Enter" });
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    await click("Create league");
    expect(toast).toHaveBeenCalledWith({ title: "Give your league a name to finish." });
    expect(completeOnboarding).not.toHaveBeenCalled();
    await click("Back");
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  });

  it("asks for the emailed code once the league is created", async () => {
    await toCodeStep();
    expect(completeOnboarding).toHaveBeenCalledWith({
      sessionId: "cs_1",
      orgName: "Acme",
      leagueName: "Office Cup",
    });
    expect(screen.getByText("Check your email")).toBeInTheDocument();
    expect(screen.getByLabelText("6-digit code")).toBeInTheDocument();
  });

  it("shows the error and stays put when creating fails", async () => {
    completeOnboarding.mockResolvedValue({ ok: false, error: "Nope", code: "x" });
    await toLeagueStep();
    fireEvent.keyDown(screen.getByLabelText("League name"), { key: "Enter" });
    await act(async () => {});
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Something went wrong", description: "Nope" }),
    );
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  });

  it("stays put when the action redirected (returns nothing)", async () => {
    completeOnboarding.mockResolvedValue(undefined);
    await toLeagueStep();
    await click("Create league");
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  });

  it("verifies the code", async () => {
    await toCodeStep();
    verifyOnboardingCode.mockResolvedValue({ ok: false, error: "Expired", code: "invalid_code" });
    type("6-digit code", "123456");
    fireEvent.keyDown(screen.getByLabelText("6-digit code"), { key: "Enter" });
    await act(async () => {});
    expect(verifyOnboardingCode).toHaveBeenCalledWith({ sessionId: "cs_1", code: "123456" });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Invalid or expired code", description: "Expired" }),
    );

    toast.mockClear();
    verifyOnboardingCode.mockResolvedValue(undefined);
    await click(/Verify/);
    expect(toast).not.toHaveBeenCalled();
  });

  it("checks the code format before calling the server", async () => {
    await toCodeStep();
    type("6-digit code", "12");
    await click(/Verify/);
    expect(verifyOnboardingCode).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: "Enter the 6-digit code from your email." });
  });

  it("resends the code", async () => {
    await toCodeStep();
    resendOnboardingCode.mockResolvedValue({ ok: true, data: { status: "verify_email" } });
    await click("Send a new code");
    expect(resendOnboardingCode).toHaveBeenCalledWith({ sessionId: "cs_1" });
    expect(toast).toHaveBeenCalledWith({ title: "New code sent. Check your inbox." });

    resendOnboardingCode.mockResolvedValue({ ok: false, error: "Slow down", code: "send_failed" });
    await click("Send a new code");
    expect(toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Couldn’t send a new code", description: "Slow down" }),
    );
  });
});
