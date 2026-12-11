"use client";

import { useState, useTransition } from "react";
import {
  completeOnboarding,
  resendOnboardingCode,
  verifyOnboardingCode,
} from "@/lib/onboarding-actions";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

export function OnboardingWizard({
  sessionId,
  defaultOrgName,
}: {
  sessionId: string;
  defaultOrgName: string;
}) {
  // Step 3: the league exists; the buyer proves their checkout email with the
  // code we just sent before they get a session.
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [orgName, setOrgName] = useState(defaultOrgName);
  const [leagueName, setLeagueName] = useState("");
  const [code, setCode] = useState("");
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();

  function goNext() {
    if (!orgName.trim()) {
      toast({ title: "Add your company name to continue." });
      return;
    }
    setStep(2);
  }

  function submit() {
    if (!leagueName.trim()) {
      toast({ title: "Give your league a name to finish." });
      return;
    }
    startTransition(async () => {
      // On success this redirects server-side; we only get a value back on error.
      const result = await completeOnboarding({
        sessionId,
        orgName: orgName.trim(),
        leagueName: leagueName.trim(),
      });
      if (!result) return;
      if (!result.ok) {
        toast({
          title: "Something went wrong",
          description: result.error,
          variant: "destructive",
        });
        return;
      }
      setStep(3);
    });
  }

  function verify() {
    if (!/^\d{6}$/.test(code.trim())) {
      toast({ title: "Enter the 6-digit code from your email." });
      return;
    }
    startTransition(async () => {
      // On success this redirects server-side; we only get a value back on error.
      const result = await verifyOnboardingCode({ sessionId, code: code.trim() });
      if (result && !result.ok) {
        toast({
          title: "Invalid or expired code",
          description: result.error,
          variant: "destructive",
        });
      }
    });
  }

  function resend() {
    startTransition(async () => {
      const result = await resendOnboardingCode({ sessionId });
      toast(
        result.ok
          ? { title: "New code sent. Check your inbox." }
          : {
              title: "Couldn’t send a new code",
              description: result.error,
              variant: "destructive",
            },
      );
    });
  }

  const title =
    step === 1
      ? "Name your company"
      : step === 2
        ? "Name your first league"
        : "Check your email";
  const description =
    step === 1
      ? "This is how your league will be branded for employees."
      : step === 2
        ? "Pick something fun - you can run more leagues later."
        : "Your league is ready. We sent a 6-digit code to the email you used at checkout. Enter it to open your admin dashboard, or use the link in the email.";

  return (
    <Card className="w-full max-w-md border-border bg-surface">
      <CardHeader>
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Step {step} of 3
        </p>
        <CardTitle className="font-display text-3xl tracking-wide">
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {step === 1 ? (
          <div className="space-y-2">
            <label
              htmlFor="orgName"
              className="text-sm font-medium text-foreground"
            >
              Company name
            </label>
            <Input
              id="orgName"
              value={orgName}
              autoFocus
              placeholder="Acme Inc."
              onChange={(e) => setOrgName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && goNext()}
            />
            <Button className="w-full" onClick={goNext}>
              Continue
            </Button>
          </div>
        ) : step === 2 ? (
          <div className="space-y-2">
            <label
              htmlFor="leagueName"
              className="text-sm font-medium text-foreground"
            >
              League name
            </label>
            <Input
              id="leagueName"
              value={leagueName}
              autoFocus
              placeholder="The Office World Cup"
              onChange={(e) => setLeagueName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
            />
            <div className="flex gap-2">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setStep(1)}
                disabled={pending}
              >
                Back
              </Button>
              <Button
                className="flex-1"
                onClick={submit}
                disabled={pending}
              >
                {pending ? "Creating…" : "Create league"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="code" className="text-sm font-medium text-foreground">
              6-digit code
            </label>
            <Input
              id="code"
              inputMode="numeric"
              autoFocus
              maxLength={6}
              value={code}
              placeholder="123456"
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && verify()}
              className="text-center font-mono text-lg tracking-[0.4em]"
            />
            <Button className="w-full" onClick={verify} disabled={pending}>
              {pending ? "Verifying…" : "Verify & open dashboard"}
            </Button>
            <button
              type="button"
              onClick={resend}
              disabled={pending}
              className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
            >
              Send a new code
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
